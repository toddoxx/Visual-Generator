import { useEffect, useState } from 'react';
import type { VideoCodec } from 'mediabunny';
import { audio } from '../audio/AudioInput';
import { GENERATORS, getGenerator } from '../engine/generators';
import { exportStill, frameCount, frameSize, pickCodec, songFrames, targetBitrate, type Format } from '../export/exporter';
import { saveBlob } from '../export/files';
import { PALETTES } from '../state/palettes';
import { builtinDoc } from '../state/presets';
import { useStore, type Aspect } from '../state/store';
import { transport } from '../state/transport';
import { AudioSource } from './Inspector';
import { Dialog, IconButton, Range } from './controls';
import { Icon } from './icons';
import { fileName, Thumb } from './Library';
import { clock } from './BottomBar';
import { place, SaveTo, ShowFile } from './SaveTo';
import { mb, span, useExport } from './useExport';

/** Pick a look, or one you kept. */
export function Looks() {
  const active = useStore((s) => s.activePreset);
  const saved = useStore((s) => s.userPresets);
  const s = useStore.getState();
  return (
    <aside className="panel left" aria-label="Looks">
      {saved.length > 0 && (
        <section>
          <header className="section-head"><h2>My looks</h2></header>
          <div className="presets">
            {saved.map((p) => (
              <div key={p.id} className="kept">
                <button type="button" className="preset" aria-pressed={active === p.id} onClick={() => s.setDoc(p.doc, p.id, p.loop)}>
                  <Thumb doc={p.doc} /><span>{p.name}</span>
                </button>
                <IconButton icon="close" label={`Delete ${p.name}`} onClick={() => { if (confirm(`Delete “${p.name}”? This can’t be undone.`)) s.deletePreset(p.id); }} />
              </div>
            ))}
          </div>
        </section>
      )}
      {GENERATORS.map((g) => (
        <section key={g.id}>
          <header className="section-head"><h2>{g.name}</h2></header>
          <div className="presets">
            {g.presets.map((p) => {
              const doc = builtinDoc(g, p.name), id = `${g.id}/${p.name}`;
              return (
                <button key={p.name} type="button" className="preset" aria-pressed={active === id} onClick={() => s.setDoc(doc, id)}>
                  <Thumb doc={doc} /><span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </aside>
  );
}

/** The few settings that matter most, named by their effect. Ranges stop short of the extremes. */
export const SIMPLE_SLIDERS = [
  { id: 'speed', label: 'Speed', ends: ['Still', 'Fast'], min: 0, max: 2 },
  { id: 'size', label: 'Size', ends: ['Small', 'Big'], min: 0.4, max: 2 },
  { id: 'complexity', label: 'Detail', ends: ['Smooth', 'Busy'], min: 1, max: 6 },
  { id: 'brightness', label: 'Brightness', ends: ['Dark', 'Bright'], min: 0.3, max: 1.8 },
  { id: 'glow', label: 'Glow', ends: ['None', 'Strong'], min: 0, max: 1.5 },
  { id: 'flash', label: 'Flashing', ends: ['None', 'Some'], min: 0, max: 0.5 },
] as const;

function SimpleSlider({ c }: { c: (typeof SIMPLE_SLIDERS)[number] }) {
  const value = useStore((s) => s.doc.values[c.id] as number);
  const setParam = useStore((s) => s.setParam);
  return (
    <div className="simple-slider">
      <span>{c.label}</span>
      <div><small>{c.ends[0]}</small><Range label={c.label} value={Math.min(c.max, Math.max(c.min, value))} min={c.min} max={c.max} step={0.01} onChange={(v) => setParam(c.id, v)} /><small>{c.ends[1]}</small></div>
    </div>
  );
}

export function Adjust() {
  const s = useStore.getState();
  return (
    <aside className="panel right" aria-label="Adjust">
      <section>
        <header className="section-head"><h2>Colors</h2></header>
        <div className="palettes big">
          {PALETTES.map((p) => (
            <button key={p.name} type="button" className="strip" title={p.name} aria-label={`${p.name} colors`} onClick={() => s.setPalette(p.colors)}>
              {p.colors.map((c, i) => <i key={i} style={{ background: c }} />)}
            </button>
          ))}
        </div>
      </section>
      <section>
        <header className="section-head"><h2>Adjust</h2></header>
        <div className="section-body">{SIMPLE_SLIDERS.map((c) => <SimpleSlider key={c.id} c={c} />)}</div>
      </section>
      <section>
        <header className="section-head"><h2>Music</h2></header>
        <div className="section-body"><AudioSource simple /></div>
      </section>
    </aside>
  );
}

export function SimpleBar({ onVideo }: { onVideo(): void }) {
  const playing = useStore((s) => s.playing);
  const [busy, setBusy] = useState(false);
  const s = useStore.getState();
  const keep = () => {
    const { doc, userPresets } = useStore.getState();
    const name = getGenerator(doc.generatorId).name;
    s.savePreset(`${name} ${userPresets.length + 1}`);
    s.notify('Kept in My looks');
  };
  const picture = async () => {
    setBusy(true);
    try {
      const { doc, loop, aspect } = useStore.getState();
      const [w, h] = frameSize(2160, aspect);
      const saved = await saveBlob(await exportStill(doc, transport.t, loop, w, h), `${fileName(getGenerator(doc.generatorId).name)}.png`);
      s.notify(`Picture saved to your ${place(saved)} folder`);
    } catch (e) { s.notify((e as Error).message, true); } finally { setBusy(false); }
  };
  return (
    <footer className="bottom simple-bar">
      <div className="bar-group">
        <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onClick={() => transport.toggle()} />
        <button type="button" className="btn" onClick={keep}><Icon name="plus" />Keep this look</button>
      </div>
      <button type="button" className="surprise" onClick={() => s.randomize('all')}>Surprise me</button>
      <div className="bar-group end">
        <button type="button" className="btn" disabled={busy} onClick={() => void picture()}><Icon name="camera" />Save picture</button>
        <button type="button" className="btn strong" onClick={onVideo}>Save video</button>
      </div>
    </footer>
  );
}

const SHAPES: { id: Aspect; label: string; use: string }[] = [
  { id: '16:9', label: 'Wide', use: 'YouTube, TV, desktop' },
  { id: '9:16', label: 'Tall', use: 'TikTok, Reels, phone' },
  { id: '1:1', label: 'Square', use: 'Posts, cover art' },
];
const LENGTHS = [10, 30, 60];

/** Three choices. Format, codec, frame rate and bitrate are decided here. */
export function SaveVideo({ onClose }: { onClose(): void }) {
  const aspect = useStore((s) => s.aspect);
  const doc = useStore((s) => s.doc);
  const s = useStore.getState();
  const [res, setRes] = useState<1080 | 2160>(1080);
  const song = audio.source.kind === 'file' ? audio.source.duration : null;
  const [length, setLength] = useState<number | 'song'>(song === null ? 10 : 'song');
  const [enc, setEnc] = useState<{ format: Format; codec: VideoCodec } | null | undefined>(undefined);
  const job = useExport();
  const busy = job.progress !== null;
  const [w, h] = frameSize(res, aspect);
  const bitrate = targetBitrate(w, h, 60, res === 1080 ? 'high' : 'standard');
  const frames = length === 'song' ? songFrames(song ?? 10, 60) : frameCount(length, 1, 60);
  const bytes = (bitrate / 8) * (frames / 60);

  useEffect(() => {
    let on = true;
    setEnc(undefined);
    void (async () => {
      for (const format of ['mp4', 'webm'] as const) {
        const codec = await pickCodec(format, w, h, bitrate).catch(() => null);
        if (codec) return { format, codec };
      }
      return null;
    })().then((e) => { if (on) setEnc(e); });
    return () => { on = false; };
  }, [w, h, bitrate]);

  const go = () => {
    if (!enc) return;
    void job.run({
      // A whole song runs on without repeating. Shorter clips loop.
      doc, loop: length === 'song' ? { loop: false, duration: 8 } : { loop: true, duration: length }, frames, width: w, height: h, fps: 60, ...enc, bitrate,
      supersample: 1, audioStart: song === null ? null : 0, includeAudio: song !== null,
    }, `${fileName(getGenerator(doc.generatorId).name)}.${enc.format}`);
  };
  const percent = job.progress ? Math.floor((job.progress.done / job.progress.total) * 100) : 0;

  return (
    <Dialog title="Save video" onClose={onClose} busy={busy}>
      <fieldset disabled={busy} className="simple-export">
        <div className="cards" role="group" aria-label="Shape">
          {SHAPES.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === aspect} onClick={() => s.set({ aspect: x.id })}>
              <i style={{ aspectRatio: x.id.replace(':', ' / ') }} /><strong>{x.label}</strong><small>{x.use}</small>
            </button>
          ))}
        </div>
        <div className="field"><span>Length</span>
          <div className="segments" role="group" aria-label="Length">
            {song !== null && <button type="button" aria-pressed={length === 'song'} onClick={() => setLength('song')}>Whole song, {clock(song)}</button>}
            {LENGTHS.map((n) => <button key={n} type="button" aria-pressed={n === length} onClick={() => setLength(n)}>{n < 60 ? `${n} ${song === null ? 'seconds' : 's'}` : song === null ? '1 minute' : '1 min'}</button>)}
          </div>
        </div>
        <div className="field"><span>Quality</span>
          <div className="segments" role="group" aria-label="Quality">
            <button type="button" aria-pressed={res === 1080} onClick={() => setRes(1080)}>HD</button>
            <button type="button" aria-pressed={res === 2160} onClick={() => setRes(2160)}>4K, bigger file</button>
          </div>
        </div>
        <SaveTo />
      </fieldset>
      {!busy && !job.result && enc !== null && (
        <p className="note">{song === null ? 'The video loops smoothly when repeated.' : 'Your song is included, and the visual moves to it.'} Up to about {mb(bytes)}.</p>
      )}
      {enc === null && <p className="note warn">This computer can’t save video at this quality. Try HD.</p>}
      {job.error && <p className="note warn" role="alert">The video wasn’t saved. {job.error}</p>}
      {job.result && <p className="note ok" role="status">Saved to your {place(job.result)} folder as {job.result.name}</p>}
      {job.progress && (
        <div className="progress" role="status">
          <progress value={job.progress.done} max={job.progress.total} aria-label="Saving video" />
          <span>Saving, {percent}%{job.left !== null && `, about ${span(job.left)} left`}</span>
        </div>
      )}
      <div className="dialog-foot">
        <ShowFile saved={busy ? null : job.result} />
        {busy ? <button type="button" className="btn" onClick={job.cancel}>Cancel</button>
          : <button type="button" className="btn strong" disabled={!enc} onClick={go}>Save video</button>}
      </div>
    </Dialog>
  );
}
