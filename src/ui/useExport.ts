import { useEffect, useRef, useState } from 'react';
import { download, exportVideo, frameCount, type VideoJob } from '../export/exporter';
import { useStore } from '../state/store';
import { transport } from '../state/transport';

export const mb = (bytes: number) => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);
export const span = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
/** Above this, stream to disk rather than hold the file in memory. */
const BIG = 700e6;

/** Runs one video export at a time: file picker for big files, progress, cancel, and restoring playback. */
export function useExport() {
  const [progress, setProgress] = useState<{ done: number; total: number; started: number } | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ name: string; bytes: number | null; seconds: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { abort.current?.abort(); }, []);

  const run = async (job: Omit<VideoJob, 'signal' | 'onProgress' | 'file'>, filename: string) => {
    const s = useStore.getState();
    setError(''); setResult(null);
    const total = frameCount(job.loop.duration, job.repeats, job.fps);
    let file: FileSystemFileHandle | undefined;
    const picker = (window as unknown as { showSaveFilePicker?(o: object): Promise<FileSystemFileHandle> }).showSaveFilePicker;
    if ((job.bitrate / 8) * job.loop.duration * job.repeats > BIG && picker) {
      try {
        file = await picker.call(window, { suggestedName: filename, types: [{ description: 'Video', accept: { [`video/${job.format}`]: [`.${job.format}`] } }] });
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
        ...job, file, signal: ctl.signal,
        onProgress: (done, n) => {
          const now = performance.now();
          if (now - painted > 100 || done === n) { painted = now; setProgress({ done, total: n, started }); }
        },
      });
      if (blob) download(blob, filename);
      setResult({ name: filename, bytes: blob?.size ?? null, seconds: (performance.now() - started) / 1000 });
    } catch (e) {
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
