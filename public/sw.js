// HackVault service worker: makes the app installable and shows a friendly
// page when you open it offline. It never caches your data.
const OFFLINE = "hv-offline-v1";
const OFFLINE_HTML = `<!doctype html><meta name="viewport" content="width=device-width"><title>HackVault</title>
<body style="font-family:monospace;background:#FFFDF7;display:grid;place-items:center;height:100vh;margin:0">
<div style="border:3px solid #000;background:#fff;padding:24px;box-shadow:6px 6px 0 #000;max-width:320px">
<h1 style="margin:0 0 8px">You're offline</h1><p>HackVault needs a connection to research hackathons. Try again when you're back online.</p>
<button onclick="location.reload()" style="border:2px solid #000;background:#FFDE00;padding:8px 12px;font-weight:bold">Retry</button></div>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(OFFLINE).then((c) => c.put("/__offline", new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html" } })))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== OFFLINE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(fetch(event.request).catch(() => caches.match("/__offline")));
});
