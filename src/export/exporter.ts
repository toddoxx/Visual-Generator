import {
  AudioBufferSource, BufferTarget, CanvasSource, canEncodeVideo, getFirstEncodableAudioCodec, Mp4OutputFormat, Output,
  StreamTarget, WebMOutputFormat, type VideoCodec,
} from 'mediabunny';
import { audio } from '../audio/AudioInput';
import { Engine } from '../engine/Engine';
import type { LoopSettings, VisualDoc } from '../engine/types';
import type { Aspect } from '../state/store';
import type { Sink } from './files';

export type Format = 'mp4' | 'webm';
export type Resolution = 1080 | 1440 | 2160;
export type BitrateLevel = 'standard' | 'high' | 'max';

export function frameSize(res: Resolution, aspect: Aspect): [number, number] {
  const long = Math.round((res * 16) / 9);
  return aspect === '16:9' ? [long, res] : aspect === '9:16' ? [res, long] : [res, res];
}

const BITS_PER_PIXEL: Record<BitrateLevel, number> = { standard: 0.1, high: 0.2, max: 0.32 };
export function targetBitrate(w: number, h: number, fps: number, level: BitrateLevel): number {
  return Math.round(Math.min(w * h * fps * BITS_PER_PIXEL[level], 160e6));
}

const CODECS: Record<Format, VideoCodec[]> = { mp4: ['avc', 'hevc', 'av1', 'vp9'], webm: ['vp9', 'av1', 'vp8'] };
export const CODEC_NAMES: Partial<Record<VideoCodec, string>> = { avc: 'H.264', hevc: 'H.265', av1: 'AV1', vp9: 'VP9', vp8: 'VP8' };

/** First codec this browser and machine can encode at the given size, or null. */
export async function pickCodec(format: Format, width: number, height: number, bitrate: number): Promise<VideoCodec | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const c of CODECS[format]) if (await canEncodeVideo(c, { width, height, bitrate })) return c;
  return null;
}

export interface VideoJob {
  doc: VisualDoc;
  loop: LoopSettings;
  /** Length of the video. The loop repeats, or runs on, until then. */
  frames: number;
  width: number;
  height: number;
  fps: 30 | 60;
  format: Format;
  codec: VideoCodec;
  bitrate: number;
  supersample: number;
  /** Drive the visual from the loaded file, from this many seconds in. */
  audioStart: number | null;
  includeAudio: boolean;
  signal: AbortSignal;
  onProgress(done: number, total: number): void;
  /** Write straight to disk instead of memory. */
  sink: Sink | null;
}

export function frameCount(duration: number, repeats: number, fps: number) {
  return Math.round(duration * fps) * repeats;
}
/** Rounded down, so the last frame never reaches past the end of the song. */
export function songFrames(seconds: number, fps: number) {
  return Math.max(1, Math.floor(seconds * fps));
}
/** Seconds of sound handed over at a time. */
const SOUND_STEP = 10;

/** Renders every frame at full size and encodes it. Speed never affects the result. */
export async function exportVideo(job: VideoJob): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  const engine = new Engine(canvas);
  let shaderError = '';
  engine.onError = (m) => { shaderError = m; };
  let lost = false;
  canvas.addEventListener('webglcontextlost', () => { lost = true; });

  const buffer = job.sink ? null : new BufferTarget();
  const target = buffer ?? new StreamTarget(job.sink!.stream, { chunked: true });
  const format = job.format === 'mp4' ? new Mp4OutputFormat({ fastStart: buffer ? 'in-memory' : false }) : new WebMOutputFormat();
  const output = new Output({ format, target });
  try {
    engine.setSize(job.width, job.height);
    const video = new CanvasSource(canvas, { codec: job.codec, bitrate: job.bitrate, keyFrameInterval: 1, latencyMode: 'quality' });
    output.addVideoTrack(video, { frameRate: job.fps });

    const total = job.frames;
    let sound: AudioBufferSource | null = null;
    if (job.includeAudio && audio.buffer) {
      const codec = await getFirstEncodableAudioCodec(job.format === 'mp4' ? ['aac', 'opus'] : ['opus']);
      if (!codec) throw new Error('This computer can’t encode audio for this format. Turn off “Include soundtrack” and try again.');
      sound = new AudioBufferSource({ codec, bitrate: 192000 });
      output.addAudioTrack(sound);
    }
    await output.start();

    for (let i = 0; i < total; i++) {
      job.signal.throwIfAborted();
      if (lost) throw new Error('The graphics driver reset during the render. Try a lower resolution or turn off extra smoothing.');
      // Sound goes in alongside the picture, so a long song is never copied whole.
      if (sound && audio.buffer && i % (SOUND_STEP * job.fps) === 0) {
        const from = i / job.fps, to = Math.min(from + SOUND_STEP, total / job.fps);
        await sound.add(slice(audio.buffer, (job.audioStart ?? 0) + from, to - from));
      }
      const levels = job.audioStart === null ? undefined : audio.fileLevels(job.audioStart + i / job.fps);
      engine.render(job.doc, i / job.fps, job.loop, levels, job.supersample);
      if (shaderError) throw new Error(shaderError);
      // Resolves once the encoder has room, which keeps memory flat on long renders.
      await video.add(i / job.fps, 1 / job.fps);
      job.onProgress(i + 1, total);
      if (i % 4 === 3) await breathe();
    }
    await output.finalize();
    return buffer ? new Blob([buffer.buffer!], { type: job.format === 'mp4' ? 'video/mp4' : 'video/webm' }) : null;
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw e;
  } finally {
    engine.dispose();
  }
}

/** Yield to the event loop without the clamp background tabs put on timers. */
function breathe() {
  return new Promise<void>((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => { c.port1.close(); r(); };
    c.port2.postMessage(0);
  });
}

/** Copy a section, repeating the source if it runs out. */
function slice(src: AudioBuffer, start: number, seconds: number): AudioBuffer {
  const length = Math.round(seconds * src.sampleRate), from = Math.round(start * src.sampleRate);
  const out = new AudioBuffer({ length, numberOfChannels: Math.min(2, src.numberOfChannels), sampleRate: src.sampleRate });
  for (let c = 0; c < out.numberOfChannels; c++) {
    const a = src.getChannelData(c), b = out.getChannelData(c);
    for (let i = 0; i < length; i++) b[i] = a[(from + i) % a.length];
  }
  return out;
}

export async function exportStill(doc: VisualDoc, t: number, loop: LoopSettings, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const engine = new Engine(canvas);
  try {
    let error = '';
    engine.onError = (m) => { error = m; };
    engine.setSize(width, height);
    engine.render(doc, t, loop, audio.source.kind === 'none' ? undefined : audio.levels(), 2);
    if (error) throw new Error(error);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('The image couldn’t be encoded. Try a lower resolution.');
    return blob;
  } finally {
    engine.dispose();
  }
}
