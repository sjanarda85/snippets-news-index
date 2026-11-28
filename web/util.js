/* shared helpers: same slug rule as lib/places.mjs (shard keys), JSON loader with an optional preview pack, time + escape helpers */
export const slug = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (id) => document.getElementById(id);

const cache = new Map(), bundles = new Map();
/** Loads <path> (relative). With window.SNIP_PACK (preview builds only) small files are read from a few bundles instead. */
export function getJSON(p) {
  if (cache.has(p)) return cache.get(p);
  const pack = window.SNIP_PACK;
  let pr;
  if (pack && pack.map[p]) { const b = pack.map[p]; if (!bundles.has(b)) bundles.set(b, fetch("pk/" + b).then((r) => r.json())); pr = bundles.get(b).then((o) => o[p]); }
  else pr = fetch(p).then((r) => { if (!r.ok) throw new Error(p + " " + r.status); return r.json(); });
  cache.set(p, pr); pr.catch(() => cache.delete(p));
  return pr;
}

export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso); if (!t) return "";
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 2) return "just now"; if (m < 60) return m + " min ago";
  const h = Math.round(m / 60); if (h < 24) return h + " h ago";
  const d = Math.round(h / 24); return d + (d === 1 ? " day ago" : " days ago");
}
export const clock = (iso) => { try { return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
export const plural = (n, w) => n + " " + (n === 1 ? w : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : w + "s");
export const flag = (cc) => /^[A-Z]{2}$/.test(cc || "") ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "";
