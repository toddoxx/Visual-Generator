# Generative Visual Studio

Make original looping animated backgrounds: mirrored light tunnels, liquid light, shard fields, fractals
and geometric warps. Preview live, then export up to 4K at 60 FPS. Everything runs on your computer.

## Start

**Windows:** install [Node.js](https://nodejs.org) 22.12 or newer, then double-click `start.cmd`. The first run
installs the libraries and builds the app, then it opens http://localhost:5180. (A copy of Node.js unpacked into
`.tools/node` is used instead if there is one.)

**Any system with Node.js 22.12 or newer:**

```
npm install
npm run build
npm run preview
```

Use current Chrome or Edge, with hardware acceleration on. Video export needs the browser's WebCodecs
encoder, so available formats vary in other browsers.

## Windows app

```
npm run exe
```

This makes `release\Generative Visual Studio.exe`, one file that needs neither Node.js nor an internet
connection. It shows the studio in an Edge or Chrome app window and stops when you close it. Presets are kept in
`%LOCALAPPDATA%\GenerativeVisualStudio`, separate from your browser's, so use *Export all* and *Import file* to
move them across. The app isn't code-signed, so Windows may warn when it is opened on another computer.

## Using it

- **Randomize** (`R`) makes a new variation. The arrow beside it limits it to colors, movement, or shapes.
  Hover a setting and click its lock to keep it. The lock beside *Generators* is on by default: unlock it
  to let Randomize change generator too.
- **Variations** shows nine live options side by side.
- **Loop** is on by default, so the last frame leads into the first. Speeds snap to whole cycles per loop;
  slow rotation rocks back and forth instead. Turn it off for motion that never repeats.
- **Audio** is optional: a file, the microphone, or a browser tab. Only files can drive an export.
- Double-click a setting's name to reset it. `Space` plays, `F` is fullscreen, `Ctrl+Z` undoes.
- Presets live in this browser's storage. Use *Export all* under **My presets** to back them up.

**Flashing:** the reference look strobes. *Flash strength* starts low and Randomize keeps it low. High values
can trigger seizures in people with photosensitive epilepsy, so label anything you publish with it.

## Export

Each frame is rendered at full size and handed to the encoder, so a slow computer takes longer but never
drops frames. MP4 uses H.264 where available; WebM uses VP9. *Extra smoothing* renders at double size and
scales down. Large files are streamed to a location you choose.

## Development

```
npm run dev        # hot reload
npm test           # timing, randomizer, presets, audio analysis
npm run build      # typecheck and production build
```

`src/engine` draws a frame from a document and a time, and knows nothing about the interface.
`src/ui` is React, `src/state` holds presets and randomizing, `src/audio` and `src/export` are what they say.

**Adding a generator**

1. Copy a file in `src/engine/generators`, such as `liquid.ts`.
2. Write `vec3 image(vec2 p)`. Every parameter is available as `u_<id>`. Animate only through `uTravel` with
   `uPeriod` in `noise4`/`fbm4`, or through `uAngle`: those are what make loops close.
3. Add it to the list in `src/engine/generators/index.ts`.

Controls, locks, randomizing, presets, thumbnails and export pick it up from there. With `npm run dev` running,
open `/lab.html` and run these in the console:

- `lab.checkControls()` lists any control that doesn't change the picture.
- `lab.checkLoops()` lists any preset whose loop has a visible seam.
- `await lab.checkExport('mp4', 2160, '16:9', 60)` exports, decodes, and compares frames.
