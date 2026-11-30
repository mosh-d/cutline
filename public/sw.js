// Cutline service worker. It only touches the editor's own static files:
// media and API responses must always be live, never cached.
const VERSION = 'cutline-v1';
const PRECACHE = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Cutline is not running</title>
<style>html,body{height:100%;margin:0;background:#05060a;color:#e8edf7;
font:16px/1.6 "Segoe UI",system-ui,sans-serif;display:grid;place-items:center;text-align:center}
main{max-width:32rem;padding:2rem}h1{font-size:1.25rem;margin:0 0 .75rem}
p{color:#9aa6bd;margin:0 0 .5rem}code{color:#8fb4ff}</style></head>
<body><main><h1>Cutline isn't running</h1>
<p>The editor page is here, but the local server behind it is stopped.</p>
<p>Start it with the <strong>Cutline</strong> shortcut on your desktop (or <code>start.cmd</code> in the project folder), then reload this window.</p>
</main></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () => new Response(OFFLINE, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      )
    );
    return;
  }

  const cacheable =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest';
  if (!cacheable) return;

  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
    )
  );
});
