// 1 Jan 2027 (Philip approved): Buddy writes in batches at the same time, and a batch can't see what the others wrote,
// so several may ask the same easy fact ("Most enzymes have an optimum temperature of about…" 5 times). When new
// questions are combined into the book, a new one that asks the same thing as another at the same level is dropped.
// The same fact at a different level (easy → medium → exam) is kept on purpose (the building blocks).
const STOP = new Set('which what when where that this these those with from into than then they their there have been were will would could should about other some most more only also each both does following correct correctly statement statements shows shown below above state name explain describe suggest student students option options answer question about given their value range'.split(' '));
function words(q) {
  const co = 'ABCD'.indexOf(q.correct_option), ans = co >= 0 && Array.isArray(q.options) ? String(q.options[co] || '') : '';
  const t = [String(q.stem || '').replace(/\|[^\n]*\|/g, ' '), ans, ...(q.parts || []).map((p) => (p && p.prompt) || '')].join(' ').toLowerCase(); // the question and its answer; tables left out
  return new Set((t.match(/[a-z][a-z-]{3,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(es|s)$/, '')));
}
function same(a, b, wa, wb, th = 0.6) {
  if ((Number(a.level) || 2) !== (Number(b.level) || 2)) return false;
  const A = wa || words(a), B = wb || words(b); let n = 0; A.forEach((w) => { if (B.has(w)) n++; });
  const m = Math.min(A.size, B.size); return m >= 3 && n >= 3 && n / m >= th;
}
module.exports = { words, same };
