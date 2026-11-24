/* Runs in the app's page before its scripts. Electron has no prompt(): this one asks in a small window and waits.
   typegenNearby: the files beside a 3D model the user dropped or picked (nearby.js), for its textures. */
'use strict';
const { ipcRenderer, webUtils } = require('electron');
window.prompt = (message, value) => ipcRenderer.sendSync('typegen-prompt', message, value);
window.TYPEGEN_DESKTOP = true;
window.typegenNearby = {
  list: file => { let p = ''; try { p = webUtils.getPathForFile(file); } catch (e) { /* not a file from the disk */ } return p ? ipcRenderer.invoke('typegen-nearby-list', p) : Promise.resolve([]); },
  read: path => ipcRenderer.invoke('typegen-nearby-read', String(path)),
};
