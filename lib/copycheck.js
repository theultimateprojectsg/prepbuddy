// 18 Dec 2026 (Philip): PrepBuddy's own library books are also sold separately, so questions and lessons
// must never repeat a book's wording. A "copy" is 10+ words (or 18+ Chinese characters) in a row from the book.
// Runs the book itself repeats 3+ times (stock lines like "Fill in the blanks") don't count.
const RUN_W = 10, RUN_C = 18;
function runs(text, counts) {
  const t = String(text || '').toLowerCase(), out = counts || new Set();
  const add = (k) => (counts ? counts.set(k, (counts.get(k) || 0) + 1) : out.add(k));
  const w = t.match(/[a-z0-9']+/g) || []; for (let i = 0; i + RUN_W <= w.length; i++) add(w.slice(i, i + RUN_W).join(' '));
  const c = (t.match(/[\u3400-\u9fff]/g) || []).join(''); for (let i = 0; i + RUN_C <= c.length; i++) add(c.slice(i, i + RUN_C));
  return out;
}
const bookRuns = (text) => new Set([...runs(text, new Map())].filter(([, n]) => n < 3).map(([k]) => k));
const copied = (text, book) => { if (!book || !book.size) return ''; for (const k of runs(text)) if (book.has(k)) return k; return ''; };
// PrepBuddy starter books (pb-…) are written for the app itself, so they may be quoted.
// 28 Dec 2026 (Philip): turned off. Every admin book is PrepBuddy's own and Buddy may reuse anything in them, wording
// included, so questions and lessons no longer have to avoid the book's sentences. The check is kept for if it's needed again.
const ownWords = (id) => false; // was: !!id && !/^pb-/.test(String(id))
const RULE = `OWN WORDS ONLY: this book is sold separately, so NEVER copy its sentences or phrases. Write every question, explanation, example and option entirely in your own words, with your own examples, names and numbers. Don't quote the book or reproduce its examples, tables or case studies; teach and test the same ideas in new ways. Short technical terms (e.g. "knock-out price") are fine.`;
const qText = (q) => [q.stem, ...(q.options || []), ...((q.parts || []).flatMap((p) => [p.prompt, ...(p.mark_scheme || []), p.answer])), q.answer, q.explanation, q.extract].filter((x) => typeof x === 'string').join(' \n ');
module.exports = { runs, bookRuns, copied, ownWords, RULE, qText };
