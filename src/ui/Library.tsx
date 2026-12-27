import { useRef, useState } from 'react';
import { GENERATORS } from '../engine/generators';
import type { VisualDoc } from '../engine/types';
import { saveBlob } from '../export/files';
import { place } from './SaveTo';
import { builtinDoc, defaultDoc, parsePresetFile, serializePresets, type UserPreset } from '../state/presets';
import { LOCK_GENERATOR } from '../state/randomize';
import { useStore } from '../state/store';
import { LockButton, Menu, MenuItem } from './controls';
import { Icon } from './icons';
import { useThumb } from './offscreen';

const savePresets = (json: string, name: string) => void saveBlob(new Blob([json], { type: 'application/json' }), name).then(
  (f) => useStore.getState().notify(`${f.name} saved to your ${place(f)} folder`),
  (e: Error) => useStore.getState().notify(e.message, true),
);

export function Thumb({ doc }: { doc: VisualDoc }) {
  const url = useThumb(doc);
  return <span className="thumb" style={url ? { backgroundImage: `url(${url})` } : undefined} />;
}

function Saved({ p }: { p: UserPreset }) {
  const active = useStore((s) => s.activePreset === p.id);
  const s = useStore.getState();
  const [renaming, setRenaming] = useState(false);
  const finish = (name: string) => { s.renamePreset(p.id, name); setRenaming(false); };
  return (
    <div className="saved" data-active={active || undefined}>
      {renaming ? (
        <div className="saved-main">
          <Thumb doc={p.doc} />
          <input autoFocus aria-label="Preset name" defaultValue={p.name} maxLength={60} onFocus={(e) => e.target.select()}
            onBlur={(e) => finish(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(false); }} />
        </div>
      ) : (
        <button type="button" className="saved-main" onClick={() => s.setDoc(p.doc, p.id, p.loop)} onDoubleClick={() => setRenaming(true)}>
          <Thumb doc={p.doc} /><span>{p.name}</span>
        </button>
      )}
      <Menu label={`Actions for ${p.name}`} trigger={<Icon name="dots" />}>
        <MenuItem onClick={() => setRenaming(true)}>Rename</MenuItem>
        <MenuItem onClick={() => s.duplicatePreset(p.id)}>Duplicate</MenuItem>
        <MenuItem onClick={() => { s.updatePreset(p.id); s.notify(`${p.name} now matches the current visual`); }}>Replace with current</MenuItem>
        <MenuItem onClick={() => savePresets(serializePresets([p]), `${fileName(p.name)}.json`)}>Export file</MenuItem>
        <MenuItem danger onClick={() => { if (confirm(`Delete “${p.name}”? This can’t be undone.`)) s.deletePreset(p.id); }}>Delete</MenuItem>
      </Menu>
    </div>
  );
}

export const fileName = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'visual';

export function Library() {
  const current = useStore((s) => s.doc.generatorId);
  const active = useStore((s) => s.activePreset);
  const saved = useStore((s) => s.userPresets);
  const s = useStore.getState();
  const input = useRef<HTMLInputElement>(null);
  const def = GENERATORS.find((g) => g.id === current)!;

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const p = parsePresetFile(await file.text());
      s.addPresets(p);
      s.notify(`Imported ${p.length} preset${p.length === 1 ? '' : 's'}`);
    } catch (e) { s.notify((e as Error).message, true); }
  };

  return (
    <aside className="panel left" aria-label="Library">
      <section>
        <header className="section-head"><h2>Generators</h2><LockButton id={LOCK_GENERATOR} label="the generator" /></header>
        <div className="generators">
          {GENERATORS.map((g) => (
            <button key={g.id} type="button" className="generator" aria-pressed={g.id === current} title={g.description}
              onClick={() => g.id !== current && s.setDoc(defaultDoc(g.id), `${g.id}/${g.presets[0].name}`)}>
              <Thumb doc={defaultDoc(g.id)} />
              <span><strong>{g.name}</strong><small>{g.category}</small></span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <header className="section-head"><h2>{def.name} presets</h2></header>
        <div className="presets">
          {def.presets.map((p) => {
            const doc = builtinDoc(def, p.name), id = `${def.id}/${p.name}`;
            return (
              <button key={p.name} type="button" className="preset" aria-pressed={active === id} onClick={() => s.setDoc(doc, id)}>
                <Thumb doc={doc} /><span>{p.name}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <header className="section-head">
          <h2>My presets</h2>
          <Menu label="Preset file actions" trigger={<Icon name="dots" />}>
            <MenuItem onClick={() => input.current?.click()}>Import file…</MenuItem>
            <MenuItem onClick={() => saved.length
              ? savePresets(serializePresets(saved), 'my-presets.json')
              : s.notify('Save a preset first, then export.')}>Export all</MenuItem>
          </Menu>
          <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
        </header>
        <form className="save-row" onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget, name = String(new FormData(f).get('name') ?? '');
          s.savePreset(name || `${def.name} ${saved.length + 1}`);
          f.reset();
        }}>
          <input name="name" placeholder="Name this visual" aria-label="Preset name" maxLength={60} autoComplete="off" />
          <button className="btn" type="submit">Save</button>
        </form>
        {saved.length ? <div className="saved-list">{saved.map((p) => <Saved key={p.id} p={p} />)}</div>
          : <p className="note">Saved visuals stay on this computer. Export them to a file to back them up.</p>}
      </section>
    </aside>
  );
}
