import { DESKTOP } from '../desktop';
import { useState, useSyncExternalStore } from 'react';
import { audio } from '../audio/AudioInput';
import { getGenerator } from '../engine/generators';
import { PALETTE_IDS } from '../engine/params';
import type { Group, ParamDef } from '../engine/types';
import { PALETTES, type Palette } from '../state/palettes';
import { defaultDoc } from '../state/presets';
import { useStore } from '../state/store';
import { Control, IconButton, LockButton, Range } from './controls';
import { Icon } from './icons';

const TITLES: Record<Group, string> = { color: 'Color', movement: 'Movement', appearance: 'Appearance', finish: 'Finish', audio: 'Audio' };

function Swatch({ p }: { p: ParamDef }) {
  const value = useStore((s) => s.doc.values[p.id] as string);
  const setParam = useStore((s) => s.setParam);
  const locked = useStore((s) => s.locks.includes(p.id));
  return (
    <div className="swatch" data-locked={locked || undefined}>
      <label style={{ background: value }} title={`${p.label} ${value}`}>
        <input type="color" aria-label={p.label} value={value} onChange={(e) => setParam(p.id, e.target.value)} />
      </label>
      <span>{p.label}</span>
      <LockButton id={p.id} label={p.label.toLowerCase()} />
    </div>
  );
}

function PaletteEditor({ params }: { params: ParamDef[] }) {
  const mine = useStore((s) => s.userPalettes);
  const s = useStore.getState();
  const [open, setOpen] = useState(false);
  const strip = (colors: Palette, name: string) => (
    <button type="button" className="strip" title={name} aria-label={`Use palette ${name}`} onClick={() => s.setPalette(colors)}>
      {colors.map((c, i) => <i key={i} style={{ background: c }} />)}
    </button>
  );
  return (
    <>
      <div className="swatches">{params.map((p) => <Swatch key={p.id} p={p} />)}</div>
      <button type="button" className="disclosure" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" size={12} />Palettes</button>
      {open && (
        <div className="palettes">
          {PALETTES.map((p) => <div key={p.name}>{strip(p.colors, p.name)}</div>)}
          {mine.map((p, i) => (
            <div key={p.join()} className="mine">{strip(p, `Saved ${i + 1}`)}
              <IconButton icon="close" label={`Remove saved palette ${i + 1}`} onClick={() => s.deletePalette(i)} />
            </div>
          ))}
          <button type="button" className="strip add" onClick={s.savePalette}><Icon name="plus" size={12} />Save current</button>
        </div>
      )}
    </>
  );
}

export function AudioSource({ simple }: { simple?: boolean }) {
  const source = useSyncExternalStore(audio.subscribe, audio.getSource);
  const [volume, setVolume] = useState(audio.volume);
  const notify = useStore((s) => s.notify);
  const attempt = (p: Promise<void>, denied: string) => p.catch((e: Error) =>
    notify(e.name === 'NotAllowedError' ? denied : e.name === 'NotFoundError' ? 'No microphone was found.' : e.message, true));
  if (source.kind === 'none' || source.kind === 'loading') {
    const busy = source.kind === 'loading';
    return (
      <>
        <div className="audio-sources">
          <label className="btn" aria-disabled={busy}>{busy ? 'Analyzing…' : simple ? 'Add a song' : 'Audio file'}
            <input type="file" accept="audio/*" disabled={busy} onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void attempt(audio.loadFile(f, useStore.getState().playing), '');
            }} />
          </label>
          {!simple && <><button type="button" className="btn" disabled={busy} onClick={() => void attempt(audio.startLive('mic'), 'Microphone access was blocked. Allow it in Windows Settings, under Privacy & security, Microphone.')}>Microphone</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void attempt(audio.startLive('share'), DESKTOP ? 'PC audio isn’t available.' : 'Sharing was cancelled.')}>{DESKTOP ? 'PC audio' : 'Tab audio'}</button></>}
        </div>
        <p className="note">{simple ? 'Optional. The visual moves to the beat.' : 'Optional. Connect a source to make the visual react.'}</p>
      </>
    );
  }
  return (
    <>
      <div className="audio-on">
        <span title={source.name}>{source.name}</span>
        <IconButton icon="close" label="Disconnect audio" onClick={() => audio.clear()} />
      </div>
      {source.kind === 'file' && (
        <div className="control">
          <div className="control-head"><span className="control-label">Volume</span></div>
          <Range label="Volume" min={0} max={1} step={0.01} value={volume} onChange={(v) => { setVolume(v); audio.setVolume(v); }} />
        </div>
      )}
    </>
  );
}

function Section({ group, params }: { group: Group; params: ParamDef[] }) {
  const [open, setOpen] = useState(group !== 'finish');
  const [more, setMore] = useState(false);
  const locks = useStore((s) => s.locks);
  const setLocks = useStore((s) => s.setLocks);
  const source = useSyncExternalStore(audio.subscribe, audio.getSource);
  const lockable = params.filter((p) => p.type === 'color' || p.rand).map((p) => p.id);
  const allLocked = lockable.length > 0 && lockable.every((id) => locks.includes(id));
  const basic = params.filter((p) => !p.advanced), advanced = params.filter((p) => p.advanced);
  const off = group === 'audio' && source.kind !== 'file' && source.kind !== 'live';
  return (
    <section>
      <header className="section-head">
        <h2><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" size={12} />{TITLES[group]}</button></h2>
        {lockable.length > 0 && (
          <IconButton className="lock" icon={allLocked ? 'lock' : 'unlock'} active={allLocked}
            label={`${allLocked ? 'Unlock' : 'Lock'} all ${TITLES[group].toLowerCase()} settings`} onClick={() => setLocks(lockable, !allLocked)} />
        )}
      </header>
      {open && (
        <div className="section-body">
          {group === 'color' && <PaletteEditor params={params.filter((p) => (PALETTE_IDS as readonly string[]).includes(p.id))} />}
          {group === 'audio' && <AudioSource />}
          {basic.map((p) => <Control key={p.id} p={p} disabled={off} />)}
          {advanced.length > 0 && (
            <>
              <button type="button" className="disclosure" aria-expanded={more} onClick={() => setMore(!more)}><Icon name="down" size={12} />Advanced</button>
              {more && advanced.map((p) => <Control key={p.id} p={p} />)}
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function Inspector() {
  const id = useStore((s) => s.doc.generatorId);
  const s = useStore.getState();
  const def = getGenerator(id);
  return (
    <aside className="panel right" aria-label="Settings">
      <div className="inspector-head">
        <strong>{def.name}</strong>
        <button type="button" className="btn quiet" title="Return every setting to this generator’s defaults"
          onClick={() => s.setDoc(defaultDoc(id), `${id}/${def.presets[0].name}`)}>Reset</button>
      </div>
      {(Object.keys(TITLES) as Group[]).map((g) => <Section key={g} group={g} params={def.params.filter((p) => p.group === g)} />)}
    </aside>
  );
}
