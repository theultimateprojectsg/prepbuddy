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
  if (d.kind === 'bar' || d.kind === 'line') return Array.isArray(d.categories) && Array.isArray(d.values) && d.categories.length >= 2 && d.categories.length === d.values.length && d.values.every(num);
  return false;
}

export function diagramSVG(d) {
  if (!diagramOK(d)) return '';
  return ({ shape: shapeSVG, model: modelSVG, numberline: numberlineSVG, fraction: fractionSVG, clock: clockSVG, measure: measureSVG })[d.kind]?.(d) ?? chartSVG(d);
}

function shapeSVG(d) {
  const W = 320, H = 240, PAD = 34;
  const all = [...d.shapes.flatMap((s) => s.points), ...(d.side_labels || []).flatMap((l) => [l.from, l.to]), ...(d.labels || []).map((l) => l.at)].filter(pt);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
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
    out.push(`<path d="M${s.points.map(P).join(' L')}${closed ? ' Z' : ''}" fill="${s.shaded && closed ? SOFT : 'none'}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`);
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
    if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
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
  const n = d.categories.length, W = Math.max(300, 46 * n + 70), H = 240, L = 50, R = 12, T = d.title ? 28 : 12, B = 46;
  const hidden = new Set((d.hidden || []).filter(Number.isInteger));
  const { step, top } = niceAxis(Math.max(...d.values));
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
  d.categories.forEach((c, i) => out.push(`<text x="${mid(i).toFixed(1)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="${INK}">${esc(String(c).slice(0, 14))}</text>`));
  if (d.x_label) out.push(`<text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${INK}">${esc(d.x_label)}</text>`);
  if (d.y_label) out.push(`<text transform="translate(13 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="11.5" font-weight="600" fill="${INK}">${esc(d.y_label)}</text>`);
  if (d.title) out.push(`<text x="${(L + W - R) / 2}" y="17" text-anchor="middle" font-size="13" font-weight="700" fill="${INK}">${esc(d.title)}</text>`);
  return `<svg class="qdiag" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${Math.min(640, W + 60)}px" role="img" aria-label="${esc(d.title || (d.kind === 'bar' ? 'Bar graph' : 'Line graph'))}">${out.join('')}</svg>`;
}

// The bar model: one row per bar (label on the left), parts drawn to scale, braces above/below a row or on the right
// across several rows (a total).
function modelSVG(d) {
  const braces = (d.braces || []).filter((b) => b && Array.isArray(b.rows) && b.text);
  const right = braces.some((b) => b.side === 'right');
  const W = 380, LW = 70, RW = right ? 66 : 14, BH = 26, GAP = 12, BR = 28;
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
      if (p.text) out.push(`<text x="${(x + w / 2).toFixed(1)}" y="${yy + BH / 2 + 4}" text-anchor="middle" font-size="11.5" fill="${INK}">${esc(String(p.text).slice(0, 14))}</text>`);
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
