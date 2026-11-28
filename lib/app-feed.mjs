/* App feed: turns the published shards (<site>/live, <site>/curated/24h) into small files the web app loads on demand.
     app/pulse-24h.json, pulse-live.json   world top stories + per-country story counts + continent counts          (first paint, ~20 KB gz)
     app/c/<ISO>.json                      a country: its stories + story counts for its states (sx) and cities (cx) (when a country is opened)
     app/p/<shard key>.json                a state (s-XX-name), a city (t-XX-name) or a continent (r-Asia): {day, live}
     app/s/<2 chars>.json                  per story: headline + EVERY source (up to 40, with links), bucketed by the last 2 characters of the story id (story dialog, share links)
     app/search.json                       states and cities for the "Find a place" box (loaded when the box is first used)
     app/index.json                        headline index of the day's and the live stories, for the topic search (loaded when it is first used)
   Legal fields of the index are untouched: needsReview / headlineOnly flags, no tone on flagged stories, publisher headlines unchanged, no summaries. */
import fs from "node:fs";
import path from "node:path";
import { slug } from "./places.mjs";

const MAX_SRC = 4, WORLD_N = 40, LIST_N = 30;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
function walk(dir) { const out = []; if (!fs.existsSync(dir)) return out; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) out.push(...walk(p)); else if (e.name === "all.json") out.push(p); } return out; }
const write = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const b = JSON.stringify(o); fs.writeFileSync(f, b); return b.length; };

/** trim an index story to what the cards show (short keys keep files small) */
export function trim(s) {
  const flagged = !!s.needsReview;
  const t = { id: s.id, h: s.headline, u: s.updatedAt, f: s.firstSeen, c: s.category, g: (s.tags || []).slice(0, 3), n: s.outlets, w: s.why, p: s.primaryCountry || null, cs: (s.countries || []).slice(0, 4), r: s.region || null, sc: s.score || 0,
    s: (s.sources || []).slice(0, MAX_SRC).map((x) => ({ o: x.outlet, u: x.url, ...(x.title ? { t: x.title } : {}), p: x.publishedAt, ...(x.outletCountry && x.outletCountry !== "unknown" ? { k: x.outletCountry } : {}) })) };
  if (flagged) { t.nr = 1; t.lo = s.leadOutlet || (s.sources && s.sources[0] && s.sources[0].outlet) || null; }          // flagged: label + publisher headline only
  else if (s.headlineOnly) t.ho = s.headlineOnly;
  return t;
}
const cmpDay = (a, b) => b.sc - a.sc || b.n - a.n, cmpLive = (a, b) => Date.parse(b.u) - Date.parse(a.u);
const keyOf = (f) => path.basename(path.dirname(f));
const PLACE = /^(?:s|t)-([^-]+(?:~[A-Za-z]+)?)-(.+)$/;

export function buildAppFeed(site, { geoDir = "geo" } = {}) {
  const gen = readJson(path.join(site, "places.json")) || {};
  const full = readJson(path.join(site, "_full.json")) || {};
  const out = path.join(site, "app"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const periods = { day: path.join(site, "curated", "24h"), live: path.join(site, "live") };
  const byCountry = new Map(), worlds = {}, shards = new Map(), used = new Map(), stats = { stories: 0, countries: 0, places: 0, files: 0, bytes: {} };
  const note = (t) => { if (!used.has(t.id)) used.set(t.id, t); return t; };
  for (const [pk, dir] of Object.entries(periods)) {
    const seen = new Map(), cmp = pk === "day" ? cmpDay : cmpLive;
    for (const f of walk(dir)) {
      const j = readJson(f); if (!j || !Array.isArray(j.stories)) continue; const key = keyOf(f);
      if (/^(s|t)-|^r-/.test(key)) { const e = shards.get(key) || shards.set(key, { day: [], live: [] }).get(key); e[pk] = j.stories.map((s) => note(trim(s))); }
      for (const s of j.stories) if (!seen.has(s.id)) seen.set(s.id, s);
    }
    const all = [...seen.values()].map((s) => note(trim(s))).sort(cmp); stats.stories += all.length;
    for (const s of all) for (const cc of new Set([s.p, ...s.cs].filter(Boolean))) { const m = byCountry.get(cc) || byCountry.set(cc, { day: [], live: [] }).get(cc); m[pk].push(s); }
    const wj = readJson(path.join(dir, "world", "all.json"));
    worlds[pk] = wj && wj.stories ? wj.stories.slice(0, WORLD_N).map((s) => note(trim(s))) : all.slice(0, WORLD_N);
  }
  // places: state / city / continent files + per-country counts
  const sx = new Map(), cx = new Map();
  for (const [key, e] of shards) {
    stats.bytes.places = (stats.bytes.places || 0) + write(path.join(out, "p", key + ".json"), { key, day: e.day.slice(0, LIST_N), live: e.live.slice(0, LIST_N) }); stats.places++;
    const m = PLACE.exec(key); if (!m) continue; const tgt = key[0] === "s" ? sx : cx, cc = m[1];
    (tgt.get(cc) || tgt.set(cc, {}).get(cc))[m[2]] = [e.day.length, e.live.length];
  }
  for (const [cc, m] of byCountry) { write(path.join(out, "c", cc + ".json"), { cc, day: m.day.slice(0, LIST_N), live: m.live.slice(0, LIST_N), sx: sx.get(cc) || {}, cx: cx.get(cc) || {} }); stats.countries++; }
  // pulse (first paint): counts + tooltips (never a flagged story's headline)
  const conts = {};
  for (const [key, e] of shards) { const m = /^r-(.+)$/.exec(key); if (m) conts[m[1]] = { day: e.day.length, live: e.live.length }; }
  for (const pk of Object.keys(periods)) {
    const counts = {};
    for (const [cc, m] of byCountry) { const l = m[pk]; if (!l.length) continue; const lead = l.find((s) => !s.nr) || l[0]; counts[cc] = { n: l.length, o: l.reduce((a, s) => a + (s.n || 0), 0), t: lead.id, h: lead.nr ? "" : lead.h, u: l.reduce((mx, s) => (s.u > mx ? s.u : mx), "") }; }
    stats.bytes[pk] = write(path.join(out, `pulse-${pk === "day" ? "24h" : "live"}.json`), { schema: "snippets.app.pulse.v2", period: pk, generatedAt: gen.generatedAt || null, builtAt: gen.builtAt || null, attribution: gen.attribution || "Contains data from The GDELT Project, https://www.gdeltproject.org/", world: worlds[pk], countries: counts, continents: conts });
  }
  // every source of every story the app can show (+ its headline so a shared link opens on its own), bucketed by the last two characters of the id
  const buckets = new Map();
  for (const [id, t] of used) {
    const src = full[id] ? full[id].map((x) => ({ o: x[0], u: x[1], ...(x[2] ? { t: x[2] } : {}), p: new Date(x[3]).toISOString(), ...(x[4] && x[4] !== "unknown" ? { k: x[4] } : {}) })) : t.s;
    const e = { h: t.h, n: t.n, c: t.c, u: t.u, ...(t.nr ? { nr: 1, lo: t.lo } : {}), ...(t.ho ? { ho: t.ho } : {}), s: src }, b = id.slice(-2), m = buckets.get(b) || buckets.set(b, {}).get(b); m[id] = e;
  }
  for (const [b, m] of buckets) { stats.bytes.sources = (stats.bytes.sources || 0) + write(path.join(out, "s", b + ".json"), m); }
  stats.sourceStories = used.size; stats.sourceFiles = buckets.size;
  // headline index for the topic search (top stories of the day + live, newest information first)
  const idx = [...used.values()].sort((a, b) => b.sc - a.sc || (b.u > a.u ? 1 : -1)).slice(0, 5000).map((t) => [t.id, t.h, t.u, t.n, t.c, t.p || "", t.nr ? 1 : 0]);
  stats.bytes.index = write(path.join(out, "index.json"), idx);
  // search index from the map data (states + cities); keys are the shard keys, so a hit opens the right place
  const st = [], ct = [], gp = path.join(geoDir, "places"), ga = path.join(geoDir, "admin1");
  if (fs.existsSync(ga)) for (const f of fs.readdirSync(ga)) { const cc = f.replace(/\.json$/, ""), j = readJson(path.join(ga, f)); if (j && j.objects && j.objects.admin1) for (const g of j.objects.admin1.geometries) if (g.properties && g.properties.name) st.push([g.properties.name, cc, `s-${cc}-${slug(g.properties.name)}`]); }
  if (fs.existsSync(gp)) for (const f of fs.readdirSync(gp)) {
    const cc = f.replace(/\.json$/, ""), j = readJson(path.join(gp, f)); if (!j) continue;
    const dup = new Map(); for (const r of j.c) dup.set(slug(r[0]), (dup.get(slug(r[0])) || 0) + 1);
    for (const r of j.c) { const stn = r[4] >= 0 ? j.s[r[4]] : ""; ct.push([r[0], cc, stn, r[1], r[2], r[3], `t-${cc}-${slug(r[0])}` + (dup.get(slug(r[0])) > 1 && stn ? "-" + slug(stn) : "")]); }
  }
  stats.bytes.search = write(path.join(out, "search.json"), { st, ct });
  return stats;
}
