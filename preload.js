const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  state: () => ipcRenderer.invoke('state'),
  run: (id) => ipcRenderer.invoke('run', id),
  select: (id) => ipcRenderer.send('select', id),
  togglePin: () => ipcRenderer.invoke('pin'),
  hide: () => ipcRenderer.send('hide'),
  resize: (h) => ipcRenderer.send('resize', h),
  log: (msg) => ipcRenderer.send('log', String(msg)),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  onProgress: (cb) => ipcRenderer.on('progress', (_e, m) => cb(m)),
  onScriptsChanged: (cb) => ipcRenderer.on('scripts-changed', () => cb()),
  onPinChanged: (cb) => ipcRenderer.on('pin-changed', (_e, v) => cb(v)),
});
