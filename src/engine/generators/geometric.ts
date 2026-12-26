import type { GeneratorDef } from '../types';
import { buildParams, floatParam } from '../params';

const fragment = /* glsl */ `
float ngon(vec2 p, float n, float round_){
  float a = atan(p.y,p.x), s = TAU/n;
  float poly = cos(floor(.5+a/s)*s-a)*length(p);
  return mix(poly, length(p), round_);
}
vec3 image(vec2 p){
  p /= u_size;
  vec4 w = fbm4(vec3(p*1.3+4., uTravel), uPeriod, 2.5)-.5;
  p += w.xy*u_flow*.35*(.2+length(p));
  p = fold(p);
  float r0 = length(p)+1e-4;
  // Bend space into a spiral that tightens toward the center.
  p = rot(u_distortion*1.1*log(r0+.08) + w.z*u_distortion*.6)*p;
  float freq = mix(1.6, 6., u_density);
  vec3 col = u_c0*(.2+.9*exp(-r0*1.8));
  float layers = 1.+floor(u_depth*2.99);
  for(float l=0.;l<3.;l++){
    if(l>=layers) break;
    vec2 q = rot(l*PI/u_sides)*p;
    float d = ngon(q, u_sides, u_roundness);
    // Rings recede geometrically; one unit of travel moves every ring onto the next.
    float g = -log(d+.012)*freq*(1.-.22*l) + uTravel + l*.5;
    float id = floor(g), f = fract(g);
    vec4 h = cell(ivec2(int(l)*17+3, 5), int(mod(id, uPeriod)));
    float px = max(fwidth(-log(d+.012)*freq), .002);
    float width = mix(.04, .42, u_thickness)*(.5+h.x);
    float edge = min(f, 1.-f);
    float line = smoothstep(px*1.5, 0., edge-.02);
    float band = smoothstep(px, -px, abs(f-.5)-width*.5);
    float segs = floor(u_complexity*4.)*2.;
    float a = atan(q.y,q.x)/TAU+.5;
    float sid = floor(a*segs);
    vec4 hs = cell(ivec2(int(sid)+40, int(l)*9), int(mod(id, uPeriod)));
    float on = mix(1., step(.45, hs.x), u_breakup);
    float tex = mix(1., .35+1.3*fbm4(vec3(q*6., uTravel), uPeriod, 3.).x, u_texture);
    vec3 hue = pal(h.y*.7 + hs.y*.25*u_breakup + l*.2, p);
    float fade = smoothstep(.0,.25,r0)*(1.-.3*l);
    float hot = step(.82, hs.z);
    col += fade*tex*on*(hue*band*(.35+1.1*f) + mix(hue,u_c4,.9)*band*hot*1.8);
    col += fade*mix(hue,u_c4,.35)*line*1.5*u_outline;
  }
  col += u_c4*exp(-r0*r0*70.)*1.6;
  return col;
}`;

export const geometric: GeneratorDef = {
  id: 'geometric',
  name: 'Geometric Warp',
  category: 'Geometry',
  description: 'Broken polygon rings spiralling to a point',
  fragment,
  params: buildParams(
    { c0: '#05051c', c1: '#1f4dff', c2: '#22e0ff', c3: '#ff4a8d', symmetry: 0, speed: 0.6, rotation: 0.2, streaks: 0.35, distortion: 0.35, flow: 0.2, texture: 0.25, flash: 0.1, glow: 0.7 },
    [
      floatParam('appearance', 'sides', 'Sides', [3, 12, 1], 6, [3, 8]),
      floatParam('appearance', 'roundness', 'Roundness', [0, 1, 0.01], 0, [0, 0.5]),
      floatParam('appearance', 'thickness', 'Band width', [0, 1, 0.01], 0.55, [0.2, 0.9]),
      floatParam('appearance', 'breakup', 'Breakup', [0, 1, 0.01], 1, [0.3, 1]),
      floatParam('appearance', 'outline', 'Outlines', [0, 1, 0.01], 0.5, [0, 0.9]),
    ],
  ),
  presets: [
    { name: 'Hex Descent', seed: 5, values: {} },
    { name: 'Triangle Choir', seed: 12, values: { c0: '#10020f', c1: '#ff2e63', c2: '#ffb199', c3: '#6a2cff', sides: 3, symmetry: 2, distortion: 0.15, density: 0.35 } },
    { name: 'Signal Rings', seed: 27, values: { c0: '#000b0a', c1: '#00c78a', c2: '#e8fff4', c3: '#146cff', roundness: 1, breakup: 1, thickness: 0.35, density: 0.65, outline: 0.15 } },
    { name: 'Square Vortex', seed: 40, values: { c0: '#0a0400', c1: '#ff7a00', c2: '#ffe08a', c3: '#d01257', sides: 4, distortion: 1.1, streaks: 0.6, rotation: -0.4 } },
  ],
};
