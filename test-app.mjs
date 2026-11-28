/* node test-app.mjs : offline test of the app feed on a tiny fake site (no network). */
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import assert from "node:assert/strict";
import { buildAppFeed, trim } from "./lib/app-feed.mjs";
const site = fs.mkdtempSync(path.join(os.tmpdir(), "snip-"));
const mk = (id, extra = {}) => ({ id, headline: "Headline " + id, firstSeen: "2026-11-28T01:00:00Z", updatedAt: "2026-11-28T02:00:00Z", category: "World", tags: ["world"], outlets: 5, why: "5 outlets", primaryCountry: "IN", countries: ["IN"], region: "asia", score: 50, sources: [{ outlet: "a.com", url: "https://a.com/1", publishedAt: "2026-11-28T02:00:00Z", outletCountry: "unknown" }, { outlet: "b.com", url: "https://b.com/1", title: "Other title", publishedAt: "2026-11-28T02:00:00Z", outletCountry: "GB" }], tone: 1.2, ...extra });
const put = (f, stories) => { fs.mkdirSync(path.dirname(path.join(site, f)), { recursive: true }); fs.writeFileSync(path.join(site, f), JSON.stringify({ stories })); };
put("curated/24h/world/all.json", [mk("s1"), mk("s2", { needsReview: true, leadOutlet: "x.com", reviewReasons: ["crime-or-court"] }), mk("s3", { headlineOnly: "wire" })]);
put("curated/24h/s-IN-kerala/all.json", [mk("s1")]); put("curated/24h/t-IN-kochi/all.json", [mk("s1"), mk("s3")]); put("live/world/all.json", [mk("s1")]);
fs.writeFileSync(path.join(site, "places.json"), JSON.stringify({ generatedAt: "2026-11-28T02:00:00Z" }));
fs.writeFileSync(path.join(site, "_full.json"), JSON.stringify({ s1: [["a.com", "https://a.com/1", "T1", Date.parse("2026-11-28T02:00:00Z"), "IN"], ["b.com", "https://b.com/1", "", Date.parse("2026-11-28T01:00:00Z"), "unknown"], ["c.com", "https://c.com/1", "T3", Date.parse("2026-11-28T00:00:00Z"), "GB"]] }));
const st = buildAppFeed(site, { geoDir: path.join(site, "nogeo") });
const R = (f) => JSON.parse(fs.readFileSync(path.join(site, "app", f), "utf8"));
const pulse = R("pulse-24h.json"), c = R("c/IN.json"), by = Object.fromEntries(pulse.world.map((s) => [s.id, s]));
assert.equal(by.s2.nr, 1); assert.equal(by.s2.tn, undefined); assert.equal(by.s2.lo, "x.com"); assert.equal(by.s3.ho, "wire"); assert.equal(by.s1.sm, undefined);   // flagged: label data only; no summaries anywhere
assert.notEqual(pulse.countries.IN.t, "s2");                                                                                                                         // tooltip lead is never a flagged story
assert.deepEqual(c.sx, { kerala: [1, 0] }); assert.deepEqual(c.cx, { kochi: [2, 0] });                                                                                // state / city counts for the map
assert.equal(R("p/t-IN-kochi.json").day.length, 2);
const src = R("s/" + "s1".slice(-2) + ".json").s1.s; assert.equal(R("s/" + "s1".slice(-2) + ".json").s1.h, "Headline s1"); assert.equal(src.length, 3); assert.equal(src[0].k, "IN"); assert.equal(src[1].k, undefined);                      // ALL sources, outlet country never guessed
assert.equal(R("s/s2.json").s2.s.length, 2);                                                                // fallback to the trimmed sources when no full list
console.log("test-app OK", JSON.stringify(st));
