# Design

**Intent.** A desktop studio for making original looping backgrounds in the style of the reference
video's light tunnel (0:05-1:15). Not a generic music visualizer. Performers, lettering, props,
columns, water and fire in that video are out of scope.

**Reference findings.** Quad-mirrored radial tunnel; long prismatic rays over near-black blue; clipped
white core; ragged silhouettes with burnt-orange rims; unmirrored beams and debris (shards, squares,
stacked rings) on top; dark-to-white pulses in under half a second with a palette shift; a softer
unmirrored liquid-light variant.

**Approach chosen.** Electron desktop app: React UI, Three.js/WebGL2 engine, WebCodecs export. Rejected: a
server-side FFmpeg renderer (extra install, slower round trip) and screen recording (drops frames).

**Rules the code follows**
- A frame is a pure function of (document, time, audio levels). No feedback buffers, so scrubbing,
  looping and export give identical pixels.
- The engine never imports UI or state. The UI reaches it only through `Engine.render`.
- A generator is one file: metadata, parameters, a fragment shader, presets. Controls, randomizing,
  saving and validation all derive from its parameter list.
- Flashing defaults low and randomizing never raises it past a gentle level (photosensitivity).
