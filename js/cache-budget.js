"use strict";
(() => {
  // One decimal 0.5 GB budget per origin. Firestore manages its own cleanup.
  const total = 500000000, firestore = 30000000, local = 10000000;
  const capacity = total - firestore - local;
  const ttl = 7 * 86400000;
  const db = new Promise((resolve, reject) => {
    const request = indexedDB.open("kmc-public-cache-v1", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("records");
      request.result.createObjectStore("bodies");
    };
    request.onsuccess = () => {
      const connection = request.result;
      connection.onversionchange = () => connection.close();
      resolve(connection);
    };
    request.onerror = request.onblocked = reject;
  }).catch(() => null);

  // IndexedDB serializes these transactions across pages and service workers.
  // The index is small. Reading it never loads the gallery into memory.
  async function change(mode, key, blob) {
    const connection = await db;
    if (!connection) return null;
    const cost = blob ? blob.size + 4 * key.length + 512 : 0;
    if (cost > capacity) return null;
    return new Promise((resolve, reject) => {
      const tx = connection.transaction(["records", "bodies"], "readwrite");
      const records = tx.objectStore("records"), bodies = tx.objectStore("bodies");
      let result = null;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      function remove(k) { records.delete(k); bodies.delete(k); }
      if (mode === "delete") return remove(key);
      if (mode === "get") {
        const req = records.get(key);
        req.onsuccess = () => {
          const row = req.result;
          if (!row) return;
          if (Date.now() - row.saved >= ttl) return remove(key);
          row.used = Date.now();
          records.put(row, key);
          const read = bodies.get(key);
          read.onsuccess = () => { result = read.result; };
        };
        return;
      }
      const req = records.getAll();
      req.onsuccess = () => {
        let used = cost;
        const rows = req.result.sort((a,b) => b.used-a.used);
        for (const row of rows) {
          if (row.key === key) continue;
          if (Date.now()-row.saved >= ttl || used + row.cost > capacity) {
            remove(row.key);
          } else used += row.cost;
        }
        if (blob) {
          const now = Date.now();
          bodies.put(blob,key);
          records.put({key,cost,saved:now,used:now},key);
          result = true;
        }
      };
    }).catch(() => null);
  }
  const owns = k => k && (k.startsWith("kmc-shared-data-v2:") ||
    ["kmc-full-logo-v1","kmc-public-team-v4","kmc-public-performances-page-v1"].includes(k));
  function store(key,value) {
    try {
      if (key && !owns(key)) return;
      let used = key ? 2*(key.length+value.length) : 0;
      if (used > local) return;
      const rows = [];
      for (let i=0; i<localStorage.length; i++) {
        const k=localStorage.key(i);
        if (!owns(k) || k===key) continue;
        const raw=localStorage.getItem(k)||"";
        let saved=0;
        try { saved=JSON.parse(raw)?.savedAt||0; } catch {}
        rows.push({k,saved,size:2*(k.length+raw.length)});
      }
      for (const row of rows.sort((a,b)=>b.saved-a.saved)) {
        if (used+row.size>local) localStorage.removeItem(row.k);
        else used+=row.size;
      }
      if (key) localStorage.setItem(key,value);
    } catch { /* Private mode and browser quotas can disable storage. */ }
  }
  async function trim() {
    await change("trim");
    try {
      await Promise.all(["kmc-watched-video-chunks-v1","kmc-watched-scrub-frames-v1",
        "kmc-public-performance-images-v1"].map(name=>caches.delete(name)));
    } catch {}
  }
  self.KmcCache = { total, firestore, capacity, store, trim,
    get:key=>change("get",key), put:(key,blob)=>change("put",key,blob),
    remove:key=>change("delete",key) };
  if (typeof document !== "undefined") {
    store();
    trim().catch(()=>{});
    // Old releases used an unbounded, catalogue-only database.
    try { indexedDB.deleteDatabase("kmc-public-performances"); } catch {}
  }
})();
