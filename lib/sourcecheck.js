// 1 Jan 2027 (Philip: "make instructions into guarantees"): is a question's source_quote really in the chapter?
// The chapter text comes from scanned pages: words are sometimes dropped and table columns interleave, so word order
// can't be trusted. A quote counts as found when, somewhere in the chapter, at least 80% of its content words sit
// within about 50 words of each other.
const cw = (t) => (String(t || '').toLowerCase().match(/[a-z0-9]+/g) || []).map((w) => w.replace(/s$/, '')).filter((w) => w.length >= 4 || /^\d+$/.test(w));
function index(text) { const w = cw(text), at = new Map(); w.forEach((x, i) => { if (!at.has(x)) at.set(x, []); at.get(x).push(i); }); return { w, at }; }
function found(quote, ix, need = 0.8, span = 50) {
  const q = [...new Set(cw(quote))]; if (q.length < 2) return q.length === 0 ? null : ix.at.has(q[0]);
  const rare = q.filter((x) => ix.at.has(x)).sort((a, b) => ix.at.get(a).length - ix.at.get(b).length)[0]; if (!rare) return false;
  for (const p of ix.at.get(rare).slice(0, 60)) { const win = new Set(ix.w.slice(Math.max(0, p - span), p + span)); if (q.filter((x) => win.has(x)).length / q.length >= need) return true; }
  return false;
}
module.exports = { index, found };
