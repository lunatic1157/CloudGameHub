'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hub', {
  command: (name, payload) => ipcRenderer.invoke('hub:command', name, payload),
  onState: listener => { ipcRenderer.on('hub:state', (_event, data) => listener(data)); }
});
