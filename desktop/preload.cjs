// The only things the page can ask the app to do. Errors come back as plain sentences.
const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => async (...args) => {
  const { value, error } = await ipcRenderer.invoke(name, ...args);
  if (error) throw new Error(error);
  return value;
};
contextBridge.exposeInMainWorld('desktop', Object.fromEntries(
  ['getFolder', 'chooseFolder', 'openFile', 'writeFile', 'commitFile', 'discardFile', 'showFile'].map((n) => [n, call(n)]),
));
