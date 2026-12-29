// 29 Dec 2026 (Philip: "a 100-page chapter, exam questions can take anything from these pages … how do you know it covers
// everything"): a chapter is split once into its sections (by its own headings). Every question records the line of the
// chapter it came from (source_quote), so questions can be counted per section: a section with no questions is a gap,
// whatever the skills list says. New questions go to the thinnest sections first, and are written from that section's
// text (with an outline of the rest), so a chapter of any length can be used. Kept in library/<id>/sections.json:
// { <unit id>: { at, list: [{ t: title, k: 'teach' | 'exercise' | 'other', s: start, e: end }] } }.
// js/admin.js has a copy of locate() for the chapter map; keep them the same.

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ');
// where in the chapter a quote is: the first 40 characters, else the first run of 3 longer words found
function locate(textNorm, quote) {
  const q = norm(quote).trim(); if (q.length < 8) return -1;
  let i = textNorm.indexOf(q.slice(0, 40)); if (i >= 0) return i;
  const w = q.match(/[a-z]{4,}/g) || [];
  for (let k = 0; k + 2 < w.length; k++) { const m = new RegExp(`\\b${w[k]}\\W+(?:\\w+\\W+)?${w[k + 1]}\\W+(?:\\w+\\W+)?${w[k + 2]}`).exec(textNorm); if (m) return m.index; }
  return -1;
}
// even slices, when the AI can't find the headings
function slices(text) {
  const n = Math.max(1, Math.round(text.length / 6000)), L = text.length, out = [];
  for (let i = 0; i < n; i++) { const s = Math.round(i * L / n), e = Math.round((i + 1) * L / n);
    out.push({ t: `Pages ${Math.floor(s / 2500) + 1}–${Math.max(Math.floor(s / 2500) + 1, Math.ceil(e / 2500))}`, k: 'teach', s, e }); }
  return out;
}
// 29 Dec 2026 (Philip: "how do I know this chapter map is complete?"): the sections always run end to end (each starts
// where the last one ends), so no part of the chapter can fall outside the map. What can go wrong is a missed heading,
// which makes one long section hide a gap inside it, so a teaching section over about 4 pages is cut into even parts.
const MAX_SEC = 10000;
function splitLong(list) {
  const out = [];
  for (const x of list) { const n = x.k === 'teach' ? Math.ceil((x.e - x.s) / MAX_SEC) : 1;
    if (n <= 1) { out.push(x); continue; }
    for (let k = 0; k < n; k++) out.push({ ...x, t: `${x.t} (part ${k + 1} of ${n})`, s: Math.round(x.s + k * (x.e - x.s) / n), e: Math.round(x.s + (k + 1) * (x.e - x.s) / n) }); }
  return out;
}
async function makeSections(C, title, text, usage) {
  try {
    const head = text.length > 160000 ? `${text.slice(0, 150000)}\n…\n${text.slice(-10000)}` : text;
    const out = await C.callTool({ system: 'You map the structure of a textbook chapter.', sectionBlock: C.sectionBlock(title, head), toolName: 'save_sections', maxTokens: 3000, usage, step: 'check', force: true,
      instruction: 'List the chapter\'s sections in order, as its own headings divide it (main sections and sub-sections that teach something separate; about one per 1-4 pages; at most 30). ' +
        'For each, copy the FIRST 8-12 WORDS of its text exactly as printed (the heading itself is fine), and say whether it teaches (teach), is the chapter\'s exercises, questions or answers (exercise), or is something else (other): contents, the chapter\'s opening story or "Think about" page, a summary or Key learning box, a concept map, a key terms or glossary list, recall pages, checkpoints with answers. A part is teach only if it teaches new content.' });
    const T = norm(text), list = [];
    for (const x of (out && out.sections) || []) { if (!x || !x.title || !x.starts_with) continue; const s = locate(T, x.starts_with); if (s < 0) continue;
      list.push({ t: String(x.title).slice(0, 80), k: ['teach', 'exercise', 'other'].includes(x.kind) ? x.kind : 'teach', s }); }
    list.sort((a, b) => a.s - b.s);
    const uniq = list.filter((x, i) => !i || x.s - list[i - 1].s > 200);
    if (uniq.length < 2) return slices(text);
    uniq[0].s = 0; uniq.forEach((x, i) => { x.e = i + 1 < uniq.length ? uniq[i + 1].s : text.length; });
    return splitLong(uniq).slice(0, 60);
  } catch (e) { return slices(text); }
}
// approved (or all) questions per section
function counts(text, list, qs) {
  const T = norm(text), c = list.map(() => 0); let none = 0;
  for (const q of qs || []) { const p = locate(T, q && (q.source_quote || q.source)); if (p < 0) { none++; continue; } const i = list.findIndex((x) => p >= x.s && p < x.e); if (i >= 0) c[i]++; }
  return { c, none };
}
// teaching sections, thinnest first (questions per 5,000 characters)
function thinFirst(text, list, qs) {
  const { c } = counts(text, list, qs);
  return list.map((x, i) => ({ i, x, n: c[i], d: c[i] / Math.max(0.4, (x.e - x.s) / 5000) })).filter((r) => r.x.k === 'teach' && r.x.e - r.x.s > 400).sort((a, b) => a.d - b.d);
}
const outline = (list) => list.filter((x) => x.k !== 'other').map((x) => `- ${x.t}`).join('\n');
const sectionText = (text, x) => text.slice(Math.max(0, x.s - 300), Math.min(text.length, x.e + 300));
module.exports = { locate, makeSections, counts, thinFirst, outline, sectionText, norm };
