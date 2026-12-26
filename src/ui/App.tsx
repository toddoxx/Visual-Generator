import { useEffect, useState } from 'react';
import { useStore, type Aspect, type Mode, type Quality } from '../state/store';
import { transport } from '../state/transport';
import { BottomBar } from './BottomBar';
import { IconButton } from './controls';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { Library } from './Library';
import { Adjust, Looks, SaveVideo, SimpleBar } from './Simple';
import { Variations } from './Variations';
import { toggleFullscreen, Viewport } from './Viewport';

type Modal = null | 'variations' | 'video' | 'still';

function ToastView() {
  const toast = useStore((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => useStore.getState().set({ toast: null }), toast.error ? 7000 : 3000);
    return () => clearTimeout(id);
  }, [toast]);
  return <div className="toast-host" role="status">{toast && <div className="toast" data-error={toast.error || undefined}>{toast.text}</div>}</div>;
}

export function App() {
  const [modal, setModal] = useState<Modal>(null);
  const [drawer, setDrawer] = useState<null | 'left' | 'right'>(null);
  const aspect = useStore((s) => s.aspect);
  const quality = useStore((s) => s.quality);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const mode = useStore((s) => s.mode);
  const simple = mode === 'simple';
  const s = useStore.getState();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.matches('input:not([type=range]):not([type=checkbox]), select, textarea');
      if (typing || modal) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if (mod && k === 'y') { e.preventDefault(); s.redo(); }
      else if (mod || e.altKey) return;
      else if (k === ' ' && !el.closest('button')) { e.preventDefault(); transport.toggle(); }
      else if (k === 'r') s.randomize(useStore.getState().mode === 'simple' ? 'all' : undefined);
      else if (k === 'f') toggleFullscreen();
      else if (k === 'escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, s]);

  return (
    <div className="app" data-mode={mode} data-drawer={drawer ?? undefined}>
      <header className="top">
        <IconButton className="drawer-btn" icon="library" label={simple ? 'Looks' : 'Library'} active={drawer === 'left'} onClick={() => setDrawer(drawer === 'left' ? null : 'left')} />
        <h1>Generative Visual Studio</h1>
        <div className="segments mode" role="group" aria-label="Mode">
          {(['simple', 'advanced'] as Mode[]).map((m) => (
            <button key={m} type="button" aria-pressed={m === mode} onClick={() => s.set({ mode: m })}>{m === 'simple' ? 'Simple' : 'Advanced'}</button>
          ))}
        </div>
        <div className="top-tools">
          <IconButton icon="undo" label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={s.undo} />
          <IconButton icon="redo" label="Redo (Ctrl+Y)" disabled={!canRedo} onClick={s.redo} />
          {!simple && <><select aria-label="Canvas shape" value={aspect} onChange={(e) => s.set({ aspect: e.target.value as Aspect })}>
            <option>16:9</option><option>1:1</option><option>9:16</option>
          </select>
          <select aria-label="Preview quality" title="Affects the preview only, never exports" value={quality} onChange={(e) => s.set({ quality: e.target.value as Quality })}>
            <option value="auto">Auto quality</option><option value="full">Full quality</option><option value="half">Half quality</option>
          </select></>}
          <IconButton icon="full" label="Fullscreen (F)" onClick={toggleFullscreen} />
        </div>
        <IconButton className="drawer-btn" icon="sliders" label={simple ? 'Adjust' : 'Settings'} active={drawer === 'right'} onClick={() => setDrawer(drawer === 'right' ? null : 'right')} />
      </header>
      {simple ? <Looks /> : <Library />}
      <main><Viewport /></main>
      {simple ? <Adjust /> : <Inspector />}
      {drawer && <div className="scrim" onClick={() => setDrawer(null)} />}
      {simple ? <SimpleBar onVideo={() => setModal('video')} />
        : <BottomBar onVariations={() => setModal('variations')} onExport={() => setModal('video')} onStill={() => setModal('still')} />}
      {modal === 'variations' && <Variations onClose={() => setModal(null)} />}
      {modal === 'video' && simple && <SaveVideo onClose={() => setModal(null)} />}
      {(modal === 'video' || modal === 'still') && !simple && <ExportDialog still={modal === 'still'} onClose={() => setModal(null)} />}
      <ToastView />
    </div>
  );
}
