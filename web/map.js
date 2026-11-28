/* Snippets map: dependency-free canvas, Mercator (rectangular), world > continent > country > state > town.
   Two canvases: "base" (land, borders, labels; redrawn only when the view changes) and "top" (hover, selection, pulsing news dots).
   Features are projected once into Path2D objects, so pan and zoom are just a transform. */
import { slug } from "./util.js";
const PI = Math.PI, RAD = PI / 180;
const mercY = (lat) => Math.log(Math.tan(PI / 4 + Math.max(-85, Math.min(85, lat)) * RAD / 2));
const WX0 = -PI, WX1 = PI, WY0 = -mercY(80), WY1 = -mercY(-58);       // the visible world rectangle (no Antarctica)
export const CONT_BOX = { "Asia": [26, -11, 146, 56], "Europe": [-25, 34, 45, 71], "Africa": [-19, -36, 52, 38], "North America": [-168, 6, -52, 72], "South America": [-82, -56, -34, 13], "Oceania": [111, -48, 180, -2] };
export const PAL = { "Asia": ["#ffb072", "#e8506f"], "Europe": ["#a59cff", "#5e6df0"], "Africa": ["#ffd86a", "#ee8a38"], "North America": ["#55e0d0", "#2b8fd0"], "South America": ["#86ec9c", "#2cb283"], "Oceania": ["#d29bff", "#8b5ef0"] };
const SEA = "#0e1a36", LAND0 = "#263556";
const HEAT = [[0, "#7f9791"], [.2, "#58b98a"], [.45, "#b9cf55"], [.65, "#f3b73e"], [.82, "#ee6a34"], [1, "#d62839"]];
const heatAt = (t) => { t = Math.max(0, Math.min(1, t)); for (let i = 1; i < HEAT.length; i++) if (t <= HEAT[i][0]) { const a = HEAT[i - 1], b = HEAT[i]; return mixc(a[1], b[1], (t - a[0]) / (b[0] - a[0] || 1)); } return HEAT[HEAT.length - 1][1]; };
export const heatCss = (n, max) => (n > 0 ? heatAt(Math.log1p(n) / Math.log1p(Math.max(1, max))) : LAND0);
export const HEAT_STOPS = HEAT;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixc = (a, b, t) => { const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return "rgb(" + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",") + ")"; };
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const proj = (lon, lat) => [lon * RAD, -mercY(lat)];

function decodeTopo(topo, obj) {
  const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map((p) => { x += p[0]; y += p[1]; return [x * sx + tx, y * sy + ty]; }); });
  const ringOf = (ids) => { const pts = []; for (const id of ids) { if (id < 0) { const a = arcs[~id]; for (let i = a.length - 1 - (pts.length ? 1 : 0); i >= 0; i--) pts.push(a[i]); } else { const a = arcs[id]; for (let i = pts.length ? 1 : 0; i < a.length; i++) pts.push(a[i]); } } return pts; };
  return topo.objects[obj].geometries.map((g) => {
    const f = { props: g.properties || {}, path: null, bbox: null, focus: null, cx: 0, cy: 0, ok: false };
    if (!g.arcs) return f;
    const polys = g.type === "Polygon" ? [g.arcs] : g.arcs, path = new Path2D(), rings = [];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const poly of polys) poly.forEach((r, ri) => {
      const pts = ringOf(r); if (pts.length < 3) return;
      let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9, A = 0, CX = 0, CY = 0, lat0 = 0, px0, py0;
      for (let i = 0; i < pts.length; i++) {
        const [X, Y] = proj(pts[i][0], pts[i][1]); lat0 += pts[i][1];
        if (i) path.lineTo(X, Y); else { path.moveTo(X, Y); }
        if (X < bx0) bx0 = X; if (X > bx1) bx1 = X; if (Y < by0) by0 = Y; if (Y > by1) by1 = Y;
        if (i) { const c = px0 * Y - X * py0; A += c; CX += (px0 + X) * c; CY += (py0 + Y) * c; }
        px0 = X; py0 = Y;
      }
      path.closePath();
      if (bx0 < x0) x0 = bx0; if (by0 < y0) y0 = by0; if (bx1 > x1) x1 = bx1; if (by1 > y1) y1 = by1;
      if (ri === 0) { const a = Math.abs(A) / 2, lat = lat0 / pts.length, w = a * Math.pow(Math.cos(lat * RAD), 2); rings.push({ bbox: [bx0, by0, bx1, by1], w, cx: A ? CX / (3 * A) : (bx0 + bx1) / 2, cy: A ? CY / (3 * A) : (by0 + by1) / 2 }); }
    });
    if (!rings.length) return f;
    rings.sort((a, b) => b.w - a.w);
    const big = rings.filter((r) => r.w >= rings[0].w * 0.2);
    let fb = [1e9, 1e9, -1e9, -1e9]; for (const r of big) { fb = [Math.min(fb[0], r.bbox[0]), Math.min(fb[1], r.bbox[1]), Math.max(fb[2], r.bbox[2]), Math.max(fb[3], r.bbox[3])]; }
    if ((fb[2] - fb[0]) / RAD > 75) fb = rings[0].bbox;
    Object.assign(f, { path, bbox: [x0, y0, x1, y1], focus: fb, cx: rings[0].cx, cy: rings[0].cy, ok: true, bw: x1 - x0, bh: y1 - y0 });
    return f;
  });
}

export function createMap({ root, base, top, onPick, onHover, onView }) {
  const bctx = base.getContext("2d"), tctx = top.getContext("2d"), hctx = document.createElement("canvas").getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const S = { W: 0, H: 0, dpr: 1, V: { k: 1, x: 0, y: 0 }, minK: 1, countries: [], byId: new Map(), level: "world", cont: null, cc: null, adm: null, cities: null, stSel: null, ctSel: null,
    nC: {}, nS: {}, nT: {}, hover: null, dots: [], hitDots: [], hitCities: [], visible: true, raf: 0, dirty: true, anim: null, vel: null, ready: false, maxN: 1, maxS: 1 };
  let ptr = new Map(), drag = null, lastPinch = 0, mouse = null;

  /* ---------- view ---------- */
  const clampV = (v) => {
    const kmin = S.minK; v.k = Math.min(Math.max(v.k, kmin), 2.5e6);
    const ex = (WX1 - WX0) * v.k, ey = (WY1 - WY0) * v.k;
    v.x = ex <= S.W ? (S.W - ex) / 2 - WX0 * v.k : Math.min(-WX0 * v.k, Math.max(S.W - WX1 * v.k, v.x));
    v.y = ey <= S.H ? (S.H - ey) / 2 - WY0 * v.k : Math.min(-WY0 * v.k, Math.max(S.H - WY1 * v.k, v.y));
    return v;
  };
  const viewFor = (b, pad = .1, padL = 0) => { const bw = Math.max(b[2] - b[0], 1e-5), bh = Math.max(b[3] - b[1], 1e-5), aw = S.W * (1 - 2 * pad) - padL, ah = S.H * (1 - 2 * pad); const k = Math.min(aw / bw, ah / bh); return clampV({ k, x: S.W / 2 + padL / 2 - (b[0] + b[2]) / 2 * k, y: S.H / 2 - (b[1] + b[3]) / 2 * k }); };
  const boxLL = (w, s, e, n) => [w * RAD, -mercY(n), e * RAD, -mercY(s)];
  function resize() {
    const r = root.getBoundingClientRect(); if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2); S.dpr = dpr; S.W = r.width; S.H = r.height;
    for (const c of [base, top]) { c.width = Math.round(S.W * dpr); c.height = Math.round(S.H * dpr); }
    const was = S.minK; S.minK = Math.min(S.W / (WX1 - WX0), S.H / (WY1 - WY0));
    if (!S.ready || was === 1) S.V = viewFor(boxLL(-180, -58, 180, 80), 0); else clampV(S.V);
    invalidate();
  }
  function setView(v, instant) {
    clampV(v);
    if (instant || reduce) { S.V = v; S.anim = null; invalidate(); onView && onView(S.V); return; }
    const a = S.V, cx0 = (S.W / 2 - a.x) / a.k, cy0 = (S.H / 2 - a.y) / a.k, cx1 = (S.W / 2 - v.x) / v.k, cy1 = (S.H / 2 - v.y) / v.k;
    const d = Math.hypot(cx1 - cx0, cy1 - cy0) * Math.max(a.k, v.k) / Math.max(S.W, S.H), dur = Math.min(1100, 520 + Math.abs(Math.log(v.k / a.k)) * 150 + d * 260);
    S.anim = { t0: performance.now(), dur, cx0, cy0, cx1, cy1, l0: Math.log(a.k), l1: Math.log(v.k) }; S.vel = null; kick();
  }
  function stepAnim(now) {
    const A = S.anim; if (!A) return false;
    const p = Math.min(1, (now - A.t0) / A.dur), e = ease(p), k = Math.exp(A.l0 + (A.l1 - A.l0) * e), cx = A.cx0 + (A.cx1 - A.cx0) * e, cy = A.cy0 + (A.cy1 - A.cy0) * e;
    S.V = clampV({ k, x: S.W / 2 - cx * k, y: S.H / 2 - cy * k }); S.dirty = true; if (p >= 1) { S.anim = null; onView && onView(S.V); } return true;
  }
  const zoomAt = (mx, my, f) => { const V = S.V, k = Math.min(Math.max(V.k * f, S.minK), 2.5e6), r = k / V.k; S.V = clampV({ k, x: mx - (mx - V.x) * r, y: my - (my - V.y) * r }); S.anim = null; invalidate(); };

  /* ---------- drawing ---------- */
  function fillOf(f, kind) {
    if (kind === "country") return heatCss(S.nC[f.id] || 0, S.maxN);
    const n = S.nS[f.id] || 0; return n ? heatCss(n, S.maxS) : mix(LAND0, "#33456b", (f.h || 0) * .6);
  }
  function drawBase() {
    const { W, H, V, dpr } = S, c = bctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    if (!S.countries.length) return;
    const lw = (px) => px / V.k, inView = (b) => b[2] * V.k + V.x > -4 && b[0] * V.k + V.x < W + 4 && b[3] * V.k + V.y > -4 && b[1] * V.k + V.y < H + 4;
    c.save(); c.translate(V.x, V.y); c.scale(V.k, V.k); c.lineJoin = "round";
    // graticule (straight lines: this is a rectangular projection)
    c.beginPath(); const step = V.k > 400 ? 1 : V.k > 120 ? 5 : V.k > 55 ? 10 : 30;
    for (let lo = -180; lo <= 180; lo += step) { c.moveTo(lo * RAD, WY0); c.lineTo(lo * RAD, WY1); }
    for (let la = -80; la <= 80; la += step) { const y = -mercY(la); if (y >= WY0 && y <= WY1) { c.moveTo(WX0, y); c.lineTo(WX1, y); } }
    c.strokeStyle = "rgba(160,190,255,.07)"; c.lineWidth = lw(1); c.stroke();
    // world rectangle edge
    c.strokeStyle = "rgba(160,190,255,.16)"; c.lineWidth = lw(1); c.strokeRect(WX0, WY0, WX1 - WX0, WY1 - WY0);
    const drillC = S.cc && S.adm;
    const contSel = S.level === "continent" ? S.cont : null;
    for (const f of S.countries) {
      if (!f.ok || !inView(f.bbox) || f.bw * V.k < .6 && f.bh * V.k < .6) continue;
      const own = drillC && f.id === S.cc;
      if (own) continue;
      c.globalAlpha = drillC ? .38 : contSel && f.props.cont !== contSel ? .45 : 1;
      c.fillStyle = f.fill; c.fill(f.path, "evenodd");
      c.strokeStyle = "rgba(255,246,232,.32)"; c.lineWidth = lw(.7); c.stroke(f.path);
    }
    c.globalAlpha = 1;
    if (S.cc) {
      const own = S.byId.get(S.cc);
      if (S.adm) {
        for (const f of S.adm) {
          if (!f.ok || !inView(f.bbox)) continue;
          const sel = S.stSel && f.id === S.stSel; c.globalAlpha = S.stSel && !sel ? .62 : 1;
          c.fillStyle = f.fill; c.fill(f.path, "evenodd");
        }
        c.globalAlpha = 1; c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = lw(.8);
        for (const f of S.adm) if (f.ok && inView(f.bbox)) c.stroke(f.path);
        if (own && own.ok) { c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = lw(1.6); c.stroke(own.path); }
      } else if (own && own.ok) { c.fillStyle = own.fill; c.fill(own.path, "evenodd"); c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = lw(1.4); c.stroke(own.path); }
    }
    c.restore();
    drawLabels(c);
  }

  function drawLabels(c) {
    const { W, H, V } = S, grid = new Map(), cs = 26, put = (x, y, w, h) => { const x0 = Math.floor((x - w / 2) / cs), x1 = Math.floor((x + w / 2) / cs), y0 = Math.floor((y - h / 2) / cs), y1 = Math.floor((y + h / 2) / cs); for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) if (grid.has(i + "," + j)) return false; for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) grid.set(i + "," + j, 1); return true; };
    S.hitCities = [];
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    const halo = (t, x, y, col, hal) => { c.strokeStyle = hal || "rgba(4,9,26,.85)"; c.lineWidth = 3; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
    const label = (f, text, sizeMax, col, hasDot) => {
      const sx = f.cx * V.k + V.x, sy = f.cy * V.k + V.y + (hasDot ? 13 : 0); if (sx < 0 || sx > W || sy < 0 || sy > H) return;
      const wpx = f.bw * V.k; if (wpx < 34) return;
      let size = Math.max(9, Math.min(sizeMax, wpx / (text.length * .78))); if (size < 8.5) return; if (wpx < text.length * size * .52) return;
      c.font = `600 ${size.toFixed(1)}px Inter, system-ui, sans-serif`; if (c.letterSpacing !== undefined) c.letterSpacing = (size * .07).toFixed(1) + "px";
      const t = text.toUpperCase(), w = c.measureText(t).width; if (!put(sx, sy, w + 6, size + 4)) return;
      halo(t, sx, sy, col);
    };
    // 1. place names for the current layer
    if (S.level === "world" || S.level === "continent" || !S.cc) {
      const list = S.countries.filter((f) => f.ok && f.props.iso && (S.level !== "continent" || f.props.cont === S.cont)).sort((a, b) => b.bw * b.bh - a.bw * a.bh);
      for (const f of list) label(f, f.props.name, 14, "rgba(240,246,255,.92)", !!S.nC[f.id]);
    } else if (S.adm) {
      for (const f of [...S.adm].filter((f) => f.ok).sort((a, b) => b.bw * b.bh - a.bw * a.bh)) label(f, f.props.name, S.stSel ? 12 : 14, f.id === S.stSel ? "#fff" : "rgba(240,246,255,.82)", !!S.nS[f.id]);
    } else { const o = S.byId.get(S.cc); if (o && o.ok) label(o, o.props.name, 16, "#fff"); }
    if (c.letterSpacing !== undefined) c.letterSpacing = "0px";
    // 2. towns and cities (only when a country is open)
    if (S.cc && S.cities) {
      const list = S.cities, rel = V.k / (S.fitK || V.k), maxDraw = Math.round(({ country: 12, state: 30, city: 64 }[S.level] || 12) * Math.pow(Math.max(1, rel), 1.25)); let drawn = 0;
      c.font = "500 11.5px Inter, system-ui, sans-serif"; c.textAlign = "left";
      const order = S.cityOrder;
      for (let i = 0; i < order.length && drawn < maxDraw; i++) {
        const t = list[order[i]], sx = t.x * V.k + V.x, sy = t.y * V.k + V.y; if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) continue;
        const n = S.nT[t.key] || 0, w = c.measureText(t.n).width, big = t.pop > 1e6;
        const inState = S.stSel ? t.stSlug === S.stSel : true; if (S.stSel && !inState && !n) continue;
        if (!put(sx + 4 + w / 2, sy, w + 14, 14) && S.ctSel !== t.key) continue;
        const r = n ? 4.2 : big ? 3.6 : 2.6; c.beginPath(); c.arc(sx, sy, r, 0, 7); c.fillStyle = n ? "#ff5a47" : "rgba(255,255,255,.92)"; c.fill(); c.strokeStyle = "rgba(4,9,26,.8)"; c.lineWidth = 1; c.stroke();
        c.strokeStyle = "rgba(4,9,26,.85)"; c.lineWidth = 3; c.strokeText(t.n, sx + 6, sy + .5); c.fillStyle = S.ctSel === t.key ? "#ffb938" : "rgba(255,255,255,.94)"; c.fillText(t.n, sx + 6, sy + .5);
        S.hitCities.push({ x: sx, y: sy, r: Math.max(8, r + 5), t }); drawn++;
      }
    }
  }

  function buildDots() {
    const dots = []; S.maxN = Math.max(1, ...Object.values(S.nC), 1);
    if (!S.cc) { for (const f of S.countries) { const n = S.nC[f.id]; if (f.ok && n) dots.push({ x: f.cx, y: f.cy, n, kind: "country", id: f.id, f }); } }
    else if (S.adm) { for (const f of S.adm) { const n = S.nS[f.id]; if (f.ok && n) dots.push({ x: f.cx, y: f.cy, n, kind: "state", id: f.id, f }); } }
    dots.sort((a, b) => b.n - a.n); S.dots = dots; S.dotMax = Math.max(1, ...dots.map((d) => d.n));
  }
  function drawTop(now) {
    const { W, H, V, dpr } = S, c = tctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    if (!S.ready) return;
    // hover + selection outlines
    const outline = (f, fill, stroke, w) => { c.save(); c.translate(V.x, V.y); c.scale(V.k, V.k); if (fill) { c.fillStyle = fill; c.fill(f.path, "evenodd"); } c.strokeStyle = stroke; c.lineWidth = w / V.k; c.lineJoin = "round"; c.stroke(f.path); c.restore(); };
    const sel = S.stSel && S.adm ? S.adm.find((f) => f.id === S.stSel) : null; if (sel) outline(sel, "rgba(255,255,255,.10)", "#ffd166", 2.6);
    if (S.hover && S.hover.f && S.hover.f !== sel) outline(S.hover.f, "rgba(255,255,255,.17)", "rgba(255,255,255,.95)", 1.6);
    // pulsing news dots
    S.hitDots = []; const t = (now || 0) / 1000;
    const dots = S.dots, lim = Math.min(dots.length, 400);
    for (let i = 0; i < lim; i++) {
      const d = dots[i], x = d.x * V.k + V.x, y = d.y * V.k + V.y; if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      const r = ((S.cc ? 4 : 3) + (S.cc ? 6 : 6.5) * Math.sqrt(d.n / S.dotMax)) * (S.W < 520 ? .72 : 1), hot = S.hover && S.hover.id === d.id;
      if (!reduce && i < 28) { const p = ((t * .7) + i * .173) % 1; c.beginPath(); c.arc(x, y, r + p * 16, 0, 7); c.strokeStyle = `rgba(255,255,255,${(.7 * (1 - p)).toFixed(3)})`; c.lineWidth = 1.6; c.stroke(); }
      c.beginPath(); c.arc(x, y, r * 1.9, 0, 7); c.fillStyle = "rgba(255,255,255,.16)"; c.fill();
      c.beginPath(); c.arc(x, y, hot ? r + 1.5 : r, 0, 7); c.fillStyle = "#fff"; c.fill(); c.strokeStyle = "rgba(8,16,40,.85)"; c.lineWidth = 1.6; c.stroke();
      S.hitDots.push({ x, y, r: r + 5, d });
    }
    // selected town
    if (S.ctSel && S.cities) { const t2 = S.cities.find((q) => q.key === S.ctSel); if (t2) { const x = t2.x * V.k + V.x, y = t2.y * V.k + V.y; c.beginPath(); c.arc(x, y, 9, 0, 7); c.strokeStyle = "#ffb938"; c.lineWidth = 2.4; c.stroke(); } }
  }

  /* ---------- loop ---------- */
  function frame(now) {
    S.raf = 0; stepAnim(now);
    if (S.vel) { const v = S.vel; S.V = clampV({ k: S.V.k, x: S.V.x + v.x * 16, y: S.V.y + v.y * 16 }); v.x *= .92; v.y *= .92; S.dirty = true; if (Math.hypot(v.x, v.y) < .02) { S.vel = null; onView && onView(S.V); } }
    const busy = S.dirty || S.anim || S.vel;
    if (S.dirty) { S.dirty = false; drawBase(); }
    if (busy || now - (S.lastTop || 0) >= 32) { S.lastTop = now; drawTop(now); }
    if (S.anim || S.vel || (S.visible && !reduce && !document.hidden && S.dots.length)) S.raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!S.raf) S.raf = requestAnimationFrame(frame); };
  function invalidate() { S.dirty = true; kick(); }
  new IntersectionObserver((e) => { S.visible = e[0].isIntersecting; if (S.visible) kick(); }, { threshold: 0 }).observe(root);
  document.addEventListener("visibilitychange", kick);
  new ResizeObserver(resize).observe(root);

  /* ---------- hit testing + input ---------- */
  function hitPoly(list, mx, my) {
    const wx = (mx - S.V.x) / S.V.k, wy = (my - S.V.y) / S.V.k;
    for (let i = list.length - 1; i >= 0; i--) { const f = list[i]; if (!f.ok) continue; const b = f.bbox; if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) continue; if (hctx.isPointInPath(f.path, wx, wy, "evenodd")) return f; }
    return null;
  }
  function hitAt(mx, my) {
    for (const h of S.hitDots) if (Math.hypot(h.x - mx, h.y - my) <= h.r) { if (h.d.kind === "country" || h.d.kind === "state") return { kind: h.d.kind, id: h.d.id, f: h.d.f }; }
    for (const h of S.hitCities) if (Math.hypot(h.x - mx, h.y - my) <= h.r) return { kind: "city", id: h.t.key, t: h.t };
    if (S.cc && S.adm) { const f = hitPoly(S.adm, mx, my); if (f) return { kind: "state", id: f.id, f }; }
    const f = hitPoly(S.countries.filter((q) => !(S.cc && S.adm && q.id === S.cc)), mx, my); if (f) return { kind: "country", id: f.id, f };
    return null;
  }
  const local = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button,.peek,.legend,.tip")) return;
    root.setPointerCapture(e.pointerId); const [x, y] = local(e); ptr.set(e.pointerId, { x, y }); S.anim = null; S.vel = null;
    drag = { x, y, sx: x, sy: y, t: performance.now(), moved: 0, pts: [{ x, y, t: performance.now() }] }; if (ptr.size === 2) { const [a, b] = [...ptr.values()]; lastPinch = Math.hypot(a.x - b.x, a.y - b.y); }
    root.classList.add("drag");
  });
  root.addEventListener("pointermove", (e) => {
    const [x, y] = local(e); mouse = [x, y];
    if (ptr.has(e.pointerId)) {
      const p = ptr.get(e.pointerId); const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
      if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (lastPinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / lastPinch); lastPinch = d; if (drag) drag.moved = 99; return; }
      if (drag) { drag.moved += Math.abs(dx) + Math.abs(dy); S.V = clampV({ k: S.V.k, x: S.V.x + dx, y: S.V.y + dy }); drag.pts.push({ x, y, t: performance.now() }); if (drag.pts.length > 6) drag.pts.shift(); hover(null); invalidate(); }
    } else { hover(hitAt(x, y), x, y); }
  });
  const end = (e) => {
    if (!ptr.has(e.pointerId)) return; const [x, y] = local(e); ptr.delete(e.pointerId); lastPinch = 0; root.classList.remove("drag");
    if (!drag) return; const d = drag; if (ptr.size === 0) drag = null;
    if (d.moved < 6 && e.type === "pointerup") { const h = hitAt(x, y); if (h) onPick && onPick(h); }
    else if (d.pts.length > 2 && ptr.size === 0 && e.type === "pointerup") { const a = d.pts[0], b = d.pts[d.pts.length - 1], dt = b.t - a.t; if (dt > 0 && dt < 220 && !reduce) { S.vel = { x: (b.x - a.x) / Math.max(dt, 16), y: (b.y - a.y) / Math.max(dt, 16) }; kick(); } else onView && onView(S.V); }
  };
  root.addEventListener("pointerup", end); root.addEventListener("pointercancel", end);
  root.addEventListener("pointerleave", () => hover(null));
  root.addEventListener("wheel", (e) => { e.preventDefault(); const [x, y] = local(e), f = Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016) * (e.deltaMode === 1 ? 16 : 1)); zoomAt(x, y, f); hover(null); }, { passive: false });
  root.addEventListener("dblclick", (e) => { if (e.target.closest("button,.peek,.legend")) return; const [x, y] = local(e); const k = S.V.k * 2.2, V = S.V; setView(clampV({ k, x: x - (x - V.x) * 2.2, y: y - (y - V.y) * 2.2 })); });
  root.tabIndex = 0;
  root.addEventListener("keydown", (e) => {
    const step = 60, V = S.V; let h = true;
    if (e.key === "ArrowLeft") S.V = clampV({ ...V, x: V.x + step }); else if (e.key === "ArrowRight") S.V = clampV({ ...V, x: V.x - step }); else if (e.key === "ArrowUp") S.V = clampV({ ...V, y: V.y + step }); else if (e.key === "ArrowDown") S.V = clampV({ ...V, y: V.y - step });
    else if (e.key === "+" || e.key === "=") zoomAt(S.W / 2, S.H / 2, 1.5); else if (e.key === "-") zoomAt(S.W / 2, S.H / 2, 1 / 1.5); else h = false;
    if (h) { e.preventDefault(); invalidate(); }
  });
  let lastHover = null;
  function hover(h, x, y) {
    const same = (!h && !lastHover) || (h && lastHover && h.kind === lastHover.kind && h.id === lastHover.id);
    S.hover = h; root.dataset.hover = h ? "1" : "0";
    if (!same) { lastHover = h; invalidate(); }
    onHover && onHover(h, x, y);
  }

  /* ---------- public api ---------- */
  const api = {
    get level() { return S.level; }, get ready() { return S.ready; },
    setWorld(topo) {
      const feats = decodeTopo(topo, "countries"); S.countries = []; S.byId = new Map();
      const ok = (v) => v && v !== "-99";
      for (const f of feats) { const p = f.props; p.iso = ok(p.iso2) ? p.iso2 : ""; f.id = ok(p.iso2) ? p.iso2 : ok(p.iso3) ? p.iso3 : String(p.name).replace(/[^A-Za-z]+/g, "-").replace(/^-|-$/g, ""); if (S.byId.has(f.id)) f.id += "~" + String(p.name).replace(/[^A-Za-z]+/g, ""); if (p.cont === "Seven seas (open ocean)") p.cont = "Africa"; S.byId.set(f.id, f); if (f.ok && p.iso2 !== "AQ") S.countries.push(f); }
      for (const f of S.countries) f.fill = fillOf(f, "country");
      S.countryList = [...S.byId.values()]; S.ready = true; resize(); buildDots(); invalidate();
    },
    countryList() { return S.countryList || []; }, country(id) { return S.byId.get(id) || null; },
    setCounts({ country, state, town }) {
      if (country) S.nC = country; if (state) { S.nS = state; S.maxS = Math.max(1, ...Object.values(state)); } if (town) S.nT = town;
      for (const f of S.countries) f.fill = fillOf(f, "country"); if (S.adm) for (const f of S.adm) f.fill = fillOf(f, "state");
      buildDots(); invalidate();
    },
    setAdmin(cc, topo, places) {
      S.cc = cc; S.adm = null; S.cities = null; S.stSel = null; S.ctSel = null;
      const own = S.byId.get(cc);
      if (topo) { S.adm = decodeTopo(topo, "admin1"); S.adm.forEach((f, i) => { f.id = slug(f.props.name); f.props.cont = own ? own.props.cont : "Asia"; let h = 0; for (const ch of f.props.name) h = (h * 31 + ch.charCodeAt(0)) % 997; f.h = (h % 100) / 100; f.fill = fillOf(f, "state"); }); S.adm = S.adm.filter((f) => f.ok); S.adm.forEach((f) => (f.bw = f.bbox[2] - f.bbox[0])); }
      if (places) {
        const dup = new Map(); for (const r of places.c) dup.set(slug(r[0]), (dup.get(slug(r[0])) || 0) + 1);
        S.cities = places.c.map((r) => { const st = r[4] >= 0 ? places.s[r[4]] : "", [x, y] = proj(r[2], r[1]); return { n: r[0], lat: r[1], lon: r[2], pop: r[3], st, stSlug: st ? slug(st) : "", cap: r[5], x, y, key: `t-${cc}-${slug(r[0])}` + (dup.get(slug(r[0])) > 1 && st ? "-" + slug(st) : "") }; });
        S.cityOrder = S.cities.map((_, i) => i).sort((a, b) => S.cities[b].pop - S.cities[a].pop);
      }
      buildDots(); invalidate();
    },
    clearAdmin() { S.cc = null; S.adm = null; S.cities = null; S.stSel = null; S.ctSel = null; buildDots(); invalidate(); },
    cities() { return S.cities || []; }, states() { return S.adm || []; },
    select({ level, cont, cc, st, ct }) {
      if (level) S.level = level; S.cont = cont || null; if (cc !== undefined && cc !== S.cc && !cc) { S.cc = null; S.adm = null; S.cities = null; }
      S.stSel = st || null; S.ctSel = ct || null; root.dataset.level = S.level; buildDots(); invalidate();
    },
    refresh() { for (const f of S.countries) f.fill = fillOf(f, "country"); invalidate(); },
    flyHome() { const v = viewFor(boxLL(-180, -58, 180, 80), 0); S.fitK = v.k; setView(v); },
    flyContinent(c) { const b = CONT_BOX[c]; if (b) { const v = viewFor(boxLL(...b), .06, 0); S.fitK = v.k; setView(v); } },
    flyFeature(f, pad = .1) { if (f && f.ok) { const v = viewFor(f.focus, pad); S.fitK = v.k; setView(v); } },
    flyLatLon(lat, lon, spanDeg = .5) { const [x, y] = proj(lon, lat), h = spanDeg * RAD / 2 * (S.H / S.W), v = viewFor([x - spanDeg * RAD / 2, y - h, x + spanDeg * RAD / 2, y + h], 0); S.fitK = v.k; setView(v); },
    zoom(f) { zoomAt(S.W / 2, S.H / 2, f); }, view() { return S.V; },
    project: proj,
    screenOf(f) { return [f.cx * S.V.k + S.V.x, f.cy * S.V.k + S.V.y]; },
  };
  return api;
}
