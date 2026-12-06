/* Street Archive service worker — makes the site installable and quick to open.
   - Pages and our own files: try the network first (always fresh), fall back to the
     saved copy when offline or the signal is bad.
   - Versioned libraries (Leaflet, Supabase from unpkg): saved once, reused.
   - Database, sign-in, map tiles and everything else: not touched. */
var VERSION = "sa-20261206h";
var CORE = ["./", "index.html", "styles.css", "script.js", "js/config.js", "js/backend.js",
            "data/crews.js", "data/events.js", "club_logos/site_logo.png", "icons/icon-192.png?v=2", "icons/badge-96.png", "manifest.webmanifest"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(CORE).catch(function () {}); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Phone notifications (join requests, posts waiting for approval)
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "Street Archive", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Street Archive", {
    body: d.body || "", icon: "icons/icon-192.png?v=2", badge: "icons/badge-96.png",
    tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || "./" }
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && "focus" in c) { return c.focus().then(function (w) { return w && w.navigate ? w.navigate(url) : w; }); }
    }
    return self.clients.openWindow(url);
  }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  // versioned libraries: cache first
  if (url.hostname === "unpkg.com") {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;              // database, tiles, Google etc.
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // our pages & files: network first, saved copy as backup.
  // Pages and unversioned files skip the browser's 10-minute HTTP cache so a new upload shows on the next open.
  var fresh = req.mode === "navigate" || !url.search;
  e.respondWith((fresh ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req)).then(function (res) {
    // (a sign-in return page with ?code= or ?error= is never saved)
    if (res.ok && res.type === "basic" && !/[?&](code|error)=/.test(url.search)) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error());
    });
  }));
});
