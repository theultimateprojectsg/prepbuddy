// 28 Dec 2026 (Philip: "just do it for all"): more drawings the app makes from what the AI describes, so most textbook
// diagrams in Hong Kong and Singapore maths and science can be drawn by the app (neat, always matching the question, and
// redrawn with new numbers). Each kind: ok(d) says whether d can be drawn; svg(d) draws it.

const INK = '#1B2540', GRID = '#E3E8F2', BLUE = '#2F6FD6', SOFT = '#EEF3FC';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const f1 = (v) => (+v).toFixed(1);
const arr = (a) => (Array.isArray(a) ? a : []);
let uid = 0; const nid = (p) => `${p}${++uid}${Math.random().toString(36).slice(2, 6)}`;
const wrap = (W, H, body, label, maxw = 360, x0 = 0, y0 = 0) => `<svg class="qdiag" viewBox="${f1(x0)} ${f1(y0)} ${f1(W)} ${f1(H)}" width="100%" style="max-width:${maxw}px;display:block;margin:0 auto" role="img" aria-label="${esc(label)}">${body}</svg>`;
const T = (x, y, t, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" font-size="${o.size || 12}"${o.bold ? ' font-weight="700"' : ''}${o.italic ? ' font-style="italic"' : ''} fill="${o.fill || INK}" text-anchor="${o.anchor || 'middle'}">${esc(t)}</text>`;
const marker = (id, col = INK) => `<defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${col}"/></marker></defs>`;
const line = (x1, y1, x2, y2, o = {}) => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${o.col || INK}" stroke-width="${o.w || 1.6}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}${o.arrow ? ` marker-end="url(#${o.arrow})"` : ''}${o.arrow2 ? ` marker-start="url(#${o.arrow2})"` : ''}/>`;
// split text into at most 2 lines of about n characters
const lines2 = (t, n = 12) => { const w = String(t || '').split(/\s+/).filter(Boolean); if (String(t).length <= n || w.length < 2) return [String(t || '')]; let a = '', k = 0;
  while (k < w.length && (a + ' ' + w[k]).trim().length <= Math.max(n, w[0].length)) a = (a + ' ' + w[k++]).trim(); return [a, w.slice(k).join(' ')].filter(Boolean); };
const niceStep = (r, n = 8) => { const raw = r / n, mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag; };
const fmt = (v) => String(+(+v).toFixed(4));
// Catmull-Rom → smooth path through points
const smooth = (P) => { if (P.length < 3) return P.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join(' ');
  let s = `M${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 0; i < P.length - 1; i++) { const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
    s += ` C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`; }
  return s; };
// pointer labels for a picture with known part positions (letters or names), spaced so they never overlap
export function pointLabels(out, P, parts, W, H, mid = W / 2) {
  const L = arr(parts).map((x) => [x && x.part, x && x.label]).filter(([k, v]) => P[k] && v).slice(0, 8)
    .map(([k, v]) => ({ v: String(v).slice(0, 22), x: P[k][0], y: P[k][1], left: (P[k][2] || (P[k][0] < mid ? 'L' : 'R')) === 'L' })).sort((a, b) => a.y - b.y);
  for (const side of [true, false]) { let last = -99; L.filter((l) => l.left === side).forEach((l) => { l.ty = Math.max(l.y, last + 24); last = l.ty; }); }
  const long = L.some((l) => l.v.length > 2), cw = long ? 7.2 : 11;
  const padL = Math.max(0, ...L.filter((l) => l.left).map((l) => l.v.length * cw - 8)), padR = Math.max(0, ...L.filter((l) => !l.left).map((l) => l.v.length * cw - 8));
  const maxY = Math.max(H, ...L.map((l) => l.ty + 12));
  L.forEach((l) => { out.push(`<line x1="${f1(l.x)}" y1="${f1(l.y)}" x2="${l.left ? 22 : W - 22}" y2="${f1(l.ty)}" stroke="${INK}" stroke-width="1.2"/><circle cx="${f1(l.x)}" cy="${f1(l.y)}" r="2" fill="${INK}"/>`
    + T(l.left ? 16 : W - 16, l.ty + 5, l.v, { size: long ? 13 : 16, bold: true, anchor: l.left ? 'end' : 'start' })); });
  return { x0: -padL - 4, w: W + padL + padR + 8, h: maxY, long };
}

/* ---------- coord: a graph on axes (functions, motion graphs, rates, any measured curve) ---------- */
// { xmin, xmax, ymin, ymax, xstep?, ystep?, x_label?, y_label?, lines: [{ points: [[x, y]…], smooth?, dashed?, label? }],
//   points: [{ at: [x, y], label? }], grid? (default true) }
function coordOK(d) { return [d.xmin, d.xmax, d.ymin, d.ymax].every(num) && d.xmax > d.xmin && d.ymax > d.ymin && (arr(d.lines).length || arr(d.points).length); }
function coordSVG(d) {
  // 31 Dec 2026: two or more named lines get a key under the graph (their end labels landed on top of each other)
  const named = arr(d.lines).slice(0, 4).filter((ln) => ln && ln.label).length >= 2, KEYH = named ? 18 * arr(d.lines).slice(0, 4).filter((ln) => ln && ln.label).length + 10 : 0;
  const W = 330, H0 = 270, H = H0 + KEYH, L = 46, R = 16, T0 = 14, B = 44 + KEYH, out = [];
  const X = (v) => L + (v - d.xmin) / (d.xmax - d.xmin) * (W - L - R), Y = (v) => H - B - (v - d.ymin) / (d.ymax - d.ymin) * (H - B - T0);
  const st = (lo, hi, s) => (num(s) && s > 0 && (hi - lo) / s <= 25 ? s : niceStep(hi - lo));
  const sx = st(d.xmin, d.xmax, d.xstep), sy = st(d.ymin, d.ymax, d.ystep);
  const ticks = (lo, hi, s) => { const a = []; for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + 1e-9; v += s) a.push(+v.toFixed(8)); return a; };
  const ax = d.ymin <= 0 && d.ymax >= 0 ? Y(0) : Y(d.ymin), ay = d.xmin <= 0 && d.xmax >= 0 ? X(0) : X(d.xmin);
  if (d.grid !== false) { ticks(d.xmin, d.xmax, sx).forEach((v) => out.push(line(X(v), T0, X(v), H - B, { col: GRID, w: 1 }))); ticks(d.ymin, d.ymax, sy).forEach((v) => out.push(line(L, Y(v), W - R, Y(v), { col: GRID, w: 1 }))); }
  const id = nid('ca'); out.push(marker(id));
  out.push(line(L - 4, ax, W - R + 6, ax, { w: 1.5, arrow: id }), line(ay, H - B + 4, ay, T0 - 6, { w: 1.5, arrow: id }));
  ticks(d.xmin, d.xmax, sx).forEach((v) => { if (Math.abs(X(v) - ay) > 2 || d.xmin === v) out.push(line(X(v), ax - 3, X(v), ax + 3, { w: 1.2 }), T(X(v), ax + 15, fmt(v), { size: 10.5 })); });
  ticks(d.ymin, d.ymax, sy).forEach((v) => { if (Math.abs(Y(v) - ax) > 2) out.push(line(ay - 3, Y(v), ay + 3, Y(v), { w: 1.2 }), T(ay - 6, Y(v) + 3.5, fmt(v), { size: 10.5, anchor: 'end' })); });
  const COL = [BLUE, '#D2552B', '#1E8A5A', '#8A4FC8'];
  arr(d.lines).slice(0, 4).forEach((ln, i) => { const P = arr(ln.points).filter((p) => Array.isArray(p) && num(p[0]) && num(p[1])).map((p) => [X(p[0]), Y(p[1])]); if (P.length < 2) return;
    out.push(`<path d="${ln.smooth ? smooth(P) : P.map((p, k) => `${k ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join(' ')}" fill="none" stroke="${COL[i]}" stroke-width="2.3" stroke-linejoin="round"${ln.dashed ? ' stroke-dasharray="6 4"' : ''}/>`);
    if (ln.label && named) { const ky = H0 + 8 + 18 * arr(d.lines).slice(0, i).filter((x) => x && x.label).length; out.push(`<line x1="${L}" y1="${ky}" x2="${L + 26}" y2="${ky}" stroke="${COL[i]}" stroke-width="2.6"${ln.dashed ? ' stroke-dasharray="6 4"' : ''}/>`, T(L + 32, ky + 4, ln.label, { size: 12, bold: true, fill: COL[i], anchor: 'start' })); }
    else if (ln.label) { const p = P[P.length - 1]; out.push(T(Math.min(p[0] + 4, W - 4), p[1] - 7, ln.label, { size: 12, bold: true, fill: COL[i], anchor: p[0] > W - 60 ? 'end' : 'start' })); } });
  arr(d.points).slice(0, 10).forEach((p) => { if (!Array.isArray(p.at) || !num(p.at[0]) || !num(p.at[1])) return; const x = X(p.at[0]), y = Y(p.at[1]);
    out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="3.6" fill="${INK}"/>`); if (p.label) out.push(T(x + 6, y - 7, p.label, { size: 12.5, bold: true, anchor: 'start' })); });
  if (d.x_label) out.push(T((L + W - R) / 2, H0 - 10, d.x_label, { size: 11.5, bold: true }));
  if (d.y_label) out.push(`<text transform="translate(12 ${f1((T0 + H - B) / 2)}) rotate(-90)" text-anchor="middle" font-size="11.5" font-weight="700" fill="${INK}">${esc(d.y_label)}</text>`);
  return wrap(W, H, out.join(''), d.title || 'Graph', 380);
}

/* ---------- flow: food chains and webs, life cycles, processes ---------- */
// { layout: 'chain' | 'web' | 'cycle', nodes: [{ id, label }], arrows: [[fromId, toId]] }
// chain and web: arrows point the way energy (or the process) goes; a web puts producers at the bottom
function flowOK(d) { const N = arr(d.nodes); return ['chain', 'web', 'cycle'].includes(d.layout) && N.length >= 2 && N.length <= 9 && N.every((n) => n && n.id != null && n.label); }
function flowSVG(d) {
  const N = arr(d.nodes), ids = new Map(N.map((n, i) => [String(n.id), i])), A = arr(d.arrows).filter((a) => Array.isArray(a) && ids.has(String(a[0])) && ids.has(String(a[1])) && String(a[0]) !== String(a[1])).map((a) => [ids.get(String(a[0])), ids.get(String(a[1]))]);
  // 31 Dec 2026 (the visual check): a chain of long steps ("Stage X: pectinase added to…") goes top to bottom in wide boxes, so the words fit
  const tall = d.layout === 'chain' && N.some((n) => String(n.label).length > 22);
  const bw = tall ? 290 : d.layout === 'cycle' ? 92 : 86, bh = tall ? 40 : 38, pos = [];
  let W = 330, H;
  if (d.layout === 'cycle') { const n = N.length, r = n <= 3 ? 82 : n <= 5 ? 100 : 112; H = 2 * r + bh + 24; W = 2 * r + bw + 20; N.forEach((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; pos.push([W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)]); }); }
  else if (tall) { N.forEach((_, i) => pos.push([W / 2, 26 + i * 64])); H = 26 + (N.length - 1) * 64 + 30; }
  else if (d.layout === 'chain') { const per = N.length <= 3 ? N.length : N.length === 4 ? 2 : 3, rows = Math.ceil(N.length / per), gap = (W - per * bw) / (per + 1);
    N.forEach((_, i) => { const r = Math.floor(i / per), c = i % per, cc = r % 2 ? per - 1 - c : c; pos.push([gap + bw / 2 + cc * (bw + gap), 30 + r * 74]); }); H = 30 + (rows - 1) * 74 + 34; }
  else { const lvl = N.map(() => 0); for (let k = 0; k < N.length; k++) A.forEach(([a, b]) => { if (lvl[b] < lvl[a] + 1) lvl[b] = lvl[a] + 1; });
    const top = Math.max(...lvl); H = 34 + top * 74 + 30;
    for (let L = 0; L <= top; L++) { let row = N.map((_, i) => i).filter((i) => lvl[i] === L);
      // under the ones they come from, so arrows cross as little as possible
      if (L) row = row.map((i) => { const fr = A.filter(([, b]) => b === i).map(([a]) => pos[a][0]); return [i, fr.length ? fr.reduce((x, y) => x + y, 0) / fr.length : W / 2]; }).sort((a, b) => a[1] - b[1]).map(([i]) => i);
      const gap = (W - row.length * bw) / (row.length + 1); row.forEach((i, k) => { pos[i] = [gap + bw / 2 + k * (bw + gap), H - 26 - L * 74]; }); } }
  const id = nid('fl'), out = [marker(id)];
  const edge = (c, dx, dy) => { const s = Math.min((bw / 2 + 3) / Math.abs(dx || 1e-9), (bh / 2 + 3) / Math.abs(dy || 1e-9)); return [c[0] + dx * s, c[1] + dy * s]; };
  // an arrow that would pass through another box bends round it
  const hits = (p, c, q, a, b) => { for (let t = 0.12; t < 0.9; t += 0.04) { const x = (1 - t) ** 2 * p[0] + 2 * (1 - t) * t * c[0] + t * t * q[0], y = (1 - t) ** 2 * p[1] + 2 * (1 - t) * t * c[1] + t * t * q[1];
    if (pos.some((o, i) => i !== a && i !== b && Math.abs(x - o[0]) < bw / 2 + 4 && Math.abs(y - o[1]) < bh / 2 + 4)) return true; } return false; };
  A.forEach(([a, b]) => { const p = pos[a], q = pos[b], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const off = [0, 50, -50, 90, -90].find((o) => !hits(p, [m[0] + nx * o * 2, m[1] + ny * o * 2], q, a, b)) ?? 0, c = [m[0] + nx * off * 2, m[1] + ny * off * 2];
    const u1 = [c[0] - p[0], c[1] - p[1]], l1 = Math.hypot(...u1) || 1, u2 = [q[0] - c[0], q[1] - c[1]], l2 = Math.hypot(...u2) || 1;
    const s = edge(p, u1[0] / l1, u1[1] / l1), e = edge(q, -u2[0] / l2, -u2[1] / l2);
    out.push(off ? `<path d="M${f1(s[0])} ${f1(s[1])} Q${f1(c[0])} ${f1(c[1])} ${f1(e[0])} ${f1(e[1])}" fill="none" stroke="${INK}" stroke-width="1.8" marker-end="url(#${id})"/>` : line(s[0], s[1], e[0], e[1], { w: 1.8, arrow: id })); });
  N.forEach((n, i) => { const [x, y] = pos[i], L = tall ? lines2(String(n.label).slice(0, 72), 36) : lines2(n.label, 11);
    out.push(`<rect x="${f1(x - bw / 2)}" y="${f1(y - bh / 2)}" width="${bw}" height="${bh}" rx="9" fill="${SOFT}" stroke="#6F86C2" stroke-width="1.3"/>`);
    L.forEach((t, k) => out.push(T(x, y + 4.5 + (k - (L.length - 1) / 2) * 14, t, { size: tall ? (t.length > 40 ? 11 : 12) : t.length > 11 ? 10.5 : t.length > 9 ? 11.5 : 12.5, bold: true }))); });
  return wrap(W, H, out.join(''), d.layout === 'cycle' ? 'A cycle' : d.layout === 'web' ? 'A food web' : 'A chain', d.layout === 'cycle' ? 340 : 380);
}

/* ---------- venn: 2 or 3 sets ---------- */
// { sets: ['Tennis', 'Swimming'(, 'Chess')], regions: { A: '12', B: '8', AB: 'x', out: '5', … }, shade: ['AB'] }
// region keys use A, B, C for the sets in order: A, B, C, AB, AC, BC, ABC, out (= outside all)
function vennOK(d) { const S = arr(d.sets); return S.length >= 2 && S.length <= 3 && S.every((s) => s != null && String(s).length); }
function vennSVG(d) {
  const S = arr(d.sets).map(String), three = S.length === 3, W = 320, H = three ? 250 : 200, k = nid('vn');
  const C = three ? [[132, 100, 62], [188, 100, 62], [160, 150, 62]] : [[122, 105, 72], [198, 105, 72]];
  const keys = three ? ['A', 'B', 'C'] : ['A', 'B'];
  const POS = three ? { A: [108, 88], B: [212, 88], C: [160, 188], AB: [160, 78], AC: [128, 140], BC: [192, 140], ABC: [160, 118] } : { A: [86, 110], AB: [160, 110], B: [234, 110] };
  const out = [`<defs>${C.map((c, i) => `<clipPath id="${k}c${i}"><circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}"/></clipPath>`).join('')}</defs>`];
  out.push(`<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="6" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`, T(16, 24, 'ξ', { size: 14, bold: true, anchor: 'start' }));
  // shading: a region = inside its sets, outside the others
  for (const r of arr(d.shade).map(String).slice(0, 7)) {
    const ins = r === 'out' ? [] : keys.map((x, i) => (r.includes(x) ? i : -1)).filter((i) => i >= 0), outs = keys.map((x, i) => (r === 'out' || !r.includes(x) ? i : -1)).filter((i) => i >= 0);
    if (r !== 'out' && !ins.length) continue;
    const m = `${k}m${r}`; out.push(`<mask id="${m}"><rect width="${W}" height="${H}" fill="#fff"/>${outs.map((i) => `<circle cx="${C[i][0]}" cy="${C[i][1]}" r="${C[i][2]}" fill="#000"/>`).join('')}</mask>`);
    let g = `<rect x="7" y="7" width="${W - 14}" height="${H - 14}" fill="#BFD3F5" mask="url(#${m})"/>`; for (const i of ins) g = `<g clip-path="url(#${k}c${i})">${g}</g>`; out.push(g);
  }
  C.forEach((c, i) => out.push(`<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}" fill="none" stroke="${['#2F6FD6', '#D2552B', '#1E8A5A'][i]}" stroke-width="2"/>`));
  const lab = three ? [[84, 36, 'end'], [236, 36, 'start'], [160, 234, 'middle']] : [[70, 30, 'middle'], [250, 30, 'middle']];
  S.forEach((s, i) => out.push(T(lab[i][0], lab[i][1], s.slice(0, 22), { size: 13, bold: true, anchor: lab[i][2], fill: ['#2F6FD6', '#D2552B', '#1E8A5A'][i] })));
  const R = d.regions && typeof d.regions === 'object' ? d.regions : {};
  for (const [key, p] of Object.entries(POS)) if (R[key] != null && String(R[key]).length) String(R[key]).slice(0, 24).split(/,\s*|\n/).slice(0, 3).forEach((t, j, all) => out.push(T(p[0], p[1] + 5 + (j - (all.length - 1) / 2) * 14, t, { size: 13, bold: true })));
  if (R.out != null && String(R.out).length) out.push(T(W - 16, H - 16, String(R.out).slice(0, 20), { size: 13, bold: true, anchor: 'end' }));
  return wrap(W, H, out.join(''), 'Venn diagram', 360);
}

/* ---------- tree: probability tree, 1 or 2 stages ---------- */
// { branches: [{ label, p, branches?: [{ label, p, outcome? }] }] }  (p as text: "0.3", "3/10", "x")
function treeOK(d) { const B = arr(d.branches); return B.length >= 2 && B.length <= 4 && B.every((b) => b && b.label != null && (!b.branches || (arr(b.branches).length >= 2 && arr(b.branches).length <= 4))); }
function treeSVG(d) {
  const B = arr(d.branches), two = B.some((b) => arr(b.branches).length);
  const leaves = B.reduce((a, b) => a + Math.max(1, arr(b.branches).length), 0), H = Math.max(140, leaves * 34 + 20), W = two ? 330 : 240, out = [];
  let y = 22; const x0 = 14, x1 = two ? 112 : 150, x2 = 262;
  const ys = B.map((b) => { const n = Math.max(1, arr(b.branches).length), ky = []; for (let i = 0; i < n; i++) { ky.push(y); y += 34; } return ky; });
  const by = ys.map((k) => (k[0] + k[k.length - 1]) / 2), ry = (by[0] + by[by.length - 1]) / 2;
  const pl = (xa, ya, xb, yb, p) => { if (p == null || p === '') return ''; const mx = (xa + xb) / 2, my = (ya + yb) / 2; return T(mx, my + (yb < ya ? -6 : yb > ya ? 14 : -6), String(p).slice(0, 8), { size: 12, fill: BLUE, bold: true }); };
  out.push(`<circle cx="${x0}" cy="${f1(ry)}" r="3" fill="${INK}"/>`);
  B.forEach((b, i) => { out.push(line(x0, ry, x1, by[i], { w: 1.5 }), pl(x0, ry, x1, by[i], b.p), T(x1 + 4, by[i] + 4.5, String(b.label).slice(0, 10), { size: 13, bold: true, anchor: 'start' }));
    arr(b.branches).forEach((c, j) => { const xs = x1 + 46; out.push(line(xs, by[i], x2 - 50, ys[i][j], { w: 1.5 }), pl(xs, by[i], x2 - 50, ys[i][j], c.p), T(x2 - 46, ys[i][j] + 4.5, String(c.label).slice(0, 10), { size: 13, bold: true, anchor: 'start' }));
      if (c.outcome) out.push(T(W - 6, ys[i][j] + 4.5, String(c.outcome).slice(0, 14), { size: 11.5, anchor: 'end', fill: '#5A6380' })); }); });
  return wrap(W, H, out.join(''), 'Probability tree', two ? 380 : 280);
}

/* ---------- circuit: series loop with optional parallel branches and voltmeters ---------- */
// { series: [{ type, label? }], parallel?: [[{ type, label? }…], …], voltmeters?: [{ across: label }] }
// series parts sit on the top wire; parallel branches are rows between the two side wires (none = one plain wire)
const PARTS = ['cell', 'battery', 'bulb', 'switch', 'switch_open', 'resistor', 'variable_resistor', 'ammeter', 'voltmeter', 'motor', 'buzzer', 'diode', 'led', 'fuse', 'ldr', 'thermistor', 'heater'];
const okPart = (c) => c && PARTS.includes(c.type);
function circuitOK(d) { const S = arr(d.series); return S.length >= 1 && S.length <= 5 && S.every(okPart) && arr(d.parallel).length <= 4 && arr(d.parallel).every((b) => Array.isArray(b) && b.length <= 3 && b.every(okPart)); }
function partSVG(c, x, y) {
  const o = [], h = 17; // half width
  const wire = (a, b) => line(x + a, y, x + b, y, { w: 1.8 });
  const circ = (t) => `<circle cx="${x}" cy="${y}" r="12" fill="#fff" stroke="${INK}" stroke-width="1.8"/>` + (t ? T(x, y + 4.5, t, { size: 12.5, bold: true }) : '');
  switch (c.type) {
    case 'cell': o.push(wire(-h, -4), wire(4, h), line(x - 4, y - 13, x - 4, y + 13, { w: 1.8 }), line(x + 4, y - 7, x + 4, y + 7, { w: 4 })); break;
    case 'battery': o.push(wire(-h, -10), wire(10, h), line(x - 10, y - 13, x - 10, y + 13, { w: 1.8 }), line(x - 3, y - 7, x - 3, y + 7, { w: 4 }), line(x - 3, y, x + 3, y, { w: 1.2, dash: '2 2' }), line(x + 3, y - 13, x + 3, y + 13, { w: 1.8 }), line(x + 10, y - 7, x + 10, y + 7, { w: 4 })); break;
    case 'bulb': o.push(wire(-h, -12), wire(12, h), circ(''), line(x - 8.5, y - 8.5, x + 8.5, y + 8.5, { w: 1.6 }), line(x - 8.5, y + 8.5, x + 8.5, y - 8.5, { w: 1.6 })); break;
    case 'switch': o.push(wire(-h, -10), wire(10, h), `<circle cx="${x - 10}" cy="${y}" r="2.4" fill="${INK}"/><circle cx="${x + 10}" cy="${y}" r="2.4" fill="${INK}"/>`, line(x - 10, y, x + 10, y, { w: 1.8 })); break;
    case 'switch_open': o.push(wire(-h, -10), wire(10, h), `<circle cx="${x - 10}" cy="${y}" r="2.4" fill="${INK}"/><circle cx="${x + 10}" cy="${y}" r="2.4" fill="${INK}"/>`, line(x - 10, y, x + 8, y - 11, { w: 1.8 })); break;
    case 'resistor': case 'heater': case 'variable_resistor': case 'ldr': case 'thermistor': case 'fuse':
      o.push(wire(-h, -13), wire(13, h), `<rect x="${x - 13}" y="${y - 6}" width="26" height="12" fill="#fff" stroke="${INK}" stroke-width="1.8"/>`);
      if (c.type === 'fuse') o.push(line(x - 13, y, x + 13, y, { w: 1.2 }));
      if (c.type === 'variable_resistor') { const id = nid('vr'); o.push(marker(id), line(x - 12, y + 11, x + 13, y - 12, { w: 1.4, arrow: id })); }
      if (c.type === 'thermistor') o.push(`<path d="M${x - 15} ${y + 11} L${x - 9} ${y + 11} L${x + 13} ${y - 11}" fill="none" stroke="${INK}" stroke-width="1.3"/>`);
      if (c.type === 'ldr') { const id = nid('ld'); o.push(marker(id), `<circle cx="${x}" cy="${y}" r="16" fill="none" stroke="${INK}" stroke-width="1.3"/>`, line(x - 16, y - 22, x - 8, y - 14, { w: 1.2, arrow: id }), line(x - 8, y - 24, x, y - 16, { w: 1.2, arrow: id })); }
      break;
    case 'ammeter': o.push(wire(-h, -12), wire(12, h), circ('A')); break;
    case 'voltmeter': o.push(wire(-h, -12), wire(12, h), circ('V')); break;
    case 'motor': o.push(wire(-h, -12), wire(12, h), circ('M')); break;
    case 'buzzer': o.push(wire(-h, -10), wire(10, h), `<path d="M${x - 10} ${y} V${y - 6} A10 10 0 0 1 ${x + 10} ${y - 6} V${y} Z" fill="#fff" stroke="${INK}" stroke-width="1.8"/>`, line(x - 10, y, x + 10, y, { w: 1.8 })); break;
    case 'diode': case 'led': o.push(wire(-h, -8), wire(8, h), `<path d="M${x - 8} ${y - 8} L${x + 6} ${y} L${x - 8} ${y + 8} Z" fill="#fff" stroke="${INK}" stroke-width="1.6"/>`, line(x + 7, y - 9, x + 7, y + 9, { w: 1.8 }));
      if (c.type === 'led') { const id = nid('le'); o.push(marker(id), line(x, y - 11, x + 8, y - 19, { w: 1.2, arrow: id }), line(x + 6, y - 9, x + 14, y - 17, { w: 1.2, arrow: id })); } break;
  }
  if (c.label) o.push(T(x, y + 30, String(c.label).slice(0, 10), { size: 12, bold: true }));
  return o.join('');
}
function circuitSVG(d) {
  const S = arr(d.series), Pb = arr(d.parallel).length ? arr(d.parallel) : [[]], VM = arr(d.voltmeters).filter((v) => v && v.across != null);
  const W = 330, Lx = 34, Rx = W - 34, rowH = 70, out = [];
  const rows = [S, ...Pb];
  const where = new Map(); rows.forEach((r, ri) => r.forEach((c, ci) => { if (c.label) where.set(String(c.label), [ri, ci]); }));
  const vmTop = VM.some((v) => (where.get(String(v.across)) || [])[0] === 0) ? 40 : 0, top = 30 + vmTop;
  const Y = (ri) => (ri === 0 ? top : top + rowH * ri + (VM.some((v) => (where.get(String(v.across)) || [])[0] === ri) ? (ri - 0.5) * 0 : 0));
  const xs = (n, i) => Lx + (i + 1) * (Rx - Lx) / (n + 1);
  const lastY = Y(rows.length - 1);
  out.push(line(Lx, top, Lx, lastY, { w: 1.8 }), line(Rx, top, Rx, lastY, { w: 1.8 }));
  rows.forEach((r, ri) => { const y = Y(ri); let x = Lx;
    r.forEach((c, ci) => { const cx = xs(r.length, ci); out.push(line(x, y, cx - 17, y, { w: 1.8 }), partSVG(c, cx, y)); x = cx + 17; });
    out.push(line(x, y, Rx, y, { w: 1.8 })); });
  if (rows.length > 2) for (let ri = 1; ri < rows.length; ri++) if (ri < rows.length - 1 || ri > 1) { out.push(`<circle cx="${Lx}" cy="${f1(Y(ri))}" r="3.2" fill="${INK}"/><circle cx="${Rx}" cy="${f1(Y(ri))}" r="3.2" fill="${INK}"/>`); }
  // a voltmeter is drawn above the part it measures, joined to both of its ends
  VM.slice(0, 2).forEach((v) => { const w = where.get(String(v.across)); if (!w) return; const r = rows[w[0]], cx = xs(r.length, w[1]), y = Y(w[0]), vy = y - 34;
    out.push(`<path d="M${f1(cx - 24)} ${f1(y)} V${f1(vy)} H${f1(cx - 12)} M${f1(cx + 12)} ${f1(vy)} H${f1(cx + 24)} V${f1(y)}" fill="none" stroke="${INK}" stroke-width="1.6"/>`,
      `<circle cx="${f1(cx - 24)}" cy="${f1(y)}" r="2.6" fill="${INK}"/><circle cx="${f1(cx + 24)}" cy="${f1(y)}" r="2.6" fill="${INK}"/>`,
      `<circle cx="${f1(cx)}" cy="${f1(vy)}" r="12" fill="#fff" stroke="${INK}" stroke-width="1.8"/>`, T(cx, vy + 4.5, 'V', { size: 12.5, bold: true })); });
  return wrap(W, lastY + 40, out.join(''), 'Circuit diagram', 380);
}

/* ---------- forces: free-body diagram ---------- */
// { object: 'box' | 'ball', on: 'ground' | 'slope' | 'hanging' | 'none', angle?: slope angle in degrees,
//   forces: [{ dir: 'up' | 'down' | 'left' | 'right' | 'up_slope' | 'down_slope' | 'normal' | degrees (0 = right, 90 = up), size?: number, label }] }
function forcesOK(d) { return arr(d.forces).length >= 1 && arr(d.forces).length <= 6 && arr(d.forces).every((f) => f && (num(f.dir) || ['up', 'down', 'left', 'right', 'up_slope', 'down_slope', 'normal'].includes(f.dir))); }
function forcesSVG(d) {
  const W = 330, H = 250, out = [], id = nid('fo');
  const th = d.on === 'slope' ? Math.max(8, Math.min(50, num(d.angle) ? d.angle : 25)) : 0, r = th * Math.PI / 180;
  out.push(marker(id, '#C2362B'));
  let ox = 165, oy = 120;
  if (d.on === 'slope') { const ax = 30, ay = 225, base = Math.min(270, 150 / Math.tan(r)), cx = ax + base, cy = ay - base * Math.tan(r);
    out.push(`<path d="M${ax} ${ay} L${f1(cx)} ${ay} L${f1(cx)} ${f1(cy)} Z" fill="#EEF1F6" stroke="${INK}" stroke-width="1.5"/>`);
    if (num(d.angle)) out.push(`<path d="M${ax + 40} ${ay} A40 40 0 0 0 ${f1(ax + 40 * Math.cos(r))} ${f1(ay - 40 * Math.sin(r))}" fill="none" stroke="${INK}" stroke-width="1.2"/>`, T(ax + 46, ay - 6, `${fmt(d.angle)}°`, { size: 12, anchor: 'start' }));
    const mx = ax + base * 0.55, my = ay - base * 0.55 * Math.tan(r); ox = mx - Math.sin(r) * 23; oy = my - Math.cos(r) * 23;
    out.push(`<rect x="${f1(ox - 30)}" y="${f1(oy - 22)}" width="60" height="45" rx="3" fill="#F7E3B5" stroke="${INK}" stroke-width="1.8" transform="rotate(${f1(-th)} ${f1(ox)} ${f1(oy)})"/>`);
  } else {
    if (d.on === 'ground' || !d.on) out.push(line(30, oy + 24, W - 30, oy + 24, { w: 2 }), ...Array.from({ length: 14 }, (_, i) => line(40 + i * 19, oy + 24, 32 + i * 19, oy + 32, { w: 1 })));
    if (d.on === 'hanging') out.push(line(ox, 14, ox, oy - 24, { w: 1.8 }), line(ox - 40, 14, ox + 40, 14, { w: 2.5 }));
    out.push(d.object === 'ball' ? `<circle cx="${ox}" cy="${oy}" r="24" fill="#F7E3B5" stroke="${INK}" stroke-width="1.8"/>` : `<rect x="${ox - 30}" y="${oy - 22}" width="60" height="46" rx="3" fill="#F7E3B5" stroke="${INK}" stroke-width="1.8"/>`);
  }
  const dirDeg = (f) => (num(f.dir) ? f.dir : { up: 90, down: -90, left: 180, right: 0, up_slope: th, down_slope: 180 + th, normal: 90 + th }[f.dir]);
  const sizes = arr(d.forces).map((f) => (num(f.size) && f.size > 0 ? f.size : 0)), mx = Math.max(...sizes, 0);
  arr(d.forces).slice(0, 6).forEach((f, i) => { const a = dirDeg(f) * Math.PI / 180, L = mx && sizes[i] ? 40 + 52 * sizes[i] / mx : 72, c = Math.cos(a), sn = Math.sin(a);
    const ex = ox + c * L, ey = oy - sn * L; out.push(line(ox + c * 5, oy - sn * 5, ex, ey, { w: 2.6, col: '#C2362B', arrow: id }));
    if (f.label) { const side = Math.abs(c) < 0.35; out.push(T(side ? ex + 9 : ex + c * 12, side ? ey + (sn > 0 ? 8 : 2) : ey - sn * 12 + 4, String(f.label).slice(0, 14), { size: 12.5, bold: true, fill: '#C2362B', anchor: side || c > 0 ? 'start' : 'end' })); } });
  out.push(`<circle cx="${f1(ox)}" cy="${f1(oy)}" r="2.6" fill="${INK}"/>`);
  return wrap(W, H, out.join(''), 'Forces diagram', 360);
}

/* ---------- ray: lenses, plane mirror, glass block ---------- */
// { setup: 'convex' | 'concave' | 'mirror' | 'block', f, u, h, show_rays? (default true), show_image? (default true),
//   object_label?, image_label?, angle? (block: angle of incidence, degrees), n? (block, default 1.5) }
function rayOK(d) { if (d.setup === 'block') return num(d.angle) && d.angle > 0 && d.angle < 85;
  return ['convex', 'concave', 'mirror'].includes(d.setup) && num(d.u) && d.u > 0 && (d.setup === 'mirror' || (num(d.f) && d.f > 0)) && (!d.h || num(d.h)); }
function raySVG(d) {
  const out = [], W = 340, H = 220, id = nid('ry'), idb = nid('rb'); out.push(marker(id, '#D2552B'), marker(idb, INK));
  if (d.setup === 'block') { const n = num(d.n) && d.n > 1 ? d.n : 1.5, i = d.angle * Math.PI / 180, r = Math.asin(Math.sin(i) / n);
    const bx = 70, by = 70, bw = 200, bh = 90, px = 140; // ray hits the top at (px, by)
    out.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#DCEBF7" stroke="${INK}" stroke-width="1.6"/>`, T(bx + bw - 8, by + bh - 8, d.medium || 'glass', { size: 11, anchor: 'end', fill: '#5A6380' }));
    const L = 65, sx = px - Math.sin(i) * L, sy = by - Math.cos(i) * L, ex = px + Math.tan(r) * bh, ey = by + bh;
    out.push(line(px, by - 50, px, by + 30, { dash: '4 3', w: 1.2 }), line(ex, ey - 30, ex, ey + 50, { dash: '4 3', w: 1.2 }));
    out.push(line(sx, sy, px, by, { col: '#D2552B', w: 2.2, arrow: id }), line(px, by, ex, ey, { col: '#D2552B', w: 2.2 }), line(ex, ey, ex + Math.sin(i) * 60, ey + Math.cos(i) * 60, { col: '#D2552B', w: 2.2, arrow: id }));
    out.push(T(px - 16, by - 22, d.i_label || 'i', { size: 13, bold: true, italic: true }), T(px + 12, by + 30, d.r_label || 'r', { size: 13, bold: true, italic: true }));
    return wrap(W, 240, out.join(''), 'Ray through a glass block', 360);
  }
  const ay = 120, u = d.u, h = num(d.h) && d.h ? d.h : 1, f = d.f || 1;
  if (d.setup === 'mirror') { const S = 110 / Math.max(u, 1), Y = (v) => ay - v * 70 / h, mx = 200;
    out.push(line(mx, 30, mx, 210, { w: 3 }), ...Array.from({ length: 12 }, (_, k) => line(mx, 36 + k * 15, mx + 8, 30 + k * 15, { w: 1 })));
    const ox = mx - u * S; out.push(line(ox, ay + 40, ox, Y(h), { w: 2.4, arrow: idb }), T(ox, ay + 56, d.object_label || 'object', { size: 11.5 }));
    if (d.show_image !== false) out.push(line(mx + u * S, ay + 40, mx + u * S, Y(h), { w: 2, dash: '5 4', arrow: idb }), T(mx + u * S, ay + 56, d.image_label || 'image', { size: 11.5 }));
    if (d.show_rays !== false) { const eye = [ox + 20, ay + 70], im = [mx + u * S, Y(h)], t = (mx - eye[0]) / (im[0] - eye[0]), hy = eye[1] + (im[1] - eye[1]) * t;
      out.push(line(ox, Y(h), mx, hy, { col: '#D2552B', w: 1.8, arrow: id }), line(mx, hy, eye[0] + 12, eye[1] - 2, { col: '#D2552B', w: 1.8, arrow: id }), line(mx, hy, im[0], im[1], { col: '#D2552B', w: 1.2, dash: '4 3' }),
        `<path d="M${eye[0] - 14} ${eye[1]} q8 -8 16 0 q-8 8 -16 0z" fill="#fff" stroke="${INK}"/>`, `<circle cx="${eye[0] - 6}" cy="${eye[1]}" r="2.4" fill="${INK}"/>`, T(eye[0] - 6, eye[1] + 18, 'eye', { size: 11 })); }
    return wrap(W + 20, H + 20, out.join(''), 'Plane mirror', 360);
  }
  const conv = d.setup === 'convex';
  let v = conv ? (Math.abs(u - f) < 1e-9 ? Infinity : u * f / (u - f)) : -u * f / (u + f);
  if (!Number.isFinite(v) || Math.abs(v) > 8 * f) v = Math.sign(v || 1) * 8 * f;
  const hi = -h * v / u, left = -Math.max(u, v < 0 ? -v : 0, 2 * f) * 1.12, right = Math.max(v > 0 ? v : 0, 2 * f) * 1.25;
  const X = (x) => 20 + (x - left) / (right - left) * (W - 40), sc = 70 / Math.max(Math.abs(h), Math.abs(hi)), Y = (y) => ay - y * sc, lx = X(0);
  out.push(line(10, ay, W - 10, ay, { w: 1.2 }));
  out.push(conv ? `<path d="M${f1(lx)} ${ay - 92} Q${f1(lx + 18)} ${ay} ${f1(lx)} ${ay + 92} Q${f1(lx - 18)} ${ay} ${f1(lx)} ${ay - 92}Z" fill="#DCEBF7" stroke="${INK}" stroke-width="1.5"/>`
    : `<path d="M${f1(lx - 9)} ${ay - 92} H${f1(lx + 9)} Q${f1(lx + 1)} ${ay} ${f1(lx + 9)} ${ay + 92} H${f1(lx - 9)} Q${f1(lx - 1)} ${ay} ${f1(lx - 9)} ${ay - 92}Z" fill="#DCEBF7" stroke="${INK}" stroke-width="1.5"/>`);
  for (const s of [-1, 1]) { out.push(line(X(s * f), ay - 4, X(s * f), ay + 4, { w: 1.6 }), T(X(s * f), ay + 18, 'F', { size: 12, bold: true })); if (d.show_2f) out.push(line(X(s * 2 * f), ay - 4, X(s * 2 * f), ay + 4, { w: 1.6 }), T(X(s * 2 * f), ay + 18, '2F', { size: 12, bold: true })); }
  const ox = X(-u), oy = Y(h); out.push(line(ox, ay, ox, oy, { w: 2.6, arrow: idb }), T(ox, h > 0 ? ay + 32 : ay - 26, d.object_label || 'object', { size: 11.5 }));
  const ix = X(v), iy = Y(hi), virt = v < 0;
  if (d.show_rays !== false) { const R = { col: '#D2552B', w: 1.8 }, Rd = { col: '#D2552B', w: 1.2, dash: '4 3' };
    const ext = (x1, y1, x2, y2) => { const k = (W - 10 - x1) / ((x2 - x1) || 1e-9); return [W - 10, y1 + (y2 - y1) * Math.max(k, 1)]; };
    // 1: parallel to the axis, then through (or away from) the focus
    out.push(line(ox, oy, lx, oy, { ...R, arrow: id }));
    const pf = conv ? [X(f), ay] : null, e1 = conv ? ext(lx, oy, pf[0], pf[1]) : ext(lx, oy, lx + (lx - X(-f)), oy + (oy - ay));
    out.push(line(lx, oy, e1[0], e1[1], { ...R, arrow: id })); if (virt) out.push(line(lx, oy, conv ? ix : X(-f), conv ? iy : ay, Rd));
    // 2: through the centre, straight on
    const e2 = ext(ox, oy, lx, ay); out.push(line(ox, oy, e2[0], e2[1], { ...R, arrow: id })); if (virt) out.push(line(lx, ay, ix, iy, Rd)); }
  if (d.show_image !== false) out.push(line(ix, ay, ix, iy, { w: 2.2, arrow: idb, ...(virt ? { dash: '5 4' } : {}) }), T(ix - 6, hi > 0 ? iy - 8 : iy + 4, d.image_label || 'image', { size: 11.5, anchor: hi > 0 ? 'middle' : 'end' }));
  return wrap(W, H + 20, out.join(''), conv ? 'Convex lens ray diagram' : 'Concave lens ray diagram', 380, 0, 10);
}

/* ---------- wave ---------- */
// { type: 'transverse' | 'longitudinal', cycles?: 1-4, marks?: [{ what: 'amplitude' | 'wavelength' | 'crest' | 'trough' | 'compression' | 'rarefaction', label? }], x_label? }
function waveOK(d) { return ['transverse', 'longitudinal'].includes(d.type); }
function waveSVG(d) {
  const W = 340, out = [], n = Math.max(1, Math.min(4, num(d.cycles) ? Math.round(d.cycles) : 2)), x0 = 30, x1 = W - 20, lam = (x1 - x0) / n, id = nid('wv'); out.push(marker(id));
  const M = arr(d.marks), mk = (w) => M.find((m) => m && m.what === w), lb = (w, dflt) => { const m = mk(w); return m ? (m.label || dflt) : null; };
  if (d.type === 'transverse') { const ay = 100, A = 50, P = [];
    for (let x = x0; x <= x1 + 0.1; x += 3) P.push([x, ay - A * Math.sin(2 * Math.PI * (x - x0) / lam)]);
    out.push(line(x0 - 6, ay, x1 + 6, ay, { w: 1, dash: '4 3' }), `<path d="${P.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join(' ')}" fill="none" stroke="${BLUE}" stroke-width="2.4"/>`);
    const c1 = x0 + lam / 4, c2 = c1 + lam;
    if (lb('amplitude', 'amplitude')) out.push(line(c1, ay, c1, ay - A + 2, { w: 1.4, arrow: id, arrow2: id }), T(c1 + 6, ay - A / 2 + 4, lb('amplitude', 'amplitude'), { size: 12, bold: true, anchor: 'start' }));
    if (lb('wavelength', 'wavelength') && n >= 1) { const yy = ay - A - 14, b = n >= 2 ? c2 : x0 + lam; out.push(line(n >= 2 ? c1 : x0, yy, b, yy, { w: 1.4, arrow: id, arrow2: id }), T(((n >= 2 ? c1 : x0) + b) / 2, yy - 6, lb('wavelength', 'wavelength'), { size: 12, bold: true })); }
    if (lb('crest', 'crest')) out.push(T(c1 + (n >= 2 ? lam : 0), ay - A - 4, lb('crest', 'crest'), { size: 12, bold: true }));
    if (lb('trough', 'trough')) out.push(T(c1 + lam / 2, ay + A + 16, lb('trough', 'trough'), { size: 12, bold: true }));
    if (d.x_label) out.push(T(x1, ay + 16, d.x_label, { size: 11, anchor: 'end' }));
    return wrap(W, 180, out.join(''), 'Transverse wave', 380, 0, 20);
  }
  const ay = 80; for (let x = x0, k = 0; x <= x1; k++) { const ph = Math.cos(2 * Math.PI * (x - x0) / lam); out.push(line(x, ay - 40, x, ay + 40, { w: 1.6, col: BLUE })); x += 7 + 6 * (1 - ph); }
  out.push(`<rect x="${x0 - 4}" y="${ay - 44}" width="${x1 - x0 + 8}" height="88" fill="none" stroke="${INK}" stroke-width="1" rx="4"/>`);
  if (lb('wavelength', 'wavelength')) { const yy = ay + 58, a = x0 + 6, b = a + lam; out.push(line(a, yy, b, yy, { w: 1.4, arrow: id, arrow2: id }), T((a + b) / 2, yy + 16, lb('wavelength', 'wavelength'), { size: 12, bold: true })); }
  if (lb('compression', 'C')) out.push(T(x0 + 6 + lam, ay - 52, lb('compression', 'C'), { size: 12, bold: true }));
  if (lb('rarefaction', 'R')) out.push(T(x0 + 6 + lam / 2, ay - 52, lb('rarefaction', 'R'), { size: 12, bold: true }));
  return wrap(W, 170, out.join(''), 'Longitudinal wave', 380, 0, 10);
}

/* ---------- energy: energy profile of a reaction ---------- */
// { type: 'exo' | 'endo', reactants, products, ea?: label, dh?: label, catalysed?: bool }
function energyOK(d) { return ['exo', 'endo'].includes(d.type); }
function energySVG(d) {
  const W = 330, H = 240, L = 40, B = 200, out = [], id = nid('en'); out.push(marker(id));
  const ry = d.type === 'exo' ? 120 : 160, py = d.type === 'exo' ? 165 : 100, peak = 45;
  out.push(line(L, B, L, 16, { w: 1.6, arrow: id }), line(L, B, W - 10, B, { w: 1.6, arrow: id }));
  out.push(`<text transform="translate(18 ${(B + 16) / 2}) rotate(-90)" text-anchor="middle" font-size="11.5" font-weight="700" fill="${INK}">Energy</text>`, T((L + W) / 2, B + 18, 'Progress of reaction', { size: 11.5, bold: true }));
  const curve = (pk, dash) => `<path d="M${L + 10} ${ry} H95 C135 ${ry} 140 ${pk} 170 ${pk} C200 ${pk} 205 ${py} 245 ${py} H${W - 20}" fill="none" stroke="${dash ? '#1E8A5A' : BLUE}" stroke-width="2.4"${dash ? ' stroke-dasharray="6 4"' : ''}/>`;
  out.push(curve(peak, false)); if (d.catalysed) out.push(curve(peak + (Math.min(ry, py) - peak) * 0.5, true));
  // 31 Dec 2026: long names stay inside the drawing (start-anchored on the left, end-anchored on the right, smaller if needed)
  { const rn = String(d.reactants || 'reactants').slice(0, 24), pn = String(d.products || 'products').slice(0, 24), fs = (t) => Math.min(11.5, 150 / (t.length * 0.6));
    out.push(T(L + 8, ry - 8, rn, { size: fs(rn), bold: true, anchor: 'start' }), T(W - 8, py + (d.type === 'exo' ? 18 : -8), pn, { size: fs(pn), bold: true, anchor: 'end' })); }
  // 31 Dec 2026 (the visual check): a long label ("activation energy") goes on two lines, clear of the Energy axis title
  if (d.ea) { const ea = String(d.ea).slice(0, 24), sp = ea.indexOf(' '), my = (ry + peak) / 2 + 4; out.push(line(120, ry, 120, peak + 2, { w: 1.3, arrow: id, arrow2: id }));
    if (ea.length > 8 && sp > 0) out.push(T(114, my - 7, ea.slice(0, sp), { size: 11, bold: true, anchor: 'end' }), T(114, my + 7, ea.slice(sp + 1), { size: 11, bold: true, anchor: 'end' })); else out.push(T(114, my, ea, { size: 12, bold: true, anchor: 'end' })); }
  if (d.dh) out.push(line(205, ry, 262, ry, { w: 1, dash: '4 3' }), line(256, ry, 256, py, { w: 1.3, arrow: id }), T(262, (ry + py) / 2 + 4, d.dh, { size: 12, bold: true, anchor: 'start' }));
  if (d.catalysed) out.push(T(206, peak + (Math.min(ry, py) - peak) * 0.5 - 4, 'with catalyst', { size: 10.5, fill: '#1E8A5A', anchor: 'start' }));
  return wrap(W, H, out.join(''), 'Energy profile', 360);
}

/* ---------- boxplot ---------- */
// { plots: [{ label?, min, q1, median, q3, max }], axis_min, axis_max, step?, x_label? }
function boxOK(d) { const P = arr(d.plots); return num(d.axis_min) && num(d.axis_max) && d.axis_max > d.axis_min && P.length >= 1 && P.length <= 3 && P.every((p) => p && ['min', 'q1', 'median', 'q3', 'max'].every((k) => num(p[k])) && p.min <= p.q1 && p.q1 <= p.median && p.median <= p.q3 && p.q3 <= p.max); }
function boxSVG(d) {
  const P = arr(d.plots), W = 330, L = P.some((p) => p.label) ? 70 : 20, R = 16, rowH = 56, H = P.length * rowH + 56, out = [];
  const X = (v) => L + (v - d.axis_min) / (d.axis_max - d.axis_min) * (W - L - R), st = num(d.step) && d.step > 0 && (d.axis_max - d.axis_min) / d.step <= 20 ? d.step : niceStep(d.axis_max - d.axis_min, 8);
  const ay = P.length * rowH + 14; out.push(line(L, ay, W - R, ay, { w: 1.5 }));
  for (let v = Math.ceil(d.axis_min / st) * st; v <= d.axis_max + 1e-9; v += st) out.push(line(X(v), ay, X(v), ay + 5, { w: 1.2 }), T(X(v), ay + 18, fmt(v), { size: 10.5 }), line(X(v), 8, X(v), ay, { col: GRID, w: 1 }));
  P.forEach((p, i) => { const y = 14 + i * rowH + rowH / 2;
    out.push(line(X(p.min), y, X(p.q1), y, { w: 1.6 }), line(X(p.q3), y, X(p.max), y, { w: 1.6 }), line(X(p.min), y - 9, X(p.min), y + 9, { w: 1.6 }), line(X(p.max), y - 9, X(p.max), y + 9, { w: 1.6 }),
      `<rect x="${f1(X(p.q1))}" y="${y - 16}" width="${f1(X(p.q3) - X(p.q1))}" height="32" fill="#DCE7FA" stroke="${INK}" stroke-width="1.6"/>`, line(X(p.median), y - 16, X(p.median), y + 16, { w: 2.4 }));
    if (p.label) out.push(T(L - 8, y + 4, String(p.label).slice(0, 10), { size: 12, bold: true, anchor: 'end' })); });
  if (d.x_label) out.push(T((L + W - R) / 2, ay + 36, d.x_label, { size: 11.5, bold: true }));
  return wrap(W, H, out.join(''), 'Box plot', 380);
}

/* ---------- magnet: field patterns ---------- */
// { setup: 'bar' | 'attract' | 'repel' | 'solenoid' | 'wire', poles?: ['N', 'S'] (use '?' to hide), current?: 'in' | 'out' (wire), lines?: bool (default true) }
function magnetOK(d) { return ['bar', 'attract', 'repel', 'solenoid', 'wire'].includes(d.setup); }
function magnetSVG(d) {
  const W = 330, H = 220, cy = 110, out = [], id = nid('mg'); out.push(marker(id, '#1E8A5A'));
  const G = { col: '#1E8A5A', w: 1.5 }, show = d.lines !== false, P = arr(d.poles).map(String);
  const bar = (x, y, w, l, r) => `<rect x="${x}" y="${y - 15}" width="${w / 2}" height="30" fill="#E2554B" stroke="${INK}" stroke-width="1.4"/><rect x="${x + w / 2}" y="${y - 15}" width="${w / 2}" height="30" fill="#5B8DEF" stroke="${INK}" stroke-width="1.4"/>` + T(x + w / 4, y + 5, l, { size: 14, bold: true, fill: '#fff' }) + T(x + 3 * w / 4, y + 5, r, { size: 14, bold: true, fill: '#fff' });
  const arrowOn = (pathD) => `<path d="${pathD}" fill="none" stroke="#1E8A5A" stroke-width="1.5" marker-mid="url(#${id})"/>`;
  if (d.setup === 'bar' || d.setup === 'solenoid') { const x = 105, w = 120, l = P[0] || 'N', r = P[1] || 'S';
    if (show) for (const k of [1, 2, 3]) for (const s of [-1, 1]) { const ry = 20 + k * 22, rx = 60 + k * 26;
      out.push(`<path d="M${x} ${cy + s * 6} C${x - rx * 0.6} ${cy + s * ry * 1.3} ${x + w + rx * 0.6} ${cy + s * ry * 1.3} ${x + w} ${cy + s * 6}" fill="none" stroke="#1E8A5A" stroke-width="1.5"/>`);
      const mx = x + w / 2, my = cy + s * ry * 0.98, dr = l === 'S' ? -1 : 1; out.push(line(mx - dr, my, mx + dr * 6, my, { ...G, arrow: id })); }
    if (show) out.push(l === 'S' ? line(x - 70, cy, x - 4, cy, { ...G, arrow: id }) : line(x - 4, cy, x - 70, cy, { ...G, arrow: id }), l === 'S' ? line(x + w + 4, cy, x + w + 70, cy, { ...G, arrow: id }) : line(x + w + 70, cy, x + w + 4, cy, { ...G, arrow: id }));
    if (d.setup === 'bar') out.push(bar(x, cy, w, l, r));
    else { out.push(`<rect x="${x}" y="${cy - 18}" width="${w}" height="36" fill="#F5E6C8" stroke="${INK}" stroke-width="1.2" rx="3"/>`); for (let k = 0; k < 9; k++) out.push(`<ellipse cx="${x + 8 + k * 13}" cy="${cy}" rx="5" ry="22" fill="none" stroke="#B5651D" stroke-width="2"/>`); }
    return wrap(W, H, out.join(''), d.setup === 'bar' ? 'Bar magnet field' : 'Solenoid field', 360);
  }
  if (d.setup === 'attract' || d.setup === 'repel') { const a = d.setup === 'attract', l1 = P[0] || 'S', r1 = P[1] || 'N', l2 = P[2] || (a ? 'S' : 'N'), r2 = P[3] || 'N';
    out.push(bar(10, cy, 110, l1, r1), bar(210, cy, 110, l2, r2));
    if (show && a) for (const k of [-2, -1, 0, 1, 2]) out.push(r1 === 'S' ? line(206, cy + k * 11, 122, cy + k * 11, { ...G, arrow: id }) : line(122, cy + k * 11, 206, cy + k * 11, { ...G, arrow: id }));
    if (show && !a) { for (const s of [-1, 1]) for (const k of [0, 1, 2]) { out.push(`<path d="M122 ${cy + s * (4 + k * 5)} Q${150 - k * 4} ${cy + s * (14 + k * 10)} ${150 - k * 10} ${cy + s * (70 + k * 6)}" fill="none" stroke="#1E8A5A" stroke-width="1.5"/>`, `<path d="M208 ${cy + s * (4 + k * 5)} Q${180 + k * 4} ${cy + s * (14 + k * 10)} ${180 + k * 10} ${cy + s * (70 + k * 6)}" fill="none" stroke="#1E8A5A" stroke-width="1.5"/>`); }
      out.push(T(165, cy + 5, '×', { size: 16, bold: true }), T(165, cy + 22, d.neutral_label || 'neutral point', { size: 10, fill: '#5A6380' })); }
    return wrap(W, H, out.join(''), a ? 'Magnets attracting' : 'Magnets repelling', 360);
  }
  const cx = 165; out.push(`<circle cx="${cx}" cy="${cy}" r="12" fill="#fff" stroke="${INK}" stroke-width="2"/>`, d.current === 'in' ? line(cx - 6, cy - 6, cx + 6, cy + 6, { w: 2 }) + line(cx - 6, cy + 6, cx + 6, cy - 6, { w: 2 }) : `<circle cx="${cx}" cy="${cy}" r="3" fill="${INK}"/>`);
  if (show) for (const r of [32, 56, 82]) { const cw = d.current === 'in'; out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1E8A5A" stroke-width="1.5"/>`, line(cx + (cw ? -3 : 3), cy - r, cx + (cw ? 3 : -3), cy - r, { ...G, arrow: id })); }
  out.push(T(cx + 98, cy + 4, d.current === 'in' ? 'current into the page' : 'current out of the page', { size: 10.5, anchor: 'start', fill: '#5A6380' }));
  return wrap(W + 60, H, out.join(''), 'Field around a wire', 380);
}

/* ---------- bonding: dot-and-cross diagrams ---------- */
// ionic: { type: 'ionic', ions: [{ symbol, shells: [2, 8], charge: '+' }, { symbol, shells: [2, 8, 8], charge: '−' }], outer_only? }
// covalent: { type: 'covalent', molecule: 'H2' | 'Cl2' | 'O2' | 'N2' | 'HCl' | 'H2O' | 'NH3' | 'CH4' | 'CO2' } (outer shells only)
const MOL = { // atoms [symbol, x, y, outer electrons], bonds [a, b, pairs]
  H2: [[['H', 0, 0, 1], ['H', 1, 0, 1]], [[0, 1, 1]]], Cl2: [[['Cl', 0, 0, 7], ['Cl', 1, 0, 7]], [[0, 1, 1]]], O2: [[['O', 0, 0, 6], ['O', 1, 0, 6]], [[0, 1, 2]]], N2: [[['N', 0, 0, 5], ['N', 1, 0, 5]], [[0, 1, 3]]],
  HCl: [[['H', 0, 0, 1], ['Cl', 1, 0, 7]], [[0, 1, 1]]], H2O: [[['O', 0, 0, 6], ['H', -1, 0, 1], ['H', 1, 0, 1]], [[0, 1, 1], [0, 2, 1]]],
  NH3: [[['N', 0, 0, 5], ['H', -1, 0, 1], ['H', 1, 0, 1], ['H', 0, 1, 1]], [[0, 1, 1], [0, 2, 1], [0, 3, 1]]],
  CH4: [[['C', 0, 0, 4], ['H', -1, 0, 1], ['H', 1, 0, 1], ['H', 0, 1, 1], ['H', 0, -1, 1]], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]]],
  CO2: [[['C', 0, 0, 4], ['O', -1, 0, 6], ['O', 1, 0, 6]], [[0, 1, 2], [0, 2, 2]]],
};
function bondOK(d) { if (d.type === 'covalent') return !!MOL[d.molecule]; return d.type === 'ionic' && arr(d.ions).length >= 2 && arr(d.ions).length <= 3 && arr(d.ions).every((i) => i && i.symbol && arr(i.shells).length >= 1 && arr(i.shells).length <= 4 && arr(i.shells).every((n) => num(n) && n >= 0 && n <= 18)); }
const eMark = (x, y, cross) => (cross ? line(x - 3.2, y - 3.2, x + 3.2, y + 3.2, { w: 1.6 }) + line(x - 3.2, y + 3.2, x + 3.2, y - 3.2, { w: 1.6 }) : `<circle cx="${f1(x)}" cy="${f1(y)}" r="3" fill="${INK}"/>`);
function bondSVG(d) {
  const out = [];
  if (d.type === 'ionic') { const I = arr(d.ions).slice(0, 3); let x = 0; const parts = [];
    I.forEach((io, k) => { const sh = d.outer_only ? [arr(io.shells).slice(-1)[0]] : arr(io.shells), R = 18 + 16 * sh.length, cx = x + R + 14, cy = 90;
      sh.forEach((n, j) => { const r = 18 + 16 * (j + 1); parts.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${r}" fill="none" stroke="#8A93AD" stroke-width="1.2"/>`);
        for (let e = 0; e < n; e++) { const pr = Math.floor(e / 2), ang = -Math.PI / 2 + pr * 2 * Math.PI / Math.max(4, Math.ceil(n / 2)) + (e % 2 ? 0.2 : -0.2) * (n > 1 ? 1 : 0); parts.push(eMark(cx + r * Math.cos(ang), cy + r * Math.sin(ang), k === 0)); } });
      parts.push(T(cx, cy + 5, io.symbol, { size: 15, bold: true }), `<path d="M${f1(cx - R - 6)} ${cy - R - 4} h-6 v${2 * R + 8} h6 M${f1(cx + R + 6)} ${cy - R - 4} h6 v${2 * R + 8} h-6" fill="none" stroke="${INK}" stroke-width="1.8"/>`, T(cx + R + 16, cy - R, io.charge || '', { size: 14, bold: true, anchor: 'start' }));
      x = cx + R + 30; });
    return wrap(x + 4, 186, parts.join(''), 'Ionic bonding diagram', Math.min(400, x + 40));
  }
  const [A, Bd] = MOL[d.molecule], R = 34, D = 52, cx0 = 170, cy0 = 100;
  const P = A.map((a) => [cx0 + a[1] * D, cy0 + a[2] * D]), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const used = A.map(() => []), nb = A.map(() => 0);
  Bd.forEach(([a, b, n]) => { used[a].push(Math.atan2(P[b][1] - P[a][1], P[b][0] - P[a][0])); used[b].push(Math.atan2(P[a][1] - P[b][1], P[a][0] - P[b][0])); nb[a] += n; nb[b] += n; });
  A.forEach((a, i) => out.push(`<circle cx="${f1(P[i][0])}" cy="${f1(P[i][1])}" r="${R}" fill="none" stroke="#8A93AD" stroke-width="1.3"/>`));
  Bd.forEach(([a, b, n]) => { const mx = (P[a][0] + P[b][0]) / 2, my = (P[a][1] + P[b][1]) / 2, ux = (P[b][0] - P[a][0]) / D, uy = (P[b][1] - P[a][1]) / D, px = -uy, py = ux;
    for (let j = 0; j < n; j++) { const o = (j - (n - 1) / 2) * 11; out.push(eMark(mx + px * o - ux * 4.5, my + py * o - uy * 4.5, a === 0 || (A.length === 2 && false) ? true : false), eMark(mx + px * o + ux * 4.5, my + py * o + uy * 4.5, b === 0)); } });
  A.forEach((a, i) => { const lone = a[3] - nb[i], pairs = Math.floor(lone / 2), cross = i === 0; let free = [0, 90, 180, 270, 45, 135, 225, 315].map((g) => g * Math.PI / 180).filter((g) => used[i].every((u) => Math.abs(Math.atan2(Math.sin(g - u), Math.cos(g - u))) > 0.9));
    for (let k = 0; k < pairs + (lone % 2); k++) { const g = free[k % free.length]; const two = k < pairs; for (const s of two ? [-0.18, 0.18] : [0]) out.push(eMark(P[i][0] + R * Math.cos(g + s), P[i][1] + R * Math.sin(g + s), cross)); } });
  A.forEach((a, i) => out.push(T(P[i][0], P[i][1] + 5, a[0], { size: 15, bold: true })));
  const x0 = Math.min(...xs) - R - 12, y0 = Math.min(...ys) - R - 12, w = Math.max(...xs) - Math.min(...xs) + 2 * R + 24, h = Math.max(...ys) - Math.min(...ys) + 2 * R + 24;
  return wrap(w, h, out.join(''), `Dot-and-cross diagram of ${d.molecule}`, Math.min(360, w * 1.15), x0, y0);
}

/* ---------- periodic: part of the periodic table (first 20 or 36 elements, main groups) ---------- */
// { upto?: 20 | 36, letters?: { Na: 'X', … } (letter shown instead of the symbol), highlight?: ['Na', …], hide?: ['Cl'] }
const PT = [['H', 1, 1], ['He', 1, 8], ['Li', 2, 1], ['Be', 2, 2], ['B', 2, 3], ['C', 2, 4], ['N', 2, 5], ['O', 2, 6], ['F', 2, 7], ['Ne', 2, 8], ['Na', 3, 1], ['Mg', 3, 2], ['Al', 3, 3], ['Si', 3, 4], ['P', 3, 5], ['S', 3, 6], ['Cl', 3, 7], ['Ar', 3, 8], ['K', 4, 1], ['Ca', 4, 2], ['Ga', 4, 3], ['Ge', 4, 4], ['As', 4, 5], ['Se', 4, 6], ['Br', 4, 7], ['Kr', 4, 8]];
function periodicOK() { return true; }
function periodicSVG(d) {
  const big = d.upto === 36, cw = 36, ch = 34, x0 = 30, y0 = 24, W = x0 + 8 * cw + 10 + (big ? 0 : 0), H = y0 + 4 * ch + 14, out = [];
  const LT = d.letters && typeof d.letters === 'object' ? d.letters : {}, HL = new Set(arr(d.highlight).map(String)), HD = new Set(arr(d.hide).map(String));
  ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', '0'].forEach((g, i) => out.push(T(x0 + i * cw + cw / 2, y0 - 8, g, { size: 11, bold: true, fill: '#5A6380' })));
  [1, 2, 3, 4].forEach((p) => out.push(T(x0 - 10, y0 + (p - 1) * ch + ch / 2 + 4, String(p), { size: 11, bold: true, fill: '#5A6380' })));
  PT.forEach(([s, p, g], idx) => { if (idx >= (big ? 36 : 20) || (!big && p === 4 && g > 2)) return; const x = x0 + (g - 1) * cw, y = y0 + (p - 1) * ch, show = LT[s] ? LT[s] : HD.has(s) ? '?' : s;
    out.push(`<rect x="${x + 1}" y="${y + 1}" width="${cw - 2}" height="${ch - 2}" rx="4" fill="${HL.has(s) || LT[s] ? '#FFE7A8' : '#F3F5FA'}" stroke="#B9C2D6" stroke-width="1"/>`, T(x + cw / 2, y + ch / 2 + 5, show, { size: 14, bold: true })); });
  if (!big) out.push(T(x0 + 5 * cw, y0 + 3 * ch + ch / 2 + 4, '…', { size: 13, fill: '#8A93AD' }));
  return wrap(W, H, out.join(''), 'Part of the periodic table', 340, 0, 0);
}

/* ---------- figure: labelled textbook drawings (organs, plants, microscope, lab set-ups) ---------- */
// { figure: name, parts: [{ part, label }] } — label a part with a letter (to name) or its name. FIGS lists the parts.
const P_ = (d, f = 'none', w = 1.6, c = INK) => `<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const E_ = (x, y, rx, ry, f, c = INK, w = 1.4) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${c}" stroke-width="${w}"/>`;
const R_ = (x, y, w, h, f, rx = 0, c = INK, sw = 1.4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" stroke="${c}" stroke-width="${sw}"/>`;
const WATER = '#CFE3F6', GLASS = '#F4F8FC';
const FIGS = {
  heart: { W: 300, H: 235, name: 'The human heart (front view)', draw: () => [
    P_('M140 92 L137 40 Q120 30 70 36', 'none', 14, '#5B86C8'), P_('M160 84 L160 34 Q162 18 190 18 Q216 18 220 40 L222 66', 'none', 16, '#D24B43'),
    P_('M150 62 C95 42 60 72 62 116 C64 170 120 206 152 224 C190 200 240 166 238 116 C236 72 200 46 150 62 Z', '#F3B9AD', 2, '#9E3A2E'),
    R_(88, 8, 18, 72, '#5B86C8', 3, '#3E5F99'), R_(84, 186, 17, 40, '#5B86C8', 3, '#3E5F99'), P_('M262 78 L220 86 M262 102 L222 102', 'none', 10, '#D24B43'),
    E_(110, 96, 32, 21, '#C9D9F2', '#5B6F99'), E_(112, 160, 30, 38, '#C9D9F2', '#5B6F99'), E_(192, 92, 30, 19, '#F7D0C9', '#B2554A'), E_(190, 162, 26, 42, '#F7D0C9', '#B2554A', 5),
    P_('M151 70 C150 120 154 170 154 216', 'none', 3, '#9E3A2E'), P_('M100 118 l10 8 l10 -8 M182 112 l10 8 l10 -8', 'none', 2, INK)].join(''),
    P: { right_atrium: [104, 96, 'L'], right_ventricle: [106, 168, 'L'], left_atrium: [198, 90, 'R'], left_ventricle: [196, 172, 'R'], aorta: [216, 30, 'R'], pulmonary_artery: [80, 37, 'L'], vena_cava: [97, 20, 'L'],
      pulmonary_vein: [248, 80, 'R'], septum: [152, 140, 'R'], valve: [110, 122, 'L'], bicuspid_valve: [192, 116, 'R'] } },
  lungs: { W: 300, H: 250, name: 'The human breathing system', draw: () => [
    ...[0, 1, 2, 3, 4].map((k) => P_(`M44 ${80 + k * 26} q-10 12 0 22 M256 ${80 + k * 26} q10 12 0 22`, 'none', 5, '#C9B48A')),
    P_('M140 78 C100 70 64 110 62 160 C60 200 80 214 120 212 C138 210 142 196 142 170 Z', '#F4C2C6', 1.8, '#A84A55'), P_('M160 78 C200 70 236 110 238 160 C240 200 220 214 180 212 C162 210 158 196 158 170 Z', '#F4C2C6', 1.8, '#A84A55'),
    R_(143, 12, 14, 78, '#F2E6D8', 6, '#8A6A4A'), ...[0, 1, 2, 3, 4, 5].map((k) => line(144, 20 + k * 12, 156, 20 + k * 12, { w: 1.2, col: '#8A6A4A' })),
    P_('M150 90 L118 116 L100 140 M118 116 L108 160 M150 90 L182 116 L200 140 M182 116 L194 162 M100 140 l-10 12 M100 140 l2 16 M200 140 l10 12 M200 140 l-2 16', 'none', 4, '#8A6A4A'),
    ...[[210, 158], [216, 166], [206, 168], [212, 174]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#F7D9DC" stroke="#A84A55" stroke-width="1"/>`),
    P_('M30 232 C80 196 220 196 270 232', 'none', 4, '#B5651D')].join(''),
    P: { trachea: [150, 50, 'R'], bronchus: [128, 108, 'L'], bronchiole: [196, 156, 'R'], alveoli: [214, 170, 'R'], lung: [80, 176, 'L'], diaphragm: [100, 214, 'L'], rib: [40, 112, 'L'], intercostal_muscle: [44, 128, 'L'] } },
  digestive: { W: 300, H: 300, name: 'The human digestive system', draw: () => [
    P_('M150 14 q-14 -2 -16 6 q16 10 32 0 q-2 -8 -16 -6z', '#E9A0A0', 1.4, '#9E3A2E'), P_('M150 26 C150 60 156 80 166 104', 'none', 7, '#D88B7A'),
    P_('M60 100 C90 88 140 90 160 100 C158 122 120 136 70 132 C58 124 56 110 60 100 Z', '#A9583A', 1.5, '#6E3622'), E_(120, 140, 9, 7, '#7BB661', '#3E6B2A'),
    P_('M164 100 C190 94 214 104 212 126 C210 150 178 160 160 150 C176 146 190 136 186 122 C182 112 170 110 164 112 Z', '#E9A0A0', 1.5, '#9E3A2E'), P_('M150 160 C170 154 200 156 214 150', 'none', 7, '#E8C27A'),
    P_('M102 246 L98 172 Q100 164 110 164 L196 164 Q206 164 206 174 L204 238', 'none', 13, '#C98E6A'), P_('M102 246 Q120 258 150 256 L150 282', 'none', 13, '#C98E6A'),
    P_('M122 180 q12 -8 24 0 t24 0 t20 6 M118 196 q14 8 28 0 t28 0 t24 0 M120 212 q12 -8 24 0 t24 0 t24 2 M124 228 q12 8 24 0 t24 0 t20 0', 'none', 6, '#E9A0A0')].join(''),
    P: { mouth: [150, 18, 'L'], oesophagus: [154, 62, 'R'], stomach: [200, 118, 'R'], liver: [78, 112, 'L'], gall_bladder: [118, 142, 'L'], pancreas: [200, 152, 'R'], small_intestine: [160, 210, 'R'],
      large_intestine: [204, 200, 'R'], rectum: [150, 266, 'L'], anus: [150, 282, 'R'] } },
  eye: { W: 300, H: 230, name: 'Section through the human eye', draw: () => [
    `<circle cx="170" cy="115" r="82" fill="#FBF6EE" stroke="${INK}" stroke-width="3"/>`, P_('M250 90 A82 82 0 0 1 250 140', 'none', 4, '#D2552B'), P_('M246 70 A78 78 0 0 1 246 160', 'none', 2.5, '#E5A04B'),
    P_('M100 70 C78 88 78 142 100 160', '#E8F3FB', 2, INK), P_('M100 74 L100 100 M100 130 L100 156', 'none', 6, '#6A8E5A'), E_(118, 115, 12, 30, '#DDEBFA', INK, 1.6),
    P_('M118 85 L104 68 M118 145 L104 162', 'none', 1.2, INK), E_(104, 64, 6, 9, '#C98E6A', '#8A5A3A'), E_(104, 166, 6, 9, '#C98E6A', '#8A5A3A'),
    P_('M244 132 C264 140 280 150 296 156', 'none', 14, '#E8C27A'), `<circle cx="252" cy="112" r="3" fill="#D2552B"/>`].join(''),
    P: { cornea: [82, 100, 'L'], iris: [100, 86, 'L'], pupil: [100, 115, 'L'], lens: [118, 128, 'L'], ciliary_muscle: [104, 60, 'L'], suspensory_ligament: [112, 76, 'L'], retina: [246, 80, 'R'], fovea: [252, 112, 'R'],
      blind_spot: [248, 133, 'R'], optic_nerve: [282, 151, 'R'], sclera: [210, 40, 'R'], choroid: [222, 52, 'R'] } },
  ear: { W: 300, H: 210, name: 'Section through the human ear', draw: () => [
    P_('M60 40 C20 30 10 90 30 120 C40 140 30 170 58 172 C70 150 52 130 60 100', '#F3C9B5', 1.6, '#9E5A3A'), P_('M58 92 L132 92 M58 116 L132 116', 'none', 1.8, '#9E5A3A'),
    line(134, 84, 134, 124, { w: 3, col: '#6A4A8A' }), P_('M138 104 l8 -10 l10 4 l6 10 l6 -2', 'none', 4, '#B5651D'),
    P_('M190 74 a16 16 0 1 1 1 0 M200 66 a14 18 0 1 1 1 0 M182 64 a12 14 0 1 1 1 0', 'none', 4, '#5B86C8'),
    P_('M190 120 a26 26 0 1 1 20 22 a16 16 0 1 0 -8 -26 a8 8 0 1 1 -6 10', 'none', 5, '#5B86C8'), P_('M232 118 C252 112 272 106 294 104', 'none', 5, '#E8C27A'), P_('M150 122 C160 150 176 172 196 192', 'none', 6, '#C9B48A')].join(''),
    P: { pinna: [30, 120, 'L'], ear_canal: [96, 104, 'L'], eardrum: [134, 86, 'L'], ossicles: [150, 98, 'R'], semicircular_canals: [196, 54, 'R'], cochlea: [210, 130, 'R'], auditory_nerve: [270, 106, 'R'], eustachian_tube: [184, 178, 'R'] } },
  urinary: { W: 300, H: 270, name: 'The human urinary system', draw: () => [
    R_(132, 14, 14, 200, '#5B86C8', 5, '#3E5F99'), R_(154, 14, 14, 200, '#D24B43', 5, '#9E3A2E'), P_('M139 86 L96 86 M161 104 L96 104 M139 86 L204 86 M161 104 L204 104', 'none', 7, 'none'),
    line(139, 84, 96, 84, { w: 6, col: '#5B86C8' }), line(161, 100, 96, 100, { w: 6, col: '#D24B43' }), line(139, 84, 206, 84, { w: 6, col: '#5B86C8' }), line(161, 100, 206, 100, { w: 6, col: '#D24B43' }),
    P_('M88 52 C50 46 40 90 52 124 C62 150 96 146 100 120 C92 108 92 84 100 72 C98 60 96 54 88 52 Z', '#B5554A', 1.6, '#7A3328'), P_('M212 52 C250 46 260 90 248 124 C238 150 204 146 200 120 C208 108 208 84 200 72 C202 60 204 54 212 52 Z', '#B5554A', 1.6, '#7A3328'),
    P_('M98 112 C110 160 130 200 140 220 M202 112 C190 160 170 200 160 220', 'none', 4, '#E8C27A'), P_('M126 222 C126 206 174 206 174 222 C174 246 126 246 126 222 Z', '#F5E3A8', 1.6, '#A08A3A'), line(150, 244, 150, 266, { w: 5, col: '#E8C27A' })].join(''),
    P: { kidney: [64, 100, 'L'], ureter: [116, 168, 'L'], bladder: [170, 228, 'R'], urethra: [150, 260, 'L'], renal_artery: [190, 100, 'R'], renal_vein: [184, 84, 'R'], aorta: [161, 40, 'R'], vena_cava: [139, 40, 'L'] } },
  flower: { W: 300, H: 270, name: 'Section through a flower', draw: () => [
    line(150, 206, 150, 266, { w: 7, col: '#5A9A3A' }), P_('M140 200 C110 190 60 150 54 84 C90 92 128 132 146 192 Z', '#F6B9D2', 1.6, '#B0507A'), P_('M160 200 C190 190 240 150 246 84 C210 92 172 132 154 192 Z', '#F6B9D2', 1.6, '#B0507A'),
    P_('M136 206 C118 214 96 214 84 204 C100 198 120 198 138 202 Z M164 206 C182 214 204 214 216 204 C200 198 180 198 162 202 Z', '#8CC66B', 1.4, '#4E7A3A'), E_(150, 206, 22, 8, '#B8D98F', '#4E7A3A'),
    E_(150, 182, 15, 20, '#CFE8B0', '#4E7A3A'), ...[[146, 176], [154, 184], [146, 190]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#F5E3A8" stroke="#8A7A3A"/>`),
    line(150, 162, 150, 108, { w: 4, col: '#7FB35A' }), E_(150, 102, 9, 6, '#E8C27A', '#8A6A2A'),
    P_('M140 196 C128 170 120 140 116 118 M160 196 C172 170 180 140 184 118', 'none', 2.2, '#8A7A3A'), E_(114, 112, 5, 10, '#F2C14B', '#8A6A2A'), E_(186, 112, 5, 10, '#F2C14B', '#8A6A2A')].join(''),
    P: { petal: [78, 108, 'L'], sepal: [92, 206, 'L'], anther: [112, 106, 'L'], filament: [124, 158, 'L'], stigma: [154, 100, 'R'], style: [150, 134, 'R'], ovary: [164, 172, 'R'], ovule: [154, 184, 'R'], receptacle: [168, 208, 'R'] } },
  leaf: { W: 300, H: 210, name: 'Section through a leaf', draw: () => {
    const o = [line(20, 22, 280, 22, { w: 3, col: '#9ACD7A' })]; for (let x = 20; x < 280; x += 20) o.push(R_(x, 24, 20, 14, '#F2F7E8', 1, '#5A7A3A', 1.1));
    for (let x = 22; x < 278; x += 16) { o.push(R_(x, 40, 14, 46, '#CDE7B0', 6, '#4E7A3A', 1.1)); for (const y of [50, 62, 74]) o.push(`<circle cx="${x + 7}" cy="${y}" r="2.6" fill="#3E8A2A"/>`); }
    [[34, 104], [62, 114], [96, 100], [128, 116], [176, 104], [254, 108], [40, 140], [78, 146], [112, 138], [180, 144], [262, 142], [140, 104]].forEach(([x, y]) => o.push(E_(x, y, 15, 11, '#DDEFC8', '#4E7A3A', 1.1), `<circle cx="${x}" cy="${y}" r="2.2" fill="#3E8A2A"/>`));
    o.push(`<circle cx="222" cy="128" r="22" fill="#F2E6C8" stroke="#8A7A3A" stroke-width="1.4"/>`, ...[[214, 120], [224, 116], [230, 126]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#6A5A2A"/>`), E_(220, 138, 10, 6, '#E8C27A', '#8A6A2A', 1));
    for (let x = 20; x < 280; x += 20) if (x !== 140) o.push(R_(x, 164, 20, 14, '#F2F7E8', 1, '#5A7A3A', 1.1));
    o.push(E_(146, 171, 6, 8, '#9ACD7A', '#3E6B2A'), E_(160, 171, 6, 8, '#9ACD7A', '#3E6B2A'), line(20, 180, 280, 180, { w: 3, col: '#9ACD7A' })); return o.join(''); },
    P: { cuticle: [40, 21, 'L'], upper_epidermis: [32, 31, 'L'], palisade_mesophyll: [36, 64, 'L'], spongy_mesophyll: [62, 118, 'L'], air_space: [96, 126, 'L'], xylem: [222, 116, 'R'], phloem: [220, 138, 'R'], lower_epidermis: [250, 171, 'R'], guard_cell: [160, 171, 'R'], stoma: [153, 171, 'L'] } },
  plant: { W: 260, H: 270, name: 'Parts of a flowering plant', draw: () => [
    line(20, 180, 240, 180, { w: 2, col: '#8A6A4A' }), R_(20, 180, 220, 84, '#F1E4CF', 0, 'none'), line(130, 50, 130, 186, { w: 5, col: '#5A9A3A' }),
    P_('M130 120 C100 100 70 108 58 126 C84 134 112 132 130 120 Z M130 96 C160 76 192 84 204 102 C178 110 150 108 130 96 Z', '#8CC66B', 1.4, '#4E7A3A'),
    ...[0, 72, 144, 216, 288].map((a) => E_(130 + 14 * Math.cos(a * Math.PI / 180), 40 + 14 * Math.sin(a * Math.PI / 180), 9, 9, '#F6B9D2', '#B0507A')), `<circle cx="130" cy="40" r="7" fill="#F2C14B" stroke="#8A6A2A"/>`,
    P_('M130 186 L130 230 M130 196 L100 236 M130 200 L164 240 M130 214 L112 254 M118 222 l-10 4 M150 222 l8 -2', 'none', 2.4, '#8A6A4A'), ...[[100, 236], [164, 240]].map(([x, y]) => P_(`M${x} ${y} l-6 4 M${x} ${y} l2 7 M${x} ${y} l6 3`, 'none', 1, '#8A6A4A'))].join(''),
    P: { flower: [140, 32, 'R'], leaf: [70, 124, 'L'], stem: [130, 150, 'R'], root: [100, 236, 'L'], root_hair: [164, 242, 'R'] } },
  microscope: { W: 260, H: 290, name: 'A light microscope', draw: () => [
    R_(50, 262, 150, 18, '#7A8296', 5), P_('M170 262 L170 150 C170 110 150 80 130 70', 'none', 18, '#9AA3B8'), R_(70, 170, 120, 10, '#5A6378', 2), R_(80, 166, 18, 4, '#C9CEDA', 1),
    R_(106, 42, 24, 80, '#C9CEDA', 3), R_(110, 14, 16, 30, '#9AA3B8', 3), R_(100, 120, 36, 10, '#7A8296', 3), R_(102, 130, 10, 26, '#C9CEDA', 2), R_(122, 130, 10, 18, '#C9CEDA', 2),
    `<circle cx="178" cy="140" r="11" fill="#5A6378"/><circle cx="178" cy="164" r="6" fill="#5A6378"/>`, P_('M100 234 L136 222', 'none', 4, '#9AA3B8'), E_(118, 228, 18, 6, '#DDEBFA', '#5A6378'), R_(108, 182, 24, 6, '#9AA3B8', 1)].join(''),
    P: { eyepiece: [118, 22, 'L'], body_tube: [110, 80, 'L'], revolving_nosepiece: [102, 124, 'L'], objective_lens: [107, 150, 'L'], stage: [74, 175, 'L'], clip: [88, 168, 'L'], diaphragm: [120, 186, 'L'],
      mirror: [104, 230, 'L'], coarse_focus: [188, 140, 'R'], fine_focus: [184, 166, 'R'], arm: [174, 210, 'R'], base: [190, 270, 'R'] } },
  heating: { W: 260, H: 250, name: 'Heating a substance in a test tube', draw: () => [
    R_(98, 210, 44, 10, '#7A8296', 2), R_(112, 150, 16, 62, '#9AA3B8', 2), P_('M120 150 C104 130 112 110 120 96 C128 110 136 130 120 150 Z', '#F6C24B', 1.2, '#D2552B'), P_('M120 146 C114 134 116 124 120 114 C124 124 126 134 120 146 Z', '#7FA6E8', 1, '#2F6FD6'),
    P_('M80 30 L140 92', 'none', 1, 'none'), `<g transform="rotate(-30 120 70)"><path d="M108 10 V86 a12 12 0 0 0 24 0 V10" fill="${GLASS}" stroke="${INK}" stroke-width="1.6"/><path d="M108 64 V86 a12 12 0 0 0 24 0 V64 Z" fill="#E8C27A"/></g>`,
    P_('M70 44 L112 28', 'none', 7, '#B5651D')].join(''),
    P: { test_tube: [92, 30, 'L'], substance: [138, 92, 'R'], holder: [72, 44, 'L'], flame: [124, 120, 'R'], bunsen_burner: [128, 180, 'R'] } },
  gas_collection: { W: 320, H: 220, name: 'Collecting a gas over water', draw: () => [
    P_('M40 120 L40 80 L30 80 L30 70 L70 70 L70 80 L60 80 L60 120 L90 190 L10 190 Z', GLASS, 1.6), P_('M24 160 L76 160 L90 190 L10 190 Z', '#F5D9A8', 0), P_('M50 70 V40 H160 V192 H210 V172', 'none', 3, INK),
    R_(150, 140, 150, 60, WATER, 4), R_(150, 140, 150, 4, '#fff', 0, 'none'), P_('M180 180 V68 a8 8 0 0 1 8 -8 H232 a8 8 0 0 1 8 8 V180', GLASS, 1.6), R_(181, 120, 58, 60, WATER, 0, 'none'),
    ...[[200, 150], [206, 132], [212, 144]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#fff" stroke="#5B86C8"/>`)].join(''),
    P: { flask: [24, 110, 'L'], reactants: [50, 176, 'L'], delivery_tube: [120, 40, 'R'], gas_jar: [240, 90, 'R'], gas: [210, 90, 'R'], water: [280, 180, 'R'], trough: [300, 190, 'R'] } },
  filtration: { W: 260, H: 260, name: 'Filtration', draw: () => [
    P_('M60 30 L200 30 L140 110 L140 150 L120 150 L120 110 Z', GLASS, 1.6), P_('M72 36 L188 36 L130 104 Z', '#FFFFFF', 1.2, '#8A93AD'), P_('M110 80 L150 80 L130 104 Z', '#B5865A', 0),
    P_('M80 160 L80 248 L180 248 L180 160', GLASS, 1.6), R_(81, 210, 98, 37, WATER, 0, 'none'), line(130, 152, 130, 206, { w: 1, dash: '2 4', col: '#5B86C8' })].join(''),
    P: { filter_funnel: [196, 32, 'R'], filter_paper: [178, 48, 'R'], residue: [124, 90, 'L'], filtrate: [168, 230, 'R'], beaker: [82, 190, 'L'] } },
  distillation: { W: 340, H: 240, name: 'Simple distillation', draw: () => [
    `<circle cx="60" cy="150" r="36" fill="${GLASS}" stroke="${INK}" stroke-width="1.6"/>`, P_('M30 166 A36 36 0 0 0 90 166 Z', WATER, 0), R_(52, 60, 16, 60, GLASS, 0, INK, 1.6), line(60, 36, 60, 110, { w: 2, col: '#D2552B' }), `<circle cx="60" cy="112" r="3.5" fill="#D2552B"/>`,
    P_('M68 78 L250 150', 'none', 6, '#8A93AD'), `<g transform="rotate(21.6 160 114)">${R_(100, 102, 120, 24, WATER, 4)}${R_(100, 110, 120, 8, GLASS, 0, 'none')}</g>`, P_('M218 124 l6 -18 M112 82 l-4 -18', 'none', 4, '#5B86C8'),
    P_('M260 150 L250 210 L300 210 L290 150 Z', GLASS, 1.6), R_(252, 192, 46, 18, WATER, 0, 'none'), P_('M48 220 L72 220 L66 196 L54 196 Z', '#9AA3B8', 1.2), P_('M60 196 C54 188 58 180 60 174 C62 180 66 188 60 196 Z', '#F6C24B', 1, '#D2552B')].join(''),
    P: { thermometer: [60, 46, 'L'], flask: [26, 148, 'L'], mixture: [44, 176, 'L'], heat: [60, 212, 'L'], condenser: [180, 108, 'R'], water_in: [222, 104, 'R'], water_out: [108, 66, 'L'], distillate: [292, 200, 'R'] } },
  titration: { W: 240, H: 290, name: 'Titration', draw: () => [
    R_(20, 270, 120, 10, '#7A8296', 2), line(40, 20, 40, 270, { w: 6, col: '#9AA3B8' }), R_(40, 60, 58, 8, '#7A8296', 2), R_(100, 20, 16, 180, GLASS, 3), R_(101, 60, 14, 139, WATER, 0, 'none'),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => line(100, 40 + k * 20, 108, 40 + k * 20, { w: 1 })), R_(96, 200, 24, 8, '#5A6378', 2), line(108, 208, 108, 222, { w: 2 }),
    R_(70, 260, 80, 8, '#FFFFFF', 1, '#8A93AD'), P_('M100 226 L116 226 L116 236 L142 258 L74 258 L100 236 Z', GLASS, 1.6), P_('M86 248 L130 248 L142 258 L74 258 Z', '#F6C6DA', 0)].join(''),
    P: { burette: [116, 90, 'R'], tap: [120, 204, 'R'], clamp: [70, 64, 'L'], conical_flask: [142, 248, 'R'], white_tile: [74, 264, 'L'], stand: [40, 180, 'L'] } },
  chromatography: { W: 240, H: 260, name: 'Paper chromatography', draw: () => [
    line(30, 22, 210, 22, { w: 4, col: '#8A6A4A' }), P_('M50 40 L50 248 L190 248 L190 40', GLASS, 1.6), R_(51, 214, 138, 33, WATER, 0, 'none'),
    R_(90, 22, 60, 212, '#FFFFFF', 1, '#8A93AD'), line(92, 196, 148, 196, { w: 1.2, dash: '3 2' }), line(92, 70, 148, 70, { w: 1, dash: '5 3', col: '#5B86C8' }),
    `<circle cx="106" cy="196" r="4" fill="#9B6FD6"/><circle cx="134" cy="196" r="4" fill="#5DBB7A"/><circle cx="106" cy="120" r="4" fill="#E2554B"/><circle cx="106" cy="150" r="4" fill="#5B8DEF"/><circle cx="134" cy="104" r="4" fill="#5DBB7A"/>`].join(''),
    P: { paper: [148, 40, 'R'], solvent_front: [148, 70, 'R'], spot: [106, 120, 'L'], baseline: [92, 196, 'L'], solvent: [188, 232, 'R'], beaker: [52, 120, 'L'] } },
  electrolysis: { W: 260, H: 240, name: 'Electrolysis', draw: () => [
    P_('M40 90 L40 228 L220 228 L220 90', GLASS, 1.6), R_(41, 120, 178, 107, WATER, 0, 'none'), R_(82, 70, 14, 130, '#5A6378', 2), R_(164, 70, 14, 130, '#5A6378', 2),
    P_('M89 70 V30 H118 M142 30 H171 V70', 'none', 1.8), line(118, 22, 118, 38, { w: 1.8 }), line(124, 26, 124, 34, { w: 4 }), line(136, 22, 136, 38, { w: 1.8 }), line(142, 26, 142, 34, { w: 4 }),
    T(100, 58, '+', { size: 15, bold: true }), T(160, 58, '−', { size: 15, bold: true })].join(''),
    P: { anode: [82, 150, 'L'], cathode: [178, 150, 'R'], electrolyte: [200, 210, 'R'], battery: [130, 22, 'R'] } },
  shadow: { W: 320, H: 200, name: 'How a shadow forms', draw: () => [
    `<circle cx="30" cy="100" r="12" fill="#F6E27A" stroke="#C9A22B" stroke-width="1.5"/>`, P_('M30 100 L280 28 M30 100 L280 172', 'none', 1, '#E5A04B'), P_('M30 100 L140 72 M30 100 L140 128', 'none', 1.4, '#E5A04B'),
    R_(136, 72, 12, 56, '#8A6A4A', 2), P_('M280 28 L300 28 L300 172 L280 172', 'none', 0), R_(280, 16, 10, 170, '#E6E9F0', 0, INK), R_(280, 46, 10, 108, '#3B4256', 0, 'none'), P_('M148 72 L280 46 M148 128 L280 154', 'none', 1, '#8A93AD')].join(''),
    P: { light_source: [30, 100, 'L'], object: [142, 70, 'R'], shadow: [286, 100, 'R'], screen: [286, 24, 'R'] } },
};
function figureOK(d) { return !!FIGS[d.figure]; }
function figureSVG(d) {
  const F = FIGS[d.figure], out = [F.draw()], lab = pointLabels(out, F.P, d.parts, F.W, F.H);
  return wrap(lab.w, lab.h, out.join(''), F.name, lab.long ? 400 : 340, lab.x0, 0);
}
export const FIGURE_PARTS = Object.fromEntries(Object.entries(FIGS).map(([k, f]) => [k, Object.keys(f.P)]));

/* ---------- svg: a drawing Buddy made itself (30 Dec 2026, Philip: "you can draw anything") ----------
   Only shapes, paths, gradients and text are kept: no scripts, links, images, styles or event handlers. */
const SVG_OK = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'title', 'marker', 'pattern']);
function freeSVG(d) {
  if (typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(d.svg, 'image/svg+xml'), root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) return '';
  const bad = (a) => /^on/i.test(a.name) || /^(href|xlink:href|style|src)$/i.test(a.name) || /javascript:|url\(\s*['"]?\s*(?!#)/i.test(a.value);
  const walk = (n) => { for (const c of [...n.children]) { if (!SVG_OK.has(c.nodeName.toLowerCase())) { c.remove(); continue; } for (const a of [...c.attributes]) if (bad(a)) c.removeAttribute(a.name); walk(c); } };
  for (const a of [...root.attributes]) if (bad(a)) root.removeAttribute(a.name);
  walk(root);
  if (!root.getAttribute('viewBox')) { const w = parseFloat(root.getAttribute('width')) || 400, h = parseFloat(root.getAttribute('height')) || 300; root.setAttribute('viewBox', `0 0 ${w} ${h}`); }
  root.removeAttribute('width'); root.removeAttribute('height');
  root.setAttribute('class', 'qdiag'); root.setAttribute('width', '100%'); root.setAttribute('role', 'img'); root.setAttribute('aria-label', String(d.alt || 'Drawing').slice(0, 200));
  { const vb = String(root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number); const small = vb.length === 4 && vb[2] <= 140 && vb[3] <= 140; // 2 Jan 2027: a small drawing (a face) is shown small
    root.setAttribute('style', `max-width:${small ? 150 : 400}px;display:block;margin:0 auto`); }
  return new XMLSerializer().serializeToString(root);
}

/* ---------- moments: a beam on a pivot with loads ---------- */
// { length: metres or units (beam), pivot: position from the left end, loads: [{ at: position, label, up?: bool }], unit?: 'm' | 'cm' }
function momentsOK(d) { return num(d.length) && d.length > 0 && num(d.pivot) && d.pivot >= 0 && d.pivot <= d.length && arr(d.loads).length >= 1 && arr(d.loads).length <= 4 && arr(d.loads).every((l) => l && num(l.at) && l.at >= 0 && l.at <= d.length); }
function momentsSVG(d) {
  const W = 330, L = 25, R = 25, by = 110, X = (v) => L + v / d.length * (W - L - R), out = [], id = nid('mo'), u = d.unit || 'm'; out.push(marker(id, '#C2362B'));
  out.push(R_(L, by - 6, W - L - R, 12, '#E8C27A', 2, '#8A6A2A'), P_(`M${f1(X(d.pivot))} ${by + 6} l-16 30 h32 z`, '#9AA3B8', 1.6));
  const pts = [...new Set([0, d.pivot, ...arr(d.loads).map((l) => l.at), d.length])].sort((a, b) => a - b);
  arr(d.loads).forEach((l) => { const x = X(l.at); if (l.up) out.push(line(x, by + 60, x, by + 8, { w: 2.6, col: '#C2362B', arrow: id }), T(x, by + 76, String(l.label || '').slice(0, 12), { size: 12.5, bold: true, fill: '#C2362B' }));
    else out.push(line(x, by - 60, x, by - 8, { w: 2.6, col: '#C2362B', arrow: id }), T(x, by - 66, String(l.label || '').slice(0, 12), { size: 12.5, bold: true, fill: '#C2362B' })); });
  if (d.show_distances !== false) for (const l of arr(d.loads)) { if (l.at === d.pivot) continue; const a = X(Math.min(l.at, d.pivot)), b = X(Math.max(l.at, d.pivot)), y = by + 50 + (arr(d.loads).indexOf(l) % 2) * 0;
    out.push(line(a, by + 46, b, by + 46, { w: 1.1, arrow: nid('x') && undefined }), line(a, by + 41, a, by + 51, { w: 1.1 }), line(b, by + 41, b, by + 51, { w: 1.1 }), T((a + b) / 2, by + 62, String(l.dist_label || `${fmt(Math.abs(l.at - d.pivot))} ${u}`), { size: 11.5 })); }
  return wrap(W, 200, out.join(''), 'Beam balanced on a pivot', 360, 0, 30);
}

export const EXTRA = {
  coord: { ok: coordOK, svg: coordSVG }, flow: { ok: flowOK, svg: flowSVG }, venn: { ok: vennOK, svg: vennSVG }, tree: { ok: treeOK, svg: treeSVG },
  circuit: { ok: circuitOK, svg: circuitSVG }, forces: { ok: forcesOK, svg: forcesSVG },
  ray: { ok: rayOK, svg: raySVG }, wave: { ok: waveOK, svg: waveSVG }, energy: { ok: energyOK, svg: energySVG }, boxplot: { ok: boxOK, svg: boxSVG },
  magnet: { ok: magnetOK, svg: magnetSVG }, bonding: { ok: bondOK, svg: bondSVG }, periodic: { ok: periodicOK, svg: periodicSVG },
  figure: { ok: figureOK, svg: figureSVG }, moments: { ok: momentsOK, svg: momentsSVG },
  svg: { ok: (d) => typeof d.svg === 'string' && /^\s*<svg[\s>]/i.test(d.svg) && d.svg.length <= 16000, svg: freeSVG },
};
