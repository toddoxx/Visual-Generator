import { useEffect, useRef, useState } from 'react';
import type { VisualDoc } from '../engine/types';
import { randomize, type Scope } from '../state/randomize';
import { useStore } from '../state/store';
import { SCOPES } from './BottomBar';
import { Dialog } from './controls';
import { drawTo } from './offscreen';

const COUNT = 9;
const make = (scope: Scope) => {
  const { doc, locks } = useStore.getState();
  return Array.from({ length: COUNT }, () => randomize(doc, scope, new Set(locks)));
};

export function Variations({ onClose }: { onClose(): void }) {
  const [scope, setScope] = useState<Scope>(useStore.getState().scope);
  const [docs, setDocs] = useState<VisualDoc[]>(() => make(scope));
  const aspect = useStore((s) => s.aspect);
  const loop = useStore((s) => s.loop);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [w, h] = aspect === '16:9' ? [320, 180] : aspect === '1:1' ? [240, 240] : [180, 320];

  // Tiles take turns, three per frame, so nine live previews stay affordable.
  useEffect(() => {
    let raf = 0, i = 0;
    const start = performance.now();
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      for (let k = 0; k < 3; k++, i = (i + 1) % COUNT) {
        const ctx = canvases.current[i]?.getContext('2d');
        if (ctx) drawTo(ctx, docs[i], 1.7 + (now - start) / 1000, loop);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [docs, loop, w, h]);

  return (
    <Dialog title="Variations" onClose={onClose} wide>
      <div className="segments" role="group" aria-label="What to vary">
        {SCOPES.map((s) => (
          <button key={s.id} type="button" aria-pressed={s.id === scope} onClick={() => { setScope(s.id); setDocs(make(s.id)); }}>{s.label}</button>
        ))}
      </div>
      <div className="tiles">
        {docs.map((d, i) => (
          <button key={i} type="button" aria-label={`Use variation ${i + 1}`} onClick={() => { useStore.getState().setDoc(d); onClose(); }}>
            <canvas width={w} height={h} ref={(el) => { canvases.current[i] = el; }} />
          </button>
        ))}
      </div>
      <div className="dialog-foot">
        <p className="note">Locked settings stay the same. Undo brings your current visual back.</p>
        <button type="button" className="btn strong" onClick={() => setDocs(make(scope))}>New set</button>
      </div>
    </Dialog>
  );
}
