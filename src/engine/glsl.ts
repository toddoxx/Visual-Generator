import type { ParamDef } from './types';

export const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;

export const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;`;

export function uniformDecls(params: ParamDef[]): string {
  return params.map((p) => `uniform ${p.type === 'color' ? 'vec3' : 'float'} u_${p.id};`).join('\n');
}

export const FRAME_UNIFORMS = /* glsl */ `
uniform vec2 uRes;
uniform float uTravel, uPeriod, uDebris, uSpin, uColorPhase, uAngle, uFlash;
uniform vec2 uSway;
uniform vec3 uAudio;      // bass, mid, treble, already scaled by sensitivity
uniform vec2 uSeed;       // integer offsets into the noise lattice
uniform sampler2D uNoise;`;

export const PALETTE = /* glsl */ `
// Walks primary -> secondary -> accent and wraps.
vec3 pal(float t, vec2 p){
  float a = radians(u_gradientAngle);
  t += u_gradientAmount*.5*dot(p, vec2(cos(a), sin(a))) + uColorPhase + uFlash*u_flash*.3;
  t = fract(t)*3.;
  float i = floor(t), w = mix(.02, .5, u_colorBlend);
  float f = smoothstep(.5-w, .5+w, t-i);
  vec3 x = i<.5 ? u_c1 : i<1.5 ? u_c2 : u_c3;
  vec3 y = i<.5 ? u_c2 : i<1.5 ? u_c3 : u_c1;
  return mix(x, y, f);
}`;

/** Library shared by every generator. */
export const LIB = /* glsl */ `
#define PI 3.14159265
#define TAU 6.2831853
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float sat(float x){ return clamp(x,0.,1.); }

vec4 cell(ivec2 xy, int z){
  xy += ivec2(uSeed) + z*ivec2(37,113);
  return texelFetch(uNoise, xy & 255, 0);
}
// Four independent value-noise fields. z repeats every 'per' units, which is what closes loops.
vec4 noise4(vec3 p, float per){
  vec3 i = floor(p), f = p-i;
  f = f*f*f*(f*(f*6.-15.)+10.);
  ivec2 k = ivec2(i.xy);
  int z0 = int(mod(i.z, per)), z1 = int(mod(i.z+1., per));
  ivec2 e = ivec2(0,1);
  vec4 a = mix(mix(cell(k,z0), cell(k+e.yx,z0), f.x), mix(cell(k+e.xy,z0), cell(k+e.yy,z0), f.x), f.y);
  vec4 b = mix(mix(cell(k,z1), cell(k+e.yx,z1), f.x), mix(cell(k+e.xy,z1), cell(k+e.yy,z1), f.x), f.y);
  return mix(a, b, f.z);
}
// Octave count is fractional so Complexity fades detail in rather than popping.
vec4 fbm4(vec3 p, float per, float oct){
  vec4 s = vec4(0.); float a = 1., n = 0.;
  for(int i=0;i<6;i++){
    float w = sat(oct-float(i));
    if(w<=0.) break;
    s += a*w*noise4(p, per); n += a*w;
    p.xy = rot(.65)*p.xy*2.03 + 17.3; p.z *= 2.; per *= 2.; a *= .5;
  }
  return s/n;
}
vec2 fold(vec2 p){
  float n = u_symmetry;
  if(n<.5) return p;
  if(n<1.5) return vec2(abs(p.x), p.y);
  if(n<2.5) return abs(p);
  float a = atan(p.y,p.x), s = TAU/n;
  a = abs(mod(a+.5*s, s)-.5*s);
  return length(p)*vec2(cos(a), sin(a));
}`;

export const GENERATOR_MAIN = /* glsl */ `
in vec2 vUv;
out vec4 outColor;
void main(){
  vec2 p = (vUv*2.-1.)*uRes/min(uRes.x,uRes.y);
  p = rot(uSpin)*(p-uSway);
  p *= 1.-.18*uAudio.x;
  vec3 c = image(p);
  outColor = vec4(max(mix(c, u_c0, u_transparency), 0.), 1.);
}`;

/* ---------- debris layer ---------- */

export const DEBRIS_VERT = /* glsl */ `
in vec3 position;
in vec4 aA, aB;
out vec2 vQ;
flat out float vKind, vRnd;
out float vFade;
out vec2 vPos;
#define TAU 6.2831853
void main(){
  float trips = 1. + floor(aA.w*(1.+u_randomness*1.99));
  float z = fract(aA.x + uDebris*trips);      // 0 far, 1 at the camera
  float persp = .11/(1.06-z);
  float ang = aA.y*TAU;
  vec2 dir = vec2(cos(ang)*1.35, sin(ang));
  vec2 pos = dir*mix(.22, 1.5, sqrt(aA.z))*persp*(1.+1.2*u_depth);

  float s = u_shards+1e-4, q = u_squares, g = u_rings, k = aB.x*(s+q+g);
  vKind = k<s ? 0. : k<s+q ? 1. : 2.;
  float size = .13*persp*(.4+aB.y)*u_debrisSize*u_size;
  vec2 ext; float a;
  if(vKind<.5){ ext = vec2(3.4, 1.1)*size; a = ang + (aB.z-.5)*.5; }
  else if(vKind<1.5){ ext = vec2(.8, .6)*size; a = (aB.z-.5)*.3; }
  else { ext = vec2(1., 1.5)*size*.8; a = aB.z*TAU*.15 + z*TAU*.25; }
  // Fast debris smears along its path.
  if(vKind<1.5) ext.x *= 1. + .8*persp*abs(sign(u_speed));

  vec2 l = position.xy*ext;
  float c = cos(a), sn = sin(a);
  vec2 p = pos + vec2(c*l.x-sn*l.y, sn*l.x+c*l.y);
  vPos = p; vQ = position.xy; vRnd = aB.w;
  vFade = smoothstep(0., .25, z)*(1.-smoothstep(.86, .99, z));

  // Inverse of the transform in GENERATOR_MAIN so debris and tunnel move together.
  p /= 1.-.18*uAudio.x;
  float cs = cos(uSpin), si = sin(uSpin);
  p = mat2(cs,si,-si,cs)*p + uSway;
  gl_Position = vec4(p*min(uRes.x,uRes.y)/uRes, 0., 1.);
}`;

export const DEBRIS_FRAG = /* glsl */ `
in vec2 vQ;
flat in float vKind, vRnd;
in float vFade;
in vec2 vPos;
out vec4 outColor;
void main(){
  vec3 tint = pal(vRnd*.9, vPos);
  vec3 col;
  if(vKind<.5){
    // Wedge of glass: narrow toward the center, bright on one edge.
    float w = mix(.22, 1., vQ.x*.5+.5)*.9;
    float y = vQ.y/w;
    float m = smoothstep(1., .94, abs(y))*smoothstep(1., .97, abs(vQ.x));
    float edge = smoothstep(.8, .97, y) + smoothstep(.93, .97, vQ.x);
    float solid = step(.6, vRnd);
    float face = pow(vQ.x*.5+.5, 2.)*(.12+.9*solid);
    col = m*(mix(tint, pal(vRnd*.9+.3, vPos), vQ.y*.5+.5)*face*1.5 + mix(tint, u_c4, .5)*edge*1.3);
  } else if(vKind<1.5){
    vec2 d = abs(vQ)-.45;
    float b = max(d.x,d.y);
    float core = smoothstep(.06, -.06, b), halo = exp(-max(b,0.)*9.)*(1.-smoothstep(.75,1.,max(abs(vQ.x),abs(vQ.y))));
    col = mix(tint, u_c4, .55*core)*(core*1.7 + halo*.5);
  } else {
    // Stack of thin hoops.
    float s = 0.;
    float n = 1.+floor(vRnd*3.99);
    for(float i=0.;i<4.;i++){
      if(i>=n) break;
      vec2 e = vec2(vQ.x, (vQ.y-(i-(n-1.)*.5)*.28)*2.3);
      float r = length(e)-.78, w = max(fwidth(r)*1.2, .05);
      s += smoothstep(w, 0., abs(r)) + .2*exp(-abs(r)*14.);
    }
    s *= 1.-smoothstep(.9, 1., max(abs(vQ.x),abs(vQ.y)));
    col = mix(tint, u_c4, .6)*s*.9;
  }
  outColor = vec4(col*vFade*(1.-u_transparency)*(1.+1.5*uAudio.z), 0.);
}`;

/* ---------- post ---------- */

const POST_IN = /* glsl */ `
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tA;`;

export const STREAK_FRAG = /* glsl */ `
${POST_IN}
uniform float uLen, uSoft;
uniform vec2 uCenter;
void main(){
  vec2 d = (uCenter-vUv)*uLen;
  vec3 s = vec3(0.); float n = 0.;
  for(int i=0;i<16;i++){
    float k = float(i)/16., w = 1.-k*uSoft;
    s += w*min(texture(tA, vUv+d*k).rgb, 24.); n += w;
  }
  outColor = vec4(s/n, 1.);
}`;

export const BLUR_FRAG = /* glsl */ `
${POST_IN}
uniform vec2 uStep;
void main(){
  vec3 s = vec3(0.); float n = 0.;
  for(int i=-12;i<=12;i++){
    float x = float(i)/12., w = exp(-3.5*x*x);
    s += w*texture(tA, vUv+uStep*float(i)).rgb; n += w;
  }
  outColor = vec4(s/n, 1.);
}`;

export const DOWN_FRAG = /* glsl */ `
${POST_IN}
uniform vec2 uTexel;
uniform float uFirst;
vec3 t(float x, float y){
  vec3 c = texture(tA, vUv+vec2(x,y)*uTexel).rgb;
  // Tame isolated hot pixels before they reach the wide mips.
  return uFirst>.5 ? c/(1.+.12*max(c.r,max(c.g,c.b))) : c;
}
void main(){
  vec3 c = t(0.,0.)*.125;
  c += (t(-2.,-2.)+t(2.,-2.)+t(-2.,2.)+t(2.,2.))*.03125;
  c += (t(0.,-2.)+t(0.,2.)+t(-2.,0.)+t(2.,0.))*.0625;
  c += (t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.))*.125;
  outColor = vec4(c, 1.);
}`;

export const UP_FRAG = /* glsl */ `
${POST_IN}
uniform sampler2D tB;
uniform vec2 uTexel;
uniform float uSpread;
vec3 t(float x, float y){ return texture(tB, vUv+vec2(x,y)*uTexel).rgb; }
void main(){
  vec3 c = t(0.,0.)*4. + (t(1.,0.)+t(-1.,0.)+t(0.,1.)+t(0.,-1.))*2. + t(1.,1.)+t(-1.,1.)+t(1.,-1.)+t(-1.,-1.);
  outColor = vec4(mix(texture(tA, vUv).rgb, c/16., uSpread), 1.);
}`;

export const FINISH_FRAG = /* glsl */ `
${POST_IN}
uniform sampler2D tStreak, tBloom;
uniform vec2 uCenter;
uniform float uGrainSeed;
vec3 hueRot(vec3 c, float a){
  const vec3 k = vec3(.57735);
  float s = sin(a), co = cos(a);
  return c*co + cross(k,c)*s + k*dot(k,c)*(1.-co);
}
float hash(vec3 p){
  uvec3 v = uvec3(p)*uvec3(1664525u,1013904223u,374761393u)+uvec3(1013904223u);
  v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v>>16u; v.x += v.y*v.z;
  return float(v.x)/4294967295.;
}
vec3 fringed(sampler2D s, vec2 d){
  return vec3(texture(s, vUv+d).r, texture(s, vUv).g, texture(s, vUv-d).b);
}
void main(){
  vec2 rel = vUv-uCenter;
  vec2 d = rel*dot(rel,rel)*u_fringe*.14 + rel*u_fringe*.012;
  float st = sat(u_streaks*(1.+.6*uAudio.z));
  vec3 c = fringed(tA, d);
  c = mix(c, fringed(tStreak, d*2.)*1.35, st*.7);
  c += texture(tBloom, vUv).rgb*u_glow*.55;
  c *= u_brightness*exp2(uFlash*u_flash*4.2)*(1.+.8*uAudio.x);

  float l = dot(c, vec3(.25,.6,.15));
  c = mix(vec3(l), c, u_saturation);
  if(u_hue!=0.) c = hueRot(c, radians(u_hue));
  c = max(c, 0.);
  // Overexposure: hot colors bleed into white the way a clipped sensor does.
  float hot = max(c.r,max(c.g,c.b));
  c += (1.-exp(-max(hot-1.1,0.)*.45))*.5*hot;
  c = 1.-exp(-c*1.35);
  c *= c/(c+.035);   // toe: keeps haze out of the blacks
  c = pow(c, vec3(1./2.2));
  c = mix(vec3(.36), c, u_contrast);
  vec2 q = (vUv-.5)*2.;
  c *= 1.-u_vignette*.75*smoothstep(.35, 1.9, dot(q,q));
  // Grain is sized to a 1080-line frame so exports match the preview.
  vec2 g = floor(vUv*uRes*1080./min(uRes.x,uRes.y));
  c += (hash(vec3(g, uGrainSeed))-.5)*u_grain*.3*min(1., min(uRes.x,uRes.y)/1080.+.15);
  // One LSB of dither hides banding in dark gradients.
  c += (hash(vec3(gl_FragCoord.xy, uGrainSeed+7.))-.5)/255.;
  outColor = vec4(clamp(c,0.,1.), 1.);
}`;
