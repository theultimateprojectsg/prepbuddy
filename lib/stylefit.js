// 30 Dec 2026 (Philip: "it seems like you're just doing patchwork"): the book's style, MEASURED.
// A profile is taken from the book's own exercise questions (refs.json): how many are built on a figure, how many bring
// in a named person, how many use the (1)(2)(3) statement format, how many give a table, how long they are, and how
// many written questions start with a command word. Our questions are measured the same way, the style score is how
// close they are, the writer is told the targets, and the fixes go to the biggest gaps first.

const PERSON = /^\s*(?:(?:A|The|Two|Some) (?:student|students|teacher|scientist|class|technician|pupil|girl|boy)s?\b|[A-Z][a-z]{2,}(?: and [A-Z][a-z]{2,})? (?:is|was|has|had|wants|wanted|views|viewed|looks|looked|uses|used|observes|observed|placed|places|puts|put|prepares|prepared|examines|examined|did|does|made|makes|sets|set|tested|tests|focused|focuses|draws|drew|cut|cuts|added|adds|found|finds|saw|sees|compared|compares|measured|measures|counted|counts|studied|studies|carried|carries|took|takes|says|said|claims|claimed|thinks|thought|tries|tried|mounted|mounts|stained|stains)\b)/;
const PIC = /\b(diagram|figure|photomicrograph|micrograph|photograph|drawing|the graph|shown below|labelled)\b/i;
const CMD = /^\s*(?:\(?[a-z]{1,3}[).]\s*)?(State|Name|Explain|Describe|Suggest|Calculate|Compare|Identify|Label|Draw|Complete|Give|Outline|Predict|Deduce|Distinguish|Account|Discuss|Find|List|Arrange|Determine|Estimate)\b/m;
const CMD_ANY = /\b(State|Name|Explain|Describe|Suggest|Calculate|Compare|Identify|Label|Draw|Complete|Give|Outline|Predict|Deduce|Distinguish|Discuss|Find|List|Arrange|Determine|Estimate)\b/;
const COMBO = /\(1\)[\s\S]*\(2\)|\b(?:I|i)\s*[.)]?\s[\s\S]*\b(?:II|ii)\s*[.)]?\s/;
const TABLE = /^\s*\|.*\|\s*$/m;

const words = (t) => (String(t || '').match(/[A-Za-z0-9]+/g) || []).length;
const textOf = (q) => [q.stem, ...((q.parts || []).map((p) => p.prompt))].filter(Boolean).join('\n');
const isMcq = (q) => q.type === 'mcq' || (Array.isArray(q.options) && q.options.length >= 3 && !(q.parts || []).length);
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);

// features of one question (ours: q is a bank question; the book's: q = { type, q: text })
function feats(q) {
  const book = typeof q.q === 'string' && !q.stem, t = book ? q.q : textOf(q), stem = book ? q.q : String(q.stem || '');
  const mcq = book ? q.type === 'mcq' : isMcq(q);
  let give = null;
  if (!book && mcq && Array.isArray(q.options) && q.options.length >= 3) {
    const L = q.options.map((o) => String(o).length), c = typeof q.correct_option === 'string' ? 'ABCDEF'.indexOf(q.correct_option) : Number(q.correct_option);
    if (c >= 0 && c < L.length) { const others = L.filter((_, i) => i !== c); give = L[c] > Math.max(...others); } // 30 Dec 2026: strictly the longest (the evaluation found 64%)
  }
  // 30 Dec 2026 (Philip: "so many diagrams, not necessary"): a drawing whose letter labels the question itself names is decoration
  let deco = false;
  if (!book && q.diagram) { const all = [stem, ...(q.options || [])].join(' '), labs = [...new Set(all.match(/\b[P-Z]\b/g) || [])];
    const named = labs.filter((x) => new RegExp(`\\b${x}\\s*(:|=|is the|is a|is an|marks|,\\s*the|\\(the)`).test(all)).length;
    deco = labs.length >= 2 && named >= Math.max(2, labs.length - 1); }
  return {
    mcq, deco,
    pic: book ? PIC.test(t) : !!(q.diagram || q.figure) || PIC.test(stem),
    person: PERSON.test(stem),
    combo: COMBO.test(t),
    table: book ? TABLE.test(t) || /\b(the|this|following|a) table\b/i.test(t) : TABLE.test(t),
    words: words(t), hard: !book && Number(q.level) >= 4,
    cmd: !mcq ? (book ? CMD_ANY.test(t) : CMD.test(t)) || (q.parts || []).some((p) => CMD.test(String(p.prompt || ''))) : null,
    give,
  };
}

const DEFAULT = { n: 0, pic: 25, person: 15, combo: 15, table: 8, words: 35, cmd: 80, source: 'default', label: 'usual exam style (estimate)' };
// 30 Dec 2026 (Philip: books with no exercises): estimates of each exam's style, from experience of the papers, NOT
// measured (no past papers on the reference shelf yet). Replace with measured profiles once papers are uploaded.
const ESTIMATES = [
  // 30 Dec 2026: MEASURED from HKEAA's own free Sample Paper and Practice Paper for each subject (their multiple-choice
  // questions; only counted, nothing kept). Biology 72 questions, Chemistry 36 (Sample Paper, counted by eye: structures,
  // apparatus and graphs count as pictures), Economics 80, Maths 45 (Paper 2, counted by eye; Maths uses I, II, III).
  { re: /biolog|生物/i, hk: true, sec: true, p: { pic: 55, person: 5, combo: 32, table: 10, words: 45, cmd: 90 }, label: 'HKDSE Biology (measured from HKEAA sample and practice papers)' },
  { re: /chemis|化學/i, hk: true, sec: true, p: { pic: 20, person: 3, combo: 15, table: 14, words: 38, cmd: 90 }, label: 'HKDSE Chemistry (measured from the HKEAA sample paper)' },
  { re: /econ|經濟/i, hk: true, sec: true, p: { pic: 25, person: 6, combo: 14, table: 9, words: 31, cmd: 85 }, label: 'HKDSE Economics (measured from HKEAA sample and practice papers)' },
  { re: /math|數學/i, hk: true, sec: true, p: { pic: 42, person: 9, combo: 7, table: 4, words: 25, cmd: 70, fmt: 'I' }, label: 'HKDSE Maths (measured from the HKEAA sample paper)' },
  { re: /physic|物理/i, hk: true, sec: true, p: { pic: 50, person: 5, combo: 20, table: 10, words: 40, cmd: 90 }, label: 'HKDSE Physics (estimate: no free paper found yet)' },
  { re: /science/i, sg: true, pri: true, p: { pic: 55, person: 40, combo: 10, table: 15, words: 45, cmd: 85 }, label: 'PSLE Science (estimate)' },
  { re: /math/i, sg: true, pri: true, p: { pic: 35, person: 45, combo: 0, table: 10, words: 30, cmd: 60 }, label: 'PSLE Maths (estimate)' },
];
const hardFor = (book) => (book && /\bP[1-6]\b|primary|小/i.test(String(book.level || '')) ? 10 : 20); // share of level-4 questions (primary / secondary)
function estimateFor(book) {
  if (!book) return { ...DEFAULT, hard: hardFor(book) };
  const lv = String(book.level || ''), subj = `${book.subject || ''} ${book.title || ''}`, pri = /\bP[1-6]\b|primary|小/i.test(lv), sec = /\bS[1-6]\b|secondary|HKDSE|DSE|中/i.test(lv), dse = /\bS[4-6]\b|S4|HKDSE|\bDSE\b|中[四五六]/i.test(lv);
  const sg = /SG|singapore|PSLE/i.test(`${book.country || ''} ${lv}`) || (pri && !/HK/i.test(String(book.country || ''))), hk = /HK|hong kong|DSE/i.test(`${book.country || ''} ${lv}`) || sec;
  const e = ESTIMATES.find((x) => x.re.test(subj) && (!x.hk || (hk && dse)) && (!x.sg || sg) && (!x.sec || sec) && (!x.pri || pri));
  return e ? { n: 0, ...e.p, hard: hardFor(book), source: 'estimate', exam: !!e.hk, label: e.label } : { ...DEFAULT, hard: hardFor(book) };
}
// the book's profile, from its own exercise questions (8 or more needed; otherwise the exam's estimate)
function profileFrom(refs, book) {
  const R = (Array.isArray(refs) ? refs : []).filter((r) => r && typeof r.q === 'string' && r.q.length > 15 && r.type !== 'other');
  // 30 Dec 2026 (Philip: "S4-S6 kids are preparing for the DSE, so the base should just follow the DSE"): a Hong Kong
  // S4-S6 book always follows the DSE style; its own exercises are still shown to the writer as examples
  const E = estimateFor(book); if (E.exam) return { ...E, label: `${E.label}; the book's exercises are used as examples` };
  if (R.length < 8) return E;
  const F = R.map((r) => feats(r)), mc = F.filter((f) => f.mcq), wr = F.filter((f) => !f.mcq);
  return { n: R.length, hard: hardFor(book), source: 'book', label: `${R.length} of the book's own questions`, pic: pct(F.filter((f) => f.pic).length, F.length), person: pct(F.filter((f) => f.person).length, F.length),
    combo: pct(mc.filter((f) => f.combo).length, mc.length), table: pct(F.filter((f) => f.table).length, F.length),
    words: Math.round(median(F.map((f) => f.words))), cmd: wr.length >= 3 ? pct(wr.filter((f) => f.cmd).length, wr.length) : 80, at: Date.now() };
}

// our questions against the profile: one 0-100 score per feature, the overall score, and the gaps in words
const W = { pic: 0, deco: 20, person: 20, combo: 15, table: 10, words: 10, cmd: 10, give: 15, hard: 10, plain: 15 }; // 30 Dec 2026: no picture quota; pointless drawings count against
function measure(qs, P) {
  P = P || DEFAULT; const Q0 = (qs || []).filter((q) => q && !q.pending && q.src !== 'book'); if (Q0.length < 5) return null;
  // 30 Dec 2026: the exam's style is measured on the exam step (level 3-4); easy and medium (1-2) must be plain
  const lo = Q0.filter((q) => Number(q.level) <= 2), Q = Q0.filter((q) => Number(q.level) >= 3).length >= 5 ? Q0.filter((q) => Number(q.level) >= 3) : Q0, FA = Q0.map(feats);
  const plainOf = (f) => f.words <= (f.mcq ? 40 : 45) && !f.person && !f.combo;
  const F = Q.map(feats), mc = F.filter((f) => f.mcq), wr = F.filter((f) => !f.mcq), gv = mc.filter((f) => f.give != null);
  const o = { n: Q.length, pic: pct(F.filter((f) => f.pic).length, F.length), person: pct(F.filter((f) => f.person).length, F.length),
    combo: pct(mc.filter((f) => f.combo).length, mc.length), table: pct(F.filter((f) => f.table).length, F.length), words: Math.round(median(F.map((f) => f.words))),
    cmd: pct(wr.filter((f) => f.cmd).length, wr.length), give: pct(gv.filter((f) => f.give).length, gv.length), hard: pct(FA.filter((f) => f.hard).length, FA.length), deco: pct(FA.filter((f) => f.deco).length, FA.length), plain: lo.length ? pct(lo.map(feats).filter(plainOf).length, lo.length) : 100, easy: pct(Q0.filter((q) => Number(q.level) <= 1).length, Q0.length), n: Q0.length };
  const cl = (x) => Math.max(0, Math.min(100, Math.round(x)));
  const s = {
    pic: cl(100 - Math.max(0, P.pic - o.pic - 8) * 3),
    person: cl(100 - Math.max(0, o.person - P.person - 8) * 3),
    combo: cl(100 - Math.max(0, P.combo - o.combo - 6) * 3),
    table: cl(100 - Math.max(0, o.table - P.table - 6) * 3),
    words: cl(100 - Math.max(0, Math.abs(1 - o.words / Math.max(8, P.words)) - 0.2) * 200),
    cmd: wr.length ? cl(100 - Math.max(0, P.cmd - o.cmd - 10) * 2) : 100,
    give: cl(100 - Math.max(0, o.give - 35) * 3),
    hard: cl(100 - Math.max(0, (P.hard || 20) - o.hard - 5) * 3),
    plain: cl(100 - Math.max(0, 80 - o.plain) * 2),
    deco: cl(100 - o.deco * 5),
  };
  const score = Math.round(Object.keys(W).reduce((a, k) => a + W[k] * s[k], 0) / Object.values(W).reduce((a, b) => a + b, 0));
  const LBL = { pic: 'built on a picture', person: 'bring in a named person', combo: 'MCQs in the (1)(2)(3) format', table: 'give a table', words: 'words per question', cmd: 'written questions start with State / Name / Explain…', give: 'MCQs where the right answer is the longest option', hard: 'hard questions (evaluate, design, unfamiliar data)', plain: 'easy and medium questions written short and plain', deco: 'drawings the question doesn\'t need (it names the labels)' };
  const T = P.exam ? 'DSE' : P.source === 'book' ? 'book' : 'exam';
  const gaps = Object.keys(W).filter((k) => W[k] > 0 && s[k] < 90).sort((a, b) => W[b] * (100 - s[b]) - W[a] * (100 - s[a]))
    .map((k) => ({ k, s: s[k], ours: o[k], book: k === 'give' ? 25 : k === 'hard' ? (P.hard || 20) : k === 'plain' ? 80 : k === 'deco' ? 0 : P[k], text: k === 'words' ? `${o.words} words per question (${T} ${P.words})` : `${o[k]}% ${LBL[k]} (${k === 'deco' ? 'aim 0' : k === 'plain' ? 'aim 80' : `${T} ${k === 'give' ? 'about 25' : k === 'hard' ? (P.hard || 20) : P[k]}`}%)` }));
  return { score, ours: o, scores: s, gaps };
}

// what the writer is told (per call of n questions)
function targets(P, n) {
  P = P || DEFAULT; n = Math.max(1, n || 3);
  const k = (p) => Math.round((n * p) / 100), pics = n >= 3 ? Math.max(P.pic >= 15 ? 1 : 0, k(P.pic)) : 0; // a single question (a rewrite) follows its own note instead
  return `\n\nSTYLE TARGETS FOR LEVEL 3-4 QUESTIONS (${P.source === 'book' ? 'measured from this book\'s own exercise questions' : `the usual style of the exam: ${P.label || 'estimate'}`}; follow them):\n` +
    `- Drawings: only when the student must read the drawing to answer (identify labelled parts, read a graph, follow a set-up). Never say in the question or options what a labelled part is: the student works it out.\n` +
    `- People: only about ${P.person}% bring in a person ("A student…", "Peter…"). Otherwise ask directly ("Which of the following…?", "State…").\n` +
    (P.combo >= 5 ? `- Statements: about ${P.combo}% of the multiple-choice questions give numbered statements ${P.fmt === 'I' ? 'I, II, III with options such as "I and II only"' : '(1) (2) (3) with options such as "(1) and (2) only"'}.\n` : '') +
    `- Tables: ${P.table < 10 ? 'the book\'s exercises rarely give a table: use one only when the data truly needs it' : `about ${P.table}% give a table`}.\n` +
    `- Length: about ${P.words} words per question, parts included (set the scene, then ask).\n` +
    `- Written answers: start each part with a command word like the book's (State, Name, Explain, Suggest, Calculate, Compare, Describe).\n` +
    `- Options: make all four about the same length; the right answer is the longest option in at most 1 question in 4 (often make a wrong option the longest).`;
}

// the questions to rewrite, biggest gap first, each with what to change (at most max)
function fixes(qs, P, max = 72) {
  P = P || DEFAULT; const m = measure(qs, P); if (!m) return { list: [], m };
  const QA = qs.filter((q) => q && !q.pending && q.src !== 'book' && (Number(q.restyled) || (q.restyled ? 1 : 0)) < 2);
  // 30 Dec 2026: the exam's style is fixed on the exam step (level 3-4) only; easy and medium questions are made plain (below)
  const Q = QA.filter((q) => Number(q.level) >= 3).length >= 5 ? QA.filter((q) => Number(q.level) >= 3) : QA;
  const N = m.ours.n, need = (gap, slack) => Math.max(0, Math.ceil(((gap - slack) * N) / 100));
  const notes = new Map(), big = new Set(), add = (q, why, structural) => { if (structural) { if (big.has(String(q.id))) return false; big.add(String(q.id)); } const k = String(q.id); if (!notes.has(k)) notes.set(k, { q, why: [] }); const x = notes.get(k); if (!x.why.includes(why)) x.why.push(why); return true; };
  const F = new Map(Q.map((q) => [String(q.id), feats(q)]));
  // 1. pointless drawings: the student must identify the labels (or the drawing goes)
  for (const q of QA.filter((q) => F.get(String(q.id)) ? F.get(String(q.id)).deco : feats(q).deco)) add(q, 'the drawing is pointless because the question names its labels: make the student identify the labelled parts from the drawing (never say what P, Q, R... are, in the question or the options, e.g. "Which labelled structure is also found in animal cells? A P  B Q  C R  D S"), or drop the drawing if the question doesn\'t need it', true);
  // 2. people where the book doesn't use them
  let nPer = need(m.ours.person - P.person, 3);
  for (const q of Q.filter((q) => F.get(String(q.id)).person)) { if (nPer <= 0) break; if (big.has(String(q.id))) { nPer--; continue; } if (add(q, 'ask directly: drop the named person and the story (keep an experiment or data only if the task needs it)', true)) nPer--; }
  // 3. the (1)(2)(3) format
  const mcN = Q.filter((q) => F.get(String(q.id)).mcq).length; let nCo = Math.max(0, Math.ceil(((P.combo - m.ours.combo - 3) * mcN) / 100));
  for (const q of Q.filter((q) => F.get(String(q.id)).mcq && !F.get(String(q.id)).combo && !F.get(String(q.id)).pic)) { if (nCo <= 0) break; if (add(q, P.fmt === 'I' ? 'use the exam\'s statement format: three numbered statements I, II, III and options such as "I and II only", "I, II and III"' : 'use the exam\'s statement format: three numbered statements (1) (2) (3) and options such as "(1) and (2) only", "(1), (2) and (3)"', true)) nCo--; }
  // 4. the right answer gives itself away by length
  { const gv = Q.filter((q) => F.get(String(q.id)).give), mcN2 = Q.filter((q) => F.get(String(q.id)).mcq).length; let nG = Math.max(0, gv.length - Math.round(mcN2 * 0.25));
    for (const q of gv) { if (nG-- <= 0) break; add(q, 'make the four options about the same length, and make a WRONG option the longest: the right answer must not stand out by its length'); } }
  // too few hard questions: level-3 questions become level 4 (evaluate, design, unfamiliar data), same key idea
  { let nH = need((P.hard || 20) - m.ours.hard, 3);
    for (const q of Q.filter((q) => Number(q.level) === 3 && !big.has(String(q.id)))) { if (nH <= 0) break; if (add(q, 'make it a level 4 question (Analyse/evaluate): give unfamiliar data or an experiment and ask the student to evaluate a claim, design or improve the investigation, or predict and justify, on the same key idea', true)) nH--; } }
  // 5. tables the book wouldn't use
  let nTb = need(m.ours.table - P.table, 4);
  for (const q of Q.filter((q) => F.get(String(q.id)).table)) { if (nTb-- <= 0) break; add(q, 'no table: give the information in a sentence or a drawing'); }
  // 6. too long (or too short) compared with the exam
  if (m.scores.words < 90) { const long = m.ours.words > P.words, lim = P.words;
    for (const q of Q.filter((q) => (long ? F.get(String(q.id)).words > lim * 1.5 : F.get(String(q.id)).words < lim * 0.5)).slice(0, Math.ceil(N / 4)))
      add(q, long ? `shorten it to about ${lim} words (set the scene in one or two sentences, then ask)` : `give it a short scene or data first, about ${lim} words in all, like the exam`); }
  // 6. written questions without a command word
  for (const q of Q.filter((q) => F.get(String(q.id)).cmd === false)) add(q, 'start each part with a command word like the book\'s (State, Name, Explain, Suggest, Calculate, Compare)');
  // easy and medium questions that read like exam questions: made short and plain (only the excess over 20%)
  { const lo = QA.filter((q) => Number(q.level) <= 2 && !big.has(String(q.id))), bad = lo.filter((q) => { const f = feats(q); return !(f.words <= (f.mcq ? 40 : 45) && !f.person && !f.combo); });
    let nP = Math.max(0, bad.length - Math.round(lo.length * 0.2));
    for (const q of bad) { if (nP-- <= 0) break; add(q, `make it ${Number(q.level) <= 1 ? 'an EASY warm-up: one direct question on one fact, under 20 words' : 'a MEDIUM question: explain or apply one idea, asked directly, under 35 words'}; no named person, story, invented data or (1)(2)(3) statements; keep the same key idea and level`, true); } }
  const list = [...notes.values()].sort((a, b) => b.why.length - a.why.length).slice(0, max).map((x) => ({ id: String(x.q.id), why: x.why.join('; ') }));
  return { list, m };
}

// 31 Dec 2026 (Philip: re-sort mislabelled questions): a question's step on the ladder follows how it is actually written:
// an "easy" one that isn't short and plain becomes medium (or exam-style if it has statements or is long), a "medium" one
// with statements or over 70 words becomes exam-style. Levels only go up; the question itself is unchanged.
function relevel(q) {
  if (!q || q.src === 'book') return null; const l = Number(q.level) || 2, f = feats(q), plain = f.words <= (f.mcq ? 40 : 45) && !f.person && !f.combo;
  if (l === 1 && !plain) return f.combo || f.words > 60 ? 3 : 2;
  if (l === 2 && (f.combo || f.words > 70)) return 3;
  return null;
}
module.exports = { relevel, feats, profileFrom, estimateFor, measure, targets, fixes, DEFAULT };

// 31 Dec 2026 (Philip: "you have A, B, C, D choices and then also 1, 2, 3, why?"): a (1)(2)(3) question whose numbered
// statements ended up IN the options (from a book import or a rewrite) is put back in exam format: the statements go
// in the question, and each option becomes "(1) only", "(1) and (2) only", ... The right letter stays the same.
function combofix(q) {
  if (!q || q.type !== 'mcq' || !Array.isArray(q.options) || q.options.length !== 4 || /\(1\)/.test(String(q.stem || ''))) return null;
  const parse = (o) => { const out = []; const re = /\((\d)\)\s*([^()]*?)(?=\s*\(\d\)|$)/g; let m; while ((m = re.exec(String(o)))) out.push([Number(m[1]), m[2].trim()]); return out; };
  const P = q.options.map(parse);
  const withText = P.filter((p) => p.some(([, t]) => t && !/^(only|and)?$/i.test(t) && t.split(/\s+/).length >= 2));
  if (withText.length < 2) return null;
  const S = {}; for (const p of P) for (const [n, t] of p) if (t && t.split(/\s+/).length >= 2 && !/\bonly\b/i.test(t)) S[n] = S[n] || t.replace(/[,;]\s*(and)?\s*$/i, '').replace(/\s+and$/i, '');
  const nums = Object.keys(S).map(Number).sort((a, b) => a - b); if (nums.length < 2 || nums.length > 4 || nums.some((n, i) => n !== i + 1)) return null;
  const lab = (ns) => (ns.length === nums.length && ns.length > 1 ? `${ns.slice(0, -1).map((n) => `(${n})`).join(', ')} and (${ns[ns.length - 1]})` : ns.length === 1 ? `(${ns[0]}) only` : `${ns.slice(0, -1).map((n) => `(${n})`).join(', ')} and (${ns[ns.length - 1]}) only`);
  const opts = P.map((p, i) => { const ns = [...new Set(p.map(([n]) => n))].sort((a, b) => a - b); return ns.length ? lab(ns) : String(q.options[i]); });
  if (new Set(opts).size !== 4) return null;
  return { stem: `${String(q.stem || '').trim()}\n\n${nums.map((n) => `(${n}) ${S[n]}`).join('\n')}`, options: opts };
}
module.exports.combofix = combofix;

// 31 Dec 2026 (Philip: "no short answer questions where it looks like you can just do multiple choice"): a 1-mark part
// that offers its own choices ("State whether most eukaryotes are unicellular or multicellular.") becomes tap buttons;
// parts that ask the student to recall a word ("Name the structure labelled X") stay typed.
function choicefix(q) {
  if (!q || !['short', 'structured'].includes(q.type) || !Array.isArray(q.parts)) return 0;
  let n = 0;
  for (const p of q.parts) {
    if (!p || p.options || (Number(p.marks) || 1) > 1 || !Array.isArray(p.mark_scheme) || !p.mark_scheme.length) continue;
    const pr = String(p.prompt || ''); if (!/^\s*(state|say|decide|which|is|are|does|do|name)\b/i.test(pr) || /\b(explain|why|how|describe|suggest)\b/i.test(pr)) continue;
    const m = pr.match(/(?:^|[\s,(:])((?:[A-Za-z0-9μ°%.-]+ ){0,2}[A-Za-z0-9μ°%.-]+) or ((?:[A-Za-z0-9μ°%.-]+ ){0,2}[A-Za-z0-9μ°%.-]+)\s*[,?.)]/);
    if (!m) continue;
    let a = m[1].trim(), b = m[2].trim(); const strip = (s) => s.replace(/^(whether|which|is|are|the|a|an|it|they)\s+/i, '').trim();
    b = strip(b); { const k = b.split(/\s+/).length, aw = a.split(/\s+/); a = strip(aw.slice(-k).join(' ')); if (a.split(/\s+/).length !== k) { a = aw[aw.length - 1]; b = b.split(/\s+/)[0]; } } if (!a || !b || a.toLowerCase() === b.toLowerCase()) continue;
    const ans = String(p.mark_scheme[0]).toLowerCase().replace(/[^a-z0-9μ°% ]/g, ' ').trim(), A = a.toLowerCase(), Bv = b.toLowerCase();
    const hitA = ans.startsWith(A) || new RegExp(`\\b${A.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(ans), hitB = ans.startsWith(Bv) || new RegExp(`\\b${Bv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(ans);
    if (hitA === hitB) continue;
    p.options = [a, b]; p.answer = hitA ? 0 : 1; p.prompt = pr.replace(/^\s*(state|say|decide)\s+/i, (x) => x).trim(); n++;
  }
  return n;
}
module.exports.choicefix = choicefix;
