// The Windows app: one window showing the built studio, using the engine bundled with Electron.
const { app, BrowserWindow, Menu, desktopCapturer, dialog, ipcMain, protocol, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const files = require('./files.cjs');

const ROOT = path.join(__dirname, '..', 'dist');
// A fixed private address. Saved looks are stored under it, so it must not change between versions.
const ORIGIN = 'app://studio';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const ALLOWED = new Set(['media', 'display-capture', 'fullscreen', 'fileSystem']);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
Menu.setApplicationMenu(null);

let window = null;

function serve(request) {
  const url = new URL(request.url);
  const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (url.host !== 'studio' || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(fs.readFileSync(file), {
    headers: { 'content-type': `${TYPES[path.extname(file)] ?? 'application/octet-stream'}; charset=utf-8` },
  });
}

function open() {
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 720, minHeight: 560,
    title: 'Generative Visual Studio', backgroundColor: '#0b0b0c', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  window.once('ready-to-show', () => window.show());
  let quitting = false;
  window.on('close', (e) => {
    if (quitting || !files.saving()) return;
    e.preventDefault();
    void dialog.showMessageBox(window, {
      type: 'question', message: 'A video is still being saved.', detail: 'If you close now, it will be lost.',
      buttons: ['Keep saving', 'Close anyway'], defaultId: 0, cancelId: 0, noLink: true,
    }).then(async ({ response }) => {
      if (response !== 1) return;
      quitting = true;
      await files.discardAll();
      window?.close();
    });
  });
  window.on('closed', () => { window = null; });
  // The studio is a single page, so nothing should ever lead elsewhere.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e) => { if (!e.url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
  void window.loadURL(`${ORIGIN}/`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    protocol.handle('app', serve);
    const s = session.defaultSession;
    s.setPermissionRequestHandler((_w, permission, done) => done(ALLOWED.has(permission)));
    // "PC audio" listens to whatever the computer is playing. The picture is required by the API and unused.
    s.setDisplayMediaRequestHandler((_request, done) => {
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then(([video]) => done(video ? { video, audio: 'loopback' } : {}), () => done({}));
    });
    for (const [name, handler] of Object.entries(files.handlers)) {
      ipcMain.handle(name, async (event, ...args) => {
        if (!event.senderFrame?.url.startsWith(`${ORIGIN}/`)) return { error: 'Not allowed.' };
        try { return { value: await handler(window, ...args) }; } catch (e) { return { error: files.explain(e) }; }
      });
    }
    open();
  });
}
