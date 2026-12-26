import { GENERATORS, getGenerator } from '../engine/generators';
import { PALETTE_IDS } from '../engine/params';
import type { Group, ParamValues, VisualDoc } from '../engine/types';
import { randomPalette } from './palettes';
import { defaultValues } from './presets';

export type Scope = 'all' | 'colors' | 'movement' | 'shapes';

const GROUPS: Record<Scope, Group[]> = {
  all: ['color', 'movement', 'appearance', 'finish'],
  colors: ['color'],
  movement: ['movement'],
  shapes: ['appearance', 'finish'],
};

/** Lock ids are param ids plus these two. */
export const LOCK_GENERATOR = '$generator';
export const LOCK_SEED = '$seed';

export function randomize(doc: VisualDoc, scope: Scope, locks: ReadonlySet<string>, r: () => number = Math.random): VisualDoc {
  let generatorId = doc.generatorId;
  if (scope === 'all' && !locks.has(LOCK_GENERATOR)) {
    generatorId = GENERATORS[Math.floor(r() * GENERATORS.length)].id;
  }
  const def = getGenerator(generatorId);
  // Switching generators keeps the values both share, so locks carry across.
  const values: ParamValues = { ...defaultValues(def), ...pick(doc.values, def.params.map((p) => p.id)) };
  const groups = GROUPS[scope];
  const free = (id: string) => !locks.has(id);

  if (groups.includes('color')) {
    const palette = randomPalette(r);
    PALETTE_IDS.forEach((id, i) => { if (free(id)) values[id] = palette[i]; });
  }
  for (const p of def.params) {
    if (p.type === 'color' || !p.rand || !groups.includes(p.group) || !free(p.id)) continue;
    if (p.type === 'select') values[p.id] = p.rand[Math.floor(r() * p.rand.length)];
    else {
      // Averaging two draws favors the middle of the range over its extremes.
      const [lo, hi] = p.rand;
      const v = lo + (hi - lo) * (r() + r()) / 2;
      values[p.id] = Number((Math.round(v / p.step) * p.step).toFixed(4));
    }
  }
  balance(values, free, groups);

  const reseed = (scope === 'all' || scope === 'shapes') && !locks.has(LOCK_SEED);
  return { generatorId, seed: reseed ? Math.floor(r() * 100000) : doc.seed, values };
}

/** Keep the light sources from stacking into a white frame. Only touches what this pass may change. */
function balance(v: ParamValues, free: (id: string) => boolean, groups: Group[]) {
  const n = (id: string) => (typeof v[id] === 'number' ? (v[id] as number) : 0);
  const set = (id: string, x: number) => { v[id] = Number(x.toFixed(2)); };
  const light = n('glow') * 0.5 + n('streaks') * 0.4 + n('density') * 0.6 + n('core') * 0.3 + n('rays') * 0.3 + n('walls') * 0.3;
  const over = light - 1.2;
  if (over <= 0) return;
  if (groups.includes('appearance') && free('glow')) set('glow', Math.max(0.2, n('glow') - over));
  else if (groups.includes('color') && free('brightness')) set('brightness', Math.max(0.7, n('brightness') - over * 0.6));
}

function pick(v: ParamValues, ids: string[]): ParamValues {
  return Object.fromEntries(ids.filter((id) => id in v).map((id) => [id, v[id]]));
}
