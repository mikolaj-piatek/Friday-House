// Service worker: caches only the app shell (HTML, JS, CSS, icons).
// API responses are never cached here; a module that works offline keeps its own data
// (see WebModule.offline in web/core/api.ts).
const CACHE = 'fh-shell-v2';
// Away from home the server's address may not answer at all; then open the saved app.
const NAVIGATION_TIMEOUT_MS = 3000;

// Saves the page together with the files it needs, so the saved app always starts.
async function saveShell(res) {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const cache = await caches.open(CACHE);
  const missing = [];
  for (const url of assets) if (!(await cache.match(url))) missing.push(url);
  await cache.addAll(missing);
  await cache.put('/', res);
}

async function openApp(event) {
  const online = fetch(event.request);
  event.waitUntil(online.then((res) => saveShell(res.clone())).catch(() => {}));
  const saved = await caches.match('/');
  if (!saved) return online;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), NAVIGATION_TIMEOUT_MS));
  // Network first, so a new version is picked up. A failing server counts as no network.
  return Promise.race([online.then((res) => (res.ok ? res : saved)).catch(() => saved), timeout]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(fetch('/', { cache: 'no-store' }).then(saveShell).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;

  if (req.mode === 'navigate') {
    event.respondWith(openApp(event));
    return;
  }

  // Hashed build files never change: cache first.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && url.pathname.startsWith('/assets/')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
