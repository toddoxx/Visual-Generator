/** Dev-only contact sheets for judging a generator: lab.html, then `lab.sheet([...])` in the console. */
import { Engine } from './engine/Engine';
import { GENERATORS, getGenerator } from './engine/generators';
import type { ParamValues } from './engine/types';

const gl = document.createElement('canvas');
const engine = new Engine(gl);
const errors: string[] = [];
engine.onError = (m) => errors.push(m);
const out = document.getElementById('sheet') as HTMLCanvasElement;

interface Shot { g?: string; preset?: string; seed?: number; t?: number; v?: ParamValues; loop?: boolean; d?: number }
const lab = {
  engine, errors, GENERATORS,
  sheet(shots: Shot[], cols = 3, w = 640, h = 360) {
    engine.setSize(w, h);
    out.width = w * cols; out.height = h * Math.ceil(shots.length / cols);
    const x = out.getContext('2d')!;
    shots.forEach((s, i) => {
      const def = getGenerator(s.g ?? 'tunnel');
      const p = def.presets.find((q) => q.name === s.preset) ?? def.presets[0];
      engine.render({ generatorId: def.id, seed: s.seed ?? p.seed, values: { ...p.values, ...s.v } }, s.t ?? 0, { loop: s.loop ?? true, duration: s.d ?? 8 });
      x.drawImage(gl, (i % cols) * w, Math.floor(i / cols) * h);
    });
    return errors.length ? errors : 'ok';
  },
};
Object.assign(window, { lab });

/** Mean absolute difference (0-255) between two rendered frames. */
type Frame = Uint8Array;
const W = 320, H = 180;
function grab(doc: Parameters<Engine['render']>[0], t: number, d = 8, loop = true, audio = { bass: 0, mid: 0, treble: 0 }): Frame {
  engine.setSize(W, H);
  engine.render(doc, t, { loop, duration: d }, audio);
  const g = engine.renderer.getContext(), px = new Uint8Array(W * H * 4);
  g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px);
  return px;
}
const diff = (a: Frame, b: Frame) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / (W * H * 3);

Object.assign(lab, {
  /** Every control must change the picture. Returns the ones that don't. */
  checkControls() {
    const dead: string[] = [], weak: string[] = [];
    let n = 0;
    for (const g of GENERATORS) {
      const values = Object.fromEntries(g.params.map((p) => [p.id, p.default]));
      const doc = { generatorId: g.id, seed: 5, values: { ...values, grain: 0, flash: 0.3 } };
      for (const p of g.params) {
        const levels = p.group === 'audio' ? { bass: 0.8, mid: 0.8, treble: 0.8 } : undefined;
        const alts = p.type === 'color' ? ['#00ff00'] : p.type === 'select' ? p.options.map((o) => o.value) : [p.min, p.max];
        const best = Math.max(...alts.flatMap((v) => [0.4, 1.7, 4.3].map((t) =>
          diff(grab(doc, t, 8, true, levels), grab({ ...doc, values: { ...doc.values, [p.id]: v } }, t, 8, true, levels)))));
        n++;
        if (best < 0.02) dead.push(`${g.id}.${p.id}`);
        else if (best < 0.8) weak.push(`${g.id}.${p.id} ${best.toFixed(2)}`);
      }
    }
    return { checked: n, dead, weak, errors };
  },
  /** The step across the seam should look like any other step. */
  checkLoops() {
    return GENERATORS.flatMap((g) => g.presets.flatMap((p) => [3, 8].map((d) => {
      const doc = { generatorId: g.id, seed: p.seed, values: { ...p.values, grain: 0 } };
      const step = 1 / 60;
      const f = (t: number) => grab(doc, t, d);
      const seam = diff(f(d - step), f(0));
      const near = [f(d - 3 * step), f(d - 2 * step), f(d - step)], after = [f(0), f(step), f(2 * step)];
      const usual = Math.max(diff(near[0], near[1]), diff(near[1], near[2]), diff(after[0], after[1]), diff(after[1], after[2]));
      return { id: `${g.id}/${p.name}/${d}s`, seam: +seam.toFixed(2), usual: +usual.toFixed(2), exact: diff(f(d), f(0)) };
    }))).filter((r) => r.exact > 0 || r.seam > r.usual * 1.5 + 0.1);
  },
});

Object.assign(lab, {
  /** Export, then decode the file and compare its frames with direct renders. */
  async checkExport(format: 'mp4' | 'webm', res: 1080 | 1440 | 2160, aspect: '16:9' | '1:1' | '9:16', fps: 30 | 60, sound = false, supersample = 1) {
    const ex = await import('./export/exporter');
    const mb = await import('mediabunny');
    const { audio } = await import('./audio/AudioInput');
    const { builtinDoc } = await import('./state/presets');
    const [width, height] = ex.frameSize(res, aspect), bitrate = ex.targetBitrate(width, height, fps, 'high');
    const codec = await ex.pickCodec(format, width, height, bitrate);
    if (!codec) return { format, width, height, codec };
    const doc = builtinDoc(getGenerator('tunnel'), 'Hyperlight');
    const loop = { loop: true, duration: 1 };
    const t0 = performance.now();
    const blob = (await ex.exportVideo({ doc, loop, frames: ex.frameCount(loop.duration, 1, fps), sink: null, width, height, fps, format, codec, bitrate, supersample, audioStart: sound ? 0 : null, includeAudio: sound, signal: new AbortController().signal, onProgress() {} }))!;
    const seconds = (performance.now() - t0) / 1000;
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) });
    const v = (await input.getPrimaryVideoTrack())!, a = await input.getPrimaryAudioTrack();
    const stats = await v.computePacketStats();
    const sink = new mb.CanvasSink(v, { fit: 'fill', width: 320, height: Math.round((320 * height) / width) });
    const errs: number[] = [];
    for (const i of [0, Math.floor(fps / 2), fps - 1]) {
      const got = (await sink.getCanvas(i / fps + 0.002))!.canvas as HTMLCanvasElement;
      engine.setSize(width, height);
      engine.render(doc, i / fps, loop, sound ? audio.fileLevels(i / fps) : undefined, supersample);
      const c = new OffscreenCanvas(got.width, got.height), x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(gl, 0, 0, c.width, c.height);
      const want = x.getImageData(0, 0, c.width, c.height).data;
      x.drawImage(got, 0, 0);
      const have = x.getImageData(0, 0, c.width, c.height).data;
      errs.push(+(want.reduce((s, p, k) => s + Math.abs(p - have[k]), 0) / (c.width * c.height * 3)).toFixed(2));
    }
    return { format, codec, size: `${await v.getDisplayWidth()}x${await v.getDisplayHeight()}`, frames: stats.packetCount, fps: stats.averagePacketRate,
      duration: await input.computeDuration(), MB: +(blob.size / 1e6).toFixed(1), audio: a ? await a.getCodec() : null, renderSeconds: +seconds.toFixed(1), frameError: errs };
  },
  /** A synthetic beat, so reactive export can be tested without a file on disk. */
  async loadBeat() {
    const sr = 44100, n = sr * 4, b = new ArrayBuffer(44 + n * 2), d = new DataView(b);
    [...'RIFF'].forEach((c, i) => d.setUint8(i, c.charCodeAt(0))); d.setUint32(4, 36 + n * 2, true);
    [...'WAVEfmt '].forEach((c, i) => d.setUint8(8 + i, c.charCodeAt(0)));
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
    [...'data'].forEach((c, i) => d.setUint8(36 + i, c.charCodeAt(0))); d.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const t = (i / sr) % 0.5; d.setInt16(44 + i * 2, 26000 * Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t * 14), true); }
    const { audio } = await import('./audio/AudioInput');
    await audio.loadFile(new File([b], 'beat.wav', { type: 'audio/wav' }), false);
    return { source: audio.source, onBeat: audio.fileLevels(0.55), offBeat: audio.fileLevels(0.95) };
  },
});
