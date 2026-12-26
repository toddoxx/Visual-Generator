import * as THREE from 'three';
import {
  BLUR_FRAG, DEBRIS_FRAG, DEBRIS_VERT, DOWN_FRAG, FINISH_FRAG, FRAME_UNIFORMS, GENERATOR_MAIN, HEAD, LIB,
  PALETTE, STREAK_FRAG, UP_FRAG, VERT, uniformDecls,
} from './glsl';
import { getGenerator } from './generators';
import { computeTiming } from './timing';
import { SILENCE, type AudioLevels, type GeneratorDef, type LoopSettings, type VisualDoc } from './types';

const BLOOM_LEVELS = 6;
const MAX_DEBRIS = 900;

type Uniforms = Record<string, THREE.IUniform>;
type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** mulberry32 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Program {
  def: GeneratorDef;
  uniforms: Uniforms;
  image: THREE.RawShaderMaterial;
  finish: THREE.RawShaderMaterial;
  debris?: THREE.RawShaderMaterial;
}

/**
 * Draws one frame of a visual at a given time. Holds no animation state: the same arguments always
 * give the same pixels, which is what makes scrubbing, looping and export agree.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  onError?: (message: string) => void;
  private camera = new THREE.OrthographicCamera();
  private screen: THREE.Mesh;
  private screenScene = new THREE.Scene();
  private debrisMesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private debrisScene = new THREE.Scene();
  private noise: THREE.DataTexture;
  private programs = new Map<string, Program>();
  private streak = this.post(STREAK_FRAG, { uLen: 0, uSoft: 0, uCenter: new THREE.Vector2() });
  private blur = this.post(BLUR_FRAG, { uStep: new THREE.Vector2() });
  private down = this.post(DOWN_FRAG, { uTexel: new THREE.Vector2(), uFirst: 0 });
  private up = this.post(UP_FRAG, { tB: null, uTexel: new THREE.Vector2(), uSpread: 0.6 });
  private rt: Record<string, THREE.WebGLRenderTarget> = {};
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private width = 0;
  private height = 0;

  constructor(canvas: Canvas) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, depth: false, stencil: false, alpha: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: true,
    });
    if (!this.renderer.extensions.has('EXT_color_buffer_float') && !this.renderer.extensions.has('EXT_color_buffer_half_float')) {
      throw new Error('This graphics card does not support the high-precision render targets the studio needs.');
    }
    this.renderer.autoClear = false;
    this.renderer.debug.onShaderError = (gl, _p, vs, fs) => {
      const log = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || 'unknown error';
      this.onError?.(`A shader failed to compile: ${log.slice(0, 400)}`);
      console.error(log);
    };

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.screen = new THREE.Mesh(tri);
    this.screen.frustumCulled = false;
    this.screenScene.add(this.screen);

    const r = rng(1234);
    const data = new Float32Array(256 * 256 * 4).map(() => r());
    this.noise = new THREE.DataTexture(data, 256, 256, THREE.RGBAFormat, THREE.FloatType);
    this.noise.needsUpdate = true;
    this.black.needsUpdate = true;

    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEBRIS * 4), 4));
    quad.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEBRIS * 4), 4));
    this.debrisMesh = new THREE.Mesh(quad);
    this.debrisMesh.frustumCulled = false;
    this.debrisScene.add(this.debrisMesh);
  }

  private debrisSeed = NaN;
  private seedDebris(seed: number) {
    if (seed === this.debrisSeed) return;
    this.debrisSeed = seed;
    const r = rng(seed * 7919 + 5);
    for (const name of ['aA', 'aB']) {
      const attr = this.debrisMesh.geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
      for (let i = 0; i < attr.array.length; i++) attr.array[i] = r();
      attr.needsUpdate = true;
    }
  }

  private post(fragment: string, extra: Record<string, unknown>): THREE.RawShaderMaterial {
    const uniforms: Uniforms = { tA: { value: null } };
    for (const [k, v] of Object.entries(extra)) uniforms[k] = { value: v };
    return this.material(`${HEAD}\n${fragment}`, uniforms);
  }

  private material(fragmentShader: string, uniforms: Uniforms, vertexShader = `${HEAD}\n${VERT}`) {
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    });
  }

  private program(id: string): Program {
    const cached = this.programs.get(id);
    if (cached) return cached;
    const def = getGenerator(id);
    const uniforms: Uniforms = {
      uRes: { value: new THREE.Vector2() }, uSway: { value: new THREE.Vector2() }, uSeed: { value: new THREE.Vector2() },
      uAudio: { value: new THREE.Vector3() }, uNoise: { value: this.noise },
      tA: { value: null }, tStreak: { value: null }, tBloom: { value: null },
      uCenter: { value: new THREE.Vector2() }, uGrainSeed: { value: 0 },
    };
    for (const k of ['uTravel', 'uPeriod', 'uDebris', 'uSpin', 'uColorPhase', 'uAngle', 'uFlash']) uniforms[k] = { value: 0 };
    for (const p of def.params) uniforms[`u_${p.id}`] = { value: p.type === 'color' ? new THREE.Color() : 0 };
    const head = [HEAD, uniformDecls(def.params), FRAME_UNIFORMS].join('\n');
    const program: Program = {
      def,
      uniforms,
      image: this.material([head, PALETTE, LIB, def.fragment, GENERATOR_MAIN].join('\n'), uniforms),
      finish: this.material([head, 'float sat(float x){ return clamp(x,0.,1.); }', FINISH_FRAG].join('\n'), uniforms),
    };
    if (def.debris) {
      program.debris = this.material([head, PALETTE, DEBRIS_FRAG].join('\n'), uniforms, `${head}\n${DEBRIS_VERT}`);
      program.debris.transparent = true;
      program.debris.blending = THREE.CustomBlending;
      program.debris.blendSrc = THREE.OneFactor;
      program.debris.blendDst = THREE.OneFactor;
      program.debris.side = THREE.DoubleSide;
    }
    this.programs.set(id, program);
    return program;
  }

  private target(name: string, w: number, h: number) {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    let t = this.rt[name];
    if (!t) {
      t = this.rt[name] = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      });
    } else if (t.width !== w || t.height !== h) t.setSize(w, h);
    return t;
  }

  private draw(material: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.screen.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.screenScene, this.camera);
  }

  setSize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
  }

  /** `supersample` renders the image pass larger than the output for cleaner edges. */
  render(doc: VisualDoc, t: number, loop: LoopSettings, audio: AudioLevels = SILENCE, supersample = 1) {
    const { width: w, height: h } = this;
    if (!w || !h) return;
    const prog = this.program(doc.generatorId);
    const u = prog.uniforms;
    const num = (id: string) => {
      const v = doc.values[id];
      return typeof v === 'number' ? v : Number(prog.def.params.find((p) => p.id === id)?.default ?? 0);
    };
    for (const p of prog.def.params) {
      const v = doc.values[p.id] ?? p.default;
      if (p.type === 'color') (u[`u_${p.id}`].value as THREE.Color).set(v as string);
      else u[`u_${p.id}`].value = v;
    }
    const time = computeTiming({
      ...loop, t, seed: doc.seed, speed: num('speed'), rotation: num('rotation'), colorCycle: num('colorCycle'),
      flashRate: num('flashRate'), randomness: num('randomness'), intensity: num('intensity'),
    });
    u.uTravel.value = time.travel;
    u.uPeriod.value = time.period;
    u.uDebris.value = time.debris;
    u.uSpin.value = time.spin;
    u.uColorPhase.value = time.colorPhase;
    u.uAngle.value = time.angle;
    u.uFlash.value = time.flash;
    u.uSway.value.set(...time.sway);
    const bass = audio.bass * num('audioBass'), mid = audio.mid * num('audioMid'), treble = audio.treble * num('audioTreble');
    u.uAudio.value.set(bass, mid, treble);
    u.u_distortion.value = num('distortion') + mid * 0.7;
    u.uSeed.value.set((doc.seed * 73) & 255, (doc.seed * 179 + (doc.seed >> 8)) & 255);
    const lt = loop.loop ? t % loop.duration : t % 60;
    u.uGrainSeed.value = Math.floor(lt * 24);

    const max = this.renderer.capabilities.maxTextureSize;
    const ss = Math.min(supersample, max / Math.max(w, h));
    let scene = this.target('scene', w * ss, h * ss);
    u.uRes.value.set(scene.width, scene.height);
    this.draw(prog.image, scene);
    if (prog.debris) {
      const count = Math.round(num('debris') ** 1.5 * MAX_DEBRIS);
      if (count > 0) {
        this.seedDebris(doc.seed);
        this.debrisMesh.geometry.instanceCount = count;
        this.debrisMesh.material = prog.debris;
        this.renderer.render(this.debrisScene, this.camera);
      }
    }

    const hw = w / 2, hh = h / 2;
    const blur = num('blur');
    if (blur > 0) {
      const a = this.target('blurA', hw, hh), b = this.target('blurB', hw, hh);
      const step = (blur * blur * 0.12 + blur * 0.01) / 12;
      const s = this.blur.uniforms.uStep.value as THREE.Vector2, m = Math.min(w, h);
      this.blur.uniforms.tA.value = scene.texture;
      this.draw(this.blur, (s.set((step * m) / w, 0), a));
      this.blur.uniforms.tA.value = a.texture;
      this.draw(this.blur, (s.set(0, (step * m) / h), b));
      scene = b;
    }

    // The vanishing point follows camera sway.
    const m = Math.min(w, h);
    const cx = 0.5 + (time.sway[0] * m) / w / 2, cy = 0.5 + (time.sway[1] * m) / h / 2;
    u.uCenter.value.set(cx, cy);
    if (num('streaks') > 0) {
      const a = this.target('streakA', hw, hh), b = this.target('streakB', hw, hh);
      const su = this.streak.uniforms;
      su.uCenter.value.set(cx, cy);
      su.tA.value = scene.texture; su.uLen.value = 0.62; su.uSoft.value = 0.85;
      this.draw(this.streak, a);
      su.tA.value = a.texture; su.uLen.value = 0.62 / 15; su.uSoft.value = 0;
      this.draw(this.streak, b);
      u.tStreak.value = b.texture;
    } else u.tStreak.value = this.black;

    if (num('glow') > 0) {
      const mips: THREE.WebGLRenderTarget[] = [];
      let src = scene;
      const du = this.down.uniforms;
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        const dst = this.target(`down${i}`, w / 2 ** (i + 1), h / 2 ** (i + 1));
        du.tA.value = src.texture; du.uTexel.value.set(1 / src.width, 1 / src.height); du.uFirst.value = i ? 0 : 1;
        this.draw(this.down, dst);
        mips.push((src = dst));
      }
      const uu = this.up.uniforms;
      for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
        const dst = this.target(`up${i}`, mips[i].width, mips[i].height);
        uu.tA.value = mips[i].texture; uu.tB.value = src.texture; uu.uTexel.value.set(1 / src.width, 1 / src.height);
        this.draw(this.up, dst);
        src = dst;
      }
      u.tBloom.value = src.texture;
    } else u.tBloom.value = this.black;

    u.tA.value = scene.texture;
    u.uRes.value.set(w, h);
    this.draw(prog.finish, null);
    // Unbind so the next frame can write these targets without a feedback warning.
    u.tA.value = u.tStreak.value = u.tBloom.value = null;
  }

  dispose() {
    for (const t of Object.values(this.rt)) t.dispose();
    for (const p of this.programs.values()) { p.image.dispose(); p.finish.dispose(); p.debris?.dispose(); }
    for (const m of [this.streak, this.blur, this.down, this.up]) m.dispose();
    this.noise.dispose();
    this.black.dispose();
    this.screen.geometry.dispose();
    this.debrisMesh.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
