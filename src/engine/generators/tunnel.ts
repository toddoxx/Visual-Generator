import type { GeneratorDef } from '../types';
import { buildParams, DEBRIS, floatParam } from '../params';

const fragment = /* glsl */ `
// Prismatic beams: a broad mask filled with fine parallel lines, sampled per channel at slightly
// different angles so each beam splits into colored threads.
vec3 beams(vec2 dir, float lz, float cut){
  vec3 s;
  float dens = mix(1.6, 4.5, u_density);
  for(int k=0;k<3;k++){
    vec2 d = rot((float(k)-1.)*.03*(.25+u_fringe*2.5))*dir;
    vec4 a = noise4(vec3(d*dens+3.1, lz*.28+uTravel), uPeriod);
    vec4 b = noise4(vec3(d*dens*15., lz*.06+uTravel), uPeriod);
    float m = smoothstep(cut, cut+.3, a.x);
    s[k] = m*mix(1., smoothstep(.45,.8,b.x)*2.1, .5+.5*u_texture);
  }
  return s;
}

vec3 image(vec2 p){
  p -= vec2(u_centerX, u_centerY);
  p /= u_size;
  vec2 q = fold(p);
  vec2 e = q*vec2(.68, 1.);
  float r = length(e)+1e-4;
  float lz = -log(r+.035)*mix(.7, 2.2, u_depth);

  // Domain warp, stronger away from the core so the vanishing point stays put.
  vec4 w = fbm4(vec3(q*1.4+5., lz*.5+uTravel), uPeriod, 3.)-.5;
  vec2 dir = normalize(e + w.xy*u_distortion*(.25+r)*.9);
  vec2 straight = normalize(e + w.xy*u_distortion*r*.22);
  lz += w.z*u_flow*1.3;

  // Two walls of ragged silhouettes at different depths.
  float oct = u_complexity;
  float thr = mix(.68, .46, u_density);
  vec3 col = u_c0*(.1+1.6*exp(-r*2.4));
  for(int i=0;i<2;i++){
    float fi = float(i);
    vec2 a = dir*(2.3+fi*1.6) + .16*lz*vec2(.6,-.35) + 11.*fi;
    vec4 n = fbm4(vec3(a, lz*(.55+.4*fi)+uTravel), uPeriod, oct);
    float v = n.x + (n.y-.5)*u_texture*.35;
    float body = smoothstep(thr, thr+.17, v);
    float rim = smoothstep(thr-.05, thr+.01, v)*(1.-smoothstep(thr+.01, thr+.09, v));
    vec3 hue = pal(n.z*.9+.12*lz+fi*.35, p);
    float haze = mix(1., exp(-max(lz,0.)*.25), u_depth);
    // Rims burn in the accent; bodies climb from color to clipped highlight.
    float grain = mix(1., .45+1.1*n.w, .5+.5*u_texture);
    vec3 wall = u_c3*rim*.4*grain + hue*body*.42*grain + mix(hue,u_c4,.6)*smoothstep(thr+.13, thr+.3, v)*2.4;
    col += wall*(1.-.45*fi)*haze*smoothstep(0., .25, r)*u_walls;
  }

  // Beams ignore the mirror by the chosen amount, as in the reference.
  vec2 ed = normalize(p*vec2(.68,1.)+1e-5);
  float cut = mix(.68, .5, u_rays);
  vec3 bs = beams(straight, lz, cut), ba = beams(ed, lz+4., cut);
  vec3 b = mix(bs, ba, u_asymmetry);
  float reach = smoothstep(.06, .45, r)*(1.+.5*r);
  col += b*(pal(.1*lz+w.w*.8, p)*1.7 + u_c4*.22)*reach*u_rays*1.7;

  // A jeweled lattice crowds the vanishing point: small hard-edged cells, dark gaps between them.
  float ln = -log(r+.012);
  vec4 d = fbm4(vec3(dir*5.+q*9., ln*3.5+uTravel), uPeriod, min(oct,4.));
  float reachIn = exp(-r*mix(9., 3.6, u_core));
  float jewel = smoothstep(.5,.6,d.x), gap = smoothstep(.42,.52,d.z);
  col *= mix(1., .25+.75*gap, reachIn);
  col += mix(pal(d.y*1.6+.3, p), u_c4, .35+.4*smoothstep(.6,.75,d.x))*jewel*gap*reachIn*(1.+5.*u_core);
  col += u_c4*exp(-r*r*mix(260., 40., u_core))*u_core*4.;
  return col;
}`;

export const tunnel: GeneratorDef = {
  id: 'tunnel',
  name: 'Hyperlight Tunnel',
  category: 'Radial light',
  description: 'Mirrored light rushing out of a burning core',
  fragment,
  debris: true,
  params: buildParams({}, [
    floatParam('appearance', 'rays', 'Light beams', [0, 1, 0.01], 0.6, [0.3, 1]),
    floatParam('appearance', 'walls', 'Tunnel walls', [0, 1.5, 0.01], 0.8, [0.45, 1.1]),
    floatParam('appearance', 'core', 'Core brightness', [0, 1, 0.01], 0.45, [0.1, 0.55]),
    ...DEBRIS,
    floatParam('appearance', 'asymmetry', 'Beam asymmetry', [0, 1, 0.01], 0.7, [0.2, 1], { advanced: true }),
    floatParam('movement', 'centerX', 'Vanishing point X', [-1, 1, 0.01], 0, [-0.15, 0.15], { advanced: true }),
    floatParam('movement', 'centerY', 'Vanishing point Y', [-1, 1, 0.01], 0, [-0.15, 0.15], { advanced: true }),
  ]),
  presets: [
    { name: 'Hyperlight', seed: 8, values: {} },
    { name: 'Cyan Rush', seed: 8, values: { c0: '#01010f', c1: '#0a1cff', c2: '#7a3cff', c3: '#12d6c0', c4: '#ffffff' } },
    { name: 'Magenta Slipstream', seed: 77, values: { c0: '#07031a', c1: '#a12be0', c2: '#ff8ff0', c3: '#0c8fb5', c4: '#ffffff', symmetry: 0, asymmetry: 0, streaks: 1, walls: 1, distortion: 0.2, core: 0.2, debris: 0.03, density: 0.62 } },
    { name: 'Crystal Drive', seed: 4, values: { c0: '#0204a8', c1: '#0a1cff', c2: '#1488ff', c3: '#ff4fc0', c4: '#ffffff', walls: 0.22, rays: 0.35, core: 0.15, debris: 0.75, flash: 0.15, glow: 0.9, streaks: 0.5, density: 0.4 } },
    { name: 'Burnt Umber', seed: 5, values: { c0: '#120402', c1: '#6e1a10', c2: '#c98a4a', c3: '#1f8a56', c4: '#fff3dc', density: 0.55, texture: 0.8, rays: 0.45, gradientAmount: 0.1, colorCycle: 0.1 } },
    { name: 'White-out', seed: 31, values: { c0: '#0a0830', c1: '#ff8a1f', c2: '#ffe9b0', c3: '#1b34ff', c4: '#ffffff', density: 0.75, brightness: 1.35, core: 0.8, flash: 0.35, debris: 0.1 } },
  ],
};
