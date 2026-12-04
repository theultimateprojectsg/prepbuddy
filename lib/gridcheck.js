// Server side of dot-grid drawing questions (4 Dec 2026; the app side is js/dotgrid.js).
// Cleans what the AI wrote and works out the answers that can be computed, so a wrong key never reaches a child:
// - the front / top / side view of a stack of unit cubes is computed from the solid's blocks, not taken from the AI;
// - a "draw a shape with this area" answer must come with an example drawing that really has that area.

const int = (x) => Number.isInteger(x);
const cell = (c) => Array.isArray(c) && c.length >= 2 && int(c[0]) && int(c[1]);
const seg = (s) => Array.isArray(s) && s.length >= 4 && s.slice(0, 4).every(int);

function cleanGiven(g, cols, rows) {
  g = g && typeof g === 'object' ? g : {};
  const inG = (x, y) => x >= 0 && y >= 0 && x <= cols && y <= rows;
  return {
    segments: (Array.isArray(g.segments) ? g.segments : []).filter(seg).filter((s) => inG(s[0], s[1]) && inG(s[2], s[3])).slice(0, 40).map((s) => s.slice(0, 4)),
    dashed: (Array.isArray(g.dashed) ? g.dashed : []).filter(seg).filter((s) => inG(s[0], s[1]) && inG(s[2], s[3])).slice(0, 10).map((s) => s.slice(0, 4)),
    shaded: (Array.isArray(g.shaded) ? g.shaded : []).filter(cell).filter((c) => c[0] >= 0 && c[1] >= 0 && c[0] < cols && c[1] < rows).slice(0, 120).map((c) => c.slice(0, 2)),
    labels: (Array.isArray(g.labels) ? g.labels : []).filter((l) => l && cell(l.at) && l.text).slice(0, 12).map((l) => ({ at: l.at.slice(0, 2), text: String(l.text).slice(0, 4) })),
  };
}
function size(o) {
  const cols = Math.round(Number(o && o.cols)), rows = Math.round(Number(o && o.rows));
  return cols >= 2 && rows >= 2 && cols <= 16 && rows <= 14 ? { cols, rows } : null;
}

// unit cubes of a "blocks" solid (x right, y up, z going back), and what each view shows
function cubesOf(diagram) {
  if (!diagram || diagram.kind !== 'solid' || diagram.shape !== 'blocks' || !Array.isArray(diagram.blocks)) return null;
  const out = [];
  for (const b of diagram.blocks) for (let x = 0; x < b.l; x++) for (let y = 0; y < b.h; y++) for (let z = 0; z < b.w; z++) out.push([b.x + x, b.y + y, b.z + z]);
  return out.length && out.length <= 200 && out.every((c) => c.every(int)) ? out : null;
}
function viewCells(cubes, view) {
  const H = Math.max(...cubes.map((c) => c[1])) + 1, D = Math.max(...cubes.map((c) => c[2])) + 1;
  const set = new Set();
  for (const [x, y, z] of cubes) {
    if (view === 'front') set.add(`${x},${H - 1 - y}`);
    else if (view === 'top') set.add(`${x},${D - 1 - z}`);
    else if (view === 'side') set.add(`${z},${H - 1 - y}`); // seen from the right: the front of the solid on the left
  }
  return [...set].map((k) => k.split(',').map(Number));
}

// polygon helpers (the same rules as js/dotgrid.js)
const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
const isSquare = (p) => p.length === 4 && [d2(p[0], p[1]), d2(p[1], p[2]), d2(p[2], p[3]), d2(p[3], p[0])].every((v, i, a) => v === a[0]) && d2(p[0], p[2]) === d2(p[1], p[3]);

// a part drawn on the grid: { cols, rows, mode, given, check } or null if it can't be trusted
function cleanGrid(g, diagram) {
  const sz = size(g); if (!sz) return null;
  const c = g.check && typeof g.check === 'object' ? g.check : {};
  const given = cleanGiven(g.given, sz.cols, sz.rows);
  if (c.kind === 'cells' || c.view) {
    let cells = (Array.isArray(c.cells) ? c.cells : []).filter(cell).map((x) => x.slice(0, 2));
    const cubes = cubesOf(diagram);
    if (['front', 'top', 'side'].includes(c.view)) { if (!cubes) return null; cells = viewCells(cubes, c.view); } // computed, never the AI's guess
    if (!cells.length || cells.length > 60) return null;
    const w = Math.max(...cells.map((x) => x[0])) - Math.min(...cells.map((x) => x[0])) + 1, h = Math.max(...cells.map((x) => x[1])) - Math.min(...cells.map((x) => x[1])) + 1;
    if (w > sz.cols || h > sz.rows) return null;
    return { ...sz, mode: 'cells', given, check: { kind: 'cells', cells, shift: c.shift !== false, view: c.view || undefined } };
  }
  if (c.kind === 'polygon') {
    const ex = (Array.isArray(c.example) ? c.example : []).filter(cell).map((p) => p.slice(0, 2));
    if (ex.length < 3 || ex.some((p) => p[0] < 0 || p[1] < 0 || p[0] > sz.cols || p[1] > sz.rows)) return null;
    const A = Number(c.area);
    if (!(A > 0) || Math.abs(area(ex) - A) > 1e-6) return null; // the example must really have the area asked for
    if (c.square && !isSquare(ex)) return null;
    if (c.sides && ex.length !== Number(c.sides)) return null;
    const avoid = (Array.isArray(c.avoid) ? c.avoid : []).filter(cell).map((p) => p.slice(0, 2));
    return { ...sz, mode: 'lines', given, check: { kind: 'polygon', area: A, sides: c.sides ? Number(c.sides) : undefined, square: !!c.square, avoid: avoid.length >= 3 ? avoid : undefined, example: ex } };
  }
  return null;
}
function cleanSketch(g) { const sz = size(g); return sz ? { ...sz, given: cleanGiven(g.given, sz.cols, sz.rows) } : null; }
function cleanDotDiagram(d) { const sz = size(d); if (!sz) return null; const g = cleanGiven(d, sz.cols, sz.rows); return { kind: 'dotgrid', ...sz, ...g }; }

module.exports = { cleanGrid, cleanSketch, cleanDotDiagram, viewCells, cubesOf };
