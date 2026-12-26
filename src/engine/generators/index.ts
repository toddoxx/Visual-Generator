import type { GeneratorDef } from '../types';
import { fractal } from './fractal';
import { geometric } from './geometric';
import { liquid } from './liquid';
import { shards } from './shards';
import { tunnel } from './tunnel';

/** Register a generator here. Everything else in the app reads from this list. */
export const GENERATORS: GeneratorDef[] = [tunnel, liquid, shards, fractal, geometric];

export function getGenerator(id: string): GeneratorDef {
  const g = GENERATORS.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown generator "${id}"`);
  return g;
}
