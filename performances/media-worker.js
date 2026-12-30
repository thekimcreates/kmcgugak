"use strict";
importScripts("/js/cache-budget.js?v=500m1");
const ROOT="/v0/b/kmc-samulnori.firebasestorage.app/o/performance-highlights/";
function allowed(src) {
  try {
    const u=new URL(src);
    return u.origin==="https://firebasestorage.googleapis.com" &&
      decodeURIComponent(u.pathname).startsWith(ROOT);
  } catch { return false; }
}
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil(Promise.all([self.clients.claim(),KmcCache.trim()])));
async function load(request,keep) {
  const key=request.url;
  try {
    const hit=await KmcCache.get(key);
    if(hit) return new Response(hit,{headers:{"Content-Type":hit.type}});
    // Opaque cross-origin responses cannot be weighed. Request a readable
    // copy, and let the browser display the original when CORS is unavailable.
    const response=await fetch(key,{mode:"cors",credentials:"omit",cache:"no-store"});
    if(!response.ok) return fetch(request);
    const type=response.headers.get("Content-Type")||"";
    if(/^image\//i.test(type)&&Number(response.headers.get("Content-Length"))<=KmcCache.capacity){
      const copy=response.clone();
      keep(copy.blob().then(blob=>KmcCache.put(key,blob)).catch(()=>{}));
    }
    return response;
  } catch {return fetch(request);}
}
self.addEventListener("fetch",e=>{
  const r=e.request;
  if(r.method!=="GET" || r.destination!=="image" || r.mode!=="no-cors" || !allowed(r.url))return;
  let write;
  const response=load(r,task=>{write=task;});
  e.respondWith(response);
  e.waitUntil(response.then(()=>write,()=>{}));
});
self.addEventListener("message",e=>{
  const url=e.data?.failedImage;
  if(typeof url==="string"&&allowed(url))e.waitUntil(KmcCache.remove(url));
});
