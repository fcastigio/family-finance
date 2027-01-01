// Mapa de gastos: mundo por país → país por cidade. SVG puro, com os contornos de geo/ (Natural Earth).
// Baixado só quando o relatório é aberto. Os gestos são pensados para o Safari do iPhone: toque seleciona, dois toques abrem
// ou aproximam, pinça dá zoom. Sem zoom, um dedo continua rolando a página; com zoom, um dedo arrasta o mapa.

const SVGNS = 'http://www.w3.org/2000/svg';
const RAD = Math.PI / 180;

// ------------------------------------------------------------------ projeções (x para a direita, y para baixo)
/** Equal Earth: áreas proporcionais, boa para o mundo inteiro. */
export function projWorld(lon, lat) {
  const t = Math.asin((Math.sqrt(3) / 2) * Math.sin(lat * RAD));
  const t2 = t * t, t6 = t2 * t2 * t2;
  const d = 1.340264 - 3 * 0.081106 * t2 + t6 * (7 * 0.000893 + 9 * 0.003796 * t2);
  return [(2 * Math.sqrt(3) * lon * RAD * Math.cos(t)) / (3 * d) / RAD, -(t * (1.340264 - 0.081106 * t2 + t6 * (0.000893 + 0.003796 * t2))) / RAD];
}
/** Mercator: mantém a forma ao aproximar; usada dentro de um país. */
export function projCountry(lon, lat) {
  const la = Math.max(-84, Math.min(84, lat));
  return [lon, -Math.log(Math.tan(Math.PI / 4 + (la * RAD) / 2)) / RAD];
}

/** Anel compactado (diferenças inteiras, divididas por q) → pontos projetados. */
export function decodeRing(e, q, proj) {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < e.length; i += 2) { x += e[i]; y += e[i + 1]; out.push(proj(x / q, y / q)); }
  return out;
}
const boxOf = (pts, b = [Infinity, Infinity, -Infinity, -Infinity]) => {
  for (const [x, y] of pts) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return b;
};
const areaOf = (r) => Math.abs(r.reduce((a, p, i) => { const n = r[(i + 1) % r.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
const inRing = (r, x, y) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** Enquadra a caixa [x0,y0,x1,y1] em w × h: { k, x, y } (tela = ponto · k + x|y). */
export function fitBox(b, w, h, pad = 10, maxK = Infinity) {
  const k = Math.min((w - 2 * pad) / Math.max(1e-6, b[2] - b[0]), (h - 2 * pad) / Math.max(1e-6, b[3] - b[1]), maxK);
  return { k, x: w / 2 - ((b[0] + b[2]) / 2) * k, y: h / 2 - ((b[1] + b[3]) / 2) * k };
}

/**
 * Junta bolhas que ficariam uma em cima da outra. pts: [{ sx, sy, v, … }] em pixels; radius(v) → raio.
 * Devolve [{ sx, sy, v, r, items }], da maior para a menor; a soma dos valores não muda.
 */
export function cluster(pts, radius, gap = 3) {
  const cs = pts.slice().sort((a, b) => b.v - a.v).map((p) => ({ sx: p.sx, sy: p.sy, v: p.v, r: radius(p.v), items: [p] }));
  for (let merged = true; merged;) {
    merged = false;
    outer: for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i], b = cs[j];
        if (Math.hypot(a.sx - b.sx, a.sy - b.sy) >= a.r + b.r + gap) continue;
        a.v += b.v; a.r = radius(a.v); a.items = a.items.concat(b.items); // fica no lugar da maior
        cs.splice(j, 1);
        merged = true;
        break outer;
      }
    }
  }
  return cs.sort((a, b) => b.v - a.v);
}

const jsonCache = new Map();
function loadJson(path) {
  if (!jsonCache.has(path)) {
    jsonCache.set(path, fetch(new URL(path, document.baseURI)).then((r) => { if (!r.ok) throw new Error(`geo ${r.status}`); return r.json(); })
      .catch((e) => { jsonCache.delete(path); throw e; }));
  }
  return jsonCache.get(path);
}

const pathOf = (rings, d) => rings.map((r) => `M${r.map(([x, y]) => `${x.toFixed(d)},${y.toFixed(d)}`).join('L')}Z`).join('');

const sceneCache = new Map();
async function worldScene() {
  if (sceneCache.has('')) return sceneCache.get('');
  const w = await loadJson('geo/world.json');
  const areas = w.land.map(([cc, rs]) => { const rings = rs.map((e) => decodeRing(e, w.q, projWorld)); return { key: cc, rings, d: pathOf(rings, 2), box: boxOf(rings.flat()) }; });
  const labels = Object.fromEntries(Object.entries(w.labels).map(([cc, [lon, lat]]) => [cc, projWorld(lon, lat)]));
  const s = { world: true, areas, labels, box: areas.filter((a) => a.key !== 'FJ').reduce((b, a) => boxOf([[a.box[0], a.box[1]], [a.box[2], a.box[3]]], b), undefined) }; // Fiji passa de um lado ao outro do mapa: fora da conta, sobra menos mar
  sceneCache.set('', s);
  return s;
}
async function countryScene(cc) {
  if (sceneCache.has(cc)) return sceneCache.get(cc);
  const m = await loadJson(`geo/map/${cc}.json`);
  const src = m.states ? m.states.map(([code, , , rs]) => [code, rs]) : m.land.map((e) => ['', [e]]);
  const areas = src.map(([key, rs]) => { const rings = rs.map((e) => decodeRing(e, m.q, projCountry)); return { key, rings, d: pathOf(rings, 4), box: boxOf(rings.flat()) }; }).filter((a) => a.rings.length);
  // Enquadramento inicial: o território principal (sem ilhas distantes, Alasca ou departamentos ultramarinos).
  let box;
  if (m.states) {
    const far = { US: ['AK', 'HI'] }[cc] || [];
    box = areas.filter((a) => !far.includes(a.key)).reduce((b, a) => boxOf(a.rings.reduce((big, r) => (areaOf(r) > areaOf(big) ? r : big), a.rings[0]), b), undefined);
  } else box = boxOf(areas.reduce((big, a) => (areaOf(a.rings[0]) > areaOf(big.rings[0]) ? a : big), areas[0]).rings[0]);
  const s = { world: false, areas, labels: {}, box };
  sceneCache.set(cc, s);
  return s;
}

const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};
const escTxt = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/**
 * Desenha o mapa em `host`.
 * opts: { cc: '' = mundo | país, points: [{ key, lat, lon, v, name }], totals: { cc: { v, name } }, money(v) → texto curto,
 *   view: { k, x, y, w } | null (posição guardada), selected, aria,
 *   onSelect({ kind, key | keys, name, v, n } | null), onOpen(cc), onOpenCity(key), onView(view) }
 */
export async function drawSpendMap(host, opts) {
  const token = (host._mapToken = {});
  const { cc = '', points = [], totals = {}, money } = opts;
  const scene = cc ? await countryScene(cc) : await worldScene();
  if (host._mapToken !== token || !host.isConnected) return null;
  const W = Math.max(260, host.clientWidth), H = host.clientHeight || Math.round(W * 0.7);
  const proj = cc ? projCountry : projWorld;
  const pts = points.filter((p) => p.lat != null && p.lon != null && p.v > 0).map((p) => { const [x, y] = proj(p.lon, p.lat); return { ...p, x, y }; });

  let box = scene.box.slice();
  if (cc) box = boxOf(pts.map((p) => [p.x, p.y]), box);
  const home = fitBox(box, W, H, cc ? 14 : 4);
  const maxK = cc ? Math.max(home.k * 8, 1400) : home.k * 12;
  let T = opts.view && opts.view.w === W ? { k: opts.view.k, x: opts.view.x, y: opts.view.y } : { ...home };
  let selected = opts.selected || '';

  const sumV = pts.reduce((a, p) => a + p.v, 0) || 1;
  const rMax = Math.min(34, W / 11);
  const radius = (v) => Math.max(6, rMax * Math.sqrt(v / sumV));

  host.innerHTML = '';
  const svg = el('svg', { class: 'gm-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': opts.aria || '' }, host);
  const land = el('g', { class: 'gm-land' }, svg);
  const maxTotal = Math.max(1, ...Object.values(totals).map((x) => x.v));
  const shapes = scene.areas.map((a) => {
    const v = scene.world ? totals[a.key]?.v || 0 : 0;
    const lvl = v > 0 ? Math.max(1, Math.ceil(Math.sqrt(v / maxTotal) * 5)) : 0;
    const p = el('path', { d: a.d, class: `gm-area${lvl ? ` l${lvl}` : ''}`, 'vector-effect': 'non-scaling-stroke', 'fill-rule': 'evenodd' }, land);
    return { a, p };
  });
  const top = el('g', { class: 'gm-top' }, svg);
  let bubbles = [], labels = []; // alvos do toque: bolhas e nomes

  function clamp() {
    T.k = Math.max(home.k * 0.999, Math.min(maxK, T.k));
    if (T.k <= home.k * 1.001) { T = { ...home }; return; }
    // não deixa o mapa sair da área visível
    const mx = W * 0.5, my = H * 0.5;
    T.x = Math.min(mx - box[0] * T.k, Math.max(mx - box[2] * T.k, T.x));
    T.y = Math.min(my - box[1] * T.k, Math.max(my - box[3] * T.k, T.y));
  }
  const zoomed = () => T.k > home.k * 1.02;

  function paint() {
    land.setAttribute('transform', `matrix(${T.k} 0 0 ${T.k} ${T.x} ${T.y})`);
    for (const { a, p } of shapes) {
      const off = a.box[2] * T.k + T.x < 0 || a.box[0] * T.k + T.x > W || a.box[3] * T.k + T.y < 0 || a.box[1] * T.k + T.y > H;
      if (off !== p._off) { p._off = off; p.style.display = off ? 'none' : ''; }
      if (scene.world) p.classList.toggle('sel', !!selected && a.key === selected);
    }
    host.style.touchAction = zoomed() ? 'none' : 'pan-y';
    host.classList.toggle('zoomed', zoomed());
    let html = '';
    const placed = [[W - 56, H - 102, W, H]]; // canto dos botões + e −
    labels = [];
    const free = (b) => b[0] >= 2 && b[2] <= W - 2 && b[1] >= 2 && b[3] <= H - 2 && !placed.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const label = (spots, name, value, target) => {
      const w = Math.max(name.length * 6.3, value.length * 6.6) + 4;
      for (const [x, y, anchor] of spots) {
        const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
        const b = [x0, y - 12, x0 + w, y + 14];
        if (!free(b)) continue;
        placed.push(b);
        labels.push({ b, target });
        html += `<text class="gm-t" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}"><tspan class="n">${escTxt(name)}</tspan><tspan class="v" x="${x.toFixed(1)}" dy="12.5">${escTxt(value)}</tspan></text>`;
        return;
      }
    };
    if (scene.world) {
      bubbles = [];
      const list = Object.entries(totals).filter(([k, x]) => x.v > 0 && scene.labels[k]).sort((a, b) => b[1].v - a[1].v);
      const small = [];
      for (const [k, x] of list) {
        const sx = scene.labels[k][0] * T.k + T.x, sy = scene.labels[k][1] * T.k + T.y;
        const a = scene.areas.find((s) => s.key === k);
        // país pequeno demais para tocar: ganha um ponto
        if (!a || (a.box[2] - a.box[0]) * T.k < 16) { small.push([k, sx, sy]); placed.push([sx - 7, sy - 7, sx + 7, sy + 7]); html += `<circle class="gm-b${k === selected ? ' sel' : ''}" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6"/>`; bubbles.push({ sx, sy, r: 6, v: x.v, cc: k }); }
      }
      for (const [k, x] of list) {
        const sx = scene.labels[k][0] * T.k + T.x, sy = scene.labels[k][1] * T.k + T.y;
        label(small.some((s) => s[0] === k) ? [[sx + 10, sy, 'start'], [sx - 10, sy, 'end'], [sx, sy + 20, 'middle'], [sx, sy - 20, 'middle']] : [[sx, sy, 'middle'], [sx, sy + 22, 'middle'], [sx, sy - 22, 'middle']], x.name, money(x.v), { cc: k });
      }
    } else {
      bubbles = cluster(pts.map((p) => ({ ...p, sx: p.x * T.k + T.x, sy: p.y * T.k + T.y })), radius);
      const vis = bubbles.filter((b) => b.sx > -b.r && b.sx < W + b.r && b.sy > -b.r && b.sy < H + b.r);
      for (const b of vis) placed.push([b.sx - b.r, b.sy - b.r, b.sx + b.r, b.sy + b.r]);
      for (const b of vis.slice().reverse()) {
        const sel = b.items.some((p) => p.key === selected);
        html += `<circle class="gm-b${sel ? ' sel' : ''}" cx="${b.sx.toFixed(1)}" cy="${b.sy.toFixed(1)}" r="${b.r.toFixed(1)}"/>`;
        if (b.items.length > 1 && b.r >= 9) html += `<text class="gm-c" x="${b.sx.toFixed(1)}" y="${(b.sy + 4).toFixed(1)}" text-anchor="middle">${b.items.length}</text>`;
      }
      for (const b of vis) {
        const g = b.r + 5;
        const name = b.items[0].name + (b.items.length > 1 ? ` +${b.items.length - 1}` : '');
        label([[b.sx + g, b.sy, 'start'], [b.sx - g, b.sy, 'end'], [b.sx, b.sy + g + 9, 'middle'], [b.sx, b.sy - g - 11, 'middle']], name, money(b.v), { bubble: b });
      }
    }
    top.innerHTML = html;
  }
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
  const save = () => opts.onView?.({ ...T, w: W });

  function zoomAt(sx, sy, f) {
    const k = Math.max(home.k, Math.min(maxK, T.k * f));
    T = { k, x: sx - ((sx - T.x) / T.k) * k, y: sy - ((sy - T.y) / T.k) * k };
    clamp();
  }
  let anim = 0;
  function animateTo(to) {
    cancelAnimationFrame(anim);
    const from = { ...T }, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { T = { ...to }; clamp(); paint(); save(); return; }
    // interpola o centro e a escala (em log), para a aproximação parecer constante
    const c = (t) => [(W / 2 - t.x) / t.k, (H / 2 - t.y) / t.k];
    const a = c(from), b = c(to);
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 320), e = 1 - (1 - p) ** 3;
      const k = from.k * (to.k / from.k) ** e;
      const s = Math.abs(to.k - from.k) < 1e-6 ? e : (1 / k - 1 / from.k) / (1 / to.k - 1 / from.k);
      T = { k, x: W / 2 - (a[0] + (b[0] - a[0]) * s) * k, y: H / 2 - (a[1] + (b[1] - a[1]) * s) * k };
      if (p >= 1) { T = { ...to }; clamp(); }
      paint();
      if (p < 1) anim = requestAnimationFrame(step); else save();
    };
    anim = requestAnimationFrame(step);
  }
  const zoomBy = (sx, sy, f) => { const old = { ...T }; zoomAt(sx, sy, f); const to = { ...T }; T = old; animateTo(to); };

  function hit(sx, sy) {
    let best = null, bd = Infinity;
    for (const b of bubbles) { const d = Math.hypot(b.sx - sx, b.sy - sy) - b.r; if (d < bd) { bd = d; best = b; } }
    if (best && bd <= 6) return { bubble: best };
    const lb = labels.find(({ b }) => sx >= b[0] && sx <= b[2] && sy >= b[1] && sy <= b[3]);
    if (lb) return lb.target;
    if (best && bd <= 14) return { bubble: best };
    if (!scene.world) return null;
    const x = (sx - T.x) / T.k, y = (sy - T.y) / T.k;
    for (const a of scene.areas) if (x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3] && a.rings.filter((r) => inRing(r, x, y)).length % 2) return { cc: a.key };
    return null;
  }
  const info = (h) => {
    if (!h) return null;
    const c = h.cc ?? h.bubble?.cc;
    if (c !== undefined) return { kind: 'country', key: c, v: totals[c]?.v || 0 };
    const { items, v } = h.bubble;
    return items.length === 1 ? { kind: 'city', key: items[0].key, v } : { kind: 'cluster', key: items[0].key, keys: items.map((p) => p.key), v };
  };
  const api = {
    select(key) { selected = key || ''; paint(); },
    zoomIn: () => zoomBy(W / 2, H / 2, 2),
    zoomOut: () => zoomBy(W / 2, H / 2, 0.5),
    reset: () => animateTo(home),
    /** Aproxima até separar (ou mostrar de perto) as cidades dadas. */
    focus(keys) {
      const ps = pts.filter((p) => keys.includes(p.key));
      if (!ps.length) return;
      const b = boxOf(ps.map((p) => [p.x, p.y]));
      const f = fitBox(b, W, H, Math.min(70, W / 5), ps.length > 1 ? maxK : Math.min(maxK, Math.max(T.k, home.k * 10)));
      if (ps.length > 1 && f.k < T.k * 1.5) f.k = Math.min(maxK, T.k * 1.5);
      selected = ''; opts.onSelect?.(null);
      f.x = W / 2 - ((b[0] + b[2]) / 2) * f.k; f.y = H / 2 - ((b[1] + b[3]) / 2) * f.k;
      animateTo(f);
    },
  };

  function tap(sx, sy, twice) {
    const h = hit(sx, sy);
    const i = info(h);
    if (!twice) { selected = i?.key || ''; paint(); opts.onSelect?.(i); return; }
    if (i?.kind === 'country' && i.v > 0) { opts.onOpen?.(i.key); return; }
    if (i?.kind === 'cluster') { api.focus(i.keys); return; }
    if (i?.kind === 'city') { opts.onOpenCity?.(i.key); return; }
    if (i?.kind === 'country' && i.key) return; // país sem gastos: nada para abrir
    zoomBy(sx, sy, 2.2);
  }

  // ---------------------------------------------------------------- gestos
  const P = new Map();
  let moved = false, pinch = null, lastTap = null;
  const at = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height)]; };
  svg.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    cancelAnimationFrame(anim);
    P.set(e.pointerId, at(e));
    try { svg.setPointerCapture(e.pointerId); } catch { /* */ }
    if (P.size === 1) { moved = false; pinch = null; svg._start = at(e); }
    if (P.size === 2) { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; moved = true; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!P.has(e.pointerId)) return;
    const prev = P.get(e.pointerId), now = at(e);
    P.set(e.pointerId, now);
    if (P.size >= 2 && pinch) {
      const [a, b] = [...P.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      zoomAt(c[0], c[1], d / pinch.d);
      if (zoomed()) { T.x += c[0] - pinch.c[0]; T.y += c[1] - pinch.c[1]; clamp(); }
      pinch = { d, c };
      schedule();
      return;
    }
    if (!moved && Math.hypot(now[0] - svg._start[0], now[1] - svg._start[1]) < 8) return;
    if (!moved) { moved = true; }
    if (zoomed()) { T.x += now[0] - prev[0]; T.y += now[1] - prev[1]; clamp(); schedule(); }
  });
  const end = (e) => {
    if (!P.has(e.pointerId)) return;
    const p = at(e);
    P.delete(e.pointerId);
    if (P.size < 2) pinch = null;
    if (e.type === 'pointercancel') { moved = true; return; }
    if (P.size) return;
    if (moved) { lastTap = null; save(); return; }
    const t = performance.now();
    const twice = !!lastTap && t - lastTap.t < 400 && Math.hypot(p[0] - lastTap.p[0], p[1] - lastTap.p[1]) < 32;
    lastTap = twice ? null : { t, p };
    tap(p[0], p[1], twice);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  // Safari: dois dedos no mapa não podem dar zoom na página nem rolar; com zoom no mapa, um dedo arrasta só o mapa.
  svg.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || zoomed()) e.preventDefault(); }, { passive: false });
  svg.addEventListener('gesturestart', (e) => e.preventDefault());
  svg.addEventListener('dblclick', (e) => e.preventDefault());
  svg.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); const [x, y] = at(e); zoomAt(x, y, Math.exp(-e.deltaY / 120)); schedule(); save(); }, { passive: false });

  clamp();
  paint();
  return api;
}
