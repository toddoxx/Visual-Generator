import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { VideoCodec } from 'mediabunny';
import { audio } from '../audio/AudioInput';
import { getGenerator } from '../engine/generators';
import {
  CODEC_NAMES, download, exportStill, exportVideo, frameCount, frameSize, pickCodec, targetBitrate,
  type BitrateLevel, type Format, type Resolution,
} from '../export/exporter';
import { useStore, type Aspect } from '../state/store';
import { transport } from '../state/transport';
import { Dialog, NumberField } from './controls';
import { MAX_DURATION, MIN_DURATION } from '../state/presets';
import { fileName } from './Library';

function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange(v: NoInfer<T>): void;
}) {
  return (
    <div className="field"><span>{label}</span>
      <div className="segments" role="group" aria-label={label}>
        {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </div>
  );
}
const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}</label>;

const RES: [Resolution, string][] = [[1080, 'HD 1080'], [1440, 'QHD 1440'], [2160, '4K 2160']];
const ASPECTS: [Aspect, string][] = [['16:9', '16:9'], ['1:1', '1:1'], ['9:16', '9:16']];
const mb = (bytes: number) => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);
const span = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
/** Above this, stream to disk rather than hold the file in memory. */
const BIG = 700e6;

export function ExportDialog({ still, onClose }: { still: boolean; onClose(): void }) {
  const doc = useStore((s) => s.doc);
  const loop = useStore((s) => s.loop);
  const aspect = useStore((s) => s.aspect);
  const active = useStore((s) => s.activePreset);
  const saved = useStore((s) => s.userPresets);
  const s = useStore.getState();
  const [res, setRes] = useState<Resolution>(1080);
  const [fps, setFps] = useState<30 | 60>(60);
  const [format, setFormat] = useState<Format>('mp4');
  const [level, setLevel] = useState<BitrateLevel>('high');
  const [repeats, setRepeats] = useState(1);
  const [smooth, setSmooth] = useState(false);
  const hasFile = audio.source.kind === 'file';
  const [react, setReact] = useState(hasFile);
  const [sound, setSound] = useState(hasFile);
  const [codec, setCodec] = useState<VideoCodec | null | undefined>(undefined);
  const [progress, setProgress] = useState<{ done: number; total: number; started: number } | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const abort = useRef<AbortController | null>(null);

  const [w, h] = frameSize(res, aspect);
  const bitrate = targetBitrate(w, h, fps, level);
  const total = frameCount(loop.duration, repeats, fps);
  const bytes = (bitrate / 8) * loop.duration * repeats;
  const busy = progress !== null;
  const name = useMemo(() => {
    const preset = saved.find((p) => p.id === active)?.name ?? active?.split('/')[1];
    return `${fileName(preset ?? getGenerator(doc.generatorId).name)}-${w}x${h}`;
  }, [saved, active, doc.generatorId, w, h]);

  useEffect(() => {
    if (still) return;
    let on = true;
    setCodec(undefined);
    void pickCodec(format, w, h, bitrate).then((c) => { if (on) setCodec(c); }, () => { if (on) setCodec(null); });
    return () => { on = false; };
  }, [still, format, w, h, bitrate]);
  useEffect(() => () => { abort.current?.abort(); }, []);

  const runVideo = async () => {
    if (!codec) return;
    setError(''); setResult('');
    const filename = `${name}-${fps}fps.${format}`;
    let file: FileSystemFileHandle | undefined;
    const picker = (window as unknown as { showSaveFilePicker?(o: object): Promise<FileSystemFileHandle> }).showSaveFilePicker;
    if (bytes > BIG && picker) {
      try {
        file = await picker.call(window, { suggestedName: filename, types: [{ description: 'Video', accept: { [`video/${format}`]: [`.${format}`] } }] });
      } catch { return; } // Closed the picker.
    }
    const wasPlaying = s.playing;
    transport.setPlaying(false);
    s.set({ exporting: true });
    const ctl = (abort.current = new AbortController());
    const started = performance.now();
    let painted = 0;
    setProgress({ done: 0, total, started });
    try {
      const blob = await exportVideo({
        doc, loop, repeats, width: w, height: h, fps, format, codec, bitrate, supersample: smooth ? 2 : 1,
        audioStart: hasFile && react ? 0 : null, includeAudio: hasFile && sound, signal: ctl.signal, file,
        onProgress: (done, n) => {
          const now = performance.now();
          if (now - painted > 100 || done === n) { painted = now; setProgress({ done, total: n, started }); }
        },
      });
      if (blob) download(blob, filename);
      setResult(`${filename}${blob ? `, ${mb(blob.size)},` : ''} finished in ${span((performance.now() - started) / 1000)}.`);
    } catch (e) {
      if (!ctl.signal.aborted) { console.error(e); setError(e instanceof Error ? e.message : String(e)); }
    } finally {
      abort.current = null;
      setProgress(null);
      s.set({ exporting: false });
      if (wasPlaying) transport.setPlaying(true);
    }
  };

  const runStill = async () => {
    setError(''); setResult('');
    try {
      const blob = await exportStill(doc, transport.t, loop, w, h);
      download(blob, `${name}.png`);
      setResult(`${name}.png, ${mb(blob.size)}, saved.`);
    } catch (e) { setError((e as Error).message); }
  };

  const eta = progress && progress.done > 5 ? ((performance.now() - progress.started) / progress.done) * (progress.total - progress.done) / 1000 : null;

  return (
    <Dialog title={still ? 'Export still' : 'Export video'} onClose={onClose} busy={busy}>
      <fieldset disabled={busy}>
        <Choice label="Resolution" value={res} options={RES} onChange={setRes} />
        <Choice label="Shape" value={aspect} options={ASPECTS} onChange={(a) => s.set({ aspect: a })} />
        {!still && (
          <>
            <Choice label="Frame rate" value={fps} options={[[30, '30 FPS'], [60, '60 FPS']]} onChange={setFps} />
            <Choice label="Format" value={format} options={[['mp4', 'MP4'], ['webm', 'WebM']]} onChange={setFormat} />
            <Choice label="Quality" value={level} options={[['standard', 'Standard'], ['high', 'High'], ['max', 'Maximum']]} onChange={setLevel} />
            <Field label="Length"><NumberField label="Length in seconds" unit=" s" value={loop.duration} min={MIN_DURATION} max={MAX_DURATION} step={0.5} onCommit={(duration) => s.setLoop({ duration })} /></Field>
            {loop.loop && <Field label="Repeat loop"><NumberField label="Loop repeats" unit="×" value={repeats} min={1} max={20} step={1} onCommit={setRepeats} /></Field>}
            <Field label="Extra smoothing"><input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /></Field>
            {hasFile && <Field label="React to audio file"><input type="checkbox" checked={react} onChange={(e) => setReact(e.target.checked)} /></Field>}
            {hasFile && <Field label="Include soundtrack"><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></Field>}
          </>
        )}
      </fieldset>
      {!still && !busy && (
        <p className="note">
          {w} × {h}, {total.toLocaleString()} frames, up to about {mb(bytes)}{codec ? `, ${CODEC_NAMES[codec]}` : ''}.
          {loop.loop ? ' Loops seamlessly.' : ' Loop is off, so the end won’t meet the start.'}
          {hasFile && react && loop.loop && ' Audio-driven motion won’t loop unless the music does.'}
          {audio.source.kind === 'live' && ' Live audio isn’t exported. Load an audio file to render a reactive video.'}
        </p>
      )}
      {still && <p className="note">Captures the current frame at {w} × {h}, rendered at double size and scaled down.</p>}
      {!still && codec === null && (
        <p className="note warn">This browser can’t encode {format === 'mp4' ? 'MP4' : 'WebM'} at {w} × {h}. Try the other format, a lower resolution, or current Chrome or Edge.</p>
      )}
      {error && <p className="note warn" role="alert">Export failed. {error}</p>}
      {result && <p className="note ok" role="status">{result}</p>}
      {progress && (
        <div className="progress" role="status">
          <progress value={progress.done} max={progress.total} aria-label="Export progress" />
          <span>Frame {progress.done} of {progress.total}{eta !== null && `, about ${span(eta)} left`}</span>
        </div>
      )}
      <div className="dialog-foot">
        <span />
        {busy ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Cancel export</button>
          : <button type="button" className="btn strong" disabled={!still && !codec} onClick={() => void (still ? runStill() : runVideo())}>{still ? 'Save PNG' : 'Export video'}</button>}
      </div>
    </Dialog>
  );
}
