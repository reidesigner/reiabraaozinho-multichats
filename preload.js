const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  toggleLock: () => ipcRenderer.send('toggle-lock'),
  setLock: (locked) => ipcRenderer.send('set-lock', locked),
  openSettings: () => ipcRenderer.send('open-settings'),
  toggleOverlay: () => ipcRenderer.send('toggle-overlay'),
  showOverlay: () => ipcRenderer.send('show-overlay'),
  hideOverlay: () => ipcRenderer.send('hide-overlay'),
  closeApp: () => ipcRenderer.send('close-app'),
  closeOverlay: () => ipcRenderer.send('close-overlay'),
  onLockStateChanged: (callback) => {
    ipcRenderer.on('lock-state-changed', (_event, state) => callback(state));
  },
  onOverlayStateChanged: (callback) => {
    ipcRenderer.on('overlay-state-changed', (_event, state) => callback(state));
  },
  checkForUpdates: () => ipcRenderer.send('check-for-updates'),
  installUpdate: () => ipcRenderer.send('install-update'),
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update-status', (_event, data) => callback(data));
    ipcRenderer.send('get-update-status');
  }
});
