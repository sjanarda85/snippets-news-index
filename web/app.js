/* Snippets app: navigation (world > continent > country > state > town), places panel, search, story feed, story dialog with every source, sharing. */
import { createMap, CONT_BOX, heatCss, HEAT_STOPS } from "./map.js";
import { $, esc, getJSON, ago, clock, host, plural, flag, slug } from "./util.js";

const CONTS = Object.keys(CONT_BOX), contKey = (c) => "r-" + c.replace(/ /g, "-");
const CAT = { Business: "#2f7ff5", Tech: "#8b5ef0", World: "#e8506f", General: "#6b7a99", Climate: "#1fae7a", Politics: "#e58a1f", Sport: "#e5484d", Health: "#0aa5b8", Science: "#5e6df0", Entertainment: "#d6409f", Crime: "#a1472a" };
const catColor = (c) => CAT[c] || "#6b7a99";
const PAGE = 12;
const A = { period: "day", level: "world", cont: null, cc: null, st: null, ct: null, cat: "all", topic: "", shown: PAGE, pulse: {}, cdata: new Map(), list: [], title: "World", meta: null, token: 0, names: new Map(), search: null, index: null, topo: null };
const map = createMap({ root: $("map"), base: $("cv-base"), top: $("cv-top"), onPick, onHover });

/* ---------- boot ---------- */
const nameOf = (cc) => (A.names.get(cc) || {}).name || cc;
async function boot() {
  initTheme(); bindUI(); renderLegend(); renderFeedSkeleton();
  const [p24, topo] = await Promise.all([getJSON("app/pulse-24h.json"), getJSON("geo/countries.topo.json")]);
  A.pulse.day = p24; A.topo = topo;
  for (const g of topo.objects.countries.geometries) { const p = g.properties || {}, ok = (v) => v && v !== "-99", id = ok(p.iso2) ? p.iso2 : ok(p.iso3) ? p.iso3 : String(p.name).replace(/[^A-Za-z]+/g, "-").replace(/^-|-$/g, ""); if (!A.names.has(id)) A.names.set(id, { name: p.name, cont: p.cont === "Seven seas (open ocean)" ? "Africa" : p.cont, id, has: !!g.arcs }); }
  map.setWorld(topo); $("map").classList.add("ready");
  { const cs = Object.values(p24.countries || {}), st = cs.reduce((t, o) => t + (o.n || 0), 0), ou = cs.reduce((t, o) => t + (o.o || 0), 0), el = $("stats");
    if (el && st) { const f = (n) => n.toLocaleString("en"); el.innerHTML = `<li><b>${f(st)}</b><span>stories in 24 h</span></li><li><b>${f(cs.length)}</b><span>countries reporting</span></li><li><b>${f(ou)}</b><span>outlet reports</span></li><li><b>${esc(ago(p24.generatedAt))}</b><span>last refresh</span></li>`; el.hidden = false; } }
  applyCounts(); await route(true); renderAll();
  getJSON("app/pulse-live.json").then((p) => { A.pulse.live = p; if (A.period === "live") { applyCounts(); renderAll(); } }).catch(() => {});
  window.addEventListener("hashchange", () => route(false).then(renderAll));
  document.addEventListener("click", (e) => { const l = e.target.closest('a[href^="#"]'); if (!l) return; const id = l.getAttribute("href").slice(1), el = SECTIONS.has(id) && document.getElementById(id); if (!el) return; e.preventDefault(); el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
  { const h = $("heat-bar"); if (h) h.style.background = "linear-gradient(90deg," + HEAT_STOPS.map((s) => s[1] + " " + Math.round(s[0] * 100) + "%").join(",") + ")"; }
  { const hint = $("hint"); let seen = false; try { seen = localStorage.getItem("sn-hint") === "1"; } catch {} if (hint && !seen) { hint.hidden = false; const hide = () => { hint.hidden = true; try { localStorage.setItem("sn-hint", "1"); } catch {} }; hint.querySelector("button").onclick = hide; setTimeout(hide, 14000); $("map").addEventListener("pointerdown", hide, { once: true }); } }
}

/* ---------- data ---------- */
const pulse = () => A.pulse[A.period] || A.pulse.day;
async function loadCountry(cc) {
  if (A.cdata.has(cc)) return A.cdata.get(cc);
  const pr = Promise.all([getJSON(`app/c/${cc}.json`).catch(() => null), getJSON(`geo/admin1/${cc}.json`).catch(() => null), getJSON(`geo/places/${cc}.json`).catch(() => null)]).then(([c, topo, places]) => ({ c, topo, places }));
  A.cdata.set(cc, pr); return pr;
}
const cnt = (v) => (v ? v[A.period === "live" ? 1 : 0] : 0);
const fmtN = (n) => (n >= 30 ? "30+" : String(n));
function applyCounts() {
  const P = pulse(), country = {}; for (const [cc, o] of Object.entries(P.countries)) country[cc] = o.n;
  const state = {}, town = {}, d = A.cc && A.cdata.get(A.cc) && A.cdata.get(A.cc).done;
  if (d && d.c) { for (const [k, v] of Object.entries(d.c.sx)) state[k] = cnt(v); for (const [k, v] of Object.entries(d.c.cx)) town["t-" + A.cc + "-" + k] = cnt(v); }
  map.setCounts({ country, state, town });
}

/* ---------- routing: #<key>  (world | r-Asia | IN | s-IN-kerala | t-IN-kochi), plus &s=<story id> ---------- */
const parseHash = () => { const h = decodeURIComponent(location.hash.replace(/^#/, "")); const o = {}; for (const part of h.split("&")) { if (part.startsWith("s=")) o.s = part.slice(2); else if (part) o.k = part; } return o; };
function setHash(k, s) { const h = [k && k !== "world" ? k : "", s ? "s=" + s : ""].filter(Boolean).join("&"); try { history.replaceState(null, "", h ? "#" + h : location.pathname + location.search); } catch { /* sandboxed preview */ } }
const keyNow = () => (A.level === "world" ? "world" : A.level === "continent" ? contKey(A.cont) : A.ct ? A.ct : A.st ? `s-${A.cc}-${A.st}` : A.cc);
const SECTIONS = new Set(["top", "explore", "feed", "how"]);
async function route(first) {
  const o = parseHash(); if (SECTIONS.has(o.k)) return; let k = o.k || "world", t;
  if (k === "world") t = { level: "world" };
  else if (/^r-/.test(k)) t = { level: "continent", cont: CONTS.find((c) => contKey(c) === k) || null };
  else if ((t = /^s-([^-]+)-(.+)$/.exec(k))) t = { level: "state", cc: t[1], st: t[2] };
  else if ((t = /^t-([^-]+)-(.+)$/.exec(k))) t = { level: "city", cc: t[1], ct: k };
  else t = { level: "country", cc: k };
  if (t.level === "continent" && !t.cont) t = { level: "world" };
  await go(t, { instant: first, keepHash: true });
  if (o.s && first) openStory(o.s);
}
async function go(t, opt = {}) {
  if (!opt.instant && $("hint")) $("hint").hidden = true;
  const my = ++A.token; A.cat = "all"; A.shown = PAGE; A.topic = ""; A.topicPlace = ""; A.topicNote = ""; $("topic-pill").hidden = true;
  A.level = t.level; A.cont = t.cont || null; A.cc = t.cc || null; A.st = t.st || null; A.ct = t.ct || null;
  if (t.cc) {
    const d = await loadCountry(t.cc); if (my !== A.token) return;
    d.done = d; A.cdata.get(t.cc).done = d; const nm = A.names.get(t.cc); if (nm) A.cont = nm.cont;
    if (map.country(t.cc) && !map.country(t.cc).props.cont) map.country(t.cc).props.cont = A.cont;
    map.setAdmin(t.cc, d.topo, d.places);
    if (t.ct) { const c = map.cities().find((q) => q.key === t.ct); if (c) { A.st = c.stSlug || null; A.ctObj = c; } else { A.ctObj = null; } }
    if (t.level === "state" && !(d.topo && map.states().some((f) => f.id === t.st)) && !(d.c && d.c.sx[t.st])) { A.level = "country"; A.st = null; }
  } else map.clearAdmin();
  applyCounts(); map.select({ level: A.level, cont: A.cont, cc: A.cc, st: A.st, ct: A.ct });
  // camera
  if (A.level === "world") map.flyHome(); else if (A.level === "continent") map.flyContinent(A.cont);
  else if (A.level === "country") { const f = map.country(A.cc); f ? map.flyFeature(f, .1) : null; }
  else if (A.level === "state") { const f = map.states().find((q) => q.id === A.st); f ? map.flyFeature(f, .12) : map.flyFeature(map.country(A.cc)); }
  else if (A.level === "city" && A.ctObj) map.flyLatLon(A.ctObj.lat, A.ctObj.lon, A.ctObj.pop > 2e6 ? 3 : 3.8);
  if (!opt.keepHash) setHash(keyNow());
  await loadStories(my); if (my !== A.token) return; renderAll(); $("live").textContent = "Showing news for " + A.title + ". " + A.list.length + " stories.";
}
async function loadStories(my) {
  let day = [], live = [], fallback = null;
  const P = A.pulse;
  if (A.level === "world") { day = (P.day || {}).world || []; live = (P.live || {}).world || []; A.title = "World"; A.meta = { kind: "World", sub: "all regions" }; }
  else if (A.level === "continent") { const j = await getJSON(`app/p/${contKey(A.cont)}.json`).catch(() => null); day = j ? j.day : []; live = j ? j.live : []; A.title = A.cont; A.meta = { kind: "Region", sub: "" }; }
  else {
    const d = A.cdata.get(A.cc).done, c = d && d.c, nm = nameOf(A.cc);
    if (A.level === "country") { day = c ? c.day : []; live = c ? c.live : []; A.title = nm; A.meta = { kind: "Country", sub: A.cont }; }
    else {
      const key = A.level === "state" ? `s-${A.cc}-${A.st}` : A.ct, part = key.replace(/^[st]-[^-]+-/, ""), has = c && (A.level === "state" ? c.sx[part] : c.cx[part]);
      const sName = (map.states().find((f) => f.id === A.st) || { props: {} }).props.name || A.st, cObj = A.ctObj;
      A.title = A.level === "state" ? sName : cObj ? cObj.n : part; A.meta = { kind: A.level === "state" ? "State / region" : "Town / city", sub: nm };
      if (has) { const j = await getJSON(`app/p/${key}.json`).catch(() => null); day = j ? j.day : []; live = j ? j.live : []; }
      if (!day.length && !live.length && c) {
        // no dedicated page: only keep stories that actually mention the place (or an old / alternate name of it)
        const names = [norm(A.title), ...Object.entries(ALIAS).filter(([, v]) => v === norm(A.title)).map(([k]) => k)], re = new RegExp("\\b(" + names.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\b"), f = (l) => l.filter((s) => re.test(norm(s.h)));
        day = f(c.day); live = f(c.live); fallback = { place: A.title, country: nm };
        if (!day.length && !live.length) { // look across the wider headline index too
          if (!A.index) A.index = getJSON("app/index.json").catch(() => []);
          const hit = (await A.index).filter((r) => re.test(norm(r[1]))).slice(0, 30).map((r) => ({ id: r[0], h: r[1], u: r[2], n: r[3], c: r[4], p: r[5], nr: r[6] ? 1 : 0, s: [], w: plural(r[3], "outlet") }));
          if (hit.length) { day = hit; live = hit; fallback = { place: A.title, country: nm, indexed: true }; setTimeout(() => enrich(hit, true), 0); }
        }
        if (!day.length && !live.length) { // genuinely nothing: show the nearest area, clearly labelled as nearby and not as this place's news
          const S = await (A.search || (A.search = getJSON("app/search.json").catch(() => ({ st: [], ct: [] })))), row = A.level === "city" ? S.ct.find((r) => r[6] === A.ct) : null, st = row && S.st.find((x) => x[1] === A.cc && x[0] === row[2]);
          const j = st ? await getJSON(`app/p/${st[2]}.json`).catch(() => null) : null;
          if (j && (j.day.length || j.live.length)) { day = j.day; live = j.live; fallback = { place: A.title, country: st[0], nearby: true }; } else { day = c.day.slice(0, 30); live = c.live.slice(0, 30); fallback = { place: A.title, country: nm, nearby: true }; }
        }
      }
    }
  }
  if (my !== A.token) return; A.data = { day, live, fallback };
  pickList();
}
const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function pickList() { const D = A.data || { day: [], live: [] }; A.list = (A.period === "live" ? D.live : D.day) || []; if (!A.list.length && A.period === "live") A.liveEmpty = true; }

/* ---------- rendering ---------- */
function renderAll() { loadForecast(A.level === "world" || A.level === "continent" ? "" : keyNow()); pickList(); renderCrumbs(); renderPeek(); renderPanel(); renderCats(); renderFeed(); $("jump-place").textContent = A.title; $("feed-title").textContent = A.topic ? "“" + A.topic + "”" + (A.topicPlace ? " in " + A.topicPlace : "") : A.title; $("btn-up").disabled = A.level === "world"; const P = pulse(); $("updated").textContent = P && P.generatedAt ? "Updated " + ago(P.generatedAt) : ""; for (const b of document.querySelectorAll("#period button,#period2 button")) b.setAttribute("aria-pressed", String(b.dataset.p === A.period)); }
function crumbList() {
  const L = [{ t: "World", go: { level: "world" } }];
  if (A.cont) L.push({ t: A.cont, go: { level: "continent", cont: A.cont } });
  if (A.cc) L.push({ t: nameOf(A.cc), go: { level: "country", cc: A.cc } });
  if (A.st) { const n = (map.states().find((f) => f.id === A.st) || { props: { name: A.st } }).props.name; L.push({ t: n, go: { level: "state", cc: A.cc, st: A.st } }); }
  if (A.ct && A.ctObj) L.push({ t: A.ctObj.n, go: null });
  return L;
}
function renderCrumbs() {
  const ol = $("crumbs").querySelector("ol"), L = crumbList(); ol.innerHTML = "";
  L.forEach((c, i) => { const li = document.createElement("li"); if (i === L.length - 1) li.innerHTML = `<span aria-current="page">${esc(c.t)}</span>`; else { const b = document.createElement("button"); b.type = "button"; b.textContent = c.t; b.onclick = () => go(c.go); li.append(b); } ol.append(li); });
  $("map").dataset.level = A.level;
}
function renderLegend() {
  $("legend").innerHTML = CONTS.map((c) => `<button type="button" data-c="${esc(c)}" style="--c:#9fb4dc"><i></i>${esc(c)}</button>`).join("");
  $("legend").onclick = (e) => { const b = e.target.closest("button"); if (b) go({ level: "continent", cont: b.dataset.c }); };
}
function renderPeek() {
  const el = $("peek"), top = A.list.filter((s) => !s.nr).slice(0, 3), n = A.list.length;
  el.hidden = A.level === "world" || A.level === "continent"; if (el.hidden) return;
  const sub = A.meta ? A.meta.kind + (A.meta.sub ? " · " + esc(A.meta.sub) : "") : "";
  const real = A.level === "country" && pulse().countries[A.cc] ? pulse().countries[A.cc].n : null, nTxt = real ? plural(real, "story") : n >= 30 ? "30+ stories" : plural(n, "story");
  const fb = A.data && A.data.fallback, near = fb && fb.nearby;
  if (near) { el.innerHTML = `<h4>${esc(A.title)}</h4><p class="sub">${esc(sub)} · <b class="none">No stories mention ${esc(A.title)}</b></p><p class="near">Nearby news from ${esc(fb.country)}</p><ol>${top.map((s) => `<li><button type="button" data-id="${s.id}">${esc(s.h)}<small>${esc(plural(s.n, "outlet"))} · ${esc(ago(s.u))}</small></button></li>`).join("")}</ol><a class="go" href="#feed">See ${esc(fb.country)} stories below ↓</a>`; el.querySelectorAll("button[data-id]").forEach((b) => (b.onclick = () => openStory(b.dataset.id, A.list.find((s) => s.id === b.dataset.id)))); return; }
  el.innerHTML = `<h4>${esc(A.title)}</h4><p class="sub">${esc(sub)} · <b>${nTxt}</b> ${A.period === "live" ? "live" : "in 24 h"}</p>` +
    (top.length ? `<ol>${top.map((s) => `<li><button type="button" data-id="${s.id}">${esc(s.h)}<small>${esc(plural(s.n, "outlet"))} · ${esc(ago(s.u))}</small></button></li>`).join("")}</ol><a class="go" href="#feed">Read all ${n} below ↓</a>` : n ? `<p class="empty">Reports for ${esc(A.title)} are listed below, each marked as reported by its publisher.</p><a class="go" href="#feed">Read all ${n} below ↓</a>` : `<p class="empty">${A.data && A.data.fallback ? "No stories mention " + esc(A.title) + " in this window." : "No stories in this window yet."}</p>`);
  el.querySelectorAll("button[data-id]").forEach((b) => (b.onclick = () => openStory(b.dataset.id, A.list.find((s) => s.id === b.dataset.id))));
}
function renderPanel() {
  const L = $("plist"), q = norm($("pfilter").value.trim()), P = pulse(); let html = "", title = "Explore the world", count = "";
  const row = (kind, id, label, n, sub, color) => `<button type="button" data-k="${kind}" data-id="${esc(id)}"${color ? ` style="--c:${color}"` : ""}><i></i><span>${esc(label)}${sub ? ` <small>${esc(sub)}</small>` : ""}</span>${n ? `<em>${kind === "state" || kind === "city" ? fmtN(n) : n.toLocaleString()}</em>` : ""}</button>`;
  const countries = [...A.names.values()].filter((c) => c.id.length <= 3 || c.has);
  const cc = (c) => (P.countries[c.id] || {}).n || 0;
  const maxC = Math.max(1, ...countries.map(cc));
  if (A.level === "world") {
    title = "Regions"; html += `<h4>Regions</h4>` + CONTS.map((c) => { const k = countries.filter((x) => x.cont === c && cc(x)).length; return row("cont", c, c, 0, k + " countries in the news", "#9fb4dc"); }).join("");
    html += `<h4>Most in the news</h4>` + countries.filter((c) => cc(c) && (!q || norm(c.name).includes(q))).sort((a, b) => cc(b) - cc(a)).slice(0, 30).map((c) => row("country", c.id, c.name, cc(c), "", heatCss(cc(c), maxC))).join("");
    count = countries.length + " countries";
  } else if (A.level === "continent") {
    title = A.cont; const l = countries.filter((c) => c.cont === A.cont && (!q || norm(c.name).includes(q))).sort((a, b) => cc(b) - cc(a) || a.name.localeCompare(b.name));
    html = l.map((c) => row("country", c.id, c.name, cc(c), "", heatCss(cc(c), maxC))).join(""); count = l.length + " countries";
  } else {
    const d = A.cdata.get(A.cc).done || {}, c = d.c || { sx: {}, cx: {} };
    const states = map.states().map((f) => ({ id: f.id, name: f.props.name, n: cnt(c.sx[f.id]) })).filter((s) => !q || norm(s.name).includes(q)).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    const cities = map.cities().filter((t) => (!A.st || t.stSlug === A.st) && (!q || norm(t.n).includes(q))).map((t) => ({ key: t.key, name: t.n, st: t.st, pop: t.pop, n: cnt(c.cx[t.key.replace(/^t-[^-]+-/, "")]) })).sort((a, b) => b.n - a.n || b.pop - a.pop);
    title = A.st ? (states.find((s) => s.id === A.st) || { name: A.title }).name : nameOf(A.cc);
    if (!A.st && states.length) html += `<h4>States / regions</h4>` + states.map((s) => row("state", s.id, s.name, s.n, "", null)).join("");
    if (cities.length) html += `<h4>${A.st ? "Towns and cities" : "Biggest towns and cities"}</h4>` + cities.slice(0, q ? 80 : A.st ? 120 : 40).map((t) => row("city", t.key, t.name, t.n, A.st ? "" : t.st, null)).join("");
    if (A.st) html = `<h4>In this state</h4>` + row("country", A.cc, "← All of " + nameOf(A.cc), 0, "", null) + html;
    count = states.length ? states.length + " states · " + map.cities().length + " towns" : map.cities().length + " towns";
  }
  $("ptitle").textContent = title; $("pcount").textContent = count; L.innerHTML = html || `<p class="none">Nothing matches.</p>`;
  L.querySelectorAll("button").forEach((b) => { const k = b.dataset.k, id = b.dataset.id; if ((k === "state" && id === A.st && !A.ct) || (k === "city" && id === A.ct)) b.classList.add("on"); });
}
const baseList = () => (A.topic ? A.topicResults || [] : A.list);
const cats = () => { const m = new Map(); for (const s of baseList()) m.set(s.c, (m.get(s.c) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
function renderCats() { const c = cats(); $("cats").innerHTML = c.length > 1 ? `<button type="button" class="chip" data-cat="all" aria-pressed="${A.cat === "all"}">All<b>${baseList().length}</b></button>` + c.map(([k, n]) => `<button type="button" class="chip" data-cat="${esc(k)}" aria-pressed="${A.cat === k}">${esc(k)}<b>${n}</b></button>`).join("") : ""; }
function renderFeedSkeleton() { $("feed-list").innerHTML = Array.from({ length: 6 }, () => `<li class="card skeleton"><i></i><i></i><i></i><i></i></li>`).join(""); }
function cardHTML(s, lead) {
  const flagged = !!s.nr, shown = (s.s || []).slice(0, 3), more = Math.max(0, (s.n || 0) - shown.length);
  return `<li class="card${lead ? " lead" : ""}" style="--cc:${catColor(s.c)}" data-id="${s.id}">
    <div class="row"><span class="tag">${esc(s.c)}</span><span>${esc(ago(s.u))}</span>${s.p ? `<span>${flag(s.p)} ${esc(nameOf(s.p))}</span>` : ""}</div>
    <h3><button type="button" data-open="${s.id}">${esc(s.h)}</button></h3>
    ${flagged ? `<p class="flag">Reported by ${esc(s.lo || "a single outlet")}. Allegation, not established.</p>` : s.ho ? "" : `<p class="why">${esc(s.w || "")}</p>`}
    <div class="srcs">${shown.map((x) => `<a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer" title="${esc(x.t || x.o)}">${esc(host(x.u))}</a>`).join("")}${more ? `<button type="button" class="chip" data-open="${s.id}" style="padding:2px 10px;font-size:.76rem">+${more} more</button>` : ""}</div>
    <div class="acts"><button type="button" class="all" data-open="${s.id}">All ${plural(s.n || shown.length, "source")} →</button><span class="sp"></span>
      <button type="button" class="icon-btn" data-share="${s.id}" aria-label="Share this story"><svg viewBox="0 0 24 24"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14"/></svg></button></div></li>`;
}
function renderFeed() {
  const st = $("feed-status"), listEl = $("feed-list"); let L = A.list;
  if (A.topic) L = A.topicResults || [];
  if (A.cat !== "all") L = L.filter((s) => s.c === A.cat);
  const slice = L.slice(0, A.shown);
  listEl.innerHTML = slice.map((s, i) => cardHTML(s, i === 0 && !A.topic && A.cat === "all" && L.length > 3)).join("");
  $("more").hidden = L.length <= A.shown; $("more").textContent = `Show more stories (${L.length - A.shown} left)`;
  const fb = !A.topic && A.data && A.data.fallback;
  st.textContent = L.length ? (A.topic ? A.topicNote || ((L.length >= 120 ? "120+ stories" : plural(L.length, "story")) + (A.topicPlace ? ` about “${A.topic}” in ${A.topicPlace}.` : " match across the latest news.")) : fb ? (fb.indexed ? `Stories that mention ${fb.place}, found across the latest news.` : fb.nearby ? `No stories mention ${fb.place} right now. Showing the latest from ${fb.country}, the nearest area with news.` : `No dedicated page for ${fb.place} yet. Showing ${fb.country} stories that mention it.`) : "") : A.topic ? "No stories match that topic right now." : A.level === "world" ? "Loading…" : `No stories for ${A.title} in this window. Try “24 h” or zoom out.`;
}

/* ---------- picks, hover ---------- */
function onPick(h) {
  tip.hidden = true;
  if (h.kind === "country") { const nm = A.names.get(h.id); go({ level: "country", cc: h.id, cont: nm && nm.cont }); }
  else if (h.kind === "state") go({ level: "state", cc: A.cc, st: h.id });
  else if (h.kind === "city") go({ level: "city", cc: A.cc, ct: h.id });
}
const tip = $("tip");
function onHover(h, x, y) {
  if (!h) { tip.hidden = true; return; }
  let title = "", sub = "", lead = "";
  if (h.kind === "country") { const c = pulse().countries[h.id]; title = (flag(h.id) + " " + nameOf(h.id)).trim(); sub = c ? `<span class="n">${plural(c.n, "story")}</span> · ${plural(c.o, "outlet")}` : "No stories yet"; lead = c && c.h ? c.h : ""; }
  else if (h.kind === "state") { const d = A.cdata.get(A.cc), c = d && d.done && d.done.c, n = c ? cnt(c.sx[h.id]) : 0; title = h.f.props.name; sub = n ? `<span class="n">${n >= 30 ? "30+ stories" : plural(n, "story")}</span>` : "Click to open"; }
  else { const d = A.cdata.get(A.cc), c = d && d.done && d.done.c, n = c ? cnt(c.cx[h.id.replace(/^t-[^-]+-/, "")]) : 0; title = h.t.n; sub = (n ? `<span class="n">${n >= 30 ? "30+ stories" : plural(n, "story")}</span> · ` : "") + (h.t.pop ? Math.round(h.t.pop / 1000).toLocaleString() + "k people" : ""); }
  tip.innerHTML = `<b>${esc(title)}</b>${sub}${lead ? `<span class="h">${esc(lead)}</span>` : ""}`; tip.hidden = false;
  const r = $("map").getBoundingClientRect(); tip.style.left = Math.min(x, r.width - 290) + "px"; tip.style.top = Math.min(y, r.height - 90) + "px";
}

/* ---------- search: places ---------- */
let sTimer = 0;
async function placeSearch(q) {
  const ul = $("presults"); q = norm(q.trim());
  if (q.length < 2) { ul.hidden = true; $("pq").setAttribute("aria-expanded", "false"); return; }
  if (!A.search) A.search = getJSON("app/search.json").catch(() => ({ st: [], ct: [] }));
  const S = await A.search, out = [];
  for (const c of A.names.values()) { const n = norm(c.name); if (n.startsWith(q) || n.includes(" " + q)) out.push({ k: "country", id: c.id, t: c.name, s: c.cont, r: n.startsWith(q) ? 0 : 2 }); }
  for (const [name, cc, key] of S.st) { const n = norm(name); if (n.startsWith(q)) out.push({ k: "state", id: key, t: name, s: nameOf(cc), r: 1 }); }
  for (const r of S.ct) { const n = norm(r[0]); if (n.startsWith(q)) out.push({ k: "city", id: r[6], t: r[0], s: [r[2], nameOf(r[1])].filter(Boolean).join(", "), r: 1.5, pop: r[5] }); }
  out.sort((a, b) => a.r - b.r || (b.pop || 0) - (a.pop || 0)); const top = out.slice(0, 9);
  ul.innerHTML = top.length ? top.map((o, i) => `<li role="option" data-k="${o.k}" data-id="${esc(o.id)}" ${i === 0 ? 'class="on" aria-selected="true"' : ""}><span class="ico ${o.k}"></span><span class="t"><b>${esc(o.t)}</b><small>${esc(o.s)} · ${o.k === "city" ? "town / city" : o.k === "state" ? "state / region" : "country"}</small></span></li>`).join("") : `<li class="none">No place matches “${esc(q)}”.</li>`;
  ul.hidden = false; $("pq").setAttribute("aria-expanded", "true");
}
function pickPlace(li) { if (!li || !li.dataset.id) return; $("presults").hidden = true; $("pq").value = ""; location.hash = "#" + (li.dataset.k === "country" ? li.dataset.id : li.dataset.id); document.getElementById("explore").scrollIntoView({ block: "start" }); }


/* ---------- top search: live suggestions for places, topics and stories ---------- */
const STOP = new Set("with from that this have will after over into about their they been were more than says said new news amid also what when your near under between against could would should while still year years first last".split(" "));
async function vocab() {
  if (A.vocab) return A.vocab;
  if (!A.index) A.index = getJSON("app/index.json").catch(() => []);
  const idx = await A.index, m = new Map();
  for (const r of idx) for (const w of new Set(norm(r[1]).split(/[^a-z0-9]+/))) if (w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)) m.set(w, (m.get(w) || 0) + 1);
  return (A.vocab = m);
}
const ALIAS = { trivandrum: "thiruvananthapuram", bombay: "mumbai", calcutta: "kolkata", madras: "chennai", bangalore: "bengaluru", cochin: "kochi", calicut: "kozhikode", poona: "pune", benares: "varanasi", banaras: "varanasi", baroda: "vadodara", mysore: "mysuru", mangalore: "mangaluru", allahabad: "prayagraj", gurgaon: "gurugram", simla: "shimla", pondicherry: "puducherry", quilon: "kollam", alleppey: "alappuzha", trichur: "thrissur", palghat: "palakkad", ootacamund: "ooty", vizag: "visakhapatnam", orissa: "odisha", peking: "beijing", saigon: "ho chi minh city", rangoon: "yangon", "new york city": "new york", nyc: "new york", la: "los angeles", uk: "united kingdom", usa: "united states", us: "united states", uae: "united arab emirates", america: "united states", holland: "netherlands", burma: "myanmar", persia: "iran", ceylon: "sri lanka", kerela: "kerala", keralam: "kerala" };
const deAlias = (s) => { const n = norm(s); return ALIAS[n] || n; };
// split "climate trivandrum" into a place plus the remaining topic words
async function splitQuery(q) {
  const t = norm(q).split(/\s+/).filter(Boolean); if (t.length < 2) return null;
  for (let len = Math.min(3, t.length - 1); len >= 1; len--) for (const i of [t.length - len, 0]) {
    const span = t.slice(i, i + len).join(" "), rest = [...t.slice(0, i), ...t.slice(i + len)].join(" "); if (!rest || (len === 1 && span.length < 4)) continue;
    const m = await matchPlaces(deAlias(span), 1); if (m.length && m[0].r === -1) return { place: m[0], topic: rest, said: span };
  }
  return null;
}
async function matchPlaces(q, limit) {
  q = deAlias(q);
  if (!A.search) A.search = getJSON("app/search.json").catch(() => ({ st: [], ct: [] }));
  const S = await A.search, out = [];
  for (const c of A.names.values()) { const n = norm(c.name); if (n === q || n.startsWith(q) || n.includes(" " + q)) out.push({ k: "country", id: c.id, t: c.name, s: "Country · " + c.cont, r: n === q ? -1 : n.startsWith(q) ? 0 : 2 }); }
  for (const [name, cc, key] of S.st) { const n = norm(name); if (n === q || n.startsWith(q)) out.push({ k: "state", id: key, t: name, s: "State / region · " + nameOf(cc), r: n === q ? -1 : 1 }); }
  for (const r of S.ct) { const n = norm(r[0]); if (n === q || n.startsWith(q)) out.push({ k: "city", id: r[6], t: r[0], s: "Town / city · " + [r[2], nameOf(r[1])].filter(Boolean).join(", "), r: n === q ? -1 : 1.5, pop: r[5] }); }
  out.sort((x, y) => x.r - y.r || (y.pop || 0) - (x.pop || 0)); return out.slice(0, limit);
}
let sugSeq = 0;
async function suggest(raw) {
  const ul = $("qresults"), my = ++sugSeq, q = norm(raw.trim());
  if (q.length < 2) { ul.hidden = true; $("q").setAttribute("aria-expanded", "false"); return; }
  const [places, V, idx] = await Promise.all([matchPlaces(q, 5), vocab(), A.index || (A.index = getJSON("app/index.json").catch(() => []))]);
  if (my !== sugSeq) return;
  const last = q.split(/\s+/).pop(), base = q.split(/\s+/).slice(0, -1).join(" ");
  const words = [...V].filter(([w]) => w.startsWith(last) && w !== q).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([w, n]) => ({ t: (base ? base + " " : "") + w, n }));
  const ws = q.split(/\s+/), stories = idx.filter((r) => { const h = norm(r[1]); return ws.every((w) => h.includes(w)); }).slice(0, 3);
  const split = places.length && places[0].r === -1 ? null : await splitQuery(raw); if (my !== sugSeq) return;
  const exact = places.length && places[0].r === -1;
  const topicFirst = { k: "topic", t: raw.trim(), s: "Search all news for this" };
  const pl = (o) => `<li role="option" data-k="${o.k}" data-id="${esc(o.id)}"><span class="ico ${o.k}"></span><span class="t"><b>${esc(o.t)}</b><small>${esc(o.s)}</small></span></li>`;
  const tp = (o, sub) => `<li role="option" data-k="topic" data-t="${esc(o.t)}"><span class="ico topic"></span><span class="t"><b>${esc(o.t)}</b><small>${esc(sub)}</small></span></li>`;
  let html = "";
  if (split) html += `<li class="grp">Topic in a place</li><li role="option" data-k="tip" data-t="${esc(split.topic)}" data-id="${esc(split.place.id)}" data-pt="${esc(split.place.t)}"><span class="ico topic"></span><span class="t"><b>${esc(split.topic)} in ${esc(split.place.t)}</b><small>${esc(split.place.s)}</small></span></li>` + pl(split.place);
  if (exact) html += `<li class="grp">Places</li>` + places.map(pl).join("") + `<li class="grp">Topics</li>` + tp(topicFirst, topicFirst.s);
  else html += `<li class="grp">${split ? "Or search everywhere" : "Topics"}</li>` + tp(topicFirst, topicFirst.s) + words.map((w) => tp(w, w.n + " headlines")).join("") + (places.length ? `<li class="grp">Places</li>` + places.map(pl).join("") : "");
  if (exact) html += words.map((w) => tp(w, w.n + " headlines")).join("");
  if (stories.length) html += `<li class="grp">Stories</li>` + stories.map((r) => `<li role="option" data-k="story" data-id="${esc(r[0])}"><span class="ico story"></span><span class="t"><b>${esc(r[1])}</b><small>${esc(plural(r[3], "outlet"))} · ${esc(ago(r[2]))}</small></span></li>`).join("");
  ul.innerHTML = html; const first = ul.querySelector('[role="option"]'); if (first) { first.classList.add("on"); first.setAttribute("aria-selected", "true"); }
  ul.hidden = false; $("q").setAttribute("aria-expanded", "true");
}
function pickSuggestion(li) {
  if (!li) return; const k = li.dataset.k; $("qresults").hidden = true; $("q").setAttribute("aria-expanded", "false");
  if (k === "topic") { $("q").value = li.dataset.t; topicSearch(li.dataset.t); }
  else if (k === "tip") { $("q").value = li.dataset.t + " " + li.dataset.pt; topicSearch(li.dataset.t, { id: li.dataset.id, t: li.dataset.pt }); }
  else if (k === "story") openStory(li.dataset.id);
  else { $("q").value = ""; location.hash = "#" + li.dataset.id; document.getElementById("explore").scrollIntoView({ block: "start" }); }
}


/* ---------- forecast for the selected place (Open-Meteo, fetched in the browser) ---------- */
const WX = { 0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Rain showers", 81: "Rain showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail" };
const wxTone = (c) => (c >= 95 ? "storm" : c >= 51 && c <= 67 || c >= 80 && c <= 82 ? "rain" : c >= 71 && c <= 77 || c === 85 || c === 86 ? "snow" : c >= 45 && c <= 48 ? "fog" : c <= 1 ? "sun" : "cloud");
const FC = new Map();
async function placeCoords(id) {
  const S = await (A.search || (A.search = getJSON("app/search.json").catch(() => ({ st: [], ct: [] }))));
  if (/^t-/.test(id)) { const r = S.ct.find((x) => x[6] === id); return r ? { name: r[0], sub: [r[2], nameOf(r[1])].filter(Boolean).join(", "), lat: r[3], lon: r[4] } : null; }
  if (/^s-/.test(id)) { const st = S.st.find((x) => x[2] === id); if (!st) return null; const c = S.ct.filter((x) => x[1] === st[1] && x[2] === st[0]).sort((p, q) => q[5] - p[5])[0]; return c ? { name: c[0], sub: `largest city in ${st[0]}`, lat: c[3], lon: c[4] } : null; }
  if (/^[A-Za-z0-9]{2,3}$/.test(id)) { const c = S.ct.filter((x) => x[1] === id).sort((p, q) => q[5] - p[5])[0]; return c ? { name: c[0], sub: `largest city in ${nameOf(id)}`, lat: c[3], lon: c[4] } : null; }
  return null;
}
async function loadForecast(id) {
  const el = $("forecast"); if (!el) return; if (!id || id === "world" || /^r-/.test(id)) { el.hidden = true; A.fcKey = ""; return; }
  if (A.fcKey === id) return; A.fcKey = id;
  const pc = await placeCoords(id); if (!pc || A.fcKey !== id) { el.hidden = true; return; }
  el.hidden = false; el.innerHTML = `<div class="fc-skel">Loading forecast for ${esc(pc.name)}…</div>`;
  let d = FC.get(id);
  if (!d) { try { const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pc.lat}&longitude=${pc.lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&timezone=auto&forecast_days=5`); if (!r.ok) throw 0; d = await r.json(); if (!d.daily) throw 0; FC.set(id, d); } catch { if (A.fcKey === id) el.innerHTML = `<div class="fc-skel">The forecast for ${esc(pc.name)} is not available right now.</div>`; return; } }
  if (A.fcKey !== id) return;
  const cur = d.current, D = d.daily, day = (iso, i) => (i === 0 ? "Today" : new Date(iso + "T12:00").toLocaleDateString("en", { weekday: "short" }));
  el.innerHTML = `<div class="fc-head"><div><span class="fc-k">Forecast</span><b>${esc(pc.name)}</b><small>${esc(pc.sub)}</small></div>
    <div class="fc-now" data-t="${wxTone(cur.weather_code)}"><strong>${Math.round(cur.temperature_2m)}°</strong><span>${esc(WX[cur.weather_code] || "")}</span><small>Humidity ${Math.round(cur.relative_humidity_2m)}% · Wind ${Math.round(cur.wind_speed_10m)} km/h</small></div></div>
    <ol class="fc-days">${D.time.map((t, i) => `<li data-t="${wxTone(D.weather_code[i])}"><b>${day(t, i)}</b><span>${esc(WX[D.weather_code[i]] || "")}</span><em>${Math.round(D.temperature_2m_max[i])}° <i>${Math.round(D.temperature_2m_min[i])}°</i></em><small>${D.precipitation_probability_max && D.precipitation_probability_max[i] != null ? D.precipitation_probability_max[i] + "% rain" : ""}${D.precipitation_sum[i] ? " · " + D.precipitation_sum[i] + " mm" : ""}</small></li>`).join("")}</ol>
    <p class="fc-by">Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> · temperatures in °C</p>`;
}

/* ---------- topic search ---------- */
async function topicSearch(q, place) {
  q = q.trim(); if (!q) return clearTopic();
  if (!place) { const sp = await splitQuery(q); if (sp) { q = sp.topic; place = { id: sp.place.id, t: sp.place.t }; } }
  const words = norm(q).split(/\s+/).filter(Boolean), score = (h, c) => { const n = norm(h), k = norm(c || ""); return words.reduce((t, w) => t + (n.includes(w) || k.includes(w) ? 1 : 0), 0); };
  if (!A.index) A.index = getJSON("app/index.json").catch(() => []);
  let note = "";
  if (place) { history.pushState(null, "", "#" + place.id); await route(false); }
  A.topic = q; A.topicPlace = place ? place.t : ""; $("topic-name").textContent = q + (place ? " in " + place.t : ""); $("topic-pill").hidden = false; A.cat = "all"; A.shown = PAGE; $("feed-status").textContent = "Searching…";
  const idx = await A.index, mk = (r) => ({ id: r[0], h: r[1], u: r[2], n: r[3], c: r[4], p: r[5], nr: r[6] ? 1 : 0, s: [], w: plural(r[3], "outlet") });
  let res = [];
  if (place) {
    pickList(); const here = A.data && A.data.fallback && A.data.fallback.nearby ? [] : A.list.slice();
    // levels to look at, nearest first: the place, its state, its country
    const cc = place.id.split("-")[1] || place.id, S = await (A.search || (A.search = getJSON("app/search.json").catch(() => ({ st: [], ct: [] })))), levels = [{ label: place.t, list: here }];
    if (/^t-/.test(place.id)) { const row = S.ct.find((r) => r[6] === place.id), st = row && S.st.find((x) => x[1] === cc && x[0] === row[2]); if (st) { const j = await getJSON(`app/p/${st[2]}.json`).catch(() => null); levels.push({ label: st[0], list: (j && j.day) || [] }); } }
    if (/^[ts]-/.test(place.id)) { const j = await getJSON(`app/c/${cc}.json`).catch(() => null); levels.push({ label: nameOf(cc), list: (j && j.day) || [] }); }
    const own = idx.filter((r) => score(r[1], r[4]) === words.length && norm(r[1]).includes(norm(place.t))).map(mk);
    if (own.length) levels[0].list = [...own, ...here.filter((s) => !own.some((o) => o.id === s.id))];
    for (let k = 0; k < levels.length; k++) { const hit = levels[k].list.filter((s) => score(s.h, s.c) === words.length); if (hit.length) { res = hit.slice(0, 120); if (k) note = `No “${q}” stories from ${place.t} itself. Closest match: ${levels[k].label}.`; break; } }
    if (!res.length) {
      const rel = levels.find((l) => l.list.length); res = rel ? rel.list.slice(0, 30) : [];
      note = `Nothing found for “${q}” in ${levels.map((l) => l.label).join(", ")}.` + (res.length ? ` Showing the latest stories from ${rel.label} instead.` : "");
    }
  } else {
    res = idx.filter((r) => score(r[1], r[4]) === words.length).map(mk).slice(0, 120);
    if (!res.length && words.length > 1) { res = idx.map((r) => [score(r[1], r[4]), r]).filter((x) => x[0] > 0).sort((x, y) => y[0] - x[0] || y[1][3] - x[1][3]).slice(0, 60).map((x) => mk(x[1])); note = res.length ? "No story has every word. Showing the closest matches." : ""; }
  }
  A.topicResults = res; A.topicNote = note;
  renderAll(); document.getElementById("feed").scrollIntoView({ block: "start" });
  enrich(A.topicResults.slice(0, 40));
}
function clearTopic() { A.topic = ""; A.topicPlace = ""; A.topicNote = ""; A.topicResults = null; $("topic-pill").hidden = true; $("q").value = ""; renderAll(); }
async function enrich(list, force) { // fill the source chips of search results from the source buckets
  const need = [...new Set(list.map((s) => s.id.slice(-2)))]; await Promise.all(need.map((b) => getJSON(`app/s/${b}.json`).catch(() => ({}))));
  for (const s of list) { const e = (await getJSON(`app/s/${s.id.slice(-2)}.json`).catch(() => ({})))[s.id]; if (e) { s.s = e.s.slice(0, 3); if (e.nr) { s.nr = 1; s.lo = e.lo; } if (e.ho) s.ho = e.ho; s.w = e.w || s.w; } }
  if (A.topic || force) renderFeed();
}

/* ---------- story dialog: every source with links ---------- */
const dlg = $("story");
let cur = null;
async function openStory(id, known) {
  const bucket = await getJSON(`app/s/${id.slice(-2)}.json`).catch(() => null), e = bucket && bucket[id];
  const s = known || A.list.find((x) => x.id === id) || (A.topicResults || []).find((x) => x.id === id);
  if (!e && !s) { toast("That story is no longer in the current window."); return; }
  const h = e ? e.h : s.h, n = e ? e.n : s.n, c = e ? e.c : s.c, u = e ? e.u : s.u, srcs = e ? e.s : s.s, nr = e ? e.nr : s.nr, lo = e ? e.lo : s.lo;
  cur = { id, h, n, srcs: srcs.slice().sort((a, b) => Date.parse(b.p) - Date.parse(a.p)) };
  $("st-meta").innerHTML = `<span class="tag" style="--cc:${catColor(c)}">${esc(c || "News")}</span><span>${esc(ago(u))}</span><span>${plural(n || srcs.length, "outlet")}</span>`;
  $("st-h").textContent = h; const note = $("st-note"); note.hidden = !nr; if (nr) note.textContent = `Reported by ${lo || "a single outlet"}. This is an allegation, not an established fact. Read the original report and check the sources below.`;
  $("st-filter").value = ""; renderSources();
  $("st-share").innerHTML = shareButtons(cur);
  setHash(keyNow(), id); if (!dlg.open) dlg.showModal(); dlg.querySelector(".st-in").scrollTop = 0;
}
function renderSources() {
  const q = norm($("st-filter").value.trim()), all = cur.srcs, list = q ? all.filter((x) => norm(x.o + " " + (x.t || "")).includes(q)) : all, ol = $("st-sources");
  $("st-count").textContent = (q ? `${list.length} of ` : "") + plural(all.length, "source") + (cur.n > all.length ? ` (the ${all.length} most recent of ${cur.n} outlets)` : "");
  $("st-filter").parentElement.hidden = all.length < 8;
  ol.innerHTML = list.length ? list.map((x) => `<li><a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer"><span class="o">${esc(host(x.u))}</span><span class="w"><b>${x.k ? esc(flag(x.k) + " " + x.k) : ""}</b>${esc(clock(x.p))}</span>${x.t && norm(x.t) !== norm(cur.h) ? `<span class="t">${esc(x.t)}</span>` : `<span class="t ext">Read the original ↗</span>`}</a></li>`).join("") : `<li class="empty">No source matches.</li>`;
}
const shareURL = (id) => { const u = new URL(location.href.split("#")[0]); return u.toString() + "#" + (keyNow() === "world" ? "" : keyNow() + "&") + "s=" + id; };
function shareButtons(c) {
  const u = encodeURIComponent(shareURL(c.id)), t = encodeURIComponent(c.h + " (via Snippets)");
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  return `<button class="btn sm" type="button" data-act="share">${ic("M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14")}<span>Share</span></button>
  <button class="btn ghost sm" type="button" data-act="copy">${ic("M9 9h10v10H9zM5 15V5h10")}<span>Copy link</span></button>
  <a class="btn ghost sm" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${t}%20${u}"><svg class="bi" viewBox="0 0 24 24" aria-hidden="true" style="fill:#25D366"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg><span>WhatsApp</span></a>
  <a class="btn ghost sm" target="_blank" rel="noopener noreferrer" href="https://t.me/share/url?url=${u}&text=${t}"><svg class="bi" viewBox="0 0 24 24" aria-hidden="true" style="fill:#26A5E4"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg><span>Telegram</span></a>
  <a class="btn ghost sm" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text=${t}&url=${u}"><svg class="bi bi-x" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"/></svg><span>X</span></a>
  <a class="btn ghost sm" target="_blank" rel="noopener noreferrer" href="https://www.facebook.com/sharer/sharer.php?u=${u}"><svg class="bi" viewBox="0 0 24 24" aria-hidden="true" style="fill:#0866FF"><path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg><span>Facebook</span></a>
  <a class="btn ghost sm" href="mailto:?subject=${t}&body=${u}"><svg class="bi bi-line" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM3 7l9 7 9-7"/></svg><span>Email</span></a>`;
}
async function doShare(title, url) { if (navigator.share) { try { await navigator.share({ title, text: title, url }); return; } catch (e) { if (e && e.name === "AbortError") return; } } copy(url); }
async function copy(txt) { try { await navigator.clipboard.writeText(txt); toast("Link copied"); } catch { const t = document.createElement("textarea"); t.value = txt; document.body.append(t); t.select(); try { document.execCommand("copy"); toast("Link copied"); } catch { toast(txt); } t.remove(); } }
let tt = 0; function toast(m) { const el = $("toast"); el.textContent = m; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => (el.hidden = true), 2600); }

/* ---------- UI wiring ---------- */
function bindUI() {
  $("btn-up").onclick = () => { if (A.level === "city") go(A.st ? { level: "state", cc: A.cc, st: A.st } : { level: "country", cc: A.cc }); else if (A.level === "state") go({ level: "country", cc: A.cc }); else if (A.level === "country") go(A.cont ? { level: "continent", cont: A.cont } : { level: "world" }); else go({ level: "world" }); };
  $("zin").onclick = () => map.zoom(1.7); $("zout").onclick = () => map.zoom(1 / 1.7); $("zhome").onclick = () => go({ level: "world" });
  $("listbtn").onclick = () => { const b = $("m-body"), open = b.dataset.panel !== "closed"; b.dataset.panel = open ? "closed" : "open"; $("listbtn").setAttribute("aria-expanded", String(!open)); setTimeout(() => window.dispatchEvent(new Event("resize")), 30); };
  if (matchMedia("(max-width:860px)").matches) { $("m-body").dataset.panel = "closed"; $("listbtn").setAttribute("aria-expanded", "false"); }
  $("plist").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const k = b.dataset.k, id = b.dataset.id; if (k === "cont") go({ level: "continent", cont: id }); else if (k === "country") go({ level: "country", cc: id }); else if (k === "state") go({ level: "state", cc: A.cc, st: id }); else if (k === "city") go({ level: "city", cc: A.cc, ct: id }); };
  $("pfilter").oninput = renderPanel;
  for (const g of ["period", "period2"]) $(g).onclick = (e) => { const b = e.target.closest("button"); if (!b) return; A.period = b.dataset.p; A.shown = PAGE; if (A.period === "live" && !A.pulse.live) { getJSON("app/pulse-live.json").then((p) => { A.pulse.live = p; setPeriod(); }); } else setPeriod(); };
  $("cats").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; A.cat = b.dataset.cat; A.shown = PAGE; renderCats(); renderFeed(); };
  $("more").onclick = () => { A.shown += PAGE; renderFeed(); };
  $("feed-list").onclick = (e) => { const o = e.target.closest("[data-open]"); if (o) { e.preventDefault(); const id = o.dataset.open; openStory(id, A.list.find((s) => s.id === id) || (A.topicResults || []).find((s) => s.id === id)); return; } const sh = e.target.closest("[data-share]"); if (sh) { const s = A.list.find((x) => x.id === sh.dataset.share) || (A.topicResults || []).find((x) => x.id === sh.dataset.share); if (s) doShare(s.h, shareURL(s.id)); } };
  $("share-place").onclick = () => doShare("Snippets: " + A.title, location.href.split("#")[0] + (keyNow() === "world" ? "" : "#" + keyNow()));
  { const q = $("q"); let t = 0;
    q.setAttribute("role", "combobox"); q.setAttribute("aria-autocomplete", "list"); q.setAttribute("aria-controls", "qresults"); q.setAttribute("aria-expanded", "false");
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => suggest(q.value), 80); };
    q.onfocus = () => { if (q.value.trim().length >= 2) suggest(q.value); };
    q.onkeydown = (e) => { const ul = $("qresults"), items = [...ul.querySelectorAll('[role="option"]')]; if (ul.hidden || !items.length) return; let i = items.findIndex((x) => x.classList.contains("on"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[i] && (items[i].classList.remove("on"), items[i].removeAttribute("aria-selected")); i = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items[i].classList.add("on"); items[i].setAttribute("aria-selected", "true"); items[i].scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); pickSuggestion(items[Math.max(i, 0)]); } else if (e.key === "Escape") { ul.hidden = true; q.setAttribute("aria-expanded", "false"); } };
    $("qresults").onmousedown = (e) => { e.preventDefault(); pickSuggestion(e.target.closest('[role="option"]')); };
    document.addEventListener("click", (e) => { if (!e.target.closest("#search")) { $("qresults").hidden = true; q.setAttribute("aria-expanded", "false"); } }); }
  $("search").onsubmit = (e) => { e.preventDefault(); $("qresults").hidden = true; topicSearch($("q").value); };
  $("topics").onclick = (e) => { const b = e.target.closest("button"); if (b) { $("q").value = b.dataset.q; topicSearch(b.dataset.q); } };
  $("clear-topic").onclick = clearTopic;
  const pq = $("pq"); pq.oninput = () => { clearTimeout(sTimer); sTimer = setTimeout(() => placeSearch(pq.value), 90); };
  pq.onkeydown = (e) => { const ul = $("presults"), items = [...ul.querySelectorAll("li[data-id]")]; let i = items.findIndex((x) => x.classList.contains("on"));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!items.length) return; items[i] && items[i].classList.remove("on"); i = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items[i].classList.add("on"); items[i].scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); pickPlace(items[Math.max(i, 0)]); } else if (e.key === "Escape") { ul.hidden = true; pq.setAttribute("aria-expanded", "false"); } };
  $("presults").onmousedown = (e) => { e.preventDefault(); pickPlace(e.target.closest("li")); };
  pq.onblur = () => setTimeout(() => { $("presults").hidden = true; }, 120);
  $("st-close").onclick = () => dlg.close(); dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); }; dlg.onclose = () => { setHash(keyNow()); };
  $("st-filter").oninput = renderSources;
  $("st-share").onclick = (e) => { const b = e.target.closest("[data-act]"); if (!b || !cur) return; if (b.dataset.act === "share") doShare(cur.h, shareURL(cur.id)); else copy(shareURL(cur.id)); };
  $("theme").onclick = () => { const cur = document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"), nx = cur === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", nx); try { localStorage.setItem("snippets-theme", nx); } catch { /* ignore */ } };
}
function setPeriod() { applyCounts(); const my = ++A.token; loadStories(my).then(() => { if (my === A.token) renderAll(); }); }
function initTheme() { /* theme attribute is set inline in <head> before first paint */ }

boot().catch((e) => { console.error(e); $("mload").textContent = "The map could not load. Please refresh."; $("feed-status").textContent = "Could not load the news. Please refresh."; });
window.snippets = { go, state: A, map, openStory };
