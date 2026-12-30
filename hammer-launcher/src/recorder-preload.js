'use strict';

/** The bridge of the hidden recording window („Klipy z gry” – renderer/recorder.html): four orders in, three answers out, nothing else. */
const { contextBridge, ipcRenderer } = require('electron');

const ORDERS = ['start', 'size', 'save', 'stop'];
const ANSWERS = ['ready', 'state', 'file'];

contextBridge.exposeInMainWorld('hammerClips', {
  on: (order, fn) => {
    if (ORDERS.includes(order)) ipcRenderer.on(`clips:${order}`, (_event, payload) => fn(payload ?? {}));
  },
  send: (answer, payload) => {
    if (ANSWERS.includes(answer)) ipcRenderer.send(`clips:${answer}`, payload);
  },
});
