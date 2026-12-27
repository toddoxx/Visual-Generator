import { useEffect, useRef, useState } from 'react';
import { exportVideo, type VideoJob } from '../export/exporter';
import { openSink, saveBlob, type Saved } from '../export/files';
import { useStore } from '../state/store';
import { transport } from '../state/transport';

export const mb = (bytes: number) => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);
export const span = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

/** Runs one video export at a time: writing to the chosen folder, progress, cancel, and restoring playback. */
export function useExport() {
  const [progress, setProgress] = useState<{ done: number; total: number; started: number } | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<(Saved & { seconds: number }) | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { abort.current?.abort(); }, []);

  const run = async (job: Omit<VideoJob, 'signal' | 'onProgress' | 'sink'>, filename: string) => {
    const s = useStore.getState();
    setError(''); setResult(null);
    const total = job.frames;
    let sink: Awaited<ReturnType<typeof openSink>>;
    try { sink = await openSink(filename); } catch (e) { setError((e as Error).message); return; }
    const wasPlaying = s.playing;
    transport.setPlaying(false);
    s.set({ exporting: true });
    const ctl = (abort.current = new AbortController());
    const started = performance.now();
    let painted = 0;
    setProgress({ done: 0, total, started });
    try {
      const blob = await exportVideo({
        ...job, sink, signal: ctl.signal,
        onProgress: (done, n) => {
          const now = performance.now();
          if (now - painted > 100 || done === n) { painted = now; setProgress({ done, total: n, started }); }
        },
      });
      const saved = sink ? await sink.commit() : await saveBlob(blob!, filename);
      setResult({ ...saved, seconds: (performance.now() - started) / 1000 });
    } catch (e) {
      await sink?.discard().catch(() => {});
      if (!ctl.signal.aborted) { console.error(e); setError(e instanceof Error ? e.message : String(e)); }
    } finally {
      abort.current = null;
      setProgress(null);
      s.set({ exporting: false });
      if (wasPlaying) transport.setPlaying(true);
    }
  };

  const left = progress && progress.done > 5
    ? ((performance.now() - progress.started) / progress.done) * (progress.total - progress.done) / 1000 : null;
  return { run, cancel: () => abort.current?.abort(), progress, left, error, result, setError };
}
