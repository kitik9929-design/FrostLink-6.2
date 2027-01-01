const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('FrostLinkNative', {
  platform: 'windows',
  getDeviceName: () => 'Windows ПК',
  connect: (config) => ipcRenderer.invoke('frostlink:connect', config),
  disconnect: () => ipcRenderer.invoke('frostlink:disconnect'),
  importSubscription: (url) => ipcRenderer.invoke('frostlink:fetch-subscription', url),
  makeQr: (payload) => ipcRenderer.invoke('frostlink:make-qr', payload),
  getStatus: () => ipcRenderer.invoke('frostlink:status'),
  onStatus: (callback) => ipcRenderer.on('frostlink:status-event', (_event, value) => callback(value))
});
