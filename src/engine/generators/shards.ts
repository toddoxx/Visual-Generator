import type { GeneratorDef } from '../types';
import { buildParams, DEBRIS, floatParam } from '../params';

const fragment = /* glsl */ `
vec3 image(vec2 p){
  p /= u_size;
  vec2 q = fold(p);
  vec2 e = q*vec2(.62, 1.);
  float r = length(e)+1e-4;
  float lz = -log(r+.05)*mix(.6, 2., u_depth);
  vec4 w = fbm4(vec3(q*1.2+9., lz*.5+uTravel), uPeriod, 2.5)-.5;
  vec2 dir = normalize(e + w.xy*u_distortion*r*.6);
  lz += w.z*u_flow;

  // A glowing volume that falls off to black at the frame edge.
  vec3 col = u_c0*(.06 + 2.2*u_field*exp(-r*r*1.7)*(.75+.6*w.w));
  vec4 n = fbm4(vec3(dir*mix(2.5,7.,u_density) + 4., lz*.35+uTravel), uPeriod, u_complexity);
  float ray = smoothstep(.5, .85, n.x)*mix(1., .2+1.6*n.w, u_texture);
  col += pal(n.y+.15*lz, p)*ray*smoothstep(.1,.8,r)*1.5;

  // Dust: one point per lattice cell on receding shells.
  float shells = 1.+floor(u_density*3.99);
  for(float i=0.;i<4.;i++){
    if(i>=shells) break;
    float g = -log(r+.015)*3.5 + uTravel + i*.37;
    float ring = floor(g), a = atan(e.y,e.x)/TAU+.5;
    float cells = 18.+i*11.;
    vec2 id = vec2(floor(a*cells), mod(ring, uPeriod));
    vec4 h = cell(ivec2(id)+int(i)*31, int(id.y));
    vec2 c = vec2(fract(a*cells), fract(g))-.25-.5*h.xy;
    float m = exp(-dot(c,c)*mix(180., 50., h.z))*step(.45, h.w);
    col += mix(pal(h.z, p), u_c4, .6)*m*3.*u_dust*smoothstep(1.3,.1,r);
  }
  return col;
}`;

export const shards: GeneratorDef = {
  id: 'shards',
  name: 'Shard Field',
  category: 'Particles',
  description: 'Glass, squares and rings flying out of deep color',
  fragment,
  debris: true,
  params: buildParams(
    { c0: '#0508c8', c1: '#1a5cff', c2: '#ff4fb4', c3: '#19e0d0', c4: '#ffffff', speed: 0.7, streaks: 0.35, glow: 0.8, flash: 0.15, vignette: 0.45 },
    [
      ...DEBRIS.map((p) => (p.id === 'debris' ? { ...p, default: 0.62, rand: [0.4, 0.95] } as typeof p : p)),
      floatParam('appearance', 'field', 'Core field', [0, 1.5, 0.01], 0.7, [0.3, 1.1]),
      floatParam('appearance', 'dust', 'Dust', [0, 1, 0.01], 0.6, [0.2, 1]),
    ],
  ),
  presets: [
    { name: 'Deep Blue Vault', seed: 6, values: {} },
    { name: 'Ultraviolet Drift', seed: 18, values: { c0: '#3a05b0', c1: '#7c2bff', c2: '#ff3a86', c3: '#ff9bea', speed: 0.4, debrisSize: 1.5, squares: 1, rings: 0.1 } },
    { name: 'Halo Stack', seed: 33, values: { c0: '#002b3f', c1: '#00a3c4', c2: '#e6ff6a', c3: '#4dffb8', shards: 0, squares: 0.15, rings: 1, debrisSize: 1.7, debris: 0.45 } },
    { name: 'Ember Storm', seed: 51, values: { c0: '#3a0500', c1: '#ff3c00', c2: '#ffb347', c3: '#ff0f5b', c4: '#fff2d6', rings: 0, squares: 0.8, shards: 0.5, speed: 1.3, streaks: 0.6 } },
  ],
};
