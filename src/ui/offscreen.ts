import { useEffect, useState } from 'react';
import { Engine } from '../engine/Engine';
import type { LoopSettings, VisualDoc } from '../engine/types';

let engine: Engine | null = null;
let gl: HTMLCanvasElement | null = null;

/** One shared background engine draws every thumbnail and variation tile. */
export function drawTo(ctx: CanvasRenderingContext2D, doc: VisualDoc, t: number, loop: LoopSettings) {
  if (!engine || engine.renderer.getContext().isContextLost()) {
    gl = document.createElement('canvas');
    engine = new Engine(gl);
  }
  const { width, height } = ctx.canvas;
  engine.setSize(width, height);
  engine.render(doc, t, loop);
  ctx.drawImage(gl!, 0, 0);
}

const W = 208, H = 117;
const cache = new Map<string, string>();
const queue: { key: string; doc: VisualDoc; done: ((url: string) => void)[] }[] = [];
let running = false;

function pump() {
  const job = queue.shift();
  if (!job) { running = false; return; }
  running = true;
  try {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    drawTo(c.getContext('2d')!, job.doc, 1.7, { loop: true, duration: 8 });
    const url = c.toDataURL('image/jpeg', 0.85);
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
    cache.set(job.key, url);
    job.done.forEach((f) => f(url));
  } catch (e) {
    console.error('Thumbnail failed', e);
  }
  setTimeout(pump, 16);
}

export function useThumb(doc: VisualDoc): string | undefined {
  const key = JSON.stringify(doc);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (cache.has(key)) return;
    const done = () => redraw((n) => n + 1);
    let job = queue.find((j) => j.key === key);
    if (job) job.done.push(done);
    else {
      job = { key, doc: JSON.parse(key) as VisualDoc, done: [done] };
      queue.push(job);
      if (!running) { running = true; setTimeout(pump, 200); }
    }
    return () => { job.done = job.done.filter((f) => f !== done); };
  }, [key]);
  return cache.get(key);
}
