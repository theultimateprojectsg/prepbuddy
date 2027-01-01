// 31 Dec 2026 (Philip: "you need to have a proper checking procedure in place"): checks that don't depend on anyone
// reading carefully. They run on every question at every book check (and on each new question as it is written).
// Each check either FIXES a question it can fix safely, or FLAGS it: a flagged live question goes back to Review with
// the reason, so a child never sees it until someone has looked. Checks are plain code, so they cost no AI credit.
//
//   check(q) -> { fixed: [reasons], flags: [reasons] }

const NUM = (s) => Number(String(s).replace(/[^\d.-]/g, ''));
const letterOf = (q) => 'ABCD'.indexOf(String(q.correct_option || '').toUpperCase());
const allText = (q) => [q.stem, ...(q.options || []), ...(q.parts || []).map((p) => p && p.prompt)].filter(Boolean).join(' ');

// the points of a graph: [[x, y], ...] for line graphs and graphs on axes (first line only)
function points(d) {
  if (!d) return null;
  if (d.kind === 'coord' && Array.isArray(d.lines) && d.lines[0] && Array.isArray(d.lines[0].points)) return d.lines[0].points.map(([x, y]) => [Number(x), Number(y)]);
  if ((d.kind === 'line' || d.kind === 'bar') && Array.isArray(d.categories) && Array.isArray(d.values)) {
    const xs = d.categories.map((c) => NUM(c)); if (xs.some((x) => !Number.isFinite(x))) return null;
    return xs.map((x, i) => [x, Number(d.values[i])]);
  }
  return null;
}
const valueAt = (P, x) => { const p = P.find(([px]) => px === x); return p ? p[1] : null; };

// 1. a graph question's answer must agree with the graph's own numbers
function graphCheck(q, out) {
  let P = points(q.diagram); if (!P || P.length < 3 || q.type !== 'mcq' || !Array.isArray(q.options) || letterOf(q) < 0) return;
  // a graph of the TIME taken: a shorter time means a higher activity or rate
  if (/\btime\b/i.test(`${q.diagram.y_label || ''} ${q.diagram.title || ''}`)) P = P.map(([x, y]) => [x, y ? 1 / y : Infinity]);
  const peak = P.reduce((a, b) => (b[1] > a[1] ? b : a)), peakX = peak[0], ties = P.filter((p) => p[1] === peak[1]).length;
  const truth = (text) => { // true / false / null (can't tell) for one statement about the graph
    const t = String(text); if (/\b(because|so|since|as a result|whether|to find|to see|check|measure|test)\b/i.test(t)) return null; // a reason as well as a fact: leave to a person
    let m = t.match(/(?:most active|optimum[^.]*?|highest[^.]*?|peak[^.]*?)\s*(?:is\s*)?(?:about\s*|at\s*|of\s*)*(?:pH\s*)?(-?\d+(?:\.\d+)?)/i);
    if (m && ties === 1) { const x = Number(m[1]); const near = /about/i.test(t) ? Math.abs(x - peakX) <= (P[1][0] - P[0][0]) / 2 : x === peakX; return near; }
    m = t.match(/(?:activity|rate)[^.]*?at\s*(?:pH\s*)?(-?\d+(?:\.\d+)?)[^.]*?\b(higher|lower|greater|less)\b[^.]*?at\s*(?:pH\s*)?(-?\d+(?:\.\d+)?)/i);
    if (m) { const a = valueAt(P, Number(m[1])), b = valueAt(P, Number(m[3])); if (a == null || b == null || a === b) return null; return /higher|greater/i.test(m[2]) ? a > b : a < b; }
    return null;
  };
  const combo = /\(1\)/.test(q.stem || '');
  if (combo) { // (1)(2)(3) statements in the stem: work out which are true, compare with the right option
    const S = {}; String(q.stem).replace(/\((\d)\)\s*([^()]*?)(?=\s*\(\d\)|\s*Which|$)/g, (x, n, s) => { S[n] = truth(s); return x; });
    const right = String(q.options[letterOf(q)] || ''), named = new Set((right.match(/\d/g) || []));
    for (const [n, v] of Object.entries(S)) if (v != null && v !== named.has(n)) out.flags.push(`statement (${n}) doesn't agree with the graph's numbers`);
  } else {
    const ri = letterOf(q);
    q.options.forEach((o, i) => { const v = truth(o); if (v == null) return; if (i === ri && v === false) out.flags.push('the right answer doesn\'t agree with the graph\'s numbers'); if (i !== ri && v === true) out.flags.push(`option ${'ABCD'[i]} is also true from the graph`); });
  }
}

// 2. letters the question names must be on the drawing
function labelCheck(q, out) {
  const d = q.diagram; if (!d) return;
  const labels = new Set();
  for (const p of d.parts || []) if (p && p.label) labels.add(String(p.label).trim());
  if (d.svg) for (const m of String(d.svg).matchAll(/<text[^>]*>\s*([A-Z])\s*<\/text>/g)) labels.add(m[1]);
  if (!labels.size) return;
  const asked = new Set(); for (const m of allText(q).matchAll(/\blabell?ed\s+([A-Z])\b|\b(?:part|structure)\s+([A-Z])\b/g)) asked.add(m[1] || m[2]);
  for (const L of asked) if (!labels.has(L)) out.flags.push(`it mentions label ${L}, which isn't on the drawing`);
}

// 3. "the graph / diagram / table shows" with nothing to show
function missingPicture(q, out) {
  const s = String(q.stem || '');
  const hasPic = !!(q.diagram || q.figure || (q.option_diagrams || []).length || (q.graphs || []).length);
  if (/\bthe (graph|diagram|figure|drawing|photograph|bar model|flow chart|energy profile)\b[^.]*\b(shows|below|above)\b/i.test(s) && !hasPic) out.flags.push('it refers to a picture that isn\'t there');
  if (/\bthe table\b[^.]*\b(shows|below|above)\b/i.test(s) && !/\|.*\|/.test(s) && !hasPic) out.flags.push('it refers to a table that isn\'t there');
}

// 3b. 1 Jan 2027 (Philip): putting things in order is a multiple-choice question, never typed
function typedOrder(q, out) {
  if (Array.isArray(q.options) && q.options.length) return;
  const t = [q.stem, ...(q.parts || []).map((p) => p && p.prompt)].join(' ');
  if (/\b(arrange|put [^.]{0,40} in(to)? (the correct |the right )?order|in the correct order|correct sequence|jumbled order)\b/i.test(t) && !(q.parts || []).some((p) => p && Array.isArray(p.options))) out.flags.push('it asks for an order to be typed: order questions should be multiple choice');
}

// 4. picture answers: one key for all four drawings (a key that differs per drawing gives the answer away)
function particleKeys(q, out) {
  const O = q.option_diagrams; if (!Array.isArray(O) || O.length !== 4 || !O.every((d) => d && Array.isArray(d.key))) return;
  const sig = (d) => JSON.stringify(d.key.map((k) => [k.letter, k.name]).sort());
  if (new Set(O.map(sig)).size > 1) {
    const L = {}; for (const d of O) for (const k of d.key) if (!L[k.letter]) L[k.letter] = k.letter === 'A' ? String(k.name).split(/\s+/)[0] : `part ${k.letter}`;
    const key = Object.keys(L).sort().map((l) => ({ letter: l, name: String(L[l]).slice(0, 14) }));
    for (const d of O) d.key = key; out.fixed.push('the drawings now share one key');
  }
}

// 5. basics a child needs
function basics(q, out) {
  if (q.type === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length < 2 || letterOf(q) < 0) out.flags.push('it has no right answer marked');
    else if (new Set(q.options.map((o) => String(o).trim().toLowerCase())).size !== q.options.length) out.flags.push('two answers are the same');
  } else if (Array.isArray(q.parts)) {
    if (!q.parts.length) out.flags.push('it has nothing to answer');
    q.parts.forEach((p, i) => { if (p && !p.options && !(Array.isArray(p.mark_scheme) && p.mark_scheme.length)) out.flags.push(`part ${i + 1} has no model answer`); });
  }
  if (!String(q.stem || '').trim() && !(q.parts || []).some((p) => p && p.prompt)) out.flags.push('it has no question text');
}

// 1 Jan 2027 (Philip): a level 1-2 written part asks about ONE thing; "Explain X. Then state Y" / "explain ... and state ..." is two
function twoAsks(q, out) {
  if ((Number(q.level) || 2) > 2) return;
  const CW = /\b(explain|state|name|describe|suggest|give|identify|classify|compare|evaluate|calculate|predict)\b/gi;
  (q.parts || []).forEach((p, i) => { if (!p || p.options) return; const t = String(p.prompt || '').replace(/\b(explain|give)\s+(your answer|each answer|why|one reason|a reason)\b/gi, '').replace(/,?\s*and explain\b/gi, ''); /* a reason for the same answer is one thing */ const n = new Set((t.match(CW) || []).map((w) => w.toLowerCase())).size;
    if (n >= 2 || /\b(then|also)\s+(state|name|explain|give|describe|suggest)\b/i.test(t)) out.flags.push(`part ${i + 1} asks two things (a level ${q.level} question should ask one)`); });
}
// 1 Jan 2027 (Philip fixed "Mei ___ goes to the park", key "always goes"): put the right answer into the blank; a word
// said twice in a row ("goes goes") means the stem already has part of the answer
function blankRepeat(q, out) {
  if (q.type !== 'mcq' || !Array.isArray(q.options)) return; const st = String(q.stem || ''), m = st.match(/_{3,}|\.{5,}|\(\s*\)/); if (!m) return;
  const right = q.options['ABCD'.indexOf(q.correct_option)]; if (!right || String(right).split(/\s+/).length > 6) return;
  const filled = st.slice(0, m.index) + ' ' + right + ' ' + st.slice(m.index + m[0].length), w = (filled.toLowerCase().match(/[a-z']+/g) || []);
  for (let i = 1; i < w.length; i++) if (w[i] === w[i - 1] && w[i].length > 2 && !['that', 'had'].includes(w[i])) { out.flags.push(`the right answer in the blank says "${w[i]} ${w[i]}": the sentence already has part of the answer`); return; }
}
function check(q) {
  const out = { fixed: [], flags: [] };
  if (!q || typeof q !== 'object') return out;
  try { basics(q, out); } catch (e) {}
  try { graphCheck(q, out); } catch (e) {}
  try { labelCheck(q, out); } catch (e) {}
  try { missingPicture(q, out); } catch (e) {}
  try { typedOrder(q, out); } catch (e) {}
  try { twoAsks(q, out); } catch (e) {}
  try { blankRepeat(q, out); } catch (e) {}
  try { particleKeys(q, out); } catch (e) {}
  out.flags = [...new Set(out.flags)];
  return out;
}
module.exports = { check, points };
