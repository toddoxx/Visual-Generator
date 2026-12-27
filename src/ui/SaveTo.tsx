import { useSyncExternalStore } from 'react';
import { bridge } from '../desktop';
import type { Saved } from '../export/files';
import { useStore } from '../state/store';

let folder = '';
const listeners = new Set<() => void>();
const setFolder = (f: string) => { folder = f; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
void bridge?.getFolder().then(setFolder);

const fail = (e: unknown) => useStore.getState().notify((e as Error).message, true);

/** Which folder videos, pictures and preset files go to. */
export function SaveTo() {
  const path = useSyncExternalStore(subscribe, () => folder);
  if (!bridge) return null;
  return (
    <div className="field save-to"><span>Save to</span>
      {/* Isolated so the ellipsis trims the start of the path without reordering its slashes. */}
      <span className="path" title={path}><bdi dir="ltr">{path}</bdi></span>
      <button type="button" className="btn" onClick={() => void bridge!.chooseFolder().then(setFolder, fail)}>Change</button>
    </div>
  );
}

export function ShowFile({ saved }: { saved: Saved | null }) {
  if (!bridge || !saved?.path) return <span />;
  return <button type="button" className="btn" onClick={() => void bridge!.showFile(saved.path!).catch(fail)}>Show in folder</button>;
}

/** Where a file went, in words. */
export const place = (s: Saved) => (s.path ? s.path.slice(0, -s.name.length - 1).split('\\').pop() || s.path : 'Downloads');
