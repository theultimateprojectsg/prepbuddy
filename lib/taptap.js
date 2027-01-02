// 1 Jan 2027 (Philip: "a lot of our written questions can be MCQ"): a typed part that only asks to State / Name / Identify /
// Give / List a fact becomes four tap choices (marked by the app, no AI marking). Used when new questions are written
// (Haiku, "check" step) and by the admin's parts_tap action.
const RX = /^\s*(State|Name|Identify|Give|List)\b/;
const recallParts = (q) => (Array.isArray(q && q.parts) ? q.parts.map((p, k) => (p && RX.test(p.prompt || '') && !p.options && !p.grid && !p.sketch ? k : -1)).filter((k) => k >= 0) : []);
async function convert(CL, book, q, use, step = 'check') {
  if (book && book.kind === 'language') return 0; // 2 Jan 2027: English structured parts are typed (Philip)
  const ks = recallParts(q); if (!ks.length) return 0;
  const t = await CL.callText({ bare: true, step, maxTokens: 1500, usage: use, messages: { system: [{ type: 'text', text: `You turn typed "State/Name" parts of a ${book.level || 'school'} ${book.subject || ''} question into four tap choices. For each part give: the right choice first, then three wrong choices. Rules: the right choice says what the mark scheme says, in a few words (if two or three points are asked for, the right choice lists them all, joined with "and"); wrong choices are believable mistakes a student of this level would make about THIS topic (never silly, never off-topic, never "all/none of the above"), the same style and about the same length as the right one, and each clearly wrong by the textbook; no choice over 14 words. Reword the prompt only as much as needed so it asks to choose (e.g. "State the function of X." -> "What is the function of X?"). Reply with JSON only: {"parts":[{"k":<part index>,"prompt":"...","right":"...","wrong":["...","...","..."]}]}` }],
    list: [{ role: 'user', content: `Question: ${q.stem}\n\n${q.parts.map((p, k) => `Part index ${k} ${p.label || ''}: ${p.prompt}\nMark scheme: ${(p.mark_scheme || []).join(' | ')}`).join('\n\n')}\n\nTurn ONLY these part indexes into choices: ${ks.join(', ')}` }] } });
  let j; try { j = JSON.parse(String(t).replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch { return 0; }
  const ok = (j.parts || []).filter((x) => x && ks.includes(x.k) && x.right && Array.isArray(x.wrong) && x.wrong.length === 3 && x.prompt);
  return apply(q, ok).length;
}
// puts the choices into the question (right answer in a random place); returns what changed
function apply(q, list) {
  const did = [];
  for (const x of list || []) { const p = q.parts[x.k]; if (!p || p.options) continue; const pos = Math.floor(Math.random() * 4), opts = x.wrong.map(String); opts.splice(pos, 0, String(x.right));
    did.push(`(${p.label || x.k}) "${String(p.prompt).slice(0, 60)}"`); p.prompt = String(x.prompt); p.options = opts; p.answer = pos; p.marks = 1; p.mark_scheme = [String(x.right)]; }
  return did;
}
module.exports = { RX, recallParts, convert, apply };
