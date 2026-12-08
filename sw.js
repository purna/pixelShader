/* sw.js — offline cache for the web build (landing page + Shader Studio).
   One file is deployed at the site root and a copy inside shader_studio/
   so each scope caches its own assets. Bump VERSION to invalidate. */
'use strict';

const VERSION = 'v1.3.0';
const IS_STUDIO = self.registration.scope.endsWith('/shader_studio/');
const CACHE = 'b2u-' + (IS_STUDIO ? 'studio-' : 'site-') + VERSION;

const STUDIO_ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './css/node.css',
  './css/panels.css',
  './js/state.js',
  './js/canvas.js',
  './js/nodeFactory.js',
  './js/connectionManager.js',
  './js/inspector.js',
  './js/glslGen.js',
  './js/unityGen.js',
  './js/converter.js',
  './js/preview.js',
  './js/project.js',
  './js/library.js',
  './js/examples.js',
  './js/materials.js',
  './js/app.js',
  './data/blender-nodes.json',
  './data/unity-nodes.json',
  './data/mapping.json',
  './data/material-library.json',
  './site.webmanifest',
  './assets/icons/favicon.ico',
  './assets/icons/favicon-32x32.png',
  './assets/icons/apple-touch-icon.png',
];

const SITE_ASSETS = [
  './',
  './index.html',
  './sw.js',
  './site.webmanifest',
  './docs/shader-studio.png',
  './assets/icons/favicon.ico',
  './assets/icons/favicon-32x32.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  /* Shader Studio lives under /shader_studio/ on the deployed site —
     precache its core so the app opens offline on first run. The studio's
     own sw.js copy takes over that scope once registered. */
  './shader_studio/',
  './shader_studio/index.html',
  './shader_studio/css/styles.css',
  './shader_studio/css/node.css',
  './shader_studio/css/panels.css',
  './shader_studio/js/state.js',
  './shader_studio/js/canvas.js',
  './shader_studio/js/nodeFactory.js',
  './shader_studio/js/connectionManager.js',
  './shader_studio/js/inspector.js',
  './shader_studio/js/glslGen.js',
  './shader_studio/js/unityGen.js',
  './shader_studio/js/converter.js',
  './shader_studio/js/preview.js',
  './shader_studio/js/project.js',
  './shader_studio/js/library.js',
  './shader_studio/js/examples.js',
  './shader_studio/js/materials.js',
  './shader_studio/js/app.js',
  './shader_studio/data/blender-nodes.json',
  './shader_studio/data/unity-nodes.json',
  './shader_studio/data/mapping.json',
  './shader_studio/data/material-library.json',
];

const PRECACHE = IS_STUDIO ? STUDIO_ASSETS : SITE_ASSETS;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      /* install even if a single asset fails — the fetch handler will
         fill the gap from the network on first use */
      Promise.allSettled(PRECACHE.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys
        .filter((k) => k !== CACHE && k.startsWith('b2u-' + (IS_STUDIO ? 'studio-' : 'site-')))
        .map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  const isImage = /\.(png|webp|jpg|jpeg|gif|ico)$/.test(path);
  const isCode = /\.(js|css|json|webmanifest|html)$/.test(path) ||
                 req.mode === 'navigate' || path.endsWith('/');

  const put = (res) => {
    if (res && res.ok && (res.type === 'basic' || res.type === 'default')) {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(req, copy));
    }
    return res;
  };

  if (isImage && !isCode) {
    /* images: cache-first (immutable webp renders, icons) */
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(put)));
    return;
  }

  if (isCode) {
    /* code + documents: network-first so deploys show up; cache is the
       offline fallback (and is refreshed on every successful fetch) */
    event.respondWith(
      fetch(req).then(put).catch(() =>
        caches.match(req).then((hit) => hit ||
          (req.mode === 'navigate' ? caches.match(IS_STUDIO ? './' : './') : undefined))
      )
    );
    return;
  }

  /* anything else: try cache, then network */
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(put).catch(() => undefined)));
});
