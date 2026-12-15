"use strict";
// Only public performance images. Do not intercept navigation, profiles, video or API calls.
const CACHE = "kmc-public-performance-images-v1";
const ROOT =
  "/v0/b/kmc-samulnori.firebasestorage.app/o/performance-highlights/";
const MAX = 120,
  TTL = 7 * 86400000;
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
const expiryKey = new URL("image-expirations", self.registration.scope).href;
let writes = Promise.resolve();
function remember(cache, request, response) {
  const copy = response.clone();
  writes = writes
    .then(async () => {
      const previous = await cache.match(expiryKey);
      const dates = previous ? await previous.json() : {};
      await cache.put(request, copy);
      dates[request.url] = Date.now();
      const keys = Object.keys(dates).sort((a, b) => dates[b] - dates[a]);
      for (const url of keys.slice(MAX)) {
        await cache.delete(url);
        delete dates[url];
      }
      await cache.put(expiryKey, new Response(JSON.stringify(dates)));
    })
    .catch(() => {});
  return writes;
}
async function read(request, keep) {
  let cache, hit;
  try {
    cache = await caches.open(CACHE);
    hit = await cache.match(request);
    if (hit) {
      const index = await cache.match(expiryKey);
      if (index && Date.now() - (await index.json())[request.url] < TTL)
        return hit;
    }
  } catch {}
  try {
    const response = await fetch(request);
    if (cache && (response.ok || response.type === "opaque"))
      keep(remember(cache, request, response));
    return response;
  } catch (e) {
    if (hit) return hit;
    throw e;
  }
}
self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (r.method !== "GET" || r.destination !== "image" || r.mode !== "no-cors")
    return;
  const url = new URL(r.url);
  if (
    url.origin !== "https://firebasestorage.googleapis.com" ||
    !decodeURIComponent(url.pathname).startsWith(ROOT)
  )
    return;
  let work;
  const response = read(r, (task) => {
    work = task;
  });
  event.respondWith(response);
  event.waitUntil(
    response.then(
      () => work,
      () => {},
    ),
  );
});
self.addEventListener("message", (event) => {
  const url = event.data?.failedImage;
  if (
    typeof url === "string" &&
    url.startsWith("https://firebasestorage.googleapis.com/")
  )
    event.waitUntil(caches.open(CACHE).then((cache) => cache.delete(url)));
});
