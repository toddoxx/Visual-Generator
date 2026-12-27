import { useEffect, useRef } from 'react';
import { MAX_DURATION, MIN_DURATION } from '../state/presets';
import type { Scope } from '../state/randomize';
import { useStore } from '../state/store';
import { transport } from '../state/transport';
import { IconButton, Menu, MenuItem, NumberField } from './controls';
import { Icon } from './icons';

export const SCOPES: { id: Scope; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'colors', label: 'Colors only' },
  { id: 'movement', label: 'Movement only' },
  { id: 'shapes', label: 'Shapes and textures' },
];

/** 1:05 */
export const clock = (t: number) => `${Math.floor(Math.round(t) / 60)}:${String(Math.round(t) % 60).padStart(2, '0')}`;
const fineClock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

function Timeline() {
  const range = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const { duration, loop } = useStore((s) => s.loop);
  useEffect(() => {
    let raf = 0, shown = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const x = transport.position(), el = range.current!;
      const v = x.toFixed(2);
      if (shown !== v) { shown = v; el.value = v; el.style.setProperty('--b', `${(x / duration) * 100}%`); }
      const text = fineClock(loop ? x : transport.t);
      if (time.current!.textContent !== text) time.current!.textContent = text;
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [duration, loop]);
  return (
    <div className="timeline">
      <span className="time" ref={time} />
      <input ref={range} type="range" aria-label="Timeline" min={0} max={duration} step={0.01} defaultValue={0}
        onInput={(e) => transport.seek(Number(e.currentTarget.value))} />
      <span className="time dim">{fineClock(duration)}</span>
    </div>
  );
}

export function BottomBar({ onVariations, onExport, onStill }: { onVariations(): void; onExport(): void; onStill(): void }) {
  const playing = useStore((s) => s.playing);
  const loop = useStore((s) => s.loop);
  const scope = useStore((s) => s.scope);
  const s = useStore.getState();
  return (
    <footer className="bottom">
      <Timeline />
      <div className="bar">
        <div className="bar-group">
          <IconButton icon="restart" label="Back to start" onClick={() => transport.restart()} />
          <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={() => transport.toggle()} />
          <IconButton icon="loop" label={loop.loop ? 'Seamless loop is on' : 'Seamless loop is off: motion runs on without repeating'} active={loop.loop}
            onClick={() => { transport.t = transport.position(); s.setLoop({ loop: !loop.loop }); }} />
          <label className="length"><span>Length</span>
            <NumberField label="Length in seconds" value={loop.duration} min={MIN_DURATION} max={MAX_DURATION} step={0.5} unit=" s" onCommit={(duration) => s.setLoop({ duration })} />
          </label>
        </div>
        <div className="bar-group center">
          <div className="randomize">
            <button type="button" onClick={() => s.randomize()} title="Randomize (R)">Randomize<small>{SCOPES.find((x) => x.id === scope)!.label}</small></button>
            <Menu up label="Choose what to randomize" trigger={<Icon name="down" />}>
              {SCOPES.map((x) => <MenuItem key={x.id} checked={x.id === scope} onClick={() => { s.set({ scope: x.id }); s.randomize(x.id); }}>{x.label}</MenuItem>)}
            </Menu>
          </div>
          <button type="button" className="btn" onClick={onVariations}><Icon name="grid" />Variations</button>
        </div>
        <div className="bar-group end">
          <button type="button" className="btn" onClick={onStill}><Icon name="camera" />Still</button>
          <button type="button" className="btn strong" onClick={onExport}>Export video</button>
        </div>
      </div>
    </footer>
  );
}
