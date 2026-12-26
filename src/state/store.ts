import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LoopSettings, ParamValue, VisualDoc } from '../engine/types';
import { PALETTE_IDS } from '../engine/params';
import type { Palette } from './palettes';
import { defaultDoc, sanitizeDoc, sanitizeLoop, sanitizePresets, MAX_DURATION, MIN_DURATION, type UserPreset } from './presets';
import { LOCK_GENERATOR, randomize, type Scope } from './randomize';

export type Aspect = '16:9' | '1:1' | '9:16';
export type Quality = 'auto' | 'full' | 'half';
/** Simple shows a handful of choices. Advanced shows everything. Both edit the same visual. */
export type Mode = 'simple' | 'advanced';
export interface Toast { id: number; text: string; error?: boolean }

interface State {
  doc: VisualDoc;
  loop: LoopSettings;
  locks: string[];
  mode: Mode;
  aspect: Aspect;
  quality: Quality;
  userPresets: UserPreset[];
  userPalettes: Palette[];
  scope: Scope;

  playing: boolean;
  exporting: boolean;
  past: VisualDoc[];
  future: VisualDoc[];
  /** Id of the preset last loaded, until the visual is changed. */
  activePreset: string | null;
  toast: Toast | null;

  setParam(id: string, value: ParamValue): void;
  setPalette(p: Palette): void;
  setDoc(doc: VisualDoc, activePreset?: string | null, loop?: LoopSettings): void;
  setLoop(l: Partial<LoopSettings>): void;
  toggleLock(id: string): void;
  setLocks(ids: string[], locked: boolean): void;
  randomize(scope?: Scope): void;
  undo(): void;
  redo(): void;
  savePreset(name: string): void;
  updatePreset(id: string): void;
  renamePreset(id: string, name: string): void;
  duplicatePreset(id: string): void;
  deletePreset(id: string): void;
  addPresets(p: UserPreset[]): void;
  savePalette(): void;
  deletePalette(index: number): void;
  notify(text: string, error?: boolean): void;
  set(p: Partial<Pick<State, 'mode' | 'aspect' | 'quality' | 'playing' | 'exporting' | 'scope' | 'toast'>>): void;
}

/** Locks are only visible in Advanced, so they only apply there. */
const activeLocks = (s: Pick<State, 'mode' | 'locks'>) => (s.mode === 'advanced' ? s.locks : []);

const HISTORY = 100;
let lastEdit = { key: '', at: 0 };
let toastId = 0;

export const useStore = create<State>()(
  persist(
    (set, get) => {
      /** Dragging one control makes one undo step. */
      const commit = (doc: VisualDoc, key: string, extra: Partial<State> = {}) => {
        const now = performance.now();
        const merge = key !== '' && key === lastEdit.key && now - lastEdit.at < 700;
        lastEdit = { key, at: now };
        const { doc: prev, past } = get();
        set({ doc, past: merge ? past : [...past, prev].slice(-HISTORY), future: [], activePreset: null, ...extra });
      };
      return {
        doc: defaultDoc('tunnel'),
        loop: { loop: true, duration: 8 },
        locks: [LOCK_GENERATOR],
        mode: 'simple',
        aspect: '16:9',
        quality: 'auto',
        userPresets: [],
        userPalettes: [],
        scope: 'all',
        playing: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
        exporting: false,
        past: [],
        future: [],
        activePreset: null,
        toast: null,

        setParam: (id, value) => {
          const { doc } = get();
          if (doc.values[id] === value) return;
          commit({ ...doc, values: { ...doc.values, [id]: value } }, id);
        },
        setPalette: (p) => {
          const { doc } = get(), locks = activeLocks(get());
          const values = { ...doc.values };
          PALETTE_IDS.forEach((id, i) => { if (!locks.includes(id)) values[id] = p[i]; });
          commit({ ...doc, values }, '');
        },
        setDoc: (doc, activePreset = null, loop) => commit(doc, '', { activePreset, ...(loop && { loop }) }),
        setLoop: (l) => {
          const loop = { ...get().loop, ...l };
          loop.duration = Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(loop.duration * 2) / 2 || 8));
          set({ loop });
        },
        toggleLock: (id) => set(({ locks }) => ({ locks: locks.includes(id) ? locks.filter((x) => x !== id) : [...locks, id] })),
        setLocks: (ids, locked) => set(({ locks }) => {
          const rest = locks.filter((x) => !ids.includes(x));
          return { locks: locked ? [...rest, ...ids] : rest };
        }),
        randomize: (scope = get().scope) => commit(randomize(get().doc, scope, new Set(activeLocks(get()))), ''),
        undo: () => {
          const { past, future, doc } = get();
          if (!past.length) return;
          lastEdit = { key: '', at: 0 };
          set({ doc: past[past.length - 1], past: past.slice(0, -1), future: [doc, ...future], activePreset: null });
        },
        redo: () => {
          const { past, future, doc } = get();
          if (!future.length) return;
          lastEdit = { key: '', at: 0 };
          set({ doc: future[0], past: [...past, doc], future: future.slice(1), activePreset: null });
        },
        savePreset: (name) => {
          const { doc, loop, userPresets } = get();
          const p: UserPreset = { id: crypto.randomUUID(), name: name.trim().slice(0, 60) || 'Untitled', doc, loop };
          set({ userPresets: [p, ...userPresets], activePreset: p.id });
        },
        updatePreset: (id) => set(({ userPresets, doc, loop }) => ({
          userPresets: userPresets.map((p) => (p.id === id ? { ...p, doc, loop } : p)), activePreset: id,
        })),
        renamePreset: (id, name) => set(({ userPresets }) => ({
          userPresets: userPresets.map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 60) || p.name } : p)),
        })),
        duplicatePreset: (id) => set(({ userPresets }) => {
          const i = userPresets.findIndex((p) => p.id === id);
          if (i < 0) return {};
          const copy = { ...userPresets[i], id: crypto.randomUUID(), name: `${userPresets[i].name} copy`.slice(0, 60) };
          return { userPresets: userPresets.toSpliced(i + 1, 0, copy) };
        }),
        deletePreset: (id) => set(({ userPresets, activePreset }) => ({
          userPresets: userPresets.filter((p) => p.id !== id), activePreset: activePreset === id ? null : activePreset,
        })),
        addPresets: (p) => set(({ userPresets }) => ({ userPresets: [...p, ...userPresets] })),
        savePalette: () => set(({ userPalettes, doc }) => {
          const p = PALETTE_IDS.map((id) => doc.values[id]) as Palette;
          return userPalettes.some((x) => x.join() === p.join()) ? {} : { userPalettes: [...userPalettes, p] };
        }),
        deletePalette: (i) => set(({ userPalettes }) => ({ userPalettes: userPalettes.toSpliced(i, 1) })),
        notify: (text, error) => set({ toast: { id: ++toastId, text, error } }),
        set: (p) => set(p),
      };
    },
    {
      name: 'generative-visual-studio',
      version: 1,
      partialize: (s) => ({
        doc: s.doc, loop: s.loop, locks: s.locks, mode: s.mode, aspect: s.aspect, quality: s.quality,
        userPresets: s.userPresets, userPalettes: s.userPalettes, scope: s.scope,
      }),
      // Stored data may come from an older build, so nothing is trusted as-is.
      merge: (saved, current) => {
        const s = (typeof saved === 'object' && saved ? saved : {}) as Partial<State>;
        const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T) => (all.includes(v as T) ? (v as T) : d);
        const hex = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
        return {
          ...current,
          doc: sanitizeDoc(s.doc) ?? current.doc,
          loop: s.loop ? sanitizeLoop(s.loop) : current.loop,
          locks: Array.isArray(s.locks) ? s.locks.filter((x) => typeof x === 'string') : current.locks,
          mode: oneOf(s.mode, ['simple', 'advanced'], current.mode),
          aspect: oneOf(s.aspect, ['16:9', '1:1', '9:16'], current.aspect),
          quality: oneOf(s.quality, ['auto', 'full', 'half'], current.quality),
          scope: oneOf(s.scope, ['all', 'colors', 'movement', 'shapes'], current.scope),
          userPresets: sanitizePresets(s.userPresets),
          userPalettes: Array.isArray(s.userPalettes) ? s.userPalettes.filter((p) => Array.isArray(p) && p.length === 5 && p.every(hex)) : [],
        };
      },
    },
  ),
);
