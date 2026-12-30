// POST /api/chapters   — tidy up the chapters found in an uploaded book
// body: { title, text: the book outline (contents pages + first lines of every page), pageCount, lang }
// returns: { chapters: [{ title, start, skip }] }

const { callTool, sectionBlock, handler } = require('../lib/claude');

const RULES = `You are now organising a textbook into revision chapters. Below the request is an outline of the book:
its contents pages (if found), the app's first guess at chapters, and the first lines of every PDF page.
- Use the book's top-level chapters or units (e.g. "Chapter 2", "Unit 2", "2 Cells and molecules of life", "第一課"), one entry
  each. Numbered sections inside a chapter (2.1, 2.2, ...) are NOT separate chapters: they stay inside their chapter, which
  is split into its sections later. A PDF that holds a single chapter is ONE chapter, titled with that chapter's own title
  and number (e.g. "2 Cells and molecules of life"), never with its first section's title. (29 Dec 2026, Philip)
- The chapter's exercises, practice questions or revision pages at its end are their own entry, titled as printed.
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
- For maths, say in each mix item whether it needs a picture the app can draw (a labelled shape, a bar graph or a line graph);
  the app cannot draw circles, solids, clocks, pie charts or pictures of objects.
- Formats describe the KIND of exercise generically, never its content. The mix copies the SHAPE of the book's exercises
  (type, number of blanks or parts, level), never their content.
- Under "missing", list the chapter's exercise formats PrepBuddy cannot make yet. PrepBuddy can make: pick one of 4
  (text or 4 drawings), typed short answers and multi-part written answers with working, writing tasks, matching,
  put in order, tap all that fit, sort into groups, tables in the question, drawing on a dot grid (shade the front /
  top / side view of unit cubes, draw a shape with a given area, both marked exactly: type griddraw) and freehand
  drawing on a dot grid (complete a symmetric figure: type sketch); and it can draw: dot grids, labelled polygons (with
  grids, shading, dashed lines, angle arcs, equal-side marks, nets), bar and line graphs, bar models, number lines,
  double number lines, fraction bars, clocks, rulers, measuring jugs, thermometers, weighing scales, sums in vertical
  form, long division, cuboids, joined cuboids, triangular prisms, cylinders, circles (radius, sectors, polygon inside),
  pie charts, band graphs, place value charts with counters, and several shapes together (patterns of joined copies,
  rectangles of unit squares on a grid). Anything else (other pictures, or answering by drawing, colouring, dragging, measuring
  with a real ruler) goes under "missing". Leave it empty if everything is covered.
  Do NOT list: (1) hands-on classroom activities that are not test questions (folding or cutting paper, counters or
  blocks, games, measuring real objects, constructing with a compass or protractor, group discussion); (2) anything an
  existing type can test the same skill with: a "draw" or "construct" task becomes pick-the-drawing, "shade or circle the
  ones that…" becomes tap all that fit, "read the graph" uses the drawings above. List only kinds of written test
  question that none of these can stand in for.
- In the mix, keep practice quick where the book's exercise is quick: one-step items (conversions, single calculations,
  reading a scale, facts) are mcq or short. Use structured with working only for the book's multi-step problems.
  Aim for roughly a third mcq (or match/select/order) in maths and science chapters.
Write in the language named in the request.`;

// mode 'match' (admin matching books): the school textbook's own chapters, exactly as its contents page lists them,
// so the same book always gives the same chapters (stronger model, temperature 0).
const MATCH_RULES = `You are now listing the chapters of a primary-school textbook so that practice can follow it chapter by chapter.
Below the request is an outline of the book: its contents pages (if found), the PDF's own bookmarks or the app's first
guess, and the first lines of every PDF page.
- Use the book's own top-level chapters (often called Unit, Chapter, Topic, Lesson, 單元, 第一課), exactly as listed on the
  contents page, one entry per chapter, in order. Do not merge short chapters or split long ones; ignore page counts.
- Do not list sub-sections (e.g. "Part A", "1.2", lesson pages inside a unit) as chapters.
- Titles are the headings as printed, with their numbers (e.g. "Unit 3 Fractions"), in the book's own language.
- start_page is the PDF page number (the "pN" in the outline). Printed page numbers often differ from PDF page numbers by a
  constant offset: work out the offset from a page whose printed number you can see, convert the contents-page numbers,
  and check each chapter's first page really shows its heading.
- Also return entries marked skip for the front matter (cover, contents, preface) and any back matter (glossary, answers,
  index) so those pages are left out.
- If there is no contents page, use the chapter headings printed on the pages themselves.
- Scanned pages sometimes lose a number (e.g. "3" read as a stray symbol like "回" before the title). Check the chapter
  numbering runs without gaps (1, 2, 3 ...): if a chapter number is missing, or the contents mention a chapter you haven't
  listed, find that chapter's heading by its title and list it.`;
const core = async (body, usage) => {
  if (body.mode === 'headings') {
    // 29 Dec 2026 (Philip): scanned books often have a garbled text layer (a heading's "2.5" read as "回", a heading missing).
    // Buddy reads the headings off small pictures of the pages instead, the way a person does.
    const imgs = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length < 400000).slice(0, 10);
    if (!imgs.length) return { headings: [] };
    const out = await callTool({ system: 'You read the headings printed on textbook pages.', sectionBlock: sectionBlock(`${String(body.title || 'Book pages').slice(0, 120)}: the pages' text layer (may be garbled; use it only to check spelling)`, String(body.text || '').slice(0, 30000)), toolName: 'save_headings', images: imgs.map((im, i) => ({ data: im, label: `Image ${i + 1}` })),
      instruction: `The ${imgs.length} images are pages of a textbook, in order. List every heading printed on them, top to bottom: the chapter title, numbered sections (e.g. 2.1, 2.2) and the chapter's exercises, practicals, summaries and key learning boxes (level section), and smaller headings inside a section (level sub). Copy the number and the words exactly as printed. Leave out running headers and footers at the top or bottom edge of every page, page numbers, and figure or table captions.`,
      maxTokens: 3000, usage, step: 'check', force: true });
    const str = (x, n) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, n);
    return { headings: ((out && out.headings) || []).filter((h) => h && Number(h.page) >= 1 && Number(h.page) <= imgs.length && str(h.title, 140))
      .map((h) => ({ i: Number(h.page) - 1, number: str(h.number, 30), title: str(h.title, 140), level: ['chapter', 'section', 'sub'].includes(h.level) ? h.level : 'sub' })).slice(0, 200) };
  }
  if (body.mode === 'recipe') {
    // pages of the chapter that have diagrams (looked at only, never saved): to see which pictures its exercises use
    const pics = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length < 900000).slice(0, 4);
    const grade = String(body.grade || '').slice(0, 20), city = body.city === 'SG' ? 'Singapore (MOE syllabus)' : 'Hong Kong (EDB curriculum)';
    const out = await callTool({
      system: RECIPE_RULES,
      sectionBlock: sectionBlock(body.title || 'Chapter', body.text),
      instruction: `This chapter is from a ${grade} ${String(body.subject || '').slice(0, 40)} textbook used in ${city}${body.series ? ` (${String(body.series).slice(0, 80)})` : ''}. Describe what it teaches.${pics.length ? ` The ${pics.length} attached image(s) are pages of this chapter that have diagrams: look at them ONLY to see which kinds of pictures its examples and exercises use (bar models, shapes, graphs and so on) and set each mix item's diagram to match. Never copy anything from them.` : ''} Write in ${({ 'zh-HK': 'Traditional Chinese as used in Hong Kong schools (standard written Chinese)', 'zh-SG': 'Simplified Chinese as used in Singapore schools', ms: 'standard Malay as used in Singapore schools', ta: 'standard written Tamil as used in Singapore schools' })[body.lang] || 'British English'}.`,
      toolName: 'save_recipe',
      images: pics,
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
      mix: (Array.isArray(out.mix) ? out.mix : []).filter((m) => m && ['mcq', 'short', 'structured', 'essay', 'match', 'order', 'select', 'sort', 'drawchoice'].includes(m.type))
        .map((m) => ({ type: m.type, level: Math.max(1, Math.min(4, Math.round(Number(m.level) || 2))), format: str(m.format, 160), ...(m.diagram && m.diagram !== 'none' ? { diagram: str(m.diagram, 20) } : {}) })).slice(0, 8),
      missing: (Array.isArray(out.missing) ? out.missing : []).filter((x) => x && x.format).slice(0, 8)
        .map((x) => ({ format: str(x.format, 140), needs: str(x.needs, 160), count: Math.max(1, Math.min(50, Math.round(Number(x.count) || 1))) })),
    } };
  }
  const n = Math.max(1, Math.min(5000, Number(body.pageCount) || 1));
  const out = await callTool({
    system: body.mode === 'match' ? MATCH_RULES : RULES,
    sectionBlock: sectionBlock(body.title || 'Book outline', body.text),
    instruction: `The book has ${n} PDF pages. List its chapters.`,
    toolName: 'save_chapters',
    maxTokens: 6000,
    usage,
    ...(body.mode === 'match' ? { step: 'write', temperature: 0 } : { step: 'check' }),
  });
  const chapters = (Array.isArray(out.chapters) ? out.chapters : [])
    .map((c) => ({ title: String(c.title || '').slice(0, 140), start: Math.round(Number(c.start_page)), skip: !!c.skip }))
    .filter((c) => c.start >= 1 && c.start <= n);
  return { chapters };
};
module.exports = handler(core);
module.exports.core = core; // 30 Dec 2026: the server's own upload reading uses it too
