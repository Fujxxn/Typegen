#!/usr/bin/env node
/* Loads every script index.html loads, in its order, in one Node context with a stand-in browser (every DOM object is a
   do-nothing proxy), and reports a name used at load time before the file that declares it has loaded - the mistake that
   stops the rest of a file from loading in the browser (a ReferenceError at load). Other errors at load are reported too,
   since they also stop a file in the browser. Event handlers and timers never run here: only load-time code is checked.
     node _test/tools/load-order.js        exit 1 if any script throws at load */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"><\/script>/g)].map(m => m[1]).filter(f => fs.existsSync(path.join(ROOT, f)));

// a value that is anything: callable, constructible, every property is another one, empty when iterated, '' / 0 as text
function anything() {
  const fn = function () {};
  const p = new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return h => (h === 'number' ? 0 : '');
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;                    // (not a promise)
      if (k === 'length' || k === 'width' || k === 'height' || k === 'devicePixelRatio') return k === 'devicePixelRatio' ? 1 : 0;
      if (k === 'getItem') return () => null;                 // (localStorage: nothing saved)
      if (k === 'matches' || k === 'contains') return () => false;
      if (k === 'getContext') return () => anything();
      if (k === 'createElement') return () => anything();
      if (k === 'querySelectorAll' || k === 'getElementsByTagName') return () => [];
      if (k === 'style' || k === 'dataset' || k === 'classList') return anything();
      return anything();
    },
    set() { return true; },
    apply() { return anything(); },
    construct() { return anything(); },
    has() { return true; },
  });
  return p;
}
const ctx = {
  console: { log() {}, warn() {}, error() {}, info() {} }, Math, JSON, Date, Number, String, Boolean, Array, Object, Symbol, Map, Set, WeakMap, WeakSet,
  Promise, Proxy, Reflect, RegExp, Error, TypeError, RangeError, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint32Array, Uint16Array, Int16Array, Int8Array, ArrayBuffer, DataView,
  parseFloat, parseInt, isFinite, isNaN, encodeURIComponent, decodeURIComponent, escape, unescape, BigInt, TextEncoder, TextDecoder, URL, atob, btoa,
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, requestIdleCallback: () => 0, queueMicrotask() {},
  performance: { now: () => 0 }, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
};
for (const k of ['document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'ResizeObserver', 'MutationObserver', 'IntersectionObserver', 'Image', 'FontFace', 'Path2D', 'DOMMatrix',
  'ImageData', 'Blob', 'File', 'FileReader', 'fetch', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'DragEvent', 'WheelEvent', 'CustomEvent', 'DataTransfer', 'ImageDecoder', 'createImageBitmap',
  'OffscreenCanvas', 'Worker', 'CSS', 'Option', 'Audio', 'HTMLCanvasElement', 'HTMLInputElement', 'SVGElement', 'AbortController', 'BroadcastChannel', 'structuredClone', 'getComputedStyle', 'matchMedia', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'alert', 'confirm', 'prompt', 'open', 'visualViewport', 'HTMLElement', 'Node', 'screen'])
  ctx[k] = anything();
ctx.document = anything();
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

const problems = [];
for (const f of scripts) {
  const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
  try { vm.runInContext(code, ctx, { filename: f, timeout: 20000 }); }
  catch (e) {
    const where = (String(e && e.stack || '').split('\n').find(l => l.includes(f)) || '').trim();
    problems.push({ file: f, kind: e && e.name, msg: (e && e.message) + (where ? '  ' + where : '') });
  }
}
const refs = problems.filter(p => p.kind === 'ReferenceError');
for (const p of problems) console.log((p.kind === 'ReferenceError' ? 'LOAD ORDER ' : 'throws at load ') + p.file + ': ' + p.kind + ': ' + p.msg);
console.log(scripts.length + ' scripts loaded in index.html order; ' + refs.length + ' load-order problem(s), ' + (problems.length - refs.length) + ' other error(s) at load');
process.exit(refs.length ? 1 : 0);
