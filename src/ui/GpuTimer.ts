/**
 * Smoothed GPU milliseconds per frame. Frame rate alone can't tell a slow shader from a busy page, so
 * it would lower resolution for the wrong reasons. Reads null where the browser hides GPU timing.
 */
export class GpuTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery[] = [];
  private active = false;
  private avg: number | null = null;
  private samples = 0;
  private skip = 0;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  begin() {
    if (!this.ext || this.pending.length > 4) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.pending.push(q);
    this.active = true;
  }
  end() {
    if (this.active) this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.active = false;
  }
  /** Null until enough frames have been timed. */
  read(): number | null {
    const { gl, ext } = this;
    while (ext && this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift()!;
      const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
      if (gl.getParameter(ext.GPU_DISJOINT_EXT) || this.skip-- > 0) continue;
      this.avg = this.avg === null ? ms : this.avg + (ms - this.avg) * 0.1;
      this.samples++;
    }
    return this.samples > 20 ? this.avg : null;
  }
  /** Forget timings, including queries already in flight at the old size. */
  reset() {
    this.avg = null;
    this.samples = 0;
    this.skip = this.pending.length;
  }
}
