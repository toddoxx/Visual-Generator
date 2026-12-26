import { GENERATORS, getGenerator } from '../engine/generators';
import type { GeneratorDef, LoopSettings, ParamValues, VisualDoc } from '../engine/types';

export interface UserPreset {
  id: string;
  name: string;
  doc: VisualDoc;
  loop: LoopSettings;
}

export const MIN_DURATION = 1;
export const MAX_DURATION = 120;

export function defaultValues(def: GeneratorDef): ParamValues {
  return Object.fromEntries(def.params.map((p) => [p.id, p.default]));
}

export function defaultDoc(generatorId: string): VisualDoc {
  const def = getGenerator(generatorId);
  return builtinDoc(def, def.presets[0].name);
}

export function builtinDoc(def: GeneratorDef, name: string): VisualDoc {
  const p = def.presets.find((x) => x.name === name) ?? def.presets[0];
  return { generatorId: def.id, seed: p.seed, values: { ...defaultValues(def), ...p.values } };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Accept only known params with in-range values. Returns null if the generator is unknown. */
export function sanitizeDoc(x: unknown): VisualDoc | null {
  if (!isObj(x)) return null;
  const def = GENERATORS.find((g) => g.id === x.generatorId);
  if (!def) return null;
  const input = isObj(x.values) ? x.values : {};
  const values = defaultValues(def);
  for (const p of def.params) {
    const v = input[p.id];
    if (p.type === 'color') {
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) values[p.id] = v.toLowerCase();
    } else if (finite(v)) {
      if (p.type === 'float') values[p.id] = Math.min(p.max, Math.max(p.min, v));
      else if (p.options.some((o) => o.value === v)) values[p.id] = v;
    }
  }
  return { generatorId: def.id, seed: finite(x.seed) ? Math.abs(Math.floor(x.seed)) % 1000000 : 1, values };
}

export function sanitizeLoop(x: unknown): LoopSettings {
  const o = isObj(x) ? x : {};
  const d = finite(o.duration) ? Math.round(o.duration * 2) / 2 : 8;
  return { loop: o.loop !== false, duration: Math.min(MAX_DURATION, Math.max(MIN_DURATION, d)) };
}

export function sanitizePresets(x: unknown): UserPreset[] {
  if (!Array.isArray(x)) return [];
  const out: UserPreset[] = [];
  for (const p of x) {
    if (!isObj(p)) continue;
    const doc = sanitizeDoc(p.doc);
    if (!doc) continue;
    const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 60) : 'Untitled';
    out.push({ id: typeof p.id === 'string' ? p.id : crypto.randomUUID(), name, doc, loop: sanitizeLoop(p.loop) });
  }
  return out;
}

const FILE_KIND = 'generative-visual-studio/presets';

export function serializePresets(presets: UserPreset[]): string {
  return JSON.stringify({ kind: FILE_KIND, version: 1, presets }, null, 2);
}

/** Throws with a message fit to show the user. Imported presets always get fresh ids. */
export function parsePresetFile(text: string): UserPreset[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('That file isn’t valid JSON, so no presets were imported.'); }
  if (!isObj(data) || data.kind !== FILE_KIND) throw new Error('That file isn’t a preset export from this studio.');
  const presets = sanitizePresets(data.presets).map((p) => ({ ...p, id: crypto.randomUUID() }));
  if (!presets.length) throw new Error('No usable presets were found in that file.');
  return presets;
}
