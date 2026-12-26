import type { GeneratorDef } from '../types';
import { buildParams, DIRECTION, floatParam } from '../params';

const fragment = /* glsl */ `
vec3 image(vec2 p){
  p = fold(p)/u_size;
  float a = radians(u_direction);
  vec2 d = vec2(cos(a), sin(a));
  float f = mix(.7, 2.2, u_density);
  // Offsetting the looping axis along the direction makes features travel that way.
  float z = uTravel - dot(p,d)*.9;
  float mv = .4+u_intensity*.8;
  vec3 col = u_c0*(.5+.5*exp(-dot(p,p)*.6));
  vec2 carry = vec2(0.);
  float layers = 3.;
  for(int i=0;i<3;i++){
    float fi = float(i), far = fi/layers;
    vec2 s = p*f*(1.+far*u_depth*1.8) + 7.3*fi;
    vec4 w1 = fbm4(vec3(s*.6, z+fi*.37), uPeriod, 2.5)-.5;
    vec2 q = s + w1.xy*u_distortion*3.4 + carry;
    vec4 w2 = fbm4(vec3(q*.9+3., z), uPeriod, 3.)-.5;
    q += w2.zw*u_flow*2.4*mv;
    vec4 n = fbm4(vec3(q, z+w1.z*2.), uPeriod, u_complexity);
    carry = (n.zw-.5)*u_depth*1.5;
    // Smoke body plus caustic filaments where the field folds over itself.
    float body = smoothstep(.5, .82, n.x);
    float ridge = 1.-abs(n.y*2.-1.);
    float fil = pow(ridge, mix(26., 9., u_glow*.4))*u_filaments;
    float fine = mix(1., .3+1.4*n.w, u_texture);
    vec3 hue = pal(n.z*.9 + far*.35 + w2.x*.8, p);
    float haze = mix(1., 1.-far*.6, u_depth);
    col += haze*fine*(hue*body*.7 + mix(hue, u_c4, .5)*fil*(.12+body)*1.1 + u_c4*pow(body,5.)*.9);
  }
  return col;
}`;

export const liquid: GeneratorDef = {
  id: 'liquid',
  name: 'Liquid Light',
  category: 'Organic flow',
  description: 'Smoky light folding through itself',
  fragment,
  params: buildParams(
    { c0: '#03004a', c1: '#2a12ff', c2: '#ff5fe0', c3: '#36d9c8', symmetry: 0, speed: 0.3, streaks: 0.3, glow: 0.8, density: 0.4, flash: 0.1, grain: 0.1 },
    [DIRECTION, floatParam('appearance', 'filaments', 'Filaments', [0, 1.5, 0.01], 0.7, [0.2, 1.2])],
  ),
  presets: [
    { name: 'Violet Smoke', seed: 3, values: {} },
    { name: 'Mint Vapor', seed: 14, values: { c0: '#041d10', c1: '#0c7a4c', c2: '#bfffe2', c3: '#7a1420', c4: '#f2fff8', direction: 200, filaments: 1, distortion: 0.8, saturation: 1.5 } },
    { name: 'Solar Ink', seed: 29, values: { c0: '#0d0208', c1: '#ff4d12', c2: '#ffc04a', c3: '#a01ae0', c4: '#fff6df', density: 0.55, flow: 1.1, direction: 90, streaks: 0.12 } },
    { name: 'Mirror Bloom', seed: 42, values: { c0: '#01081f', c1: '#0077ff', c2: '#c8f3ff', c3: '#ff3d9a', symmetry: 2, streaks: 0.6, distortion: 0.9, density: 0.5 } },
  ],
};
