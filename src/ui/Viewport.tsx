import { useEffect, useRef, useState } from 'react';
import { GpuTimer } from './GpuTimer';
import { audio } from '../audio/AudioInput';
import { Engine } from '../engine/Engine';
import { useStore } from '../state/store';
import { transport } from '../state/transport';

const RATIO = { '16:9': 16 / 9, '1:1': 1, '9:16': 9 / 16 } as const;
/** Auto quality picks the largest step whose GPU time fits a 60 fps frame. */
const STEPS = [1, 0.8, 0.62, 0.5, 0.38];

export function Viewport() {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const stats = useRef<HTMLSpanElement>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const aspect = useStore((s) => s.aspect);

  useEffect(() => {
    // A fresh canvas per engine: a disposed WebGL context can't be reused.
    const canvas = document.createElement('canvas');
    let engine: Engine;
    try {
      engine = new Engine(canvas);
    } catch (e) {
      setError(e instanceof Error && e.message.includes('graphics card') ? e.message
        : 'WebGL2 isn’t available. Turn on hardware acceleration in your browser settings, then try again.');
      return;
    }
    engine.onError = setError;
    const parent = frame.current!;
    parent.prepend(canvas);
    const onLost = (e: Event) => { e.preventDefault(); setError('The graphics driver reset and the preview stopped. Your visual is safe.'); };
    canvas.addEventListener('webglcontextlost', onLost);

    const timer = new GpuTimer(engine.renderer.getContext() as WebGL2RenderingContext);
    let raf = 0, last = performance.now(), step = 0, avg = 16, settle = 0, shown = 0;
    let prev: unknown[] = [];
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const raw = now - last;
      last = now;
      const s = useStore.getState();
      if (s.exporting) return;
      const t = transport.tick(Math.min(raw, 100) / 1000);
      const px = Math.min(window.devicePixelRatio || 1, 2);
      const scale = s.quality === 'full' ? 1 : s.quality === 'half' ? 0.5 : STEPS[step];
      const w = Math.max(2, Math.round(parent.clientWidth * px * scale)), h = Math.max(2, Math.round(parent.clientHeight * px * scale));
      const live = audio.source.kind === 'live';
      const now_ = [s.doc, s.loop, t, w, h, live && now];
      if (now_.some((x, i) => x !== prev[i])) {
        prev = now_;
        engine.setSize(w, h);
        timer.begin();
        engine.render(s.doc, t, s.loop, audio.levels());
        timer.end();
      }
      // Ignore long gaps: a hidden tab or a dragged window says nothing about GPU load.
      if (s.playing && raw < 200) avg += (raw - avg) * 0.05;
      const ms = timer.read();
      if (s.quality === 'auto' && ++settle > 45 && ms !== null) {
        const up = step > 0 ? ms * (STEPS[step - 1] / STEPS[step]) ** 2 : Infinity;
        if (ms > 13 && step < STEPS.length - 1) { step++; settle = 0; timer.reset(); }
        else if (up < 9) { step--; settle = 0; timer.reset(); }
      }
      if (now - shown > 500 && stats.current) {
        shown = now;
        stats.current.textContent = s.playing ? `${w} × ${h} · ${Math.round(1000 / avg)} fps` : `${w} × ${h}`;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.remove();
      engine.dispose();
    };
  }, [attempt]);

  // Largest box of the chosen aspect that fits.
  useEffect(() => {
    const fit = () => {
      const h = host.current!, r = RATIO[aspect];
      const cw = h.clientWidth, ch = h.clientHeight;
      const w = Math.min(cw, ch * r);
      frame.current!.style.width = `${Math.floor(w)}px`;
      frame.current!.style.height = `${Math.floor(w / r)}px`;
    };
    const o = new ResizeObserver(fit);
    o.observe(host.current!);
    fit();
    return () => o.disconnect();
  }, [aspect]);

  return (
    <div className="viewport" ref={host} id="viewport">
      <div className="frame" ref={frame} onDoubleClick={toggleFullscreen}>
        {error && (
          <div className="frame-error" role="alert">
            <p>{error}</p>
            <button className="btn" onClick={() => { setError(''); setAttempt((n) => n + 1); }}>Restart preview</button>
          </div>
        )}
      </div>
      <span className="stats" ref={stats} />
    </div>
  );
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else document.getElementById('viewport')?.requestFullscreen().catch(() => useStore.getState().notify('Fullscreen isn’t available here.', true));
}
