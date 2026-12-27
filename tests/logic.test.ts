import { describe, expect, it } from 'vitest';
import { analyze, fft, levelsAt } from '../src/audio/analysis';
import { rng } from '../src/engine/Engine';
import { GENERATORS, getGenerator } from '../src/engine/generators';
import { computeTiming, type TimingInput } from '../src/engine/timing';
import { frameCount, frameSize, songFrames } from '../src/export/exporter';
import { defaultDoc, defaultValues, parsePresetFile, sanitizeDoc, sanitizeLoop, serializePresets } from '../src/state/presets';
import { LOCK_GENERATOR, LOCK_SEED, randomize } from '../src/state/randomize';

const base: TimingInput = { t: 0, loop: true, duration: 8, speed: 0.8, rotation: 0.3, colorCycle: 0.3, flashRate: 0.75, randomness: 0.5, intensity: 1, seed: 5 };

describe('timing', () => {
  it('closes every motion over the loop', () => {
    for (const speed of [0.05, 0.8, -1.3, 3]) for (const duration of [1, 3.5, 8, 30]) for (const rotation of [0.1, 2.5, -1]) {
      const i = { ...base, speed, duration, rotation, colorCycle: rotation };
      const a = computeTiming({ ...i, t: 0 }), b = computeTiming({ ...i, t: duration - 1e-7 });
      const whole = (x: number) => Math.abs(x - Math.round(x));
      expect(whole((b.travel - a.travel) / a.period)).toBeLessThan(1e-4);
      expect(whole(b.debris - a.debris)).toBeLessThan(1e-4);
      expect(whole((b.spin - a.spin) / (2 * Math.PI))).toBeLessThan(1e-4);
      expect(whole(b.colorPhase - a.colorPhase)).toBeLessThan(1e-4);
      expect(Math.abs(b.flash - a.flash)).toBeLessThan(1e-3);
      expect(Math.abs(b.sway[0] - a.sway[0]) + Math.abs(b.sway[1] - a.sway[1])).toBeLessThan(1e-4);
      expect(computeTiming({ ...i, t: duration })).toEqual(a);
    }
  });
  it('stands still at zero speed', () => {
    const a = computeTiming({ ...base, speed: 0, t: 1 }), b = computeTiming({ ...base, speed: 0, t: 5 });
    expect(a.travel).toBe(b.travel);
    expect(a.debris).toBe(b.debris);
  });
  it('never flashes more often than the rate', () => {
    let hits = 0, prev = 0;
    for (let f = 0; f < 60 * 8; f++) {
      const v = Math.abs(computeTiming({ ...base, flashRate: 3, t: f / 60 }).flash);
      if (v > 0.3 && prev <= 0.3) hits++;
      prev = v;
    }
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThanOrEqual(24);
  });
});

describe('generators', () => {
  it('have unique ids, valid defaults and in-range presets', () => {
    expect(new Set(GENERATORS.map((g) => g.id)).size).toBe(GENERATORS.length);
    for (const g of GENERATORS) {
      expect(new Set(g.params.map((p) => p.id)).size).toBe(g.params.length);
      for (const p of g.presets) {
        for (const k of Object.keys(p.values)) expect(g.params.some((q) => q.id === k), `${g.id}/${p.name}/${k}`).toBe(true);
        const doc = { generatorId: g.id, seed: p.seed, values: { ...defaultValues(g), ...p.values } };
        expect(sanitizeDoc(doc)).toEqual(doc);
      }
    }
  });
});

describe('randomize', () => {
  const doc = defaultDoc('tunnel');
  it('respects locks, scope and ranges', () => {
    const r = rng(1);
    for (let n = 0; n < 300; n++) {
      const out = randomize(doc, 'all', new Set([LOCK_GENERATOR, LOCK_SEED, 'c1', 'speed', 'glow']), r);
      expect(out.generatorId).toBe('tunnel');
      expect(out.seed).toBe(doc.seed);
      for (const k of ['c1', 'speed', 'glow']) expect(out.values[k]).toBe(doc.values[k]);
      expect(sanitizeDoc(out)).toEqual(out);
      expect(out.values.flash as number).toBeLessThanOrEqual(0.3);
      const colors = randomize(doc, 'colors', new Set(), r);
      const color = new Set(getGenerator('tunnel').params.filter((p) => p.group === 'color').map((p) => p.id));
      for (const k of Object.keys(doc.values)) if (!color.has(k)) expect(colors.values[k]).toBe(doc.values[k]);
    }
  });
  it('switches generator only when unlocked, keeping shared locked values', () => {
    const r = rng(2);
    const ids = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const out = randomize({ ...doc, values: { ...doc.values, speed: 2.22 } }, 'all', new Set(['speed']), r);
      ids.add(out.generatorId);
      expect(out.values.speed).toBe(2.22);
      expect(sanitizeDoc(out)).toEqual(out);
    }
    expect(ids.size).toBe(GENERATORS.length);
  });
});

describe('presets', () => {
  it('round-trips through a file with new ids', () => {
    const p = { id: 'a', name: 'Test', doc: defaultDoc('liquid'), loop: { loop: false, duration: 12 } };
    const [q] = parsePresetFile(serializePresets([p]));
    expect(q).toMatchObject({ name: 'Test', doc: p.doc, loop: p.loop });
    expect(q.id).not.toBe('a');
  });
  it('rejects junk and repairs bad values', () => {
    expect(() => parsePresetFile('nope')).toThrow(/JSON/);
    expect(() => parsePresetFile('{"presets":[]}')).toThrow(/isn’t a preset/);
    expect(sanitizeDoc({ generatorId: 'gone' })).toBeNull();
    const d = sanitizeDoc({ generatorId: 'tunnel', seed: NaN, values: { speed: 99, c1: 'red', symmetry: 4, evil: 1 } })!;
    expect(d.values.speed).toBe(3);
    expect(d.values.c1).toBe('#1626ff');
    expect(d.values.symmetry).toBe(2);
    expect(d.values).not.toHaveProperty('evil');
    expect(sanitizeLoop({ duration: 9999 }).duration).toBe(120);
  });
});

describe('audio analysis', () => {
  it('fft finds a pure tone', () => {
    const re = Float32Array.from({ length: 64 }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / 64)), im = new Float32Array(64);
    fft(re, im);
    const mag = Array.from(re.slice(0, 32), (x, i) => Math.hypot(x, im[i]));
    expect(mag.indexOf(Math.max(...mag))).toBe(5);
  });
  it('separates bass from treble and ignores silence', async () => {
    const sr = 44100;
    const s = Float32Array.from({ length: sr * 2 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * (i < sr ? 60 : 5000) * i) / sr));
    const track = await analyze(s, sr);
    const a = levelsAt(track, 0.6), b = levelsAt(track, 1.7);
    expect(a.bass).toBeGreaterThan(0.8); expect(a.treble).toBeLessThan(0.1);
    expect(b.treble).toBeGreaterThan(0.8); expect(b.bass).toBeLessThan(0.1);
    expect(levelsAt(await analyze(new Float32Array(sr), sr), 0.5)).toEqual({ bass: 0, mid: 0, treble: 0 });
  });
});

describe('export sizes', () => {
  it('covers every resolution and aspect with even dimensions', () => {
    expect(frameSize(1080, '16:9')).toEqual([1920, 1080]);
    expect(frameSize(1440, '16:9')).toEqual([2560, 1440]);
    expect(frameSize(2160, '16:9')).toEqual([3840, 2160]);
    expect(frameSize(2160, '9:16')).toEqual([2160, 3840]);
    expect(frameSize(1440, '1:1')).toEqual([1440, 1440]);
    expect(frameCount(2.5, 3, 60)).toBe(450);
    // A song video covers the song and never runs past its end.
    for (const s of [0.004, 12.345, 240.0261]) for (const fps of [30, 60]) {
      const n = songFrames(s, fps);
      expect(n).toBeGreaterThanOrEqual(1);
      if (n > 1) { expect(n / fps).toBeLessThanOrEqual(s); expect(s - n / fps).toBeLessThan(1 / fps); }
    }
  });
});

describe('simple mode', () => {
  it('offers only settings every generator has, inside their limits', async () => {
    const { SIMPLE_SLIDERS } = await import('../src/ui/Simple');
    for (const g of GENERATORS) for (const c of SIMPLE_SLIDERS) {
      const p = g.params.find((q) => q.id === c.id);
      expect(p?.type).toBe('float');
      if (p?.type === 'float') { expect(c.min).toBeGreaterThanOrEqual(p.min); expect(c.max).toBeLessThanOrEqual(p.max); }
    }
  });
  it('ignores locks it cannot show, and keeps them for advanced', async () => {
    const { useStore } = await import('../src/state/store');
    const s = useStore.getState();
    expect(s.mode).toBe('simple');
    s.setLocks(['c1'], true);
    s.setPalette(['#111111', '#222222', '#333333', '#444444', '#555555']);
    expect(useStore.getState().doc.values.c1).toBe('#222222');
    s.set({ mode: 'advanced' });
    s.setPalette(['#aaaaaa', '#bbbbbb', '#cccccc', '#dddddd', '#eeeeee']);
    expect(useStore.getState().doc.values.c1).toBe('#222222');
    expect(useStore.getState().doc.values.c2).toBe('#cccccc');
  });
});
