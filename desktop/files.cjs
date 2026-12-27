// Saves files into the folder the person chose. The page supplies a name and bytes, never a location.
const { app, dialog, powerSaveBlocker, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const open = new Map();
const saved = new Set();
let nextId = 1;
let awake = null;

function getFolder() {
  try {
    const { folder } = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    if (typeof folder === 'string' && path.isAbsolute(folder)) return folder;
  } catch { /* First run, or an unreadable file. */ }
  return app.getPath('downloads');
}

async function chooseFolder(window) {
  const current = getFolder();
  const r = await dialog.showOpenDialog(window, {
    title: 'Choose where to save', buttonLabel: 'Save here', defaultPath: current, properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return current;
  fs.writeFileSync(settingsFile(), JSON.stringify({ folder: r.filePaths[0] }));
  return r.filePaths[0];
}

/** name.mp4, or name (2).mp4 if that is taken. */
function freePath(dir, name) {
  const { name: base, ext } = path.parse(name);
  let file = path.join(dir, name);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${base} (${i})${ext}`);
  return file;
}

/** Long renders shouldn't be cut short by the computer going to sleep. */
function keepAwake() {
  if (open.size && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!open.size && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
}

async function openFile(_window, name) {
  if (typeof name !== 'string' || !/^[^\\/:*?"<>|\x00-\x1f]{1,150}\.(mp4|webm|png|json)$/i.test(name)) throw new Error('That file name can’t be used.');
  const dir = getFolder();
  if (!fs.existsSync(dir)) throw new Error(`The folder ${dir} isn’t there any more. Choose another one under “Save to”.`);
  const id = nextId++, part = path.join(dir, `${name}.${process.pid}-${id}.part`);
  open.set(id, { handle: await fs.promises.open(part, 'wx'), part, dir, name });
  keepAwake();
  return id;
}

function get(id) {
  const f = open.get(id);
  if (!f) throw new Error('That file is no longer open.');
  return f;
}

async function writeFile(_window, id, data, position) {
  const { handle } = get(id);
  // One call may write only part of the data.
  for (let done = 0; done < data.byteLength;) done += (await handle.write(data, done, data.byteLength - done, position + done)).bytesWritten;
}

async function commitFile(_window, id) {
  const f = get(id);
  const { size } = await f.handle.stat();
  await f.handle.close();
  const file = freePath(f.dir, f.name);
  await fs.promises.rename(f.part, file);
  open.delete(id);
  keepAwake();
  saved.add(file);
  return { path: file, name: path.basename(file), bytes: size };
}

async function discardFile(_window, id) {
  const f = open.get(id);
  if (!f) return;
  open.delete(id);
  keepAwake();
  await f.handle.close().catch(() => {});
  await fs.promises.rm(f.part, { force: true });
}

async function showFile(_window, file) {
  if (!saved.has(file) || !fs.existsSync(file)) throw new Error('That file has been moved or deleted.');
  shell.showItemInFolder(file);
}

function explain(e) {
  if (e.code === 'ENOSPC') return 'The drive is full. Free some space or choose another folder under “Save to”.';
  if (['EACCES', 'EPERM', 'EROFS'].includes(e.code)) return 'Windows doesn’t allow saving in that folder. Choose another one under “Save to”.';
  if (e.code) return `The file couldn’t be written (${e.code}). Choose another folder under “Save to”.`;
  return e.message;
}

module.exports = {
  handlers: { getFolder, chooseFolder, openFile, writeFile, commitFile, discardFile, showFile },
  explain,
  saving: () => open.size > 0,
  discardAll: () => Promise.all([...open.keys()].map((id) => discardFile(null, id))),
};
