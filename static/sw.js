/* BeyondSight service worker - cache-first pe static, retea pe pagini */
var CACHE = "beyondsight-v2";

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll([
        "/static/css/style.css",
        "/static/js/app.js",
        "/manifest.json",
        "/icons/icon-192.png"
      ]);
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k !== CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/static/") === 0
    || url.pathname === "/manifest.json"
    || url.pathname.indexOf("/icons/") === 0) {
    e.respondWith(
      caches.match(e.request).then(function (hit) {
        var net = fetch(e.request).then(function (resp) {
          if (resp && resp.ok) {
            var clone = resp.clone();
            caches.open(CACHE).then(function (c) {
              c.put(e.request, clone);
            });
          }
          return resp;
        }).catch(function () { return hit; });
        return hit || net;
      })
    );
  }
});
