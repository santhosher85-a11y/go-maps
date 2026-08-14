/* Service worker — caches ONLY this app's own files, from this origin.
   It never touches, stores or inspects anything from Google, Waze or OpenStreetMap:
   those requests are passed straight through to the network, untouched. */
"use strict";

var CACHE = "go-maps-v1";
var SHELL = [
  "./",
  "index.html",
  "app.css",
  "app.js",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "maskable-512.png",
  "apple-touch-icon.png",
  "favicon-32.png"
];

self.addEventListener("install", function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(c){ return c.addAll(SHELL); })
      .then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){ return k===CACHE ? null : caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function(e){
  var req = e.request;

  // Only ever handle same-origin GETs. Everything else (maps, geocoding) is left alone.
  if(req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch(err) { return; }
  if(url.origin !== self.location.origin) return;

  // Page loads: network first so an update lands quickly, cache as the offline fallback.
  if(req.mode === "navigate"){
    e.respondWith(
      fetch(req).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put("index.html", copy); });
        return res;
      }).catch(function(){
        return caches.match("index.html").then(function(m){
          return m || new Response("Offline", {status:503, headers:{"Content-Type":"text/plain"}});
        });
      })
    );
    return;
  }

  // Assets: cache first, refresh quietly in the background.
  e.respondWith(
    caches.match(req).then(function(hit){
      var net = fetch(req).then(function(res){
        if(res && res.status === 200 && res.type === "basic"){
          var copy = res.clone();
          caches.open(CACHE).then(function(c){ c.put(req, copy); });
        }
        return res;
      }).catch(function(){ return hit; });
      return hit || net;
    })
  );
});
