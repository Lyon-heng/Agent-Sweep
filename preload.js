'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  diskInfo: () => ipcRenderer.invoke('disk:info'),
  drives: () => ipcRenderer.invoke('drives:list'),
  rules: () => ipcRenderer.invoke('rules:list'),
  scan: (options) => ipcRenderer.invoke('scan:start', options),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  clean: (keys) => ipcRenderer.invoke('clean:run', keys),
  relaunchAdmin: () => ipcRenderer.invoke('app:relaunchAdmin'),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
  close: () => ipcRenderer.invoke('win:close'),
  isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
  onProgress: (cb) => subscribe('scan:progress', cb),
  onDone: (cb) => subscribe('scan:done', cb),
  onError: (cb) => subscribe('scan:error', cb),
  onCancelled: (cb) => subscribe('scan:cancelled', cb),
  onWindowState: (cb) => subscribe('win:state', cb)
});
