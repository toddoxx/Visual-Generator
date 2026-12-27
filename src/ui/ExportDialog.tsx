import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { VideoCodec } from 'mediabunny';
import { audio } from '../audio/AudioInput';
import { getGenerator } from '../engine/generators';
import {
  CODEC_NAMES, exportStill, frameCount, frameSize, pickCodec, songFrames, targetBitrate,
  type BitrateLevel, type Format, type Resolution,
} from '../export/exporter';
import { saveBlob, type Saved } from '../export/files';
import { useStore, type Aspect } from '../state/store';
import { transport } from '../state/transport';
import { Dialog, NumberField } from './controls';
import { MAX_DURATION, MIN_DURATION } from '../state/presets';
import { clock } from './BottomBar';
import { fileName } from './Library';
import { SaveTo, ShowFile } from './SaveTo';
import { mb, span, useExport } from './useExport';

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
  const [whole, setWhole] = useState(true);
  const [codec, setCodec] = useState<VideoCodec | null | undefined>(undefined);
  const job = useExport();
  const { progress, error, setError } = job;
  const [stillResult, setStillResult] = useState<Saved | null>(null);

  const [w, h] = frameSize(res, aspect);
  const bitrate = targetBitrate(w, h, fps, level);
  const song = audio.source.kind === 'file' && (react || sound) ? audio.source.duration : null;
  const full = song !== null && whole;
  const total = full ? songFrames(song, fps) : frameCount(loop.duration, loop.loop ? repeats : 1, fps);
  const bytes = (bitrate / 8) * (total / fps);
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

  const runVideo = async () => {
    if (!codec) return;
    await job.run({
      doc, loop, frames: total, width: w, height: h, fps, format, codec, bitrate, supersample: smooth ? 2 : 1,
      audioStart: hasFile && react ? 0 : null, includeAudio: hasFile && sound,
    }, `${name}-${fps}fps.${format}`);
  };

  const runStill = async () => {
    setError(''); setStillResult(null);
    try {
      const blob = await exportStill(doc, transport.t, loop, w, h);
      setStillResult(await saveBlob(blob, `${name}.png`));
    } catch (e) { setError((e as Error).message); }
  };

  const eta = job.left;
  const done: Saved | null = still ? stillResult : job.result;
  const result = done && `${done.name}, ${mb(done.bytes)}, ${still ? 'saved' : `finished in ${span(job.result!.seconds)}`}.`;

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
            {song !== null && <Choice label="Video length" value={whole ? 'song' : 'loop'} options={[['song', `Whole song, ${clock(song)}`], ['loop', 'Set length']]} onChange={(v) => setWhole(v === 'song')} />}
            <Field label={full ? 'Loop length' : 'Length'}><NumberField label="Length in seconds" unit=" s" value={loop.duration} min={MIN_DURATION} max={MAX_DURATION} step={0.5} onCommit={(duration) => s.setLoop({ duration })} /></Field>
            {loop.loop && !full && <Field label="Repeat loop"><NumberField label="Loop repeats" unit="×" value={repeats} min={1} max={20} step={1} onCommit={setRepeats} /></Field>}
            <Field label="Extra smoothing"><input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /></Field>
            {hasFile && <Field label="React to audio file"><input type="checkbox" checked={react} onChange={(e) => setReact(e.target.checked)} /></Field>}
            {hasFile && <Field label="Include soundtrack"><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></Field>}
          </>
        )}
        <SaveTo />
      </fieldset>
      {!still && !busy && (
        <p className="note">
          {w} × {h}, {total.toLocaleString()} frames, up to about {mb(bytes)}{codec ? `, ${CODEC_NAMES[codec]}` : ''}.
          {full ? (loop.loop ? ` The ${loop.duration} s loop repeats under the song. Turn Loop off for motion that never repeats.` : ' The motion runs on for the whole song without repeating.')
            : loop.loop ? ' Loops seamlessly.' : ' Loop is off, so the end won’t meet the start.'}
          {!full && hasFile && react && loop.loop && ' Audio-driven motion won’t loop unless the music does.'}
          {audio.source.kind === 'live' && ' Live audio isn’t exported. Load an audio file to render a reactive video.'}
        </p>
      )}
      {still && <p className="note">Captures the current frame at {w} × {h}, rendered at double size and scaled down.</p>}
      {!still && codec === null && (
        <p className="note warn">This computer can’t encode {format === 'mp4' ? 'MP4' : 'WebM'} at {w} × {h}. Try the other format or a lower resolution.</p>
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
        <ShowFile saved={busy ? null : done} />
        {busy ? <button type="button" className="btn" onClick={job.cancel}>Cancel export</button>
          : <button type="button" className="btn strong" disabled={!still && !codec} onClick={() => void (still ? runStill() : runVideo())}>{still ? 'Save PNG' : 'Export video'}</button>}
      </div>
    </Dialog>
  );
}
