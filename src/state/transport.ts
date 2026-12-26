import { audio } from '../audio/AudioInput';
import { useStore } from './store';

/** Playhead. Lives outside React because it changes every frame. */
export const transport = {
  t: 0,
  /** Advance by wall-clock seconds and return the time to draw. */
  tick(dt: number): number {
    if (useStore.getState().playing) this.t += dt;
    const { loop, duration } = useStore.getState().loop;
    if (loop && this.t >= duration) this.t %= duration;
    return this.t;
  },
  /** Position within the visible timeline window. In free-run mode the window pages forward. */
  position(): number {
    return this.t % useStore.getState().loop.duration;
  },
  seek(x: number) {
    const { loop, duration } = useStore.getState().loop;
    const page = loop ? 0 : Math.floor(this.t / duration) * duration;
    this.t = page + Math.min(Math.max(x, 0), duration - 1e-4);
  },
  setPlaying(playing: boolean) {
    useStore.getState().set({ playing });
    audio.setPlaying(playing);
  },
  toggle() { this.setPlaying(!useStore.getState().playing); },
  restart() {
    this.t = 0;
    audio.seek(0);
  },
};
