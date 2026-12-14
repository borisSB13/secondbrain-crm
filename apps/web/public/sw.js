/* Service worker de la version light : installabilité (Android / APK) et page « hors ligne ». Aucune donnée n'est mise en cache. */
const SHELL = "sbcrm-shell-v1";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/hors-ligne"])).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match("/hors-ligne").then((r) => r || new Response("Pas de connexion", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }))));
});
