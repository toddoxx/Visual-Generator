import type { GeneratorDef } from '../types';
import { buildParams, DIRECTION, floatParam } from '../params';

const fragment = /* glsl */ `
vec3 image(vec2 p){
  p /= u_size;
  vec4 w = fbm4(vec3(p*1.1+2., uTravel), uPeriod, 2.5)-.5;
  p += w.xy*u_flow*.28;
  vec2 q = fold(p);
  float a = radians(u_direction);
  // The constant orbits a small circle, so the shape breathes and returns to its start.
  vec2 c = vec2(.72,.52) + vec2(cos(a),sin(a))*(.06+u_morph*.34) + (.03+.13*u_intensity)*vec2(cos(uAngle), sin(uAngle));
  vec2 z = q*mix(.75, 1.9, u_density);
  float trapC = 1e3, acc = 0., near = 0., glowL = 0., scale = 1.;
  mat2 tw = rot(u_distortion*.55 + w.z*u_distortion*.4);
  float iters = 1.5+u_complexity*1.3;
  for(int i=0;i<14;i++){
    float k = sat(iters-float(i));
    if(k<=0.) break;
    float inv = 1./clamp(dot(z,z), .12, 40.);
    z = mix(z, tw*(abs(z)*inv - c), k);
    scale *= mix(1., inv, k);
    float l = length(z);
    // Distance to an axis, measured back in screen space so filaments keep an even width.
    float dl = abs(z.x*.8+z.y*.6)/max(scale, .4);
    glowL += k*.0035/(dl+.0028)*exp(-float(i)*mix(.05,.4,u_depth));
    if(abs(l-.8)<trapC){ trapC = abs(l-.8); near = float(i); }
    acc += k*exp(-3.2*l);
  }
  acc /= iters*.35;
  float line = min(glowL, 6.), ring = .012/(trapC/max(scale,.6)+.01);
  float body = smoothstep(.3, .9, acc);
  float tex = mix(1., .35+1.3*fbm4(vec3(z*1.5, uTravel), uPeriod, 3.).x, u_texture);
  vec3 hue = pal(near*.13*(.4+u_depth) + acc*.6 + .15*length(p), p);
  float mask = exp(-dot(p,p)*mix(.05,.55,u_depth));
  vec3 col = u_c0*(.1+.6*mask);
  col += mask*tex*(hue*(body*.5+ring*.2) + mix(pal(near*.13+.4,p),u_c4,.3)*line*u_lines*.75 + u_c4*pow(body,5.)*1.6);
  return col;
}`;

export const fractal: GeneratorDef = {
  id: 'fractal',
  name: 'Fractal Bloom',
  category: 'Fractals',
  description: 'Folding orbit fractal, lit from within',
  fragment,
  params: buildParams(
    { c0: '#04021c', c1: '#2a3cff', c2: '#ff3fb0', c3: '#ffb13d', symmetry: 2, speed: 0.8, streaks: 0.3, distortion: 0.25, flow: 0.3, density: 0.45, depth: 0.45, flash: 0.1, texture: 0.3, glow: 0.6, complexity: 3.6 },
    [
      { ...DIRECTION, label: 'Morph direction' } as typeof DIRECTION,
      floatParam('appearance', 'morph', 'Form', [0, 1, 0.01], 0.5, [0.15, 0.85]),
      floatParam('appearance', 'lines', 'Filaments', [0, 1.5, 0.01], 0.6, [0.2, 1.1]),
    ],
  ),
  presets: [
    { name: 'Neon Reliquary', seed: 2, values: {} },
    { name: 'Glacier Lace', seed: 9, values: { c0: '#00101c', c1: '#0a86c9', c2: '#d9fbff', c3: '#4a5cff', morph: 0.25, symmetry: 6, streaks: 0.15, lines: 1 } },
    { name: 'Brass Cathedral', seed: 23, values: { c0: '#0c0300', c1: '#b3441a', c2: '#ffd27a', c3: '#4b0f2c', c4: '#fff3d1', morph: 0.7, direction: 120, streaks: 0.55, texture: 0.6 } },
    { name: 'Toxic Mandala', seed: 37, values: { c0: '#020d05', c1: '#18d44e', c2: '#eaff3b', c3: '#0b5cff', symmetry: 8, morph: 0.6, direction: 260, rotation: 0.5 } },
  ],
};
