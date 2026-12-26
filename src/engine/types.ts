export type Group = 'color' | 'movement' | 'appearance' | 'finish' | 'audio';

interface Base {
  id: string;
  label: string;
  group: Group;
  /** Hidden behind the "Advanced" disclosure. */
  advanced?: boolean;
  hint?: string;
}
export interface FloatDef extends Base {
  type: 'float';
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
  /** Range the randomizer draws from. Omit to leave the value alone. */
  rand?: [number, number];
}
export interface ColorDef extends Base {
  type: 'color';
  default: string;
}
export interface SelectDef extends Base {
  type: 'select';
  default: number;
  options: { value: number; label: string }[];
  /** Values the randomizer may pick. Repeat a value to weight it. */
  rand?: number[];
}
export type ParamDef = FloatDef | ColorDef | SelectDef;
export type ParamValue = number | string;
export type ParamValues = Record<string, ParamValue>;

export interface BuiltinPreset {
  name: string;
  seed: number;
  values: ParamValues;
}

export interface GeneratorDef {
  id: string;
  name: string;
  /** Technique heading in the library. */
  category: string;
  description: string;
  params: ParamDef[];
  /** GLSL body defining `vec3 image(vec2 p)`; every param is available as `u_<id>`. */
  fragment: string;
  /** Adds the instanced debris layer. Requires the debris params. */
  debris?: boolean;
  presets: BuiltinPreset[];
}

/** Everything needed to draw a visual. This is what presets store. */
export interface VisualDoc {
  generatorId: string;
  seed: number;
  values: ParamValues;
}

export interface LoopSettings {
  loop: boolean;
  /** Loop length in seconds. */
  duration: number;
}

export interface AudioLevels {
  bass: number;
  mid: number;
  treble: number;
}
export const SILENCE: AudioLevels = { bass: 0, mid: 0, treble: 0 };
