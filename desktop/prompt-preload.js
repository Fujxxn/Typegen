'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('promptApi', { answer: v => ipcRenderer.send('typegen-prompt-answer', v) });
