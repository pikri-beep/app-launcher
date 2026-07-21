const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  startApp: (appKey) => ipcRenderer.invoke('start-app', appKey),
  stopApp: (appKey) => ipcRenderer.invoke('stop-app', appKey),
  getAppsStatus: () => ipcRenderer.invoke('get-apps-status'),
  onAppLog: (callback) => ipcRenderer.on('app-log', (event, value) => callback(value)),
  onAppStatusChange: (callback) => ipcRenderer.on('app-status-change', (event, value) => callback(value)),
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  setMuteStatus: (appKey, isMuted) => ipcRenderer.invoke('set-mute-status', appKey, isMuted),
  getMuteStatus: (appKey) => ipcRenderer.invoke('get-mute-status', appKey),
  setVolumeBoost: (boostVal) => ipcRenderer.invoke('set-volume-boost', boostVal),
  getVolumeBoost: () => ipcRenderer.invoke('get-volume-boost'),
});

