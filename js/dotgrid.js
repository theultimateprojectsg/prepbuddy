// Dot-grid drawing questions (4 Dec 2026), as in Singapore school papers: draw the front / top view of a stack of
// unit cubes, draw a triangle with the same area, draw a square with three times the area…
//
// Grid coordinates: dots at whole numbers, x from 0 to cols (left to right), y from 0 to rows (top to bottom).
// A segment is [x1, y1, x2, y2]; a cell (unit square) is [x, y], its top-left corner.
//
// A part that is drawn on the grid:
//   p.grid = { cols, rows, mode: 'cells' | 'lines', given: { segments, dashed, shaded, labels: [{ at: [x, y], text }] },
//              check: { kind: 'cells', cells: [[x, y]…], shift: true }          // shade exactly these squares (anywhere)
//                   | { kind: 'polygon', area, sides, square, avoid } }          // a closed shape with this area
//   A drawing the child taps out is marked here, exactly; no AI call.
// A part drawn freehand on the grid (marked by the AI from the picture): p.sketch = { cols, rows, given }.

const INK = '#1B2540', DOT = '#9AA3BF', GIVEN = '#1B2540', MINE = '#2F6FB5', SHADE = '#C9D8F5', OK = '#1E9A5C';
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function gridOK(g) {
  return !!g && num(g.cols) && num(g.rows) && g.cols >= 2 && g.rows >= 2 && g.cols <= 20 && g.rows <= 16;
}
export const SPACING = 30, PAD = 16;
export function gridSize(g) { return { W: g.cols * SPACING + 2 * PAD, H: g.rows * SPACING + 2 * PAD }; }
const X = (x) => PAD + x * SPACING, Y = (y) => PAD + y * SPACING;

// The answer a child drew, kept as a short string in the session (so every other part of the app can carry it).
export function readAns(a) {
  try { const o = typeof a === 'string' ? (a ? JSON.parse(a) : {}) : a || {}; return { s: Array.isArray(o.s) ? o.s : [], c: Array.isArray(o.c) ? o.c : [] }; } catch (e) { return { s: [], c: [] }; }
}
export const writeAns = (o) => (o.s.length || o.c.length ? JSON.stringify(o) : '');

// The grid as a picture: given lines and shaded squares in ink, the child's in blue, an example answer in green.
export function gridSVG(g, opt = {}) {
  if (!gridOK(g)) return '';
  const { W, H } = gridSize(g), giv = g.given || {}, me = opt.answer ? readAns(opt.answer) : null, ex = opt.example || null;
  const out = [];
  const cells = (list, fill, op = 1) => (list || []).forEach((c) => { if (Array.isArray(c) && num(c[0]) && num(c[1])) out.push(`<rect x="${X(c[0])}" y="${Y(c[1])}" width="${SPACING}" height="${SPACING}" fill="${fill}" fill-opacity="${op}"/>`); });
  const segs = (list, col, w, dash) => (list || []).forEach((s) => { if (Array.isArray(s) && s.length >= 4 && s.every(num)) out.push(`<line x1="${X(s[0])}" y1="${Y(s[1])}" x2="${X(s[2])}" y2="${Y(s[3])}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"${dash ? ' stroke-dasharray="6 5"' : ''}/>`); });
  cells(giv.shaded, SHADE); if (ex) cells(ex.c || ex.cells, OK, 0.35); if (me) cells(me.c, MINE, 0.45);
  for (let y = 0; y <= g.rows; y++) for (let x = 0; x <= g.cols; x++) out.push(`<circle cx="${X(x)}" cy="${Y(y)}" r="2.2" fill="${DOT}"/>`);
  segs(giv.segments, GIVEN, 2.4); segs(giv.dashed, GIVEN, 2, true); if (ex) segs(ex.s || ex.segments, OK, 3, true); if (me) segs(me.s, MINE, 3.2);
  (giv.labels || []).forEach((l) => { if (l && Array.isArray(l.at)) out.push(`<text x="${X(l.at[0]) + (l.dx || -12)}" y="${Y(l.at[1]) + (l.dy || -6)}" font-size="14" font-weight="700" fill="${INK}" font-family="Lexend, sans-serif">${esc(l.text)}</text>`); });
  if (opt.pick && opt.pick.length === 2) out.push(`<circle cx="${X(opt.pick[0])}" cy="${Y(opt.pick[1])}" r="7" fill="none" stroke="${MINE}" stroke-width="2.5"/>`);
  // tap targets (on top, invisible)
  if (opt.tap === 'lines') for (let y = 0; y <= g.rows; y++) for (let x = 0; x <= g.cols; x++) out.push(`<circle class="gd-hit" data-pt="${x},${y}" cx="${X(x)}" cy="${Y(y)}" r="${SPACING / 2 - 1}" fill="transparent"/>`);
  if (opt.tap === 'cells') for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) out.push(`<rect class="gd-hit" data-cell="${x},${y}" x="${X(x)}" y="${Y(y)}" width="${SPACING}" height="${SPACING}" fill="transparent"/>`);
  return `<svg class="dgrid${opt.tap ? ' tap' : ''}" viewBox="0 0 ${W} ${H}" width="${W}" style="max-width:100%;height:auto" role="img" aria-label="${esc(opt.label || 'Dot grid')}">${out.join('')}</svg>`;
}

// ---- marking ----
const key = (p) => `${p[0]},${p[1]}`;
function normCells(list) {
  const c = (list || []).filter((x) => Array.isArray(x) && num(x[0]) && num(x[1]));
  if (!c.length) return [];
  const mx = Math.min(...c.map((x) => x[0])), my = Math.min(...c.map((x) => x[1]));
  return [...new Set(c.map((x) => `${x[0] - mx},${x[1] - my}`))].sort();
}
// The child's lines as one closed shape: its corners in order, or null (open, branching, or two shapes).
export function polygonOf(segs) {
  const E = new Map(), add = (a, b) => { (E.get(key(a)) || E.set(key(a), new Set()).get(key(a))).add(key(b)); };
  // split each line at the dots it passes through, so a long side drawn in one go and in two pieces are the same
  for (const s of segs || []) {
    const [x1, y1, x2, y2] = s, dx = x2 - x1, dy = y2 - y1, n = gcd(Math.abs(dx), Math.abs(dy)) || 1;
    for (let i = 0; i < n; i++) add([x1 + dx * i / n, y1 + dy * i / n], [x1 + dx * (i + 1) / n, y1 + dy * (i + 1) / n]), add([x1 + dx * (i + 1) / n, y1 + dy * (i + 1) / n], [x1 + dx * i / n, y1 + dy * i / n]);
  }
  if (E.size < 3 || [...E.values()].some((v) => v.size !== 2)) return null;
  const start = E.keys().next().value, ring = [start]; let prev = null, cur = start;
  for (;;) { const nx = [...E.get(cur)].find((v) => v !== prev); if (nx === start) break; if (ring.includes(nx)) return null; ring.push(nx); prev = cur; cur = nx; if (ring.length > 400) return null; }
  if (ring.length !== E.size) return null; // a second shape somewhere
  let pts = ring.map((k) => k.split(',').map(Number));
  // straight-through dots are not corners
  pts = pts.filter((p, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0; });
  return pts.length >= 3 ? pts : null;
}
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
const areaOf = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
function isSquare(p) { if (p.length !== 4) return false; const s = [d2(p[0], p[1]), d2(p[1], p[2]), d2(p[2], p[3]), d2(p[3], p[0])]; return s.every((v) => v === s[0]) && d2(p[0], p[2]) === d2(p[1], p[3]); }
const fmt = (n) => String(+n.toFixed(2));

// { ok, why } for one drawn part
export function gridMark(g, answer) {
  const a = readAns(answer), c = g && g.check;
  if (!c) return { ok: false, why: 'No answer to check against.' };
  if (!a.s.length && !a.c.length) return { ok: false, why: 'Nothing drawn.' };
  if (c.kind === 'cells') {
    const want = c.shift === false ? [...new Set((c.cells || []).map(key))].sort() : normCells(c.cells);
    const got = c.shift === false ? [...new Set(a.c.map(key))].sort() : normCells(a.c);
    if (want.join('|') === got.join('|')) return { ok: true, why: 'Correct.' };
    return { ok: false, why: got.length !== want.length ? `You shaded ${got.length} square${got.length === 1 ? '' : 's'}; the view has ${want.length}.` : 'The squares are in a different shape. Look at the solid from that side again.' };
  }
  if (c.kind === 'polygon') {
    const p = polygonOf(a.s);
    if (!p) return { ok: false, why: 'Join the lines into one closed shape (every corner joined to two lines).' };
    const A = areaOf(p);
    if (c.sides && p.length !== c.sides) return { ok: false, why: `Your shape has ${p.length} corners; it needs ${c.sides}.` };
    if (c.square && !isSquare(p)) return { ok: false, why: 'Your shape is not a square: all four sides must be equal, with right angles.' };
    if (num(c.area) && Math.abs(A - c.area) > 1e-6) return { ok: false, why: `Your shape's area is ${fmt(A)} square units; it should be ${fmt(c.area)}.` };
    if (Array.isArray(c.avoid) && c.avoid.length >= 3 && overlaps(p, c.avoid)) return { ok: false, why: 'Your shape overlaps the one given. Draw it somewhere else on the grid.' };
    return { ok: true, why: 'Correct.' };
  }
  return { ok: false, why: 'This drawing can’t be checked.' };
}
// overlap of two simple polygons (sharing an edge or a corner is fine): any point well inside both
function overlaps(P, Q) {
  const xs = [...P, ...Q].map((p) => p[0]), ys = [...P, ...Q].map((p) => p[1]);
  for (let x = Math.min(...xs) + 0.25; x < Math.max(...xs); x += 0.5) for (let y = Math.min(...ys) + 0.25; y < Math.max(...ys); y += 0.5) if (inside([x, y], P) && inside([x, y], Q)) return true;
  return false;
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// what a correct drawing looks like, for the answer panel (cells: the target; polygons: the example the writer gave)
export function gridExample(g) {
  const c = g && g.check; if (!c) return null;
  if (c.kind === 'cells') { const cs = c.cells || [], mx = Math.min(...cs.map((x) => x[0])), my = Math.min(...cs.map((x) => x[1])); const ox = c.shift === false ? 0 : Math.max(0, Math.floor((g.cols - (Math.max(...cs.map((x) => x[0])) - mx + 1)) / 2)) - mx, oy = c.shift === false ? 0 : Math.max(0, Math.floor((g.rows - (Math.max(...cs.map((x) => x[1])) - my + 1)) / 2)) - my; return { c: cs.map((x) => [x[0] + ox, x[1] + oy]) }; }
  if (c.kind === 'polygon' && Array.isArray(c.example) && c.example.length >= 3) return { s: c.example.map((p, i) => [...p, ...c.example[(i + 1) % c.example.length]]) };
  return null;
}

// Four sample questions (Settings → DEV) in the style of a Singapore P5 paper: pick the front view, shade the front and
// top views, draw a triangle with the same area and a square with three times the area, complete a symmetric figure.
export function demoQuestions() {
  const cubes = [[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0], [1, 2, 0], [2, 0, 0], [2, 0, 1], [0, 0, 1], [1, 0, 1]];
  const blocks = cubes.map(([x, y, z]) => ({ x, y, z, l: 1, w: 1, h: 1 }));
  const front = [...new Set(cubes.map(([x, y]) => `${x},${2 - y}`))].map((k) => k.split(',').map(Number));
  const top = [...new Set(cubes.map(([x, , z]) => `${x},${1 - z}`))].map((k) => k.split(',').map(Number));
  const view = (cells) => ({ kind: 'dotgrid', cols: 4, rows: 3, shaded: cells });
  const solid = { kind: 'solid', shape: 'blocks', blocks };
  const tri = [[1, 4], [4, 1], [5, 4]], triSeg = [[1, 4, 4, 1], [4, 1, 5, 4], [5, 4, 1, 4]];
  return [
    { id: 'dg1', type: 'mcq', level: 2, stem: 'Joash stacked unit cubes to form the solid below.\n\nWhich drawing shows its front view?', diagram: solid,
      options: ['View 1', 'View 2', 'View 3', 'View 4'], option_diagrams: [view([[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]), view(front), view([[0, 2], [1, 2], [2, 2], [0, 1], [1, 1]]), view(top)],
      correct_option: 'B', explanation: 'From the front, the columns are 2, 3 and 1 cubes tall.' },
    { id: 'dg2', type: 'structured', level: 3, stem: 'Joash stacked unit cubes to form the solid below.', diagram: solid, explanation: 'Front view: the tallest cube in each column (2, 3, 1). Top view: the squares you see from above: 3 at the front, 3 at the back.',
      parts: [{ label: '(a)', prompt: 'Shade the front view of the solid on the grid.', marks: 1, mark_scheme: ['Correct front view'], grid: { cols: 6, rows: 4, mode: 'cells', check: { kind: 'cells', cells: front } } },
        { label: '(b)', prompt: 'Shade the top view of the solid on the grid.', marks: 1, mark_scheme: ['Correct top view'], grid: { cols: 6, rows: 4, mode: 'cells', check: { kind: 'cells', cells: top } } }] },
    { id: 'dg3', type: 'structured', level: 4, stem: 'Triangle ABC is drawn by joining dots on the square grid.', explanation: 'Area of ABC = ½ × 4 × 3 = 6 squares. Same base AC and same height gives the same area. 3 × 6 = 18, and a tilted square with sides 3 across and 3 down has area 18.',
      parts: [{ label: '(a)', prompt: 'Draw triangle ACD with the same area as triangle ABC. It must not overlap triangle ABC.', marks: 1, mark_scheme: ['A triangle with area 6 squares, not overlapping ABC'],
        grid: { cols: 10, rows: 7, mode: 'lines', given: { segments: triSeg, labels: [{ at: [1, 4], text: 'A', dx: -14, dy: 4 }, { at: [4, 1], text: 'B', dx: -4, dy: -8 }, { at: [5, 4], text: 'C', dx: 6, dy: 4 }] }, check: { kind: 'polygon', area: 6, sides: 3, avoid: tri, example: [[1, 4], [5, 4], [3, 7]] } } },
      { label: '(b)', prompt: 'Draw a square with three times the area of triangle ABC.', marks: 1, mark_scheme: ['A square with area 18 squares'],
        grid: { cols: 10, rows: 8, mode: 'lines', given: { segments: triSeg }, check: { kind: 'polygon', area: 18, square: true, example: [[7, 1], [10, 4], [7, 7], [4, 4]] } } }] },
    { id: 'dg4', type: 'structured', level: 3, stem: 'The figure is half of a symmetric figure. The dashed line is its line of symmetry.', explanation: 'Reflect each corner across the dashed line: each new corner is the same number of squares from the line, on the other side.',
      parts: [{ label: '', prompt: 'Complete the symmetric figure by drawing the other half.', marks: 2, mark_scheme: ['Each corner reflected the same distance from the dashed line', 'Lines joined dot to dot, figure closed'],
        sketch: { cols: 8, rows: 5, given: { dashed: [[4, 0, 4, 5]], segments: [[4, 1, 2, 1], [2, 1, 1, 3], [1, 3, 4, 4]] } } }] },
  ];
}
