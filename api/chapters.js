// POST /api/chapters   — tidy up the chapters found in an uploaded book
// body: { title, text: the book outline (contents pages + first lines of every page), pageCount, lang }
// returns: { chapters: [{ title, start, skip }] }

const { callTool, sectionBlock, handler } = require('../lib/claude');

const RULES = `You are now organising a textbook into revision chapters. Below the request is an outline of the book:
its contents pages (if found), the app's first guess at chapters, and the first lines of every PDF page.
- Find the divisions a student would revise by: normally the numbered sections (e.g. "2.1", "第一課") or, if those are very short, the chapters.
  Aim for parts of roughly 4-30 pages each.
- Titles must be the real headings as printed (with their numbers), in the book's own language. Fix any wrong or cut-off guess.
- start_page is the PDF page number (the "pN" in the outline). Printed page numbers often differ from PDF page numbers by a
  constant offset: use the "printed" numbers to convert contents-page numbers into PDF pages, and check against the page's first lines.
- Cover every page in order. Mark cover, contents, preface, index, glossary, answers, references and blank pages as skip.
- If the book has no headings at all, return sensible ranges with short descriptive titles taken from the pages' content.`;

// mode 'recipe' (admin, 2 Dec 2026): read ONE chapter of a textbook the admin owns and describe what it teaches.
// The book's text is used only for this step; nothing from it is saved except this description in our own words.
const RECIPE_RULES = `You are helping PrepBuddy make ORIGINAL practice that follows the chapters of a school textbook.
Read the textbook chapter in the section and describe what it teaches, so that new questions can be written later
WITHOUT the book. Copyright rules (strict):
- Never copy the book: no sentences, passages, dialogues, poems, examples, exercises, names of characters, or specific
  numbers and scenarios from it. Describe skills and ideas in your own words.
- The notes must use your own new examples (new names, new numbers, new sentences) and stay at the book's grade level.
- Key words are single subject terms only (no phrases from the book's texts).
- Formats describe the KIND of exercise generically, never its content. The mix copies the SHAPE of the book's exercises
  (type, number of blanks or parts, level), never their content.
Write in the language named in the request.`;

module.exports = handler(async (body, usage) => {
  if (body.mode === 'recipe') {
    const grade = String(body.grade || '').slice(0, 20), city = body.city === 'SG' ? 'Singapore (MOE syllabus)' : 'Hong Kong (EDB curriculum)';
    const out = await callTool({
      system: RECIPE_RULES,
      sectionBlock: sectionBlock(body.title || 'Chapter', body.text),
      instruction: `This chapter is from a ${grade} ${String(body.subject || '').slice(0, 40)} textbook used in ${city}${body.series ? ` (${String(body.series).slice(0, 80)})` : ''}. Describe what it teaches. Write in ${({ 'zh-HK': 'Traditional Chinese as used in Hong Kong schools (standard written Chinese)', 'zh-SG': 'Simplified Chinese as used in Singapore schools', ms: 'standard Malay as used in Singapore schools', ta: 'standard written Tamil as used in Singapore schools' })[body.lang] || 'British English'}.`,
      toolName: 'save_recipe',
      maxTokens: 4000,
      usage,
      force: true,
    });
    const str = (x, n) => String(x || '').trim().slice(0, n);
    return { recipe: {
      skills: (Array.isArray(out.skills) ? out.skills : []).map((k) => ({ name: str(k && k.name, 120), detail: str(k && k.detail, 400) })).filter((k) => k.name).slice(0, 12),
      formats: (Array.isArray(out.formats) ? out.formats : []).map((f) => str(f, 160)).filter(Boolean).slice(0, 8),
      theme: str(out.theme, 80),
      key_words: (Array.isArray(out.key_words) ? out.key_words : []).map((w) => str(w, 40)).filter(Boolean).slice(0, 15),
      notes: str(out.notes, 4000),
      mix: (Array.isArray(out.mix) ? out.mix : []).filter((m) => m && ['mcq', 'short', 'structured', 'essay'].includes(m.type))
        .map((m) => ({ type: m.type, level: Math.max(1, Math.min(4, Math.round(Number(m.level) || 2))), format: str(m.format, 160) })).slice(0, 8),
    } };
  }
  const n = Math.max(1, Math.min(5000, Number(body.pageCount) || 1));
  const out = await callTool({
    system: RULES,
    sectionBlock: sectionBlock(body.title || 'Book outline', body.text),
    instruction: `The book has ${n} PDF pages. List its chapters.`,
    toolName: 'save_chapters',
    maxTokens: 6000,
    usage,
    step: 'check',
  });
  const chapters = (Array.isArray(out.chapters) ? out.chapters : [])
    .map((c) => ({ title: String(c.title || '').slice(0, 140), start: Math.round(Number(c.start_page)), skip: !!c.skip }))
    .filter((c) => c.start >= 1 && c.start <= n);
  return { chapters };
});
