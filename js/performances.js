"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  // A cached copy of the pre-redesign HTML can request this newer script.
  if (!$("cards")) {
    const url = new URL(location.href);
    if (!url.searchParams.has("pageVersion")) {
      url.searchParams.set("pageVersion", "26p5");
      location.replace(url.href);
    }
    return;
  }
  const [cards, pane, sheet, filters, gallery, viewer, grid, stage, strip] =
    "cards pane sheet filters gallery viewer grid stage strip"
      .split(" ")
      .map($);
  const demo = window.previewData;
  let db;
  const el = (tag, cls = "", text = "") => {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    return n;
  };
  function btn(label, fn, cls = "") {
    const b = el("button", cls, label);
    b.onclick = fn;
    return b;
  }
  function link(text, url, cls = "link") {
    const a = el("a", cls, text);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }
  function safe(url, photo = false) {
    if (typeof url !== "string") return "";
    if (photo && /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(url))
      return url;
    try {
      const u = new URL(url, location.href);
      return url && u.protocol === "https:" ? u.href : "";
    } catch {
      return "";
    }
  }
  // A blocked database or a full disk must never block live content.
  const database = new Promise((resolve) => {
    const request = indexedDB.open("kmc-public-performances", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("catalogue");
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = request.onblocked = () => resolve(null);
  }).catch(() => null);
  function limited(task, ms) {
    let timer;
    return Promise.race([
      task,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]).finally(() => clearTimeout(timer));
  }
  async function readSaved(store, key) {
    try {
      const db = await database;
      if (db)
        return await new Promise((resolve, reject) => {
          const req = db.transaction(store).objectStore(store).get(key);
          req.onsuccess = () => resolve(req.result);
          req.onerror = reject;
        });
    } catch {}
    return null;
  }
  async function saveCatalogue(data) {
    try {
      const db = await database;
      if (!db) return;
      const tx = db.transaction("catalogue", "readwrite");
      tx.objectStore("catalogue").put(data, "public");
      tx.oncomplete = () => {
        try {
          localStorage.removeItem(cacheKey);
        } catch {}
      };
    } catch {}
  }
  let worker;
  try {
    worker = navigator.serviceWorker;
  } catch {}
  const controlled = new Promise((resolve) => {
    if (!worker || demo) return resolve();
    if (worker.controller) resolve();
    else worker.addEventListener("controllerchange", resolve, { once: true });
    worker
      .register("/performances/media-worker.js", { scope: "/performances/" })
      .catch(() => resolve());
  }).catch(() => {});
  async function loadPicture(img, src) {
    if (!src.startsWith("data:")) await limited(controlled, 250);
    const failure = img.onerror;
    img.onerror = () => {
      worker?.controller?.postMessage({ failedImage: src });
      img.onerror = failure;
      failure?.call(img);
    };
    img.src = src;
  }
  function picture(url, alt = "", personal = false) {
    const src = safe(url, true);
    if (!src) return el("span", "blank", "♫");
    const img = new Image();
    img.alt = alt;
    img.decoding = "async";
    img.className = "loading-image";
    img.onload = () => img.classList.remove("loading-image");
    img.onerror = () => img.replaceWith(el("span", "blank", "♫"));
    img.loading = "lazy";
    if (personal || src.startsWith("data:")) img.src = src;
    else loadPicture(img, src);
    return img;
  }
  function skeleton() {
    const block = (cls) => el("div", "placeholder " + cls);
    function lines() {
      const box = el("div", "meta");
      box.append(block("title-line"), block("date-line"), block("music-line"));
      return box;
    }
    cards.setAttribute("aria-busy", "true");
    cards.replaceChildren();
    for (let i = 0; i < 4; i++) {
      const card = el("div", "card");
      card.setAttribute("aria-hidden", "true");
      card.append(block("cover"), lines());
      cards.append(card);
    }
    pane.replaceChildren();
    if (!split && !idFromHash()) {
      sheet.close();
      return;
    }
    const host = split ? pane : sheet;
    host.replaceChildren();
    const tiles = el("div", "preview");
    for (let i = 0; i < 4; i++) tiles.append(block("thumb"));
    const body = el("div", "body skeleton-body");
    if (split) {
      sheet.close();
      const hero = el("div", "hero");
      tiles.className = "skeleton-tiles";
      hero.append(block("cover"), tiles);
      host.append(hero, lines());
    } else {
      const cover = block("cover");
      const close = btn("×", () => route(""), "close");
      close.setAttribute("aria-label", "Close details");
      cover.append(close);
      host.append(cover, lines());
      body.append(tiles);
      show(sheet);
    }
    body.append(block("title-line"));
    for (let i = 0; i < 6; i++) body.append(block("member-line"));
    host.append(body);
  }
  function show(d) {
    if (!d.open) d.showModal();
  }
  function dismiss(d) {
    if (d === sheet) route("");
    else if (d === viewer) closeViewer();
    else d.close();
  }
  for (const d of document.querySelectorAll("dialog")) {
    d.oncancel = (e) => {
      e.preventDefault();
      dismiss(d);
    };
    d.onclick = (e) => {
      if (e.target.closest(".close")) dismiss(d);
    };
    d.onpointerdown = (e) => {
      if (e.target === d && !inside(d, e)) dismiss(d);
    };
  }
  function inside(n, e) {
    const r = n.getBoundingClientRect();
    return (
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom
    );
  }
  $("menu").onclick = () =>
    $("menu").setAttribute(
      "aria-expanded",
      document.querySelector("nav").classList.toggle("open"),
    );
  const groups = ["Arrangements", "Members", "Year"],
    chosen = groups.map(() => new Set());
  let all = [],
    names = new Map(),
    options = [],
    tab = 0,
    split = false,
    active,
    updated,
    offline = false,
    user = null,
    version = 0,
    loading = false;
  const photos = new Map();
  function idFromHash() {
    const raw = location.hash.slice(1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  let renderedRows = [];
  let pendingLink = true;

  const name = (id) => names.get(id) || id;
  const two = (n) => String(n).padStart(2, "0");
  function eventTime(p) {
    const stamp = Date.parse(p.date + "T" + (p.clock || "23:59") + ":00Z");
    let t = stamp;
    try {
      const zone = new Intl.DateTimeFormat("sv-SE", {
        timeZone: p.timezone || "America/Los_Angeles",
        dateStyle: "short",
        timeStyle: "medium",
        hourCycle: "h23",
      });
      for (let i = 0; i < 2; i++)
        t += stamp - Date.parse(zone.format(t).replace(" ", "T") + "Z");
    } catch {
      return stamp;
    }
    return Number.isFinite(t) ? t : stamp;
  }
  function normalize(p, labels) {
    const clock =
      !p.timeTbd && /^\d{1,2}:\d{2}/.test(p.time)
        ? p.time.split(":").slice(0, 2).map(two).join(":")
        : "";
    const date = new Date(p.date + "T12:00:00").toLocaleDateString("en-US", {
      dateStyle: "full",
    });
    const time = clock
      ? new Date("2000-01-01T" + clock).toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
        })
      : p.timeTbd
        ? "Time TBD"
        : "Time unavailable";
    const music = (p.arrangementIds || [])
      .map((id) => labels.get(id))
      .filter(Boolean);
    const values = [
      music.length ? music : p.arrangements || [],
      p.memberIds?.length ? p.memberIds : p.members || [],
      [p.date.slice(0, 4)],
    ];
    return {
      ...p,
      clock,
      stamp: eventTime({ ...p, clock }),
      values,
      title: p.locationTbd
        ? "Location TBD"
        : p.locationName || p.location || "Location TBD",
      when: date + " · " + time,
      summary: p.arrangementsTbd
        ? "Arrangements TBD"
        : values[0].join(" · ") || "Arrangement details coming soon",
    };
  }
  let snapshot, queued;
  function populate(data) {
    if (gallery.open || viewer.open) {
      queued = data;
      return;
    }
    const same =
      snapshot &&
      ["records", "members", "arrangements"].every(
        (k) => JSON.stringify(snapshot[k]) === JSON.stringify(data[k]),
      );
    snapshot = data;
    if (same) {
      updated = data.savedAt;
      status();
      return;
    }
    cards.removeAttribute("aria-busy");
    $("filter").disabled = false;
    const oldBody = (split ? pane : sheet).querySelector(".body");
    const offset = oldBody?.scrollTop || 0;
    const oldId = active?.id;

    names = new Map();
    for (const m of data.members || []) {
      const parts = m.name
        ?.toLowerCase()
        .split(/\s+/)
        .map((s) => s.replace(/[^a-z0-9]/g, ""))
        .filter(Boolean);
      const yr = m.service?.match(/(?:19|20)(\d\d)\s*[-–—]/)?.[1];
      if (!m.name) continue;
      if (m.id) names.set(m.id, m.name);
      if (yr && parts?.length)
        names.set(yr + parts.at(-1) + parts[0][0], m.name);
    }
    const labels = new Map(
      (data.arrangements || []).map((m) => [
        m.id,
        [m.name, m.koreanName].filter(Boolean).join(" "),
      ]),
    );
    all = data.records
      .filter((p) => !p.hidden && /^\d{4}-\d\d-\d\d$/.test(p.date))
      .map((p) => normalize(p, labels))
      .sort((a, b) => b.stamp - a.stamp);
    options = groups.map((_, i) =>
      [...new Set(all.flatMap((p) => p.values[i]))].sort((a, b) =>
        i === 2
          ? b.localeCompare(a)
          : i === 1
            ? name(a).split(" ").at(-1).localeCompare(name(b).split(" ").at(-1))
            : a.localeCompare(b),
      ),
    );
    updated = data.savedAt;
    status();
    layout(true);
    const newBody = (split ? pane : sheet).querySelector(".body");
    if (newBody && oldId === active?.id) newBody.scrollTop = offset;
    if (filters.open) renderOptions();
  }
  function status() {
    if (!updated) return;
    const m = Math.floor((Date.now() - updated) / 60000);
    const units =
      m < 60
        ? [m, "minute"]
        : m < 1440
          ? [Math.floor(m / 60), "hour"]
          : [Math.floor(m / 1440), "day"];
    $("refresh").textContent = demo
      ? "Preview · Sample performances"
      : "Last updated " +
        (m < 1
          ? "just now"
          : units[0] + " " + units[1] + (units[0] > 1 ? "s" : "") + " ago") +
        (offline ? " • Offline Mode" : "");
  }
  const cacheKey = "kmc-public-performances-page-v1";
  for (const dialog of [gallery, viewer])
    dialog.addEventListener("close", () => {
      if (queued && !gallery.open && !viewer.open) {
        const next = queued;
        queued = null;
        populate(next);
      }
    });
  let initialized = false;
  async function load() {
    if (!initialized) return;
    if (loading) return;
    if (demo) return populate(demo);
    loading = true;
    if (!updated) {
      if (offline) layout(true);
      $("refresh").textContent = "Loading…";
    }
    try {
      const store = window.KMCDataStore;
      const content = async (key) =>
        (await db.collection("siteContent").doc(key).get()).data();
      const [records, team, music] =
        (await limited(
          Promise.all([
            store
              ? store.getPerformances()
              : db
                  .collection("performances")
                  .orderBy("date")
                  .get()
                  .then((q) => q.docs.map((d) => ({ ...d.data(), id: d.id }))),
            (store ? store.getTeam() : content("team")).catch(() => null),
            (store ? store.getArrangements() : content("arrangements")).catch(
              () => null,
            ),
          ]),
          25000,
        )) || [];
      if (!Array.isArray(records)) throw Error("No catalogue");
      const data = {
        records: records.filter((p) => !p.hidden),
        members:
          team?.members?.map(({ id, name, service }) => ({
            id,
            name,
            service,
          })) ?? snapshot?.members,
        arrangements: music?.arrangements ?? snapshot?.arrangements,
        savedAt: Date.now(),
      };
      offline = false;
      populate(data);
      saveCatalogue(data);
    } catch (e) {
      offline = true;
      if (updated) status();
      else {
        cards.removeAttribute("aria-busy");
        cards.replaceChildren(
          btn("Couldn’t load performances · Try again", load),
        );
        pane.replaceChildren();
        sheet.close();
        $("refresh").textContent = "Try again";
      }
    } finally {
      loading = false;
    }
  }
  $("refresh").onclick = load;
  setInterval(status, 60000);
  function layout(force = false) {
    const w = innerWidth,
      h = innerHeight;
    document.body.classList.toggle(
      "wide",
      w >= 900 || (Math.min(w, h) >= 600 && w >= 760),
    );
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = "12px " + getComputedStyle(document.body).fontFamily;
    const min = all.reduce(
      (v, p) => Math.max(v, ctx.measureText(p.when).width + 26),
      260,
    );
    const next = w * 0.4 - 50 >= min && ((w > h && w >= 760) || w >= 900);
    grid.style.setProperty(
      "--cell",
      (next ? Math.max(1, (((w * 0.6 - 48) * 9) / 32 - 6) / 2) : 92) + "px",
    );
    if (force || next !== split) {
      split = next;
      document.body.classList.toggle("split", split);
      render(true);
    }
  }
  window.addEventListener("resize", () => layout());
  function visible() {
    return all.filter((p) =>
      chosen.every(
        (set, i) => !set.size || p.values[i].some((x) => set.has(x)),
      ),
    );
  }
  function route(id) {
    if (id !== idFromHash())
      history[id ? "pushState" : "replaceState"](
        null,
        "",
        location.pathname +
          location.search +
          (id ? "#" + encodeURIComponent(id) : ""),
      );
    render();
  }
  window.addEventListener("hashchange", () => {
    if (viewer.open) viewer.close();
    gallery.close();
    pendingLink = true;
    if (filters.open) filters.close();
    render();
  });
  function meta(p) {
    const m = el("div", "meta");
    m.append(
      el("strong", "", p.title),
      el("p", "", p.when),
      el("p", "", p.summary),
    );
    return m;
  }
  function cover(p) {
    const c = el("div", "cover");
    c.append(picture(p.highlightPhotoUrl));
    return c;
  }
  function render(force = false) {
    if (!updated) {
      if (!offline || loading) skeleton();
      return;
    }
    const id = idFromHash();
    let rows = visible();
    const target = id && all.find((p) => p.id === id);
    if (target && pendingLink && !rows.includes(target)) {
      chosen.forEach((group) => group.clear());
      rows = visible();
    }
    const reveal = target && pendingLink;
    if (target) pendingLink = false;
    const selected =
      id && !target
        ? null
        : rows.find((p) => p.id === id) || (split ? rows[0] : null);
    // Never rewrite a pending link when a cached list is incomplete.
    // Only a deliberate filter edit may deselect an existing performance.
    if (target && !rows.includes(target) && filters.open) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    $("count").textContent =
      rows.length +
      (rows.length === all.length ? "" : " of " + all.length) +
      " performance" +
      (all.length === 1 ? "" : "s");
    const scroll = $("list").scrollTop;
    const missing = Boolean(id && !target && updated);
    if (
      missing ||
      !rows.length ||
      rows.length !== renderedRows.length ||
      rows.some((row, i) => row !== renderedRows[i])
    ) {
      cards.replaceChildren();
      if (missing) {
        const notice = el(
          "p",
          "missing",
          "This performance is unavailable in the current list. ",
        );
        notice.append(btn("Refresh", load));
        cards.append(notice);
      }
      if (!rows.length)
        cards.append(el("p", "", "No performances match these filters."));
      for (const p of rows) {
        const card = el("div", "card"),
          button = btn("", () => route(p.id));
        button.append(cover(p), meta(p));
        card.append(button);
        cards.append(card);
      }
      renderedRows = missing ? [] : rows;
      $("list").scrollTop = scroll;
    }
    rows.forEach((row, i) =>
      cards.children[i + Number(missing)].classList.toggle(
        "active",
        split && row === selected,
      ),
    );
    // Only reveal a linked card outside the viewport. A card tap leaves the list in place.
    if (reveal) {
      const card = cards.children[rows.indexOf(target)],
        box = card.getBoundingClientRect(),
        viewport = $("list").getBoundingClientRect();
      if (box.bottom <= viewport.top + 90 || box.top >= viewport.bottom)
        $("list").scrollTop +=
          box.top + box.height / 2 - viewport.top - (viewport.height + 90) / 2;
    }
    if (split || !selected) sheet.close();
    if (!selected) {
      active = null;
      version++;
      pane.replaceChildren();
      return;
    }
    if (!force && active === selected) return;
    active = selected;
    const token = ++version;
    const host = split ? pane : sheet;
    (split ? sheet : pane).replaceChildren();
    host.replaceChildren();
    if (!split) show(sheet);
    detail(selected, host, token);
  }
  function updateFilters() {
    const count = visible().length;
    $("reset").hidden = !chosen.some((s) => s.size);
    $("apply").textContent =
      "Show " + count + " performance" + (count === 1 ? "" : "s");
    $("tabs").replaceChildren(
      ...groups.map((title, i) => {
        const b = btn(
          title + (chosen[i].size ? " · " + chosen[i].size : ""),
          () => {
            tab = i;
            renderOptions();
          },
        );
        b.setAttribute("aria-pressed", tab === i);
        return b;
      }),
    );
  }
  function renderOptions() {
    updateFilters();
    const o = $("options");
    o.dataset.tab = tab;
    o.replaceChildren();
    o.scrollTop = 0;
    for (const v of options[tab]) {
      const label = el("label"),
        box = el("input");
      box.type = "checkbox";
      box.checked = chosen[tab].has(v);
      if (tab === 1) {
        const avatar = el("span", "avatar", name(v)[0]);
        label.append(avatar);
        if (user && db && /^[\w-]+$/.test(v)) {
          if (!photos.has(v))
            photos.set(
              v,
              db
                .collection("memberProfiles")
                .doc(v)
                .get()
                .then((d) => d.data()?.photoBase64)
                .catch(() => ""),
            );
          photos.get(v).then((src) => {
            if (src && avatar.isConnected)
              avatar.replaceChildren(
                picture(
                  /^(https:|data:)/.test(src)
                    ? src
                    : "data:image/jpeg;base64," + src,
                  "",
                  true,
                ),
              );
          });
        }
      }
      label.append(el("span", "", tab === 1 ? name(v) : v), box);
      o.append(label);
      box.onchange = () => {
        chosen[tab][box.checked ? "add" : "delete"](v);
        updateFilters();
        render();
      };
    }
  }
  $("filter").onclick = () => {
    tab = 0;
    renderOptions();
    show(filters);
  };
  $("reset").onclick = () => {
    chosen.forEach((s) => s.clear());
    renderOptions();
    render();
  };
  $("apply").onclick = () => {
    filters.close();
    $("list").scrollTop = 0;
  };
  const responses = {
    going: "Going",
    unsure: "Not sure",
    notGoing: "Not going",
  };
  async function attendance(p) {
    const account = user;
    const token = await account.getIdToken();
    const result = await fetch(
      "https://us-central1-kmc-samulnori.cloudfunctions.net/getPerformanceAttendance",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ data: { performanceId: p.id } }),
      },
    );
    const data = (await result.json()).result;
    if (!result.ok || !data || account !== user)
      throw Error("Attendance unavailable");
    return data;
  }
  function people(p, body, token) {
    const upcoming = p.stamp > Date.now();
    const list = el("div", "people");
    body.append(el("h3", "", "Member Attendance"), list);
    function fill({ responses: answers = {}, memberNames = {} } = {}) {
      const recorded = new Set([
        ...p.values[1],
        ...Object.keys(memberNames),
        ...Object.keys(answers),
      ]);
      const roster = [
        ...new Map([...names.keys()].map((id) => [name(id), id])).values(),
      ].filter(
        (id) =>
          ![...recorded].some(
            (other) => other !== id && name(other) === name(id),
          ),
      );
      const ids = [
        ...new Set([
          ...roster,
          ...p.values[1],
          ...Object.keys(memberNames),
          ...Object.keys(answers),
        ]),
      ];
      const answer = (id) =>
        upcoming
          ? answers[id]
          : p.values[1].includes(id)
            ? "going"
            : "notGoing";
      const rank = (id) =>
        id === user?.uid
          ? -1
          : ({ going: 0, notGoing: 1, unsure: 2 }[answer(id)] ?? 3);
      const full = (id) => memberNames[id] || name(id);
      ids.sort(
        (a, b) =>
          rank(a) - rank(b) ||
          full(a).split(" ").at(-1).localeCompare(full(b).split(" ").at(-1)) ||
          full(a).localeCompare(full(b)),
      );
      list.replaceChildren();
      if (!ids.length)
        list.append(
          el(
            "p",
            "",
            p.membersTbd ? "Member list coming soon." : "No members listed.",
          ),
        );
      for (const id of ids) {
        const state = answer(id),
          row = el(
            "div",
            "person " + (state || ""),
            id === user?.uid ? "You (" + full(id) + ")" : full(id),
          );
        const mark = el(
          "b",
          "",
          { going: "✓", notGoing: "×", unsure: "?" }[state] || "—",
        );
        mark.setAttribute(
          "aria-label",
          upcoming
            ? responses[state] || "No response"
            : state === "going"
              ? "Attended"
              : "Did not attend",
        );
        row.append(mark);
        list.append(row);
      }
    }
    fill();
    if (user && upcoming)
      attendance(p)
        .then((data) => {
          if (token === version) fill(data);
        })
        .catch(() => {
          if (token === version)
            list.before(el("p", "", "Couldn’t refresh attendance."));
        });
  }
  function mediaFor(p) {
    return (p.galleryItems || [])
      .filter((x) => safe(x.url, true))
      .map((x) => {
        const video =
          x.type === "video" ||
          /^video\//i.test(x.mimeType) ||
          /\.(mp4|mov|webm|m4v|avi|mkv)($|[?#])/i.test(x.url);
        const file = String(
          x.fileName ||
            x.filename ||
            x.originalName ||
            x.name ||
            x.storagePath ||
            x.path ||
            x.url.split("?")[0],
        )
          .split(/\/|%2F/i)
          .at(-1);
        return { ...x, video, file };
      })
      .sort(
        (a, b) =>
          Number(b.video) - Number(a.video) ||
          a.file.localeCompare(b.file, undefined, { sensitivity: "base" }),
      );
  }
  let items = [];
  const durations = new Map();
  function seconds(value) {
    const parts = String(value ?? "").split(":");
    if (parts.length > 3 || parts.some((x) => !/^\d+(?:\.\d+)?$/.test(x)))
      return 0;
    return parts.reduce((sum, x) => sum * 60 + Number(x), 0);
  }
  function videoTime(item, preview) {
    const label = el("small", "", "…");
    function display(t) {
      const n = Math.max(1, Math.round(t));
      label.textContent =
        (n >= 3600
          ? Math.floor(n / 3600) + ":" + two(Math.floor(n / 60) % 60)
          : Math.floor(n / 60)) +
        ":" +
        two(n % 60);
    }
    const stored =
      seconds(item.durationSeconds) ||
      seconds(item.duration) ||
      seconds(item.durationMs) / 1000;
    if (stored) {
      display(stored);
      return label;
    }
    if (!durations.has(item.url)) {
      const result = new Promise((resolve) => {
        const v = preview || el("video");
        const finish = (t) => {
          clearTimeout(timer);
          v.onloadedmetadata = v.ondurationchange = v.onerror = null;
          if (!preview) {
            v.removeAttribute("src");
            v.load();
          }
          resolve(t);
        };
        const timer = setTimeout(() => finish(0), 20000);
        v.onloadedmetadata = v.ondurationchange = () => {
          if (Number.isFinite(v.duration) && v.duration > 0) finish(v.duration);
        };
        v.onerror = () => finish(0);
        if (!preview) {
          v.preload = "metadata";
          v.muted = true;
          v.playsInline = true;
          v.src = item.url;
        }
      });
      durations.set(item.url, result);
    }
    durations.get(item.url).then((t) => {
      if (t) display(t);
      else {
        label.hidden = true;
        durations.delete(item.url);
      }
    });
    return label;
  }
  function thumb(i, fn) {
    const item = items[i],
      b = btn("", () => fn(i), "thumb");
    b.setAttribute("aria-label", (item.video ? "Video " : "Photo ") + (i + 1));
    const src = [
      item.thumbnailDataUrl,
      item.thumbnailUrl,
      item.thumbnail,
      item.thumbUrl,
      item.previewUrl,
    ].find((url) => safe(url, true));
    if (!src && item.video) {
      const v = el("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "metadata";
      v.classList.add("loading-image");
      for (const type of ["loadedmetadata", "error"])
        v.addEventListener(type, () => v.classList.remove("loading-image"), {
          once: true,
        });
      v.src = item.url;
      b.append(v);
    } else b.append(picture(src || item.url));
    if (item.video) b.append(videoTime(item, src ? null : b.firstChild));
    return b;
  }
  function detail(p, host, token) {
    items = mediaFor(p);
    const body = el("div", "body"),
      hero = cover(p),
      map = el("div", "map");
    const address = p.locationAddress || "";
    map.append(
      link(
        "↗  Open in Maps",
        (/iPhone|iPad|Macintosh/.test(navigator.userAgent)
          ? "https://maps.apple.com/?q="
          : "https://www.google.com/maps/search/?api=1&query=") +
          encodeURIComponent(address || p.title),
        "",
      ),
    );
    if (address)
      map.append(
        el(
          "p",
          "",
          address.startsWith(p.title)
            ? address.slice(p.title.length).replace(/^[ ,:–-]+/, "")
            : address,
        ),
      );
    const see = () => btn("See All (" + items.length + ")", openGrid);
    if (split) {
      const top = el("div", "hero"),
        preview = el("div", "stripPreview"),
        info = el("div", "info");
      const image = btn("");
      image.style.width = "100%";
      image.style.height = "100%";
      image.onclick = openGrid;
      image.setAttribute("aria-label", "Open gallery");
      image.append(...hero.childNodes);
      hero.append(image);
      items
        .map((_, i) => i)
        .filter((i) => !items[i].video)
        .slice(0, 4)
        .forEach((i) => preview.append(thumb(i, openPhoto)));
      if (items.length || p.stamp < Date.now()) {
        const allButton = see();
        allButton.className = "all";
        preview.append(allButton);
      }
      top.append(hero, preview);
      info.append(meta(p), map);
      host.append(top, info);
    } else {
      const close = btn("×", () => route(""), "close");
      close.setAttribute("aria-label", "Close details");
      hero.append(meta(p), close);
      host.append(hero);
      dragClose(hero, sheet);
      if (items.length || p.stamp < Date.now()) {
        const row = el("div", "row"),
          preview = el("div", "preview");
        row.append(el("h3", "", "Gallery"), see());
        const capacity = Math.max(
          1,
          Math.floor((Math.min(innerWidth, 620) - 34) / 98),
        );
        preview.style.gridTemplateColumns =
          "repeat(" + Math.max(1, Math.min(capacity, items.length)) + ",1fr)";
        items
          .slice(0, capacity)
          .forEach((_, i) => preview.append(thumb(i, openPhoto)));
        body.append(row, preview);
      }
      body.append(el("h3", "", "Location"), map);
    }
    people(p, body, token);
    const links = (p.externalLinks || []).filter((l) => safe(l.url));
    if (links.length)
      body.append(
        el("h3", "", "Links"),
        ...links.map((l) => link(l.label || l.title || l.url, l.url)),
      );
    host.append(body);
  }
  function dragClose(handle, d) {
    handle.style.touchAction = "none";
    handle.onpointerdown = (e) => {
      if (e.target.closest("button")) return;
      const y = e.clientY;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (m) =>
        (d.style.translate = "0 " + Math.max(0, m.clientY - y) + "px");
      handle.onpointerup = (m) => {
        handle.onpointermove = null;
        d.style.translate = "";
        if (m.clientY - y > 75) dismiss(d);
      };
      handle.onpointercancel = () => {
        handle.onpointermove = null;
        d.style.translate = "";
      };
    };
  }
  dragClose(gallery.querySelector("header"), gallery);
  dragClose(filters.querySelector("header"), filters);
  function openGrid() {
    grid.replaceChildren(...items.map((_, i) => thumb(i, openPhoto)));
    if (!items.length) grid.append(el("p", "", "No gallery media yet."));
    show(gallery);
    $("gallery-scroll").scrollTop = 0;
  }
  let index = 0,
    video = null,
    muted = true,
    origin,
    zoom = 1;
  const busy = (value) => ($("loader").hidden = !value);
  function stop() {
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video = null;
    }
    stage.replaceChildren();
    zoom = 1;
  }
  function openPhoto(i) {
    origin = gallery.open
      ? grid.children[i]
      : [
          ...document.querySelectorAll(".preview .thumb,.stripPreview .thumb"),
        ].find((b) => b.getAttribute("aria-label").endsWith(" " + (i + 1)));
    strip.replaceChildren(...items.map((_, j) => thumb(j, select)));
    viewer.className = "";
    show(viewer);
    select(i);
    fly(false);
  }
  function fly(back) {
    const target = gallery.open
      ? grid.children[index]
      : [
          ...document.querySelectorAll(".preview .thumb,.stripPreview .thumb"),
        ].find((b) =>
          b.getAttribute("aria-label").endsWith(" " + (index + 1)),
        ) || origin;
    if (
      !target ||
      !stage.firstChild ||
      !stage.firstChild.animate ||
      matchMedia("(prefers-reduced-motion:reduce)").matches
    )
      return;
    const r = target.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
    return stage.firstChild.animate(
      [
        {
          transform:
            "translate(" +
            (r.x + r.width / 2 - innerWidth / 2) +
            "px," +
            (r.y + r.height / 2 - innerHeight / 2) +
            "px) scale(" +
            r.width / innerWidth +
            ")",
        },
        { transform: "none" },
      ],
      {
        duration: 230,
        direction: back ? "reverse" : "normal",
        easing: "ease-in-out",
      },
    );
  }
  function closeViewer() {
    const animation = fly(true);
    if (animation) animation.onfinish = () => viewer.close();
    else viewer.close();
  }
  viewer.onclose = () => {
    stop();
    strip.replaceChildren();
  };
  function select(i, center = true) {
    if (i < 0 || i >= items.length) return;
    stop();
    index = i;
    busy(true);
    $("prev").hidden = i === 0;
    $("next").hidden = i === items.length - 1;
    strip.querySelector(".current")?.classList.remove("current");
    const tile = strip.children[i];
    tile.classList.add("current");
    if (center)
      strip.scrollLeft =
        tile.offsetLeft + tile.offsetWidth / 2 - strip.clientWidth / 2;
    if (gallery.open) grid.children[i]?.scrollIntoView({ block: "nearest" });
    const item = items[i],
      m = el(item.video ? "video" : "img");
    viewer.classList.toggle("playing-video", item.video);
    if (item.video) viewer.classList.remove("quiet");
    const ready = () => {
      if (m.isConnected) busy(false);
    };
    m.onerror = () => {
      if (!m.isConnected) return;
      busy(false);

      stage.replaceChildren(
        btn("Couldn’t load media · Try again", () => select(i), "glass"),
      );
    };
    stage.append(m);
    if (!item.video) {
      m.alt = "Performance photo " + (i + 1);
      m.onload = ready;
      loadPicture(m, item.url);
      return;
    }
    video = m;
    m.playsInline = true;
    m.muted = muted;
    m.controls = true;
    m.onvolumechange = () => {
      if (m === video) muted = m.muted;
    };
    m.onloadedmetadata =
      m.oncanplay =
      m.onplaying =
      m.onseeked =
      m.onpause =
        ready;
    m.onwaiting = m.onseeking = () => {
      if (m === video && !m.paused) busy(true);
    };
    m.src = item.url;
    m.play().catch(ready);
  }
  strip.onscroll = () => {
    if (!viewer.open || !strip.firstChild) return;
    const i = Math.round(strip.scrollLeft / (strip.firstChild.offsetWidth + 7));
    if (i !== index) select(i, false);
  };
  $("prev").onclick = () => select(index - 1);
  $("next").onclick = () => select(index + 1);
  viewer.onkeydown = (e) => {
    if (e.target === video) return;
    if (e.key === "ArrowRight") select(index + 1);
    if (e.key === "ArrowLeft") select(index - 1);
  };
  let start;
  stage.onpointerdown = (e) => {
    start = e.target.closest("button,video") ? null : e;
  };
  stage.onpointerup = (e) => {
    if (!start) return;
    const x = e.clientX - start.clientX,
      y = e.clientY - start.clientY;
    start = null;
    if (Math.abs(x) > 55 && Math.abs(x) > Math.abs(y))
      select(index + (x > 0 ? -1 : 1));
    else if (y > 80) closeViewer();
    else if (Math.hypot(x, y) < 12) viewer.classList.toggle("quiet");
  };
  stage.ondblclick = () => {
    if (!video && stage.firstChild) {
      zoom = zoom === 1 ? 2 : 1;
      stage.firstChild.style.scale = zoom;
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      muted = true;
      if (video) {
        video.muted = true;
        video.pause();
      }
    }
  });
  let pull = null;
  $("list").addEventListener(
    "touchstart",
    (e) => {
      pull = $("list").scrollTop <= 0 ? e.touches[0].clientY : null;
    },
    { passive: true },
  );
  $("list").addEventListener(
    "touchend",
    (e) => {
      if (pull !== null && e.changedTouches[0].clientY - pull > 90) load();
      pull = null;
    },
    { passive: true },
  );
  $("count").onclick = () => $("list").scrollTo({ top: 0, behavior: "smooth" });
  $("filter").disabled = true;
  layout(true);
  async function restore() {
    if (demo) return;
    try {
      const data =
        (await limited(readSaved("catalogue", "public"), 1200)) ||
        JSON.parse(localStorage.getItem(cacheKey));
      if (
        !updated &&
        data?.savedAt > Date.now() - 7 * 86400000 &&
        Array.isArray(data.records)
      )
        populate(data);
    } catch {}
  }
  restore();
  function startPage() {
    initialized = true;
    db = window.kmcFirebase?.db;
    try {
      window.firebase?.auth?.().onAuthStateChanged((account) => {
        if (!account && !user) return;
        user = account;

        photos.clear();
        if (updated) render(true);
        if (filters.open) renderOptions();
      });
    } catch {}

    load();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", startPage, { once: true });
  else startPage();
})();
