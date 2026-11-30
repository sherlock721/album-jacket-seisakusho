'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const isTest = process.argv.includes('--wk-acceptance') || process.env.WK_ACCEPTANCE === '1';

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  isDesktop: true,
  openImages: () => ipcRenderer.invoke('acs:openImages'),
  printPDF: (payload) => ipcRenderer.invoke('acs:printPDF', payload),
  saveFile: (name, dataUrl, dir) => ipcRenderer.invoke('acs:saveFile', { name, dataUrl, dir }),
  chooseExportDir: () => ipcRenderer.invoke('acs:chooseExportDir'),
  clearExportDir: () => ipcRenderer.invoke('acs:clearExportDir'),
  getConfig: () => ipcRenderer.invoke('acs:getConfig'),
  revealDir: (p) => ipcRenderer.invoke('acs:revealDir', p),
  showInFolder: (p) => ipcRenderer.invoke('acs:showInFolder', p),
  onMenu: (cb) => {
    ipcRenderer.on('acs:menu', (_e, m) => { try { cb(m); } catch (e) { console.error(e); } });
  }
});

// 验收钩子：仅测试模式暴露
if (isTest) {
  contextBridge.exposeInMainWorld('testAPI', {
    clickMenu: (pathArr) => ipcRenderer.invoke('wk:test:menu', pathArr),
    status: () => ipcRenderer.invoke('wk:test:status'),
    presets: () => ipcRenderer.invoke('wk:test:presets'),
    evalIn: (expr) => ipcRenderer.invoke('wk:test:eval', expr),
    downloads: () => ipcRenderer.invoke('wk:test:downloads')
  });
}
