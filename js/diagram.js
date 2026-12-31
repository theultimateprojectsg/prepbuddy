import { gridSVG, gridOK } from './dotgrid.js';
import { EXTRA } from './diagram2.js';
// Diagrams the AI describes as numbers and the app draws (2 Dec 2026): labelled shapes, bar graphs and line graphs.
// The AI never draws: it gives coordinates and values, so the picture is always neat and the checker can read it.
// d = { kind: 'shape', shapes: [{ points: [[x, y]…], shaded, closed }], side_labels: [{ from, to, text }],
//       labels: [{ at, text }], grid, right_angle_marks, not_to_scale }
//   | { kind: 'bar' | 'line', title, x_label, y_label, categories: [..], values: [..], hidden: [index…] }
//   | { kind: 'model', bars: [{ label, parts: [{ size, text, shaded }] }], braces: [{ rows: [from, to], start, end, text, side }] }
//     (the Singapore bar model: rows of bars split into parts, with braces for totals and differences)

const INK = '#1B2540', SOFT = '#C9D8F5', GRID = '#DCE2EE';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const pt = (p) => Array.isArray(p) && p.length >= 2 && num(p[0]) && num(p[1]);

export function diagramOK(d) {
  if (!d || typeof d !== 'object') return false;
  if (d.kind === 'shape') return Array.isArray(d.shapes) && d.shapes.length > 0 && d.shapes.every((s) => s && Array.isArray(s.points) && s.points.length >= 2 && s.points.every(pt));
  if (d.kind === 'model') return Array.isArray(d.bars) && d.bars.length > 0 && d.bars.every((b) => b && Array.isArray(b.parts) && b.parts.length > 0 && b.parts.every((p) => p && num(p.size) && p.size > 0));
  if (d.kind === 'numberline') return num(d.start) && num(d.end) && d.end > d.start && num(d.step) && d.step > 0 && (d.end - d.start) / d.step <= 60;
  if (d.kind === 'fraction') return Array.isArray(d.fractions) && d.fractions.length > 0 && d.fractions.every((b) => b && num(b.parts) && b.parts >= 1);
  if (d.kind === 'clock') return num(d.hour) && num(d.minute);
  if (d.kind === 'measure') return ['ruler', 'jug', 'thermometer', 'scale'].includes(d.instrument) && num(d.min) && num(d.max) && d.max > d.min && num(d.step) && d.step > 0 && (d.max - d.min) / d.step <= 40 && num(d.value);
  if (d.kind === 'dnl') return Array.isArray(d.points) && d.points.length > 0 && d.points.every((p) => p && num(p.at));
  if (d.kind === 'column') return Array.isArray(d.lines) && d.lines.length > 0 && d.lines.every((l) => l && l.text != null);
  if (d.kind === 'longdiv') return d.divisor != null && d.dividend != null;
  if (d.kind === 'solid') return d.shape === 'cylinder' ? num(d.radius) && num(d.height) && d.radius > 0 && d.height > 0
    : d.shape === 'blocks' ? Array.isArray(d.blocks) && d.blocks.length > 0 && d.blocks.every((b) => b && ['x', 'y', 'z', 'l', 'w', 'h'].every((k) => num(b[k])) && b.l > 0 && b.w > 0 && b.h > 0)
    : ['cuboid', 'prism'].includes(d.shape) && [d.length, d.width, d.height].every((v) => num(v) && v > 0);
  if (d.kind === 'dotgrid') return gridOK(d);
  if (d.kind === 'circle') return true;
  if (d.kind === 'placevalue') return Array.isArray(d.columns) && Array.isArray(d.counts) && d.columns.length >= 2 && d.columns.length === d.counts.length && d.counts.every((v) => num(v));
  if (d.kind === 'pie') return Array.isArray(d.categories) && Array.isArray(d.values) && d.values.length >= 2 && d.categories.length === d.values.length && d.values.every((v) => num(v) && v >= 0);
  if (d.kind === 'band') return Array.isArray(d.categories) && Array.isArray(d.bands) && d.bands.length > 0 && d.bands.every((b) => b && Array.isArray(b.values) && b.values.length === d.categories.length && b.values.every((v) => num(v) && v >= 0));
  if (d.kind === 'cell') return ['animal', 'plant', 'bacterium'].includes(d.cell) && Array.isArray(d.parts);
  if (d.kind === 'magnify') return num(d.length_cm) && d.length_cm > 0 && num(d.magnification) && d.magnification > 0;
  if (d.kind === 'atom') return Array.isArray(d.shells) && d.shells.length >= 1 && d.shells.length <= 4 && d.shells.every((n) => num(n) && n >= 0 && n <= 18);
  if (d.kind === 'particles') return Array.isArray(d.boxes) && d.boxes.length >= 1 && d.boxes.length <= 4 && d.boxes.every((b) => b && Array.isArray(b.particles) && b.particles.length <= 12 && b.particles.every((x) => typeof x === 'string' && /^[A-D]{1,4}$/.test(x)));
  if (EXTRA[d.kind]) { try { return !!EXTRA[d.kind].ok(d); } catch (e) { return false; } }
  if (d.kind === 'bar' || d.kind === 'line') return Array.isArray(d.categories) && Array.isArray(d.values) && d.categories.length >= 2 && d.categories.length === d.values.length && d.values.every(num);
  return false;
}

export function diagramSVG(d) {
  if (!diagramOK(d)) return '';
  if (EXTRA[d.kind]) { try { return EXTRA[d.kind].svg(d); } catch (e) { return ''; } }
  if (d.kind === 'dotgrid') return gridSVG({ ...d, given: d.given || { segments: d.segments, shaded: d.shaded, labels: d.labels } }, { label: 'Dot grid' }); // a figure on a dot grid (Singapore papers)
  return ({ shape: shapeSVG, model: modelSVG, numberline: numberlineSVG, fraction: fractionSVG, clock: clockSVG, measure: measureSVG, dnl: dnlSVG, column: columnSVG, longdiv: longdivSVG, solid: solidSVG, circle: circleSVG, pie: pieSVG, band: bandSVG, placevalue: placevalueSVG, atom: atomSVG, particles: particlesSVG, cell: cellSVG, magnify: magnifySVG })[d.kind]?.(d) ?? chartSVG(d);
}

function shapeSVG(d) {
  const PAD = 34, W = 320;
  const all = [...d.shapes.flatMap((s) => s.points), ...(d.side_labels || []).flatMap((l) => [l.from, l.to]), ...(d.labels || []).map((l) => l.at)].filter(pt);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // the picture's height follows the shapes (no big empty bands above and below wide figures)
  const H = Math.round(Math.max(130, Math.min(260, (y1 - y0) / Math.max(1e-9, x1 - x0) * (W - 2 * PAD) + 2 * PAD)));
  const k = Math.min((W - 2 * PAD) / Math.max(1e-9, x1 - x0 || 1), (H - 2 * PAD) / Math.max(1e-9, y1 - y0 || 1));
  const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
  const X = (x) => ox + (x - x0) * k, Y = (y) => H - oy - (y - y0) * k; // y up, like maths
  const out = [];
  // a square grid behind (area by counting squares, shapes on a grid)
  if (d.grid && x1 - x0 <= 30 && y1 - y0 <= 30) {
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) out.push(`<line x1="${X(x)}" y1="${Y(Math.floor(y0))}" x2="${X(x)}" y2="${Y(Math.ceil(y1))}" stroke="${GRID}" stroke-width="1"/>`);
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) out.push(`<line x1="${X(Math.floor(x0))}" y1="${Y(y)}" x2="${X(Math.ceil(x1))}" y2="${Y(y)}" stroke="${GRID}" stroke-width="1"/>`);
  }
  const P = (p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`;
  for (const s of d.shapes) {
    const closed = s.closed !== false && s.points.length >= 3;
    out.push(`<path d="M${s.points.map(P).join(' L')}${closed ? ' Z' : ''}" fill="${s.shaded && closed ? SOFT : 'none'}"${d.grid ? ' fill-opacity="0.6"' : ''} stroke="${INK}" stroke-width="${s.dashed ? 1.3 : 1.8}" stroke-linejoin="round"${s.dashed ? ' stroke-dasharray="5 4"' : ''}/>`);
  }
  // angle arcs: at a vertex, between the rays to two other points, with the size or a letter
  for (const a of d.angles || []) {
    if (!pt(a.at) || !pt(a.from) || !pt(a.to)) continue;
    const c = [X(a.at[0]), Y(a.at[1])], u = Math.atan2(Y(a.from[1]) - c[1], X(a.from[0]) - c[0]), v = Math.atan2(Y(a.to[1]) - c[1], X(a.to[0]) - c[0]);
    let dv = v - u; while (dv <= -Math.PI) dv += 2 * Math.PI; while (dv > Math.PI) dv -= 2 * Math.PI;
    const r = 17, p1 = [c[0] + r * Math.cos(u), c[1] + r * Math.sin(u)], p2 = [c[0] + r * Math.cos(u + dv), c[1] + r * Math.sin(u + dv)], m = u + dv / 2;
    out.push(`<path d="M${p1[0].toFixed(1)} ${p1[1].toFixed(1)}A${r} ${r} 0 0 ${dv > 0 ? 1 : 0} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}" fill="none" stroke="#2F6FD6" stroke-width="1.5"/>`);
    if (a.text) out.push(`<text x="${(c[0] + 32 * Math.cos(m)).toFixed(1)}" y="${(c[1] + 32 * Math.sin(m) + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK}">${esc(String(a.text).slice(0, 8))}</text>`);
  }
  // equal-side marks: 1-3 short ticks across the middle of a side
  for (const t of d.ticks || []) {
    if (!pt(t.from) || !pt(t.to)) continue;
    const a = [X(t.from[0]), Y(t.from[1])], b = [X(t.to[0]), Y(t.to[1])], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, n = Math.max(1, Math.min(3, Math.round(t.count || 1)));
    for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 5, mx = (a[0] + b[0]) / 2 + ux * o, my = (a[1] + b[1]) / 2 + uy * o;
      out.push(`<path d="M${(mx - uy * 6).toFixed(1)} ${(my + ux * 6).toFixed(1)}L${(mx + uy * 6).toFixed(1)} ${(my - ux * 6).toFixed(1)}" stroke="${INK}" stroke-width="1.4"/>`); }
  }
  // right-angle marks at square corners of closed shapes
  if (d.right_angle_marks) for (const s of d.shapes) {
    if (s.closed === false || s.points.length < 3) continue;
    const n = s.points.length;
    // orientation of the shape (screen coordinates), so inside (reflex) corners get no mark
    const area = s.points.reduce((a, p, i) => { const q = s.points[(i + 1) % n]; return a + X(p[0]) * Y(q[1]) - X(q[0]) * Y(p[1]); }, 0);
    s.points.forEach((p, i) => {
      const a = s.points[(i + n - 1) % n], b = s.points[(i + 1) % n];
      const u = [X(a[0]) - X(p[0]), Y(a[1]) - Y(p[1])], v = [X(b[0]) - X(p[0]), Y(b[1]) - Y(p[1])];
      const lu = Math.hypot(...u), lv = Math.hypot(...v); if (!lu || !lv) return;
      if (Math.abs((u[0] * v[0] + u[1] * v[1]) / (lu * lv)) > 0.02) return;
      const turn = (X(p[0]) - X(a[0])) * (Y(b[1]) - Y(p[1])) - (Y(p[1]) - Y(a[1])) * (X(b[0]) - X(p[0]));
      if (turn * area < 0) return; // a reflex corner
      const m = 9, c = [X(p[0]), Y(p[1])], e1 = [c[0] + u[0] / lu * m, c[1] + u[1] / lu * m], e2 = [c[0] + v[0] / lv * m, c[1] + v[1] / lv * m];
      out.push(`<path d="M${e1[0].toFixed(1)} ${e1[1].toFixed(1)} L${(e1[0] + e2[0] - c[0]).toFixed(1)} ${(e1[1] + e2[1] - c[1]).toFixed(1)} L${e2[0].toFixed(1)} ${e2[1].toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
    });
  }
  // side labels sit just outside the middle of the side (away from the shapes' centre)
  const cx = X((x0 + x1) / 2), cy = Y((y0 + y1) / 2);
  for (const l of d.side_labels || []) {
    if (!pt(l.from) || !pt(l.to)) continue;
    const mx = (X(l.from[0]) + X(l.to[0])) / 2, my = (Y(l.from[1]) + Y(l.to[1])) / 2;
    let nx = -(Y(l.to[1]) - Y(l.from[1])), ny = X(l.to[0]) - X(l.from[0]); const ln = Math.hypot(nx, ny) || 1; nx /= ln; ny /= ln;
    // outward from the shape this side belongs to (not the middle of the whole picture, which puts the right side of a
    // left-hand shape inside it)
    const own = d.shapes.find((sh) => sh.points.some((q) => q[0] === l.from[0] && q[1] === l.from[1]) && sh.points.some((q) => q[0] === l.to[0] && q[1] === l.to[1]))
      || d.shapes.find((sh) => { const qx = sh.points.map((q) => q[0]), qy = sh.points.map((q) => q[1]); const mxx = (l.from[0] + l.to[0]) / 2, myy = (l.from[1] + l.to[1]) / 2; return mxx >= Math.min(...qx) && mxx <= Math.max(...qx) && myy >= Math.min(...qy) && myy <= Math.max(...qy); });
    const ccx = own ? own.points.reduce((a, q) => a + X(q[0]), 0) / own.points.length : cx, ccy = own ? own.points.reduce((a, q) => a + Y(q[1]), 0) / own.points.length : cy;
    if (nx * (mx - ccx) + ny * (my - ccy) < 0) { nx = -nx; ny = -ny; }
    // upright sides: text beside the line (start/end anchored); flat sides: centred above or below
    const side = Math.abs(nx) > 0.7, anchor = side ? (nx > 0 ? 'start' : 'end') : 'middle';
    const tx = side ? mx + nx * 7 : mx + nx * 12, ty = side ? my + ny * 7 + 4 : my + (ny > 0 ? 17 : -7);
    out.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-size="12.5" fill="${INK}">${esc(l.text)}</text>`);
  }
  for (const l of d.labels || []) if (pt(l.at)) out.push(`<text x="${X(l.at[0]).toFixed(1)}" y="${(Y(l.at[1]) + 4).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${INK}">${esc(l.text)}</text>`);
  if (d.not_to_scale) out.push(`<text x="${W - 4}" y="${H - 4}" text-anchor="end" font-size="10" font-style="italic" fill="#5B6478">Not drawn to scale</text>`);
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:420px" role="img" aria-label="Figure for this question">${out.join('')}</svg>`;
}

// a tidy axis: 0 to a round number, 4-6 steps of 1, 2, 5, 10, 20, 25, 50…
function niceAxis(max) {
  const raw = Math.max(1, max) / 5, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  return { step, top: Math.ceil(max / step) * step || step };
}

function chartSVG(d) {
  // 31 Dec 2026 (the visual check): room for long numbers on the axis, two-line category names, a title that fits
  const n = d.categories.length, W = Math.max(300, 46 * n + 70), H = 262, R = 12, T = d.title ? 28 : 12, B = 68;
  const hidden = new Set((d.hidden || []).filter(Number.isInteger));
  const { step, top } = niceAxis(Math.max(...d.values));
  const tickW = Math.max(...Array.from({ length: Math.round(top / step) + 1 }, (_, k) => String(+(k * step).toFixed(2)).length)), L = Math.max(50, 30 + tickW * 6.6);
  const Y = (v) => H - B - v / top * (H - B - T), bw = (W - L - R) / n;
  const out = [];
  for (let v = 0; v <= top + 1e-9; v += step) {
    out.push(`<line x1="${L}" y1="${Y(v).toFixed(1)}" x2="${W - R}" y2="${Y(v).toFixed(1)}" stroke="${GRID}" stroke-width="1"/>`);
    out.push(`<text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${INK}">${+v.toFixed(2)}</text>`);
  }
  const mid = (i) => L + bw * (i + 0.5);
  if (d.kind === 'bar') {
    d.values.forEach((v, i) => { if (!hidden.has(i)) out.push(`<rect x="${(mid(i) - bw * 0.32).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${(Y(0) - Y(v)).toFixed(1)}" fill="#7FA6E8" stroke="${INK}" stroke-width="1"/>`); });
  } else {
    const pts = d.values.map((v, i) => [i, v]).filter(([i]) => !hidden.has(i));
    out.push(`<path d="${pts.map(([i, v], k) => `${k ? 'L' : 'M'}${mid(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="#2F6FD6" stroke-width="2.2" stroke-linejoin="round"/>`);
    pts.forEach(([i, v]) => out.push(`<circle cx="${mid(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.2" fill="#2F6FD6"/>`));
  }
  out.push(`<path d="M${L} ${T - 4}V${H - B}H${W - R}" fill="none" stroke="${INK}" stroke-width="1.4"/>`);
  // category names wrap onto up to 3 lines (whole words), smaller type only if a word is still too wide
  const catText = (t, cx, y, w) => { const ws = String(t).slice(0, 40).split(/\s+/).filter(Boolean);
    for (const f of [11, 10, 9, 8]) { const cw = f * 0.58, L = []; let cur = '';
      ws.forEach((x) => { const nx = cur ? cur + ' ' + x : x; if (nx.length * cw <= w || !cur) cur = nx; else { L.push(cur); cur = x; } }); if (cur) L.push(cur);
      if (L.length <= 3 && L.every((l) => l.length * cw <= w)) return L.map((l, k) => `<text x="${cx.toFixed(1)}" y="${(y + k * (f + 1.5)).toFixed(1)}" text-anchor="middle" font-size="${f}" fill="${INK}">${esc(l)}</text>`).join(''); }
    return fitText(String(t).slice(0, 28), cx, y, w); };
  d.categories.forEach((c, i) => out.push(catText(c, mid(i), H - B + 18, bw - 4)));
  if (d.x_label) out.push(`<text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${INK}">${esc(d.x_label)}</text>`);
  if (d.y_label) out.push(`<text transform="translate(13 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="11.5" font-weight="600" fill="${INK}">${esc(d.y_label)}</text>`);
  if (d.title) { const fs = Math.max(9, Math.min(13, (W - 10) / (String(d.title).length * 0.6))); out.push(`<text x="${W / 2}" y="17" text-anchor="middle" font-size="${fs.toFixed(1)}" font-weight="700" fill="${INK}">${esc(d.title)}</text>`); }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${Math.min(640, W + 60)}px" role="img" aria-label="${esc(d.title || (d.kind === 'bar' ? 'Bar graph' : 'Line graph'))}">${out.join('')}</svg>`;
}

// text that must fit inside a width: one line, else two lines split at a space, else smaller (never spilling out)
function fitText(t, cx, cy, w) {
  const wid = (str, f) => str.length * f * 0.58;
  const T = (str, y, f) => `<text x="${cx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${f}" fill="${INK}">${esc(str)}</text>`;
  for (const f of [11.5, 10.5]) if (wid(t, f) <= w) return T(t, cy + f / 3, f);
  const sp = t.indexOf(' ');
  if (sp > 0) { const a = t.slice(0, sp), b = t.slice(sp + 1); for (const f of [10.5, 9.5, 8.5]) if (Math.max(wid(a, f), wid(b, f)) <= w) return T(a, cy - f * 0.2, f) + T(b, cy + f * 0.85, f); }
  const f = Math.max(7, Math.min(11.5, w / (t.length * 0.58)));
  return T(t, cy + f / 3, +f.toFixed(1));
}
// The bar model: one row per bar (label on the left), parts drawn to scale, braces above/below a row or on the right
// across several rows (a total).
function modelSVG(d) {
  const braces = (d.braces || []).filter((b) => b && Array.isArray(b.rows) && b.text);
  const right = braces.some((b) => b.side === 'right');
  const W = 380, LW = Math.max(70, 18 + 8.2 * Math.max(...d.bars.map((b) => String(b.label || '').slice(0, 12).length))), RW = right ? 66 : 14, BH = 30, GAP = 12, BR = 28;
  const total = (b) => b.parts.reduce((a, p) => a + p.size, 0);
  const k = (W - LW - RW) / Math.max(...d.bars.map(total));
  const out = [], rowY = [];
  let y = 8;
  d.bars.forEach((b, i) => {
    if (braces.some((x) => x.side === 'above' && x.rows[0] === i)) y += BR;
    rowY[i] = y; y += BH;
    if (braces.some((x) => x.side === 'below' && (x.rows[1] ?? x.rows[0]) === i)) y += BR;
    y += GAP;
  });
  const H = y;
  d.bars.forEach((b, i) => {
    const yy = rowY[i];
    out.push(`<text x="${LW - 8}" y="${yy + BH / 2 + 4}" text-anchor="end" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(b.label || '').slice(0, 12))}</text>`);
    let x = LW;
    for (const p of b.parts) {
      const w = p.size * k;
      out.push(`<rect x="${x.toFixed(1)}" y="${yy}" width="${w.toFixed(1)}" height="${BH}" fill="${p.shaded ? SOFT : '#fff'}" stroke="${INK}" stroke-width="1.4"/>`);
      if (p.text) out.push(fitText(String(p.text).slice(0, 14), x + w / 2, yy + BH / 2, w - 4));
      x += w;
    }
  });
  const hBrace = (x1, x2, yb, dir) => { const m = (x1 + x2) / 2, r = Math.min(6, (x2 - x1) / 4), e = yb + dir * 6, t = yb + dir * 11;
    return `M${x1} ${yb} Q${x1} ${e} ${x1 + r} ${e} L${m - r} ${e} Q${m} ${e} ${m} ${t} Q${m} ${e} ${m + r} ${e} L${x2 - r} ${e} Q${x2} ${e} ${x2} ${yb}`; };
  for (const b of braces) {
    const r0 = Math.max(0, Math.min(d.bars.length - 1, b.rows[0])), r1 = Math.max(r0, Math.min(d.bars.length - 1, b.rows[1] ?? r0));
    if (b.side === 'right') {
      const x = LW + Math.max(...d.bars.slice(r0, r1 + 1).map(total)) * k + 6, y1 = rowY[r0], y2 = rowY[r1] + BH, m = (y1 + y2) / 2;
      out.push(`<path d="M${x} ${y1} Q${x + 6} ${y1} ${x + 6} ${y1 + 6} L${x + 6} ${m - 6} Q${x + 6} ${m} ${x + 11} ${m} Q${x + 6} ${m} ${x + 6} ${m + 6} L${x + 6} ${y2 - 6} Q${x + 6} ${y2} ${x} ${y2}" fill="none" stroke="${INK}" stroke-width="1.3"/>`);
      out.push(`<text x="${x + 15}" y="${m + 4}" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(b.text).slice(0, 14))}</text>`);
      continue;
    }
    if (!num(b.start) || !num(b.end) || b.end <= b.start) continue;
    const up = b.side !== 'below', row = up ? r0 : r1, yb = up ? rowY[row] - 3 : rowY[row] + BH + 3, dir = up ? -1 : 1;
    const x1 = LW + b.start * k, x2 = LW + b.end * k;
    out.push(`<path d="${hBrace(x1, x2, yb, dir)}" fill="none" stroke="${INK}" stroke-width="1.3"/>`);
    out.push(`<text x="${((x1 + x2) / 2).toFixed(1)}" y="${up ? yb - 14 : yb + 22}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(b.text).slice(0, 16))}</text>`);
  }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:460px" role="img" aria-label="Bar model">${out.join('')}</svg>`;
}

// ---------- number lines, fraction bars, clocks, measuring instruments (2 Dec 2026) ----------
// numberline: { start, end, step, minor (small divisions per step), number_labels: 'all'|'ends'|'none', tick_labels: [text per major tick], points: [{ at, text }] }
// fraction:   { fractions: [{ parts, shaded, label }] }   (every bar is the same whole)
// clock:      { hour, minute }
// measure:    { instrument: 'ruler'|'jug'|'thermometer'|'scale', min, max, step, minor, value, unit, start, label }
const fmt = (v) => String(+(+v).toFixed(6));
const majors = (a, b, st) => { const out = []; if (!(st > 0)) return out; const n = Math.round((b - a) / st); for (let i = 0; i <= n && i <= 60; i++) out.push(a + i * st); return out; };

function numberlineSVG(d) {
  const W = 420, H = 96, L = 24, R = 24, Yl = 54;
  const X = (v) => L + (v - d.start) / (d.end - d.start) * (W - L - R);
  const out = [`<path d="M${L - 10} ${Yl}H${W - R + 10}" stroke="${INK}" stroke-width="1.6"/>`,
    `<path d="M${W - R + 4} ${Yl - 5}L${W - R + 12} ${Yl}L${W - R + 4} ${Yl + 5}" fill="none" stroke="${INK}" stroke-width="1.6"/>`];
  const M = majors(d.start, d.end, d.step), minor = Math.max(0, Math.min(10, Math.round(d.minor || 0)));
  M.forEach((v, i) => {
    out.push(`<path d="M${X(v).toFixed(1)} ${Yl - 9}V${Yl + 9}" stroke="${INK}" stroke-width="1.5"/>`);
    const lab = Array.isArray(d.tick_labels) && d.tick_labels[i] != null ? String(d.tick_labels[i])
      : d.number_labels === 'none' ? '' : d.number_labels === 'ends' && i && i < M.length - 1 ? '' : fmt(v);
    if (lab) out.push(`<text x="${X(v).toFixed(1)}" y="${Yl + 26}" text-anchor="middle" font-size="12" fill="${INK}">${esc(lab.slice(0, 8))}</text>`);
    if (minor > 1 && i < M.length - 1) for (let k = 1; k < minor; k++) { const x = X(v + k * d.step / minor); out.push(`<path d="M${x.toFixed(1)} ${Yl - 5}V${Yl + 5}" stroke="${INK}" stroke-width="1"/>`); }
  });
  for (const p of d.points || []) if (num(p.at)) {
    const x = X(p.at);
    out.push(`<path d="M${x.toFixed(1)} ${Yl - 30}V${Yl - 13}M${(x - 4).toFixed(1)} ${Yl - 18}L${x.toFixed(1)} ${Yl - 12}L${(x + 4).toFixed(1)} ${Yl - 18}" fill="none" stroke="#2F6FD6" stroke-width="1.6"/>`);
    out.push(`<text x="${x.toFixed(1)}" y="${Yl - 35}" text-anchor="middle" font-size="13" font-weight="700" fill="${INK}">${esc(String(p.text || '').slice(0, 8))}</text>`);
  }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:480px" role="img" aria-label="Number line">${out.join('')}</svg>`;
}

function fractionSVG(d) {
  const W = 380, LW = 64, BH = 30, GAP = 12, out = [];
  d.fractions.forEach((b, i) => {
    const y = 8 + i * (BH + GAP), n = Math.max(1, Math.min(24, Math.round(b.parts))), w = (W - LW - 10) / n, sh = Math.max(0, Math.min(n, Math.round(b.shaded || 0)));
    out.push(`<text x="${LW - 8}" y="${y + BH / 2 + 4}" text-anchor="end" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(b.label || '').slice(0, 10))}</text>`);
    for (let k = 0; k < n; k++) out.push(`<rect x="${(LW + k * w).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${BH}" fill="${k < sh ? '#7FA6E8' : '#fff'}" stroke="${INK}" stroke-width="1.4"/>`);
  });
  const H = 8 + d.fractions.length * (BH + GAP);
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:440px" role="img" aria-label="Fraction bars">${out.join('')}</svg>`;
}

function clockSVG(d) {
  const S = 200, c = S / 2, r = 86, out = [`<circle cx="${c}" cy="${c}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="2.5"/>`];
  for (let k = 0; k < 60; k++) {
    const a = k * Math.PI / 30, big = k % 5 === 0, r1 = big ? r - 9 : r - 5;
    out.push(`<path d="M${(c + Math.sin(a) * r1).toFixed(1)} ${(c - Math.cos(a) * r1).toFixed(1)}L${(c + Math.sin(a) * (r - 1)).toFixed(1)} ${(c - Math.cos(a) * (r - 1)).toFixed(1)}" stroke="${INK}" stroke-width="${big ? 2 : 1}"/>`);
  }
  for (let h = 1; h <= 12; h++) { const a = h * Math.PI / 6; out.push(`<text x="${(c + Math.sin(a) * (r - 22)).toFixed(1)}" y="${(c - Math.cos(a) * (r - 22) + 5).toFixed(1)}" text-anchor="middle" font-size="15" font-weight="600" fill="${INK}">${h}</text>`); }
  const hand = (deg, len, wdt) => { const a = deg * Math.PI / 180; return `<path d="M${c} ${c}L${(c + Math.sin(a) * len).toFixed(1)} ${(c - Math.cos(a) * len).toFixed(1)}" stroke="${INK}" stroke-width="${wdt}" stroke-linecap="round"/>`; };
  out.push(hand(((d.hour % 12) + d.minute / 60) * 30, r * 0.5, 5), hand(d.minute * 6, r * 0.78, 3), `<circle cx="${c}" cy="${c}" r="4.5" fill="${INK}"/>`);
  return `<svg class="qdiag" viewBox="0 0 ${S} ${S}" width="100%" style="max-width:240px" role="img" aria-label="Clock">${out.join('')}</svg>`;
}

function measureSVG(d) {
  const M = majors(d.min, d.max, d.step), minor = Math.max(0, Math.min(10, Math.round(d.minor || 0))), unit = esc(String(d.unit || '').slice(0, 8));
  const ticks = []; M.forEach((v, i) => { ticks.push([v, true]); if (minor > 1 && i < M.length - 1) for (let k = 1; k < minor; k++) ticks.push([v + k * d.step / minor, false]); });
  const f = (v) => (v - d.min) / (d.max - d.min), out = [];
  if (d.instrument === 'ruler') {
    const W = 440, H = 120, L = 20, R = 20, top = 62, X = (v) => L + f(v) * (W - L - R);
    out.push(`<rect x="${L - 10}" y="${top}" width="${W - L - R + 20}" height="44" rx="3" fill="#FFF6D6" stroke="${INK}" stroke-width="1.4"/>`);
    for (const [v, big] of ticks) out.push(`<path d="M${X(v).toFixed(1)} ${top}V${top + (big ? 14 : 8)}" stroke="${INK}" stroke-width="${big ? 1.4 : 1}"/>`);
    M.forEach((v) => out.push(`<text x="${X(v).toFixed(1)}" y="${top + 28}" text-anchor="middle" font-size="11" fill="${INK}">${fmt(v)}</text>`));
    if (unit) out.push(`<text x="${W - R}" y="${top + 40}" text-anchor="end" font-size="10.5" fill="${INK}">${unit}</text>`);
    const s = num(d.start) ? d.start : d.min;
    out.push(`<rect x="${X(s).toFixed(1)}" y="${top - 26}" width="${(X(d.value) - X(s)).toFixed(1)}" height="18" rx="9" fill="#7FA6E8" stroke="${INK}" stroke-width="1.3"/>`);
    out.push(`<path d="M${X(s).toFixed(1)} ${top - 8}V${top}M${X(d.value).toFixed(1)} ${top - 8}V${top}" stroke="${INK}" stroke-dasharray="2 2"/>`);
    if (d.label) out.push(`<text x="${((X(s) + X(d.value)) / 2).toFixed(1)}" y="${top - 32}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK}">${esc(String(d.label).slice(0, 20))}</text>`);
    return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:500px" role="img" aria-label="Ruler">${out.join('')}</svg>`;
  }
  if (d.instrument === 'jug' || d.instrument === 'thermometer') {
    const jug = d.instrument === 'jug', W = 220, H = 280, top = 30, bot = jug ? 250 : 220, x0 = jug ? 70 : 96, w = jug ? 90 : 18;
    const Y = (v) => bot - f(v) * (bot - top);
    if (jug) {
      out.push(`<rect x="${x0}" y="${Y(d.value).toFixed(1)}" width="${w}" height="${(bot - Y(d.value)).toFixed(1)}" fill="#BFE0F7"/>`);
      out.push(`<path d="M${x0} ${top - 12}V${bot}H${x0 + w}V${top - 12}M${x0 + w} ${top + 20}c34 0 34 90 0 90" fill="none" stroke="${INK}" stroke-width="2"/>`);
    } else {
      out.push(`<rect x="${x0}" y="${top - 12}" width="${w}" height="${bot - top + 12}" rx="9" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="${x0 + w / 2}" cy="${bot + 16}" r="17" fill="#E2554B" stroke="${INK}" stroke-width="2"/>`);
      out.push(`<rect x="${x0 + 5}" y="${Y(d.value).toFixed(1)}" width="${w - 10}" height="${(bot + 6 - Y(d.value)).toFixed(1)}" fill="#E2554B"/>`);
    }
    const tx = jug ? x0 : x0 + w;
    for (const [v, big] of ticks) out.push(`<path d="M${tx} ${Y(v).toFixed(1)}h${(jug ? 1 : 1) * (big ? 14 : 8)}" stroke="${INK}" stroke-width="${big ? 1.4 : 1}"/>`);
    M.forEach((v) => out.push(`<text x="${jug ? x0 - 6 : x0 + w + 20}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="${jug ? 'end' : 'start'}" font-size="11" fill="${INK}">${fmt(v)}</text>`));
    if (unit) out.push(`<text x="${jug ? x0 - 6 : x0 + w + 20}" y="${top - 16}" text-anchor="${jug ? 'end' : 'start'}" font-size="11.5" font-weight="600" fill="${INK}">${unit}</text>`);
    return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:260px" role="img" aria-label="${jug ? 'Measuring jug' : 'Thermometer'}">${out.join('')}</svg>`;
  }
  // weighing scale: a dial, 0 at the top, going clockwise once round
  const S = 220, c = S / 2, r = 90, A = (v) => f(v) * 2 * Math.PI * 0.9;
  out.push(`<circle cx="${c}" cy="${c}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="2.5"/>`);
  for (const [v, big] of ticks) { const a = A(v), r1 = r - (big ? 12 : 7); out.push(`<path d="M${(c + Math.sin(a) * r1).toFixed(1)} ${(c - Math.cos(a) * r1).toFixed(1)}L${(c + Math.sin(a) * (r - 2)).toFixed(1)} ${(c - Math.cos(a) * (r - 2)).toFixed(1)}" stroke="${INK}" stroke-width="${big ? 1.6 : 1}"/>`); }
  M.forEach((v) => { const a = A(v); out.push(`<text x="${(c + Math.sin(a) * (r - 25)).toFixed(1)}" y="${(c - Math.cos(a) * (r - 25) + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="${INK}">${fmt(v)}</text>`); });
  const a = A(d.value);
  out.push(`<path d="M${c} ${c}L${(c + Math.sin(a) * (r - 14)).toFixed(1)} ${(c - Math.cos(a) * (r - 14)).toFixed(1)}" stroke="#E2554B" stroke-width="3" stroke-linecap="round"/><circle cx="${c}" cy="${c}" r="5" fill="${INK}"/>`);
  if (unit) out.push(`<text x="${S - 4}" y="${S - 6}" text-anchor="end" font-size="13" font-weight="600" fill="${INK}">${unit}</text>`);
  return `<svg class="qdiag" viewBox="0 0 ${S} ${S}" width="100%" style="max-width:260px" role="img" aria-label="Weighing scale">${out.join('')}</svg>`;
}

// ---------- double number lines, column sums, solids, circles, pie and band graphs (2 Dec 2026) ----------
// dnl:     { top_label, bottom_label, end, step, points: [{ at, top, bottom }] }   two quantities on parallel lines
// column:  { lines: [{ text, sign, rule }] }                                      a sum written in vertical form
// longdiv: { divisor, dividend, quotient, steps: [{ text, rule }] }
// solid:   { shape: 'cuboid'|'blocks'|'prism'|'cylinder', length, width, height, labels: {length, width, height},
//            blocks: [{ x, y, z, l, w, h }], edge_labels: [{ from: [x,y,z], to: [x,y,z], text }], radius, dims: { length, width, height, radius } }
// circle:  { radius_label, show: 'radius'|'diameter'|'none', sectors, polygon, sector_labels: [{ angle, text }] }
// pie:     { title, categories, values }          band: { title, categories, bands: [{ label, values }] }
const COLS = ['#7FA6E8', '#F2B66D', '#8FD3A8', '#E9909B', '#B59BE0', '#9CCFE0', '#E7D27A', '#C9C9C9'];
// a category named after a colour is drawn in that colour (a "Red" slice is red)
const NAMED = { red: '#E2554B', blue: '#5B8DEF', green: '#5DBB7A', yellow: '#F2D24B', orange: '#F29A4B', purple: '#9B6FD6', pink: '#EF8FB8', black: '#444', white: '#FFFFFF', grey: '#BBBBBB', gray: '#BBBBBB', brown: '#A0703C' };
const colOf = (name, i) => NAMED[String(name || '').trim().toLowerCase()] || COLS[i % 8];

function dnlSVG(d) {
  const W = 360, L = 84, R = 22, y1 = 42, y2 = 88, H = 122;
  const pts = (d.points || []).filter((p) => num(p.at));
  const end = num(d.end) && d.end > 0 ? d.end : Math.max(1, ...pts.map((p) => p.at));
  const X = (v) => L + v / end * (W - L - R), out = [];
  out.push(`<rect x="${L}" y="${y1 - 9}" width="${W - L - R}" height="12" fill="${SOFT}" stroke="${INK}" stroke-width="1.2"/>`);
  out.push(`<path d="M${L} ${y2}H${W - R + 8}" stroke="${INK}" stroke-width="1.6"/>`);
  if (num(d.step) && d.step > 0 && end / d.step <= 40) for (let v = 0; v <= end + 1e-9; v += d.step) out.push(`<path d="M${X(v).toFixed(1)} ${y2 - 4}V${y2 + 4}" stroke="${INK}" stroke-width="1"/>`);
  out.push(`<text x="${L - 8}" y="${y1}" text-anchor="end" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(d.top_label || '').slice(0, 16))}</text>`);
  out.push(`<text x="${L - 8}" y="${y2 + 4}" text-anchor="end" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(d.bottom_label || '').slice(0, 16))}</text>`);
  for (const p of [{ at: 0, top: '0', bottom: '0' }, ...pts]) {
    const x = X(p.at).toFixed(1);
    out.push(`<path d="M${x} ${y1 - 12}V${y2 + 6}" stroke="${INK}" stroke-width="1" stroke-dasharray="${p.at ? '3 3' : ''}"/>`);
    if (p.top != null && p.top !== '') out.push(`<text x="${x}" y="${y1 - 16}" text-anchor="middle" font-size="14" font-weight="${p.top === '?' ? 700 : 400}" fill="${INK}">${esc(String(p.top).slice(0, 10))}</text>`);
    if (p.bottom != null && p.bottom !== '') out.push(`<text x="${x}" y="${y2 + 20}" text-anchor="middle" font-size="14" font-weight="${p.bottom === '?' ? 700 : 400}" fill="${INK}">${esc(String(p.bottom).slice(0, 10))}</text>`);
  }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:500px" role="img" aria-label="Double number line">${out.join('')}</svg>`;
}

// vertical sums in a grid of digit cells, right-aligned; "?" or "□" shows as an empty box
const cellRow = (s) => [...String(s)].filter((c) => c !== ' ');
function digitCells(chars, xRight, y, cw, out) {
  chars.slice().reverse().forEach((c, i) => {
    const x = xRight - (i + 1) * cw;
    if (c === '?' || c === '□') out.push(`<rect x="${x + 3}" y="${y - 17}" width="${cw - 6}" height="22" rx="3" fill="#fff" stroke="#2F6FD6" stroke-width="1.4"/>`);
    else out.push(`<text x="${x + cw / 2}" y="${y}" text-anchor="middle" font-size="19" font-family="ui-monospace,Menlo,Consolas,monospace" fill="${INK}">${esc(c)}</text>`);
  });
}
function columnSVG(d) {
  const lines = d.lines.slice(0, 10), cw = 20, width = Math.max(...lines.map((l) => cellRow(l.text).length)) + 1;
  const W = width * cw + 30, xr = W - 10, out = [];
  let y = 28;
  for (const l of lines) {
    if (l.sign) out.push(`<text x="${xr - width * cw + cw / 2}" y="${y}" text-anchor="middle" font-size="19" fill="${INK}">${esc(String(l.sign).slice(0, 1))}</text>`);
    digitCells(cellRow(l.text), xr, y, cw, out);
    if (l.rule) out.push(`<path d="M${xr - width * cw} ${y + 7}H${xr}" stroke="${INK}" stroke-width="1.6"/>`);
    y += 30;
  }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${y - 8}" width="100%" style="max-width:${W * 1.4}px" role="img" aria-label="Sum in vertical form">${out.join('')}</svg>`;
}
function longdivSVG(d) {
  const cw = 20, dv = cellRow(d.divisor), dd = cellRow(d.dividend), q = cellRow(d.quotient || ''), steps = (d.steps || []).slice(0, 10);
  const x0 = dv.length * cw + 16, W = x0 + (dd.length + 1) * cw + 10, xr = x0 + dd.length * cw + 6, out = [];
  digitCells(q, xr, 26, cw, out);
  out.push(`<path d="M${x0 - 4} ${36}H${xr + 4}M${x0 - 4} 36q8 14 0 28" fill="none" stroke="${INK}" stroke-width="1.6"/>`);
  digitCells(dv, x0 - 8, 58, cw, out); digitCells(dd, xr, 58, cw, out);
  let y = 88;
  for (const s of steps) { digitCells(cellRow(s.text), xr - (s.shift || 0) * cw, y, cw, out); if (s.rule) out.push(`<path d="M${xr - (s.shift || 0) * cw - cellRow(s.text).length * cw - 4} ${y + 7}H${xr - (s.shift || 0) * cw + 2}" stroke="${INK}" stroke-width="1.4"/>`); y += 30; }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${y - 8}" width="100%" style="max-width:${W * 1.4}px" role="img" aria-label="Long division">${out.join('')}</svg>`;
}

// solids in oblique view: depth drawn up and to the right at half scale
function solidSVG(d) {
  const out = [], K = 0.5, C = Math.cos(Math.PI / 6), S = Math.sin(Math.PI / 6);
  const pj = (x, y, z) => [x + z * K * C, y + z * K * S]; // y up
  let polys = [], labels = [];
  const box = (b) => {
    const { x, y, z, l, w, h } = b, P = (a, bb, c) => pj(x + a, y + bb, z + c);
    // visible faces: front (z=0), top (y=h), right (x=l); painted back to front
    polys.push({ k: -(z + w) - y * 0.01 + x * 0.001, faces: [[P(0, 0, 0), P(l, 0, 0), P(l, h, 0), P(0, h, 0)], [P(0, h, 0), P(l, h, 0), P(l, h, w), P(0, h, w)], [P(l, 0, 0), P(l, 0, w), P(l, h, w), P(l, h, 0)]],
      hidden: [[P(0, 0, w), P(l, 0, w)], [P(0, 0, w), P(0, h, w)], [P(0, 0, 0), P(0, 0, w)]] });
  };
  if (d.shape === 'cuboid' || d.shape === 'blocks') {
    const blocks = d.shape === 'cuboid' ? [{ x: 0, y: 0, z: 0, l: d.length, w: d.width, h: d.height }] : d.blocks;
    blocks.forEach(box);
    if (d.shape === 'cuboid') {
      const lb = d.dims || {};
      labels.push([[0, 0, 0], [d.length, 0, 0], lb.length ?? '', 'below'], [[d.length, 0, 0], [d.length, 0, d.width], lb.width ?? '', 'right'], [[d.length, 0, d.width], [d.length, d.height, d.width], lb.height ?? '', 'right']);
    }
  } else if (d.shape === 'prism') { // triangular prism lying on a rectangle: base triangle width × height, length going back
    const b = d.width, h = d.height, L = d.length, A = pj(0, 0, 0), B = pj(b, 0, 0), T = pj(b / 2, h, 0), A2 = pj(0, 0, L), B2 = pj(b, 0, L), T2 = pj(b / 2, h, L);
    polys.push({ k: 0, faces: [[B, B2, T2, T], [A, B, T]], hidden: [[A, A2], [A2, B2], [A2, T2]] });
    const lb = d.dims || {};
    labels.push([[0, 0, 0], [b, 0, 0], lb.width ?? '', 'below'], [[b, 0, 0], [b, 0, L], lb.length ?? '', 'right'], [[b / 2, 0, 0], [b / 2, h, 0], lb.height ?? '', 'inside']);
  }
  const all = [];
  if (d.shape === 'cylinder') {
    const r = d.radius, h = d.height, ry = r * 0.35, W = 260, H = 240, k = Math.min(170 / (2 * r), 170 / (h + 2 * ry)), cx = W / 2, top = (H - (h + 2 * ry) * k) / 2 + ry * k, bot = top + h * k;
    out.push(`<path d="M${cx - r * k} ${top}V${bot}A${r * k} ${ry * k} 0 0 0 ${cx + r * k} ${bot}V${top}" fill="#fff" stroke="${INK}" stroke-width="1.8"/>`);
    out.push(`<path d="M${cx - r * k} ${bot}A${r * k} ${ry * k} 0 0 1 ${cx + r * k} ${bot}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 3"/>`);
    out.push(`<ellipse cx="${cx}" cy="${top}" rx="${r * k}" ry="${ry * k}" fill="${SOFT}" stroke="${INK}" stroke-width="1.8"/>`);
    const lb = d.dims || {};
    if (lb.radius) out.push(`<path d="M${cx} ${top}H${cx + r * k}" stroke="${INK}" stroke-width="1.2"/><circle cx="${cx}" cy="${top}" r="2.5" fill="${INK}"/><text x="${cx + r * k / 2}" y="${top - 6}" text-anchor="middle" font-size="12.5" fill="${INK}">${esc(lb.radius)}</text>`);
    if (lb.height) out.push(`<text x="${cx + r * k + 8}" y="${(top + bot) / 2 + 4}" font-size="12.5" fill="${INK}">${esc(lb.height)}</text>`);
    return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:300px" role="img" aria-label="Cylinder">${out.join('')}</svg>`;
  }
  for (const p of polys) for (const f of p.faces) all.push(...f); for (const p of polys) for (const s of p.hidden) all.push(...s);
  for (const e of d.edge_labels || []) if (Array.isArray(e.from) && Array.isArray(e.to)) { labels.push([e.from, e.to, e.text, 'auto']); }
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = 320, H = 240, PAD = 40, k = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (H - 2 * PAD) / (y1 - y0 || 1));
  const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
  const X = (p) => (ox + (p[0] - x0) * k).toFixed(1), Y = (p) => (H - oy - (p[1] - y0) * k).toFixed(1);
  polys.sort((a, b) => a.k - b.k).forEach((p) => p.faces.forEach((f, i) => out.push(`<path d="M${f.map((q) => `${X(q)} ${Y(q)}`).join(' L')} Z" fill="${['#fff', SOFT, '#E3ECFB'][i] || '#fff'}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`)));
  // hidden edges dashed on top (a single solid; joined blocks would show inner edges, so not for those)
  if (d.shape !== 'blocks') for (const p of polys) for (const s of p.hidden) out.push(`<path d="M${X(s[0])} ${Y(s[0])}L${X(s[1])} ${Y(s[1])}" stroke="${INK}" stroke-width="1.1" stroke-dasharray="4 3"/>`);
  if (d.shape === 'prism') { const a = pj(d.width / 2, 0, 0), b = pj(d.width / 2, d.height, 0); out.push(`<path d="M${X(a)} ${Y(a)}L${X(b)} ${Y(b)}" stroke="${INK}" stroke-width="1.1" stroke-dasharray="4 3"/>`); }
  const cx = W / 2, cy = H / 2;
  for (const [a, b, text, side] of labels) {
    if (!text) continue;
    const A = pj(...a), B = pj(...b), mx = (+X(A) + +X(B)) / 2, my = (+Y(A) + +Y(B)) / 2;
    const dx = side === 'below' ? 0 : side === 'right' ? 12 : side === 'inside' ? 6 : (mx > cx ? 12 : -12), dy = side === 'below' ? 18 : side === 'auto' ? (my > cy ? 16 : -8) : 4;
    out.push(`<text x="${(mx + dx).toFixed(1)}" y="${(my + dy).toFixed(1)}" text-anchor="${side === 'below' ? 'middle' : dx < 0 ? 'end' : 'start'}" font-size="12.5" fill="${INK}">${esc(String(text).slice(0, 12))}</text>`);
  }
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:380px" role="img" aria-label="Solid">${out.join('')}</svg>`;
}

function circleSVG(d) {
  const S = 240, c = S / 2, r = 90, out = [`<circle cx="${c}" cy="${c}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="2"/>`, `<circle cx="${c}" cy="${c}" r="2.8" fill="${INK}"/>`];
  const at = (deg, rr = r) => [c + Math.sin(deg * Math.PI / 180) * rr, c - Math.cos(deg * Math.PI / 180) * rr];
  const n = Math.round(d.sectors || 0), pg = Math.round(d.polygon || 0);
  if (n >= 2) for (let i = 0; i < n; i++) { const [x, y] = at(i * 360 / n); out.push(`<path d="M${c} ${c}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>`); }
  if (pg >= 3) out.push(`<path d="M${Array.from({ length: pg }, (_, i) => at(i * 360 / pg).map((v) => v.toFixed(1)).join(' ')).join(' L')} Z" fill="none" stroke="#2F6FD6" stroke-width="1.8"/>`);
  if (d.show === 'radius') { const [x, y] = at(90); out.push(`<path d="M${c} ${c}L${x} ${y}" stroke="#2F6FD6" stroke-width="2"/>`); }
  if (d.show === 'diameter') { const [x1, y1] = at(270), [x2, y2] = at(90); out.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#2F6FD6" stroke-width="2"/>`); }
  if (d.radius_label && d.show !== 'none') out.push(`<text x="${d.show === 'radius' ? c + r / 2 : c}" y="${c - 8}" text-anchor="middle" font-size="13" font-weight="600" fill="${INK}">${esc(String(d.radius_label).slice(0, 12))}</text>`);
  for (const l of d.sector_labels || []) if (num(l.angle)) { const [x, y] = at(l.angle, r * 0.55); out.push(`<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${INK}">${esc(String(l.text || '').slice(0, 8))}</text>`); }
  return `<svg class="qdiag" viewBox="0 0 ${S} ${S}" width="100%" style="max-width:280px" role="img" aria-label="Circle">${out.join('')}</svg>`;
}

function pieSVG(d) {
  const S = 260, c = 130, r = 96, tot = d.values.reduce((a, v) => a + v, 0) || 1, out = [];
  let a0 = 0;
  d.values.forEach((v, i) => {
    const a1 = a0 + v / tot * 360, P = (a, rr = r) => [c + Math.sin(a * Math.PI / 180) * rr, c + 14 - Math.cos(a * Math.PI / 180) * rr];
    const [x0, y0] = P(a0), [x1, y1] = P(a1), [lx, ly] = P((a0 + a1) / 2, r * 0.62);
    out.push(v / tot >= 0.999 ? `<circle cx="${c}" cy="${c + 14}" r="${r}" fill="${colOf(d.categories[i], i)}" stroke="${INK}" stroke-width="1.3"/>`
      : `<path d="M${c} ${c + 14}L${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}Z" fill="${colOf(d.categories[i], i)}" stroke="${INK}" stroke-width="1.3"/>`);
    out.push(`<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${INK}">${esc(String(d.categories[i]).slice(0, 12))}</text>`);
    a0 = a1;
  });
  if (d.title) out.push(`<text x="${c}" y="14" text-anchor="middle" font-size="13" font-weight="700" fill="${INK}">${esc(d.title)}</text>`);
  return `<svg class="qdiag" viewBox="0 0 ${S} ${S + 16}" width="100%" style="max-width:300px" role="img" aria-label="${esc(d.title || 'Pie chart')}">${out.join('')}</svg>`;
}

function bandSVG(d) {
  const W = 440, L = 70, R = 14, BH = 34, top = d.title ? 46 : 26, out = [];
  const X = (p) => L + p / 100 * (W - L - R);
  for (let p = 0; p <= 100; p += 10) out.push(`<text x="${X(p).toFixed(1)}" y="${top - 8}" text-anchor="middle" font-size="10" fill="${INK}">${p}</text><path d="M${X(p).toFixed(1)} ${top - 4}V${top}" stroke="${INK}"/>`);
  d.bands.forEach((b, i) => {
    const y = top + i * (BH + 14), tot = b.values.reduce((a, v) => a + v, 0) || 1; let p0 = 0;
    out.push(`<text x="${L - 8}" y="${y + BH / 2 + 4}" text-anchor="end" font-size="12" font-weight="600" fill="${INK}">${esc(String(b.label || '').slice(0, 10))}</text>`);
    b.values.forEach((v, k) => { const p1 = p0 + v / tot * 100, w = X(p1) - X(p0);
      out.push(`<rect x="${X(p0).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${BH}" fill="${colOf(d.categories[k], k)}" stroke="${INK}" stroke-width="1.2"/>`);
      if (w > 30) out.push(`<text x="${(X(p0) + w / 2).toFixed(1)}" y="${y + BH / 2 + 4}" text-anchor="middle" font-size="10.5" fill="${INK}">${esc(String(d.categories[k] || '').slice(0, Math.max(3, Math.floor(w / 6))))}</text>`);
      p0 = p1; });
  });
  if (d.title) out.push(`<text x="${(L + W - R) / 2}" y="16" text-anchor="middle" font-size="13" font-weight="700" fill="${INK}">${esc(d.title)}</text>`);
  const H = top + d.bands.length * (BH + 14);
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:500px" role="img" aria-label="${esc(d.title || 'Band graph')}">${out.join('')}</svg>`;
}

// place value chart: { columns: ['Thousands', 'Hundreds', 'Tens', 'Ones', 'Tenths'], counts: [1, 4, 5, 6, 0], show: 'counters'|'digits', hidden: [index] }
function placevalueSVG(d) {
  const n = d.columns.length, cw = Math.max(64, Math.min(90, 420 / n)), W = n * cw + 2, H = 150, out = [];
  const hid = new Set(d.hidden || []);
  d.columns.forEach((c, i) => {
    const x = 1 + i * cw;
    out.push(`<rect x="${x}" y="1" width="${cw}" height="28" fill="${SOFT}" stroke="${INK}" stroke-width="1.2"/><rect x="${x}" y="29" width="${cw}" height="${H - 30}" fill="#fff" stroke="${INK}" stroke-width="1.2"/>`);
    out.push(`<text x="${x + cw / 2}" y="20" text-anchor="middle" font-size="${String(c).length > 9 ? 10 : 11.5}" font-weight="600" fill="${INK}">${esc(String(c).slice(0, 12))}</text>`);
    const k = Math.max(0, Math.min(9, Math.round(d.counts[i] || 0)));
    if (hid.has(i)) { out.push(`<text x="${x + cw / 2}" y="${29 + (H - 30) / 2 + 8}" text-anchor="middle" font-size="24" font-weight="700" fill="#2F6FD6">?</text>`); return; }
    if (d.show === 'digits') { out.push(`<text x="${x + cw / 2}" y="${29 + (H - 30) / 2 + 9}" text-anchor="middle" font-size="26" fill="${INK}">${k}</text>`); return; }
    for (let j = 0; j < k; j++) { const cx = x + cw / 2 + ((j % 3) - 1) * 18, cy = 46 + Math.floor(j / 3) * 34; out.push(`<circle cx="${cx}" cy="${cy}" r="8" fill="${COLS[i % 8]}" stroke="${INK}" stroke-width="1.1"/>`); }
  });
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${Math.min(520, W * 1.3)}px" role="img" aria-label="Place value chart">${out.join('')}</svg>`;
}

// 28 Dec 2026 (Philip): science drawings, in the style of HK chemistry textbooks.
// Drawn at a fixed scale (not stretched to fit), so four answer drawings with different numbers of shells are comparable.
// atom: { symbol, shells: [2, 8, 1], protons, neutrons, mark: 'cross' | 'dot' }: an electron diagram. Electrons sit at the
//   top, right, bottom and left of each shell, singly first and then in pairs (8 = four pairs); a shell of 2 has one at the
//   top and one at the bottom. The nucleus shows the symbol, or "11p 12n" when protons and neutrons are given.
function atomSVG(d) {
  const sh = d.shells.map((n) => Math.round(n)), hasPN = num(d.protons) || num(d.neutrons);
  const r0 = hasPN ? 22 : 15, gap = 17, S = 2 * (22 + gap * 4) + 20, c = S / 2, out = []; // always room for 4 shells: same scale whatever the shell count
  out.push(`<circle cx="${c}" cy="${c}" r="${r0}" fill="#EEF1FB" stroke="${INK}" stroke-width="1.5"/>`);
  if (hasPN) {
    const L = [num(d.protons) ? `${Math.round(d.protons)}p` : '', num(d.neutrons) ? `${Math.round(d.neutrons)}n` : ''].filter(Boolean);
    L.forEach((t, i) => out.push(`<text x="${c}" y="${(c + 4.5 + (i - (L.length - 1) / 2) * 13).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK}">${esc(t)}</text>`));
  } else out.push(`<text x="${c}" y="${c + 4.5}" text-anchor="middle" font-size="${String(d.symbol || '').length > 2 ? 10 : 12.5}" font-weight="600" fill="${INK}">${esc(String(d.symbol || '').slice(0, 3))}</text>`);
  const dot = d.mark === 'dot';
  const mark = (x, y) => dot ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" fill="#26357A"/>`
    : `<path d="M${(x - 3.6).toFixed(1)} ${(y - 3.6).toFixed(1)}l7.2 7.2M${(x + 3.6).toFixed(1)} ${(y - 3.6).toFixed(1)}l-7.2 7.2" stroke="#26357A" stroke-width="2" stroke-linecap="round"/>`;
  sh.forEach((n, i) => {
    const r = r0 + gap * (i + 1);
    out.push(`<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${INK}" stroke-width="1.3"/>`);
    const ang = [];
    if (n <= 2) for (let k = 0; k < n; k++) ang.push(k ? 180 : 0);
    else if (n <= 8) for (let k = 0; k < n; k++) { const pos = k % 4, pair = k >= 4, partner = n - 4 > pos; ang.push(pos * 90 + (partner ? (pair ? 11 : -11) * (40 / r) : 0)); }
    else for (let k = 0; k < n; k++) ang.push(k * 360 / n);
    ang.forEach((a) => { const t = a * Math.PI / 180; out.push(mark(c + Math.sin(t) * r, c - Math.cos(t) * r)); });
  });
  const lab = d.symbol ? `Electron diagram of ${d.symbol}` : 'Electron diagram';
  return `<svg class="qdiag" viewBox="0 0 ${S} ${S}" width="100%" style="max-width:250px;display:block;margin:0 auto" role="img" aria-label="${esc(lab)}">${out.join('')}</svg>`;
}
// particles: { boxes: [{ label, particles: ['AA', 'AB', 'B'] }], key: [{ letter: 'A', name: 'hydrogen atom' }] }: boxes of
//   particles; each letter is one atom (A open, B filled, C grey, D striped), joined letters are atoms bonded together.
function particlesSVG(d) {
  const BOX = 104, GAP = 14, n = d.boxes.length, W = n * BOX + (n - 1) * GAP, hasLab = d.boxes.some((b) => b.label), key = (d.key || []).filter((k) => k && /^[A-D]$/.test(k.letter) && k.name).slice(0, 4);
  const KC = W >= 200 ? 2 : 1; /* 31 Dec 2026: one key item per row in a single box, so the names don't overlap */ const H = BOX + (hasLab ? 22 : 4) + (key.length ? 24 * Math.ceil(key.length / KC) : 0), out = [`<defs><pattern id="pbst" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#fff"/><path d="M0 0v4" stroke="${INK}" stroke-width="1.6"/></pattern></defs>`];
  const fill = { A: '#fff', B: '#26357A', C: '#A9B2CC', D: 'url(#pbst)' }, R = 7.5;
  const atom = (x, y, L) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R}" fill="${fill[L]}" stroke="${INK}" stroke-width="1.3"/>`;
  // fixed, evenly spread spots (3 per row) with a small fixed offset so it doesn't look like a grid
  // spots depend on the widest particle, so molecules never touch each other
  const SPOTS = { 1: [[26, 24], [64, 20], [84, 48], [40, 50], [22, 80], [62, 82], [86, 80]], 2: [[30, 22], [74, 28], [28, 52], [74, 58], [32, 84], [76, 86]], 3: [[30, 20], [72, 38], [30, 56], [72, 74], [32, 88]] };
  const wide = Math.max(1, ...d.boxes.flatMap((b) => b.particles.map((x) => x.length))), SPOT = SPOTS[Math.min(3, wide)];
  d.boxes.forEach((b, i) => {
    const x0 = i * (BOX + GAP);
    out.push(`<rect x="${x0 + 1}" y="1" width="${BOX - 2}" height="${BOX - 2}" rx="7" fill="#fff" stroke="${INK}" stroke-width="1.4"/>`);
    const ps = b.particles.slice(0, SPOT.length);
    ps.forEach((p, k) => {
      const [sx, sy] = SPOT[k], m = p.length, w = (m - 1) * R * 1.55;
      for (let j = 0; j < m; j++) out.push(atom(x0 + sx - w / 2 + j * R * 1.55 + (m > 2 ? 0 : 0), sy, p[j]));
    });
    if (b.label) out.push(`<text x="${x0 + BOX / 2}" y="${BOX + 17}" text-anchor="middle" font-size="13" font-weight="600" fill="${INK}">${esc(String(b.label).slice(0, 14))}</text>`);
  });
  key.forEach((k, i) => { const x = (i % KC) * (W / 2) + 10, y = BOX + (hasLab ? 22 : 4) + 14 + Math.floor(i / KC) * 24;
    out.push(atom(x, y, k.letter), `<text x="${x + 14}" y="${y + 4.5}" font-size="12.5" fill="${INK}">${esc(String(k.name).slice(0, 22))}</text>`); });
  return `<svg class="qdiag" viewBox="-2 -2 ${W + 4} ${H + 4}" width="100%" style="max-width:${Math.round(W * 1.3)}px" role="img" aria-label="Particle diagram">${out.join('')}</svg>`;
}

// 28 Dec 2026 (Philip): biology drawings, drawn by us (never from a book).
// cell: { cell: 'animal' | 'plant' | 'bacterium', parts: [{ part, label: 'X' }] }: a cell with the named parts pointed to by
//   their letters (or short names). Parts: animal: membrane, cytoplasm, nucleus, mitochondrion, ribosome, rough_er,
//   vacuole; plant: wall, membrane, cytoplasm, nucleus, chloroplast, vacuole, mitochondrion; bacterium: wall, membrane,
//   cytoplasm, dna, ribosome.
const CELL_PARTS = {
  animal: { membrane: [62, 100], cytoplasm: [110, 150], nucleus: [150, 100], mitochondrion: [95, 80], ribosome: [212, 72], rough_er: [192, 118], vacuole: [118, 128] },
  plant: { wall: [42, 110], membrane: [50, 60], cytoplasm: [110, 34], nucleus: [200, 140], chloroplast: [60, 150], vacuole: [175, 88], mitochondrion: [100, 148] },
  bacterium: { wall: [62, 100], membrane: [72, 112], cytoplasm: [110, 92], dna: [160, 100], ribosome: [205, 112] },
};
function cellSVG(d) {
  const out = [], T = d.cell;
  if (T === 'animal') {
    out.push('<path d="M60 100 C55 45 120 20 170 28 C230 38 255 80 245 125 C235 170 170 185 120 175 C75 165 62 140 60 100 Z" fill="#FBEBC8" stroke="#B9862A" stroke-width="2.2"/>',
      '<circle cx="150" cy="100" r="28" fill="#E7C7E8" stroke="#7A4C8A" stroke-width="1.6"/><circle cx="155" cy="96" r="8" fill="#9E6AB0"/>',
      '<path d="M178 108 q10 4 20 0 t20 0 M180 118 q10 4 20 0 t20 0 M182 128 q10 4 18 0" fill="none" stroke="#C07A3A" stroke-width="1.4"/>',
      '<circle cx="118" cy="128" r="7" fill="#E4EEF7" stroke="#6A8AA8"/>');
    for (const [x, y, r] of [[95, 80, 0], [205, 150, 30], [100, 150, -20]]) out.push(`<g transform="rotate(${r} ${x} ${y})"><ellipse cx="${x}" cy="${y}" rx="15" ry="7" fill="#F2B4A0" stroke="#A0523A" stroke-width="1.2"/><path d="M${x - 10} ${y} q3 -4 6 0 t6 0 t6 0" fill="none" stroke="#A0523A"/></g>`);
    for (let i = 0; i < 12; i++) out.push(`<circle cx="${(196 + 14 * Math.cos(i * 0.52)).toFixed(1)}" cy="${(72 + 8 * Math.sin(i * 0.52)).toFixed(1)}" r="1.8" fill="#5A6380"/>`);
  } else if (T === 'plant') {
    out.push('<rect x="40" y="20" width="200" height="150" rx="16" fill="#E9F3DD" stroke="#3E6B2A" stroke-width="5"/>',
      '<rect x="47" y="27" width="186" height="136" rx="12" fill="#FBF3D6" stroke="#8A7A3A" stroke-width="1.2"/>',
      '<path d="M70 50 Q70 40 82 40 L205 40 Q215 40 215 52 L215 120 Q215 140 195 140 L140 140 Q120 140 110 130 L80 130 Q70 130 70 118 Z" fill="#D4ECF7" stroke="#5B8FB0" stroke-width="1.2"/>',
      '<circle cx="200" cy="140" r="15" fill="#D9C2E8" stroke="#6B4C8A" stroke-width="1.4"/><circle cx="203" cy="137" r="5" fill="#8E6AAE"/>');
    for (const [x, y] of [[60, 150], [225, 70], [62, 40], [150, 152], [226, 105]]) out.push(`<ellipse cx="${x}" cy="${y}" rx="12" ry="7" fill="#7BBF5A" stroke="#3E6B2A" stroke-width="1.2"/>`);
    out.push('<ellipse cx="100" cy="148" rx="9" ry="5" fill="#F2B4A0" stroke="#A0523A"/>');
  } else {
    out.push('<rect x="60" y="62" width="190" height="76" rx="38" fill="#E8F1E4" stroke="#4E7A3E" stroke-width="4"/>',
      '<rect x="67" y="69" width="176" height="62" rx="31" fill="#FBF3D6" stroke="#8A7A3A" stroke-width="1.2"/>',
      '<path d="M135 100 c10 -18 25 10 35 -6 s22 14 30 -2 M140 108 c12 10 22 -10 34 4" fill="none" stroke="#7A4C8A" stroke-width="2"/>');
    for (const [x, y] of [[96, 84], [110, 116], [205, 112], [220, 88], [90, 104], [190, 82]]) out.push(`<circle cx="${x}" cy="${y}" r="2.4" fill="#5A6380"/>`);
  }
  const P = CELL_PARTS[T], labs = (d.parts || []).map((x) => [x && x.part, x && x.label]).filter(([k, v]) => P[k] && v).slice(0, 6);
  // letters go to the nearer side, spaced so they never overlap
  const L = labs.map(([k, v]) => ({ k, v: String(v).slice(0, 16), x: P[k][0], y: P[k][1], left: P[k][0] < 150 })).sort((a, b) => a.y - b.y);
  for (const side of [true, false]) { let lastY = -99; L.filter((l) => l.left === side).forEach((l) => { l.ty = Math.max(l.y, lastY + 26); lastY = l.ty; }); }
  // room for the longest name on each side, so no label is cut off
  const long = L.some((l) => l.v.length > 2), cw = long ? 7.4 : 11;
  const padL = Math.max(0, ...L.filter((l) => l.left).map((l) => l.v.length * cw - 10)), padR = Math.max(0, ...L.filter((l) => !l.left).map((l) => l.v.length * cw - 10));
  L.forEach((l) => { const tx = l.left ? 16 : 284, anchor = l.left ? 'end' : 'start';
    out.push(`<line x1="${l.x}" y1="${l.y}" x2="${l.left ? 22 : 278}" y2="${l.ty}" stroke="${INK}" stroke-width="1.2"/><circle cx="${l.x}" cy="${l.y}" r="2" fill="${INK}"/><text x="${tx}" y="${l.ty + 5}" font-size="${long ? 13 : 16}" font-weight="700" fill="${INK}" text-anchor="${anchor}">${esc(l.v)}</text>`); });
  const vb = `${-padL - 4} 0 ${300 + padL + padR + 8} 195`;
  const name = { animal: 'An animal cell', plant: 'A plant cell', bacterium: 'A bacterial cell' }[T];
  return `<svg class="qdiag" viewBox="${vb}" width="100%" style="max-width:${long ? 380 : 330}px;display:block;margin:0 auto" role="img" aria-label="${name} with labels">${out.join('')}</svg>`;
}
// magnify: { length_cm, magnification, outline: 'oval' | 'round' | 'long' }: a cell drawn with a measured line and
//   its magnification, for "calculate the actual size" questions (the numbers come from the question, so each can differ)
function magnifySVG(d) {
  const sh = d.outline === 'round' ? [52, 52] : d.outline === 'long' ? [110, 26] : [72, 44];
  const cx = 150, cy = 72, x0 = cx - sh[0], x1 = cx + sh[0];
  return `<svg class="qdiag" viewBox="0 0 300 160" width="100%" style="max-width:330px;display:block;margin:0 auto" role="img" aria-label="A cell drawn ${esc(String(d.length_cm))} cm long at ×${esc(String(d.magnification))}">
    <ellipse cx="${cx}" cy="${cy}" rx="${sh[0]}" ry="${sh[1]}" fill="#FBEBC8" stroke="#B9862A" stroke-width="2"/><circle cx="${cx + 8}" cy="${cy - 2}" r="${Math.min(15, sh[1] * 0.45)}" fill="#E7C7E8" stroke="#7A4C8A"/>
    <line x1="${x0}" y1="132" x2="${x1}" y2="132" stroke="${INK}" stroke-width="1.6"/><line x1="${x0}" y1="126" x2="${x0}" y2="138" stroke="${INK}" stroke-width="1.6"/><line x1="${x1}" y1="126" x2="${x1}" y2="138" stroke="${INK}" stroke-width="1.6"/>
    <text x="${cx}" y="154" text-anchor="middle" font-size="13" fill="${INK}">${esc(String(d.length_cm))} cm on the diagram</text>
    <text x="294" y="18" text-anchor="end" font-size="14" font-weight="700" fill="${INK}">×${esc(String(d.magnification))}</text></svg>`;
}
