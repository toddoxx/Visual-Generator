import { DESKTOP } from '../desktop';
import { SILENCE, type AudioLevels } from '../engine/types';
import { analyze, BANDS, levelsAt } from './analysis';

export type AudioSource =
  | { kind: 'none' }
  | { kind: 'loading'; name: string }
  | { kind: 'file'; name: string; duration: number }
  | { kind: 'live'; name: string };

/**
 * One audio source at a time. Files are analyzed up front so preview and export read the same
 * levels; live inputs are analyzed as they arrive.
 */
class AudioInput {
  source: AudioSource = { kind: 'none' };
  buffer: AudioBuffer | null = null;
  volume = 0.8;
  private track: Float32Array | null = null;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private node: AudioBufferSourceNode | null = null;
  private offset = 0;
  private startedAt = 0;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private bytes = new Float32Array(0);
  private peaks = [0, 0, 0];
  private env = [0, 0, 0];
  private job = 0;
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSource = () => this.source;
  private update(s: AudioSource) { this.source = s; this.listeners.forEach((f) => f()); }

  private context() {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
    return this.ctx;
  }

  async loadFile(file: File, playing: boolean) {
    this.clear();
    const job = this.job;
    this.update({ kind: 'loading', name: file.name });
    try {
      const buffer = await this.context().decodeAudioData(await file.arrayBuffer());
      const mono = new Float32Array(buffer.length);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const d = buffer.getChannelData(c);
        for (let i = 0; i < d.length; i++) mono[i] += d[i] / buffer.numberOfChannels;
      }
      const track = await analyze(mono, buffer.sampleRate);
      if (job !== this.job) return;
      this.buffer = buffer;
      this.track = track;
      this.update({ kind: 'file', name: file.name, duration: buffer.duration });
      if (playing) this.setPlaying(true);
    } catch (e) {
      if (job !== this.job) return;
      this.clear();
      throw new Error(`${file.name} couldn’t be decoded. Try an MP3, WAV, M4A or OGG file.`, { cause: e });
    }
  }

  async startLive(kind: 'mic' | 'share') {
    const media = navigator.mediaDevices;
    if (!media) throw new Error('Audio can’t be captured here.');
    const stream = kind === 'mic'
      ? await media.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      : await media.getDisplayMedia({ video: true, audio: true });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(DESKTOP ? 'Windows didn’t provide any sound to listen to.' : 'That share has no audio. Pick a tab and turn on “Share tab audio”.');
    }
    this.clear();
    this.stream = stream;
    stream.getAudioTracks()[0].addEventListener('ended', () => { if (this.stream === stream) this.clear(); });
    const ctx = this.context();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    this.bytes = new Float32Array(this.analyser.frequencyBinCount);
    ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(this.analyser);
    this.update({ kind: 'live', name: kind === 'mic' ? 'Microphone' : DESKTOP ? 'PC audio' : 'Shared audio' });
  }

  clear() {
    this.job++;
    this.stopNode();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.analyser?.disconnect();
    this.stream = this.analyser = this.buffer = this.track = null;
    this.offset = 0;
    this.peaks = [0, 0, 0];
    this.env = [0, 0, 0];
    this.update({ kind: 'none' });
  }

  private stopNode() {
    this.node?.stop();
    this.node?.disconnect();
    this.node = null;
  }

  setPlaying(on: boolean) {
    if (!this.buffer) return;
    if (!on) { this.offset = this.position(); this.stopNode(); return; }
    if (this.node) return;
    const ctx = this.context();
    if (!this.gain) { this.gain = ctx.createGain(); this.gain.connect(ctx.destination); }
    this.gain.gain.value = this.volume;
    this.node = ctx.createBufferSource();
    this.node.buffer = this.buffer;
    this.node.loop = true;
    this.node.connect(this.gain);
    this.node.start(0, this.offset);
    this.startedAt = ctx.currentTime;
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.gain) this.gain.gain.value = v;
  }

  position(): number {
    if (!this.buffer || !this.node || !this.ctx) return this.offset;
    return (this.offset + this.ctx.currentTime - this.startedAt) % this.buffer.duration;
  }

  seek(t: number) {
    const on = !!this.node;
    this.stopNode();
    this.offset = this.buffer ? t % this.buffer.duration : 0;
    if (on) this.setPlaying(true);
  }

  /** Levels of the loaded file at an absolute time. The file repeats past its end. */
  fileLevels(t: number): AudioLevels {
    return this.track && this.buffer ? levelsAt(this.track, t % this.buffer.duration) : SILENCE;
  }

  /** Levels right now. Call once per drawn frame. */
  levels(): AudioLevels {
    if (this.track) return this.fileLevels(this.position());
    if (!this.analyser || !this.ctx) return SILENCE;
    this.analyser.getFloatFrequencyData(this.bytes);
    const hz = this.ctx.sampleRate / this.analyser.fftSize;
    BANDS.forEach(([lo, hi], k) => {
      const a = Math.max(1, Math.round(lo / hz)), b = Math.min(this.bytes.length - 1, Math.round(hi / hz));
      let s = 0;
      for (let i = a; i <= b; i++) s += 10 ** (Math.max(this.bytes[i], -120) / 10);
      const e = Math.sqrt(s / (b - a + 1));
      // Automatic gain: track the recent peak, with a floor so room noise stays quiet.
      this.peaks[k] = Math.max(e, this.peaks[k] * 0.9985, 0.0006);
      const v = (e / this.peaks[k]) ** 1.5;
      this.env[k] += (v - this.env[k]) * (v > this.env[k] ? 0.6 : 0.12);
    });
    return { bass: this.env[0], mid: this.env[1], treble: this.env[2] };
  }
}

export const audio = new AudioInput();
