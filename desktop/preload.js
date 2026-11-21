/* Runs in the app's page before its scripts. Electron has no prompt(): this one asks in a small window and waits. */
'use strict';
const { ipcRenderer } = require('electron');
window.prompt = (message, value) => ipcRenderer.sendSync('typegen-prompt', message, value);
window.TYPEGEN_DESKTOP = true;
