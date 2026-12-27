import type { StreamTargetChunk } from 'mediabunny';
import { bridge } from '../desktop';

export interface Saved {
  name: string;
  /** Null in a browser, which doesn't say where a download went. */
  path: string | null;
  bytes: number;
}

/** A file being written. Nothing appears under its real name until commit. */
export interface Sink {
  stream: WritableStream<StreamTargetChunk>;
  commit(): Promise<Saved>;
  discard(): Promise<void>;
}

/** Opens a file in the chosen folder. Null in a browser, where the caller keeps the file in memory. */
export async function openSink(name: string): Promise<Sink | null> {
  if (!bridge) return null;
  const b = bridge, id = await b.openFile(name);
  return {
    stream: new WritableStream<StreamTargetChunk>({ write: (c) => b.writeFile(id, c.data, c.position) }),
    commit: () => b.commitFile(id),
    discard: () => b.discardFile(id),
  };
}

export async function saveBlob(blob: Blob, name: string): Promise<Saved> {
  if (!bridge) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return { name, path: null, bytes: blob.size };
  }
  const id = await bridge.openFile(name);
  try {
    await bridge.writeFile(id, new Uint8Array(await blob.arrayBuffer()), 0);
    return await bridge.commitFile(id);
  } catch (e) {
    await bridge.discardFile(id);
    throw e;
  }
}
