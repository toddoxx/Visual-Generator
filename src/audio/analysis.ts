import type { AudioLevels } from '../engine/types';

/** Hz edges for bass, mid and treble. */
export const BANDS: [number, number][] = [[20, 150], [150, 2000], [2000, 10000]];
export const RATE = 60;
const N = 2048;

/** In-place radix-2 FFT. */
export function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(a * k), wi = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi;
        re[i] += xr; im[i] += xi;
      }
    }
  }
}

/** Band energies 60 times a second, normalized 0-1 and smoothed: fast attack, slow release. */
export async function analyze(samples: Float32Array, sampleRate: number, signal?: AbortSignal): Promise<Float32Array> {
  const frames = Math.max(1, Math.ceil((samples.length / sampleRate) * RATE));
  const out = new Float32Array(frames * 3);
  const re = new Float32Array(N), im = new Float32Array(N);
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const bins = BANDS.map(([lo, hi]) => [Math.max(1, Math.round((lo * N) / sampleRate)), Math.min(N / 2, Math.round((hi * N) / sampleRate))]);
  for (let f = 0; f < frames; f++) {
    if (f % 400 === 399) {
      await new Promise((r) => setTimeout(r));
      signal?.throwIfAborted();
    }
    const start = Math.round((f / RATE) * sampleRate) - N / 2;
    for (let i = 0; i < N; i++) re[i] = (samples[start + i] ?? 0) * win[i];
    im.fill(0);
    fft(re, im);
    bins.forEach(([a, b], k) => {
      let s = 0;
      for (let i = a; i <= b; i++) s += re[i] * re[i] + im[i] * im[i];
      out[f * 3 + k] = Math.sqrt(s / (b - a + 1));
    });
  }
  for (let k = 0; k < 3; k++) {
    const sorted = Float32Array.from({ length: frames }, (_, f) => out[f * 3 + k]).sort();
    const ref = sorted[Math.floor((frames - 1) * 0.97)];
    let env = 0;
    for (let f = 0; f < frames; f++) {
      // Below this the band is effectively silent, and scaling it up would only amplify noise.
      const v = ref > 0.01 ? Math.min(1, out[f * 3 + k] / ref) ** 1.5 : 0;
      env += (v - env) * (v > env ? 0.6 : 0.12);
      out[f * 3 + k] = env;
    }
  }
  return out;
}

export function levelsAt(track: Float32Array, time: number): AudioLevels {
  const frames = track.length / 3;
  const x = Math.min(Math.max(time * RATE, 0), frames - 1);
  const a = Math.floor(x), b = Math.min(a + 1, frames - 1), f = x - a;
  const at = (k: number) => track[a * 3 + k] * (1 - f) + track[b * 3 + k] * f;
  return { bass: at(0), mid: at(1), treble: at(2) };
}
