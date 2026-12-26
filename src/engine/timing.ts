import type { LoopSettings } from './types';

const TAU = Math.PI * 2;
const FREE_PERIOD = 1024;

export interface TimingInput extends LoopSettings {
  t: number;
  speed: number;
  /** 1 = one turn every 10 s. */
  rotation: number;
  colorCycle: number;
  flashRate: number;
  randomness: number;
  intensity: number;
  seed: number;
}

export interface Timing {
  /** Distance moved along the periodic noise axis. */
  travel: number;
  /** Integer lattice period of that axis. In loop mode the travel per loop equals it. */
  period: number;
  /** Debris travel, in whole trips through the tunnel. */
  debris: number;
  /** Radians. */
  spin: number;
  colorPhase: number;
  /** Orbit angle for generators that morph around a circle. */
  angle: number;
  /** -1 (dark) to 1 (white-out). */
  flash: number;
  sway: [number, number];
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function hash01(seed: number, i: number): number {
  let h = (Math.imul(seed | 0, 374761393) + Math.imul(i | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Motion at `rate` cycles/second that closes over the loop: whole cycles when the loop is long
 * enough for at least one, otherwise a rocking motion with the same peak speed.
 */
export function closedCycles(rate: number, s: LoopSettings, t: number): number {
  if (!s.loop) return rate * t;
  const phase = mod(t, s.duration) / s.duration;
  const total = rate * s.duration;
  const whole = Math.round(total);
  return whole !== 0 ? phase * whole : (total / TAU) * Math.sin(TAU * phase);
}

/** Same, but never idles: any non-zero rate completes at least one cycle per loop. */
function drivenCycles(rate: number, s: LoopSettings, t: number): number {
  if (!s.loop || rate === 0) return rate * t;
  const whole = Math.sign(rate) * Math.max(1, Math.round(Math.abs(rate) * s.duration));
  return (mod(t, s.duration) / s.duration) * whole;
}

function flashAt(i: TimingInput): number {
  if (i.flashRate <= 0) return 0;
  const beats = Math.max(1, Math.round(i.flashRate * i.duration));
  const x = i.loop ? (mod(i.t, i.duration) / i.duration) * beats : i.t * i.flashRate;
  const n = Math.floor(x);
  const id = i.loop ? n % beats : n;
  // Randomness delays each hit within its slot. The envelope is zero at both ends of the slot.
  const delay = i.randomness * 0.45 * hash01(i.seed + 11, id);
  const f = (x - n - delay) / (1 - delay);
  if (f <= 0) return 0;
  const attack = Math.min(1, f / 0.12);
  const env = attack * attack * (3 - 2 * attack) * Math.exp(-3 * f) * (1 - f ** 4) * 1.4;
  const r = hash01(i.seed + 7, id);
  return env * (r < 0.25 ? -0.8 : 0.55 + 0.45 * r);
}

export function computeTiming(i: TimingInput): Timing {
  const dir = Math.sign(i.speed) || 1;
  const units = i.loop && i.speed !== 0 ? Math.max(1, Math.round(Math.abs(i.speed) * i.duration)) : 0;
  const phase = i.loop ? mod(i.t, i.duration) / i.duration : 0;
  const travel = i.loop ? dir * phase * units : mod(i.t * i.speed, FREE_PERIOD);

  // Camera sway: a slow figure-eight plus seeded harmonics for irregularity.
  const base = drivenCycles(0.125, i, i.t);
  const ph = (k: number) => TAU * hash01(i.seed + 3, k);
  const sx = Math.sin(TAU * base) + i.randomness * (0.6 * Math.sin(TAU * base * 3 + ph(1)) + 0.4 * Math.sin(TAU * base * 7 + ph(2)));
  const sy = 0.6 * Math.sin(TAU * base * 2) + i.randomness * (0.5 * Math.sin(TAU * base * 4 + ph(3)) + 0.4 * Math.sin(TAU * base * 9 + ph(4)));
  const amp = 0.09 * i.intensity;

  return {
    travel,
    period: i.loop && units ? units : FREE_PERIOD,
    debris: i.loop ? dir * phase * (units ? Math.max(1, Math.round(units * 0.22)) : 0) : mod(i.t * i.speed * 0.22, FREE_PERIOD),
    spin: TAU * closedCycles(i.rotation * 0.1, i, i.t),
    colorPhase: closedCycles(i.colorCycle * 0.1, i, i.t),
    angle: TAU * mod(drivenCycles(i.speed * 0.12, i, i.t), 1),
    flash: flashAt(i),
    sway: [sx * amp, sy * amp],
  };
}

