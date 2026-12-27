# Generative Visual Studio

Make original looping animated backgrounds: mirrored light tunnels, liquid light, shard fields, fractals
and geometric warps. Preview live, then export up to 4K at 60 FPS. Everything runs on your computer.

## Download for Windows

**[Download GenerativeVisualStudio.exe](https://github.com/toddoxx/Visual-Generator/releases/latest/download/GenerativeVisualStudio.exe)**, then double-click it.

It installs in a few seconds, adds desktop and Start menu shortcuts, and opens the app. It works offline and needs
nothing else on your PC. Windows 10 or 11, 64-bit.

If Windows says it protected your PC, choose **More info**, then **Run anyway**. That appears because the app isn't
code-signed yet. To remove it, use **Settings > Apps > Installed apps**. Your saved looks stay in
`%APPDATA%\generative-visual-studio` in case you reinstall; delete that folder to remove them too.

**Coming from version 1.1?** That version kept your looks inside Chrome or Edge. Open it once more, switch to
**Advanced**, choose *Export all* under **My presets**, then import that file in the new app.

## Simple mode

This is what opens first.

1. Pick a look on the left, or press **Surprise me** until you like one.
2. Change the colors and sliders on the right. Add a song if you want it to move to the beat.
3. Press **Save video** and choose the shape, length and quality. With a song added, the video is as long as the song.
   **Save to** sets the folder for everything you save. It starts as Downloads.

Switch to **Advanced** at the top for every setting. Both modes edit the same visual, so you can go back and forth.

## Advanced mode

- **Randomize** (`R`) makes a new variation. The arrow beside it limits it to colors, movement, or shapes.
  Hover a setting and click its lock to keep it. The lock beside *Generators* is on by default: unlock it
  to let Randomize change generator too.
- **Variations** shows nine live options side by side.
- **Loop** is on by default, so the last frame leads into the first. Speeds snap to whole cycles per loop;
  slow rotation rocks back and forth instead. Turn it off for motion that never repeats.
- **Audio** is optional: a file, the microphone, or whatever your PC is playing. Only files can drive an export.
- Double-click a setting's name to reset it. `Space` plays, `F` is fullscreen, `Ctrl+Z` undoes.
- Presets are stored on this computer. Use *Export all* under **My presets** to back them up.

**Flashing:** the reference look strobes. *Flash strength* starts low and Randomize keeps it low. High values
can trigger seizures in people with photosensitive epilepsy, so label anything you publish with it.

## Export

Each frame is rendered at full size and handed to the encoder, so a slow computer takes longer but never
drops frames. MP4 uses H.264 where available; WebM uses VP9. *Extra smoothing* renders at double size and
scales down.

With an audio file loaded, the video covers the whole song. Choose *Set length* for a shorter one. If **Loop** is on, the
loop repeats under the song; turn it off for motion that never repeats. Videos are written straight to the folder under
**Save to**, as a `.part` file until they are complete, so length is limited only by disk space.

## Development

Needs [Node.js](https://nodejs.org) 22.12 or newer. `start.cmd` opens it in a browser instead.

```
npm run dev        # hot reload
npm test           # timing, randomizer, presets, audio analysis
npm run build      # typecheck and production build
npm run app        # the desktop app, without packaging it
npm run exe        # release\GenerativeVisualStudio.exe, the Windows installer
```

`desktop/main.cjs` is the Electron window and `desktop/files.cjs` saves files; `electron-builder.yml` describes the installer.
`src/engine` draws a frame from a document and a time, and knows nothing about the interface.
`src/ui` is React, `src/state` holds presets and randomizing, `src/audio` and `src/export` are what they say.

Pushing a tag such as `v1.2.0` makes GitHub test, build and publish the installer as a new release. Set the same version
in `package.json` first.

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
