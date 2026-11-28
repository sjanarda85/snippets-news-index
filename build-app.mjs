/* node build-app.mjs --site _site [--web web]
   Runs after ingest.mjs: writes the small app feed (see lib/app-feed.mjs), copies the web app and the map data into the site, removes the _full.json hand-off. */
import fs from "node:fs";
import path from "node:path";
import { buildAppFeed } from "./lib/app-feed.mjs";
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf("--" + k); return i >= 0 ? a[i + 1] : d; };
const site = opt("site", "_site"), web = opt("web", "web"), t0 = Date.now();
const st = buildAppFeed(site);
const cp = (src, dst) => { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.cpSync(src, dst, { recursive: true }); };
if (fs.existsSync(web)) for (const e of fs.readdirSync(web)) cp(path.join(web, e), path.join(site, e));
for (const f of ["countries.topo.json", "regions.json", "ATTRIBUTION.md", "admin1", "places"]) cp(path.join("geo", f), path.join(site, "geo", f));
fs.rmSync(path.join(site, "_full.json"), { force: true });
console.log(JSON.stringify({ ...st, ms: Date.now() - t0 }));
