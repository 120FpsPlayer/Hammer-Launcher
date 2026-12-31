'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('boost', {
  call: async (name, input) => {
    const r = await ipcRenderer.invoke('hb:call', name, input);
    if (r?.error) throw new Error(r.error);
    return r?.ok ?? null;
  },
  on: (fn) => ipcRenderer.on('hb:event', (_e, name, data) => fn(name, data)),
});
