/* Draws desktop/icon.png (512 px) from the mark in the app's menu bar. Run: npm run icon   (inside desktop/) */
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<rect width="512" height="512" rx="112" fill="#1e1e1e"/>
<g transform="translate(94 94) scale(18)">
<rect x="1" y="1" width="7" height="7" rx="1.5" fill="#0d99ff"/><rect x="10" y="1" width="7" height="7" rx="3.5" fill="#a259ff"/>
<rect x="1" y="10" width="7" height="7" rx="1.5" fill="#1abc9c"/><rect x="10" y="10" width="7" height="7" rx="1.5" fill="#ff7262"/>
</g></svg>`;
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:transparent;overflow:hidden">' + SVG));
  await new Promise(r => setTimeout(r, 300));
  const img = (await w.webContents.capturePage()).resize({ width: 512, height: 512 });
  fs.writeFileSync(path.join(__dirname, '..', 'icon.png'), img.toPNG());
  console.log('icon.png written', img.getSize());
  app.quit();
});
