import type { ParamDef, ParamValue } from './types';

const f = (
  group: ParamDef['group'], id: string, label: string,
  [min, max, step]: [number, number, number], def: number,
  rand?: [number, number], extra: Partial<ParamDef> = {},
): ParamDef => ({ type: 'float', group, id, label, min, max, step, default: def, rand, ...extra } as ParamDef);

const c = (id: string, label: string, def: string): ParamDef => ({ type: 'color', group: 'color', id, label, default: def });

const adv = { advanced: true };

/** Palette slots, in order. The randomizer and palette picker fill these together. */
export const PALETTE_IDS = ['c0', 'c1', 'c2', 'c3', 'c4'] as const;

/** Parameters every generator has. The shader library and post pipeline rely on them. */
export const COMMON: ParamDef[] = [
  c('c0', 'Base', '#03031f'),
  c('c1', 'Primary', '#1626ff'),
  c('c2', 'Secondary', '#b43cff'),
  c('c3', 'Accent', '#ff5a14'),
  c('c4', 'Highlight', '#f4f0ff'),
  f('color', 'saturation', 'Saturation', [0, 2, 0.01], 1.1, [0.9, 1.4]),
  f('color', 'brightness', 'Brightness', [0, 2.5, 0.01], 1, [0.8, 1.25]),
  f('color', 'contrast', 'Contrast', [0.5, 2, 0.01], 1.1, [0.95, 1.35]),
  f('color', 'gradientAngle', 'Gradient direction', [0, 360, 1], 20, [0, 360], { ...adv, unit: '°' }),
  f('color', 'gradientAmount', 'Gradient amount', [0, 1, 0.01], 0.3, [0.05, 0.6], adv),
  f('color', 'colorBlend', 'Color blending', [0, 1, 0.01], 0.8, [0.45, 1], { ...adv, hint: 'Low gives hard color bands, high gives smooth mixes' }),
  f('color', 'colorCycle', 'Color cycling', [-3, 3, 0.01], 0.3, [-0.8, 0.8], adv),
  f('color', 'hue', 'Hue shift', [-180, 180, 1], 0, undefined, { ...adv, unit: '°' }),

  f('movement', 'speed', 'Speed', [-3, 3, 0.01], 0.8, [0.35, 1.5], { hint: 'Negative values run the motion backwards' }),
  f('movement', 'intensity', 'Movement intensity', [0, 2, 0.01], 0.5, [0.1, 1]),
  f('movement', 'rotation', 'Rotation', [-3, 3, 0.01], 0, [-0.5, 0.5]),
  f('movement', 'distortion', 'Distortion', [0, 2, 0.01], 0.5, [0.1, 1.1]),
  f('movement', 'flow', 'Flow', [0, 2, 0.01], 0.6, [0.2, 1.3]),
  f('movement', 'flash', 'Flash strength', [0, 1, 0.01], 0.22, [0, 0.3], { hint: 'High values strobe. This can affect people with photosensitive epilepsy.' }),
  f('movement', 'flashRate', 'Flashes per second', [0, 3, 0.05], 0.75, [0.25, 1], adv),
  f('movement', 'randomness', 'Randomness', [0, 1, 0.01], 0.3, [0.1, 0.7], adv),

  f('appearance', 'size', 'Shape size', [0.25, 3, 0.01], 1, [0.65, 1.6]),
  f('appearance', 'density', 'Density', [0, 1, 0.01], 0.5, [0.3, 0.75]),
  f('appearance', 'complexity', 'Complexity', [1, 6, 0.1], 4, [2.5, 5.5]),
  f('appearance', 'texture', 'Texture', [0, 1, 0.01], 0.4, [0.1, 0.8]),
  f('appearance', 'glow', 'Glow', [0, 2, 0.01], 0.7, [0.35, 1.1]),
  f('appearance', 'depth', 'Layer depth', [0, 1, 0.01], 0.5, [0.25, 0.85]),
  { type: 'select', group: 'appearance', id: 'symmetry', label: 'Symmetry', default: 2, rand: [0, 1, 2, 2, 2, 6, 8],
    options: [
      { value: 0, label: 'None' }, { value: 1, label: 'Left / right' }, { value: 2, label: 'Four-way' },
      { value: 3, label: '3-fold' }, { value: 5, label: '5-fold' }, { value: 6, label: '6-fold' },
      { value: 8, label: '8-fold' }, { value: 12, label: '12-fold' },
    ] },
  f('appearance', 'blur', 'Blur', [0, 1, 0.01], 0, [0, 0.06], adv),
  f('appearance', 'transparency', 'Transparency', [0, 1, 0.01], 0, [0, 0.1], { ...adv, hint: 'Fades the visual into the background color' }),

  f('finish', 'streaks', 'Light streaks', [0, 1, 0.01], 0.4, [0.1, 0.75], { hint: 'Smears light outward from the center' }),
  f('finish', 'fringe', 'Color fringing', [0, 1, 0.01], 0.3, [0.05, 0.6]),
  f('finish', 'grain', 'Grain', [0, 1, 0.01], 0.12, [0, 0.25]),
  f('finish', 'vignette', 'Vignette', [0, 1, 0.01], 0.25, [0, 0.5]),

  f('audio', 'audioBass', 'Bass sensitivity', [0, 2, 0.01], 1, undefined, { hint: 'Pushes the zoom and brightness' }),
  f('audio', 'audioMid', 'Mid sensitivity', [0, 2, 0.01], 1, undefined, { hint: 'Pushes distortion' }),
  f('audio', 'audioTreble', 'Treble sensitivity', [0, 2, 0.01], 1, undefined, { hint: 'Pushes streaks and sparkle' }),
];

export const DIRECTION = f('movement', 'direction', 'Direction', [0, 360, 1], 30, [0, 360], { unit: '°' });

/** Controls for the instanced debris layer. */
export const DEBRIS: ParamDef[] = [
  f('appearance', 'debris', 'Debris amount', [0, 1, 0.01], 0.3, [0.05, 0.7]),
  f('appearance', 'debrisSize', 'Debris size', [0.2, 3, 0.01], 1, [0.6, 1.6], adv),
  f('appearance', 'shards', 'Glass shards', [0, 1, 0.01], 0.6, [0, 1], adv),
  f('appearance', 'squares', 'Glowing squares', [0, 1, 0.01], 0.5, [0, 1], adv),
  f('appearance', 'rings', 'Rings', [0, 1, 0.01], 0.4, [0, 0.8], adv),
];

/** Build a generator's parameter list: shared params with its own defaults, then its extras. */
export function buildParams(defaults: Record<string, ParamValue>, extras: ParamDef[] = []): ParamDef[] {
  return [...COMMON, ...extras].map((p) =>
    p.id in defaults ? ({ ...p, default: defaults[p.id] } as ParamDef) : p,
  );
}

export { f as floatParam };
