// Service Worker: кешує всі файли застосунку та звуки, щоб він працював без інтернету.
// Після зміни будь-якого файлу збільште VERSION — тоді телефон завантажить оновлення.
const VERSION = 'accordion-v4.0.0';

const CORE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './audio-engine.js',
  './keyboard.js',
  './bass.js',
  './registers.js',
  './settings.js',
  './storage.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './audio/samples.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
    // список звукових файлів беремо з audio/samples.json
    const meta = await (await fetch('./audio/samples.json', { cache: 'reload' })).json();
    const files = [];
    for (const list of Object.values(meta.reeds)) for (const s of list) files.push('./audio/' + s.file);
    await cache.addAll(files.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Спочатку кеш, потім мережа (cache-first). Для сторінки — запасний index.html.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') {
        const page = await cache.match('./index.html');
        if (page) return page;
      }
      throw e;
    }
  })());
});
