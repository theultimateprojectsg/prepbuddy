// POST /api/lastlook — "Last look": the child's personal review sheet to read on the way to a test.
// It turns what they keep getting wrong into short things to remember, each with a worked example,
// so they refresh their weak spots without doing new questions (which can cause panic just before a test).
// body: { items: [{ id, ch, q, right, said, n }], mixups: [{ title, detail }], chapters: [title], subject, lang, learner }
// → { forget: [{ rule, example }], mixups: [{ a, a_means, b, b_means, example }], must: [{ fact, example }] }
// Called about once per test (the browser keeps the result so it works offline). No names are sent.
const { callText, checkAccess, readJson, newUsage, httpError, replyLang, attachLearner } = require('../claude');

const LANGS = { en: 'English', zh: 'Traditional Chinese as used in Hong Kong', fr: 'French', ja: 'Japanese' };
const s = (x, n) => String(x == null ? '' : x).slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw httpError(405, 'Use POST.');
    await checkAccess(req); await require('../spend').gate();
    const body = await readJson(req);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 30).map((x) => ({
      id: s(x.id, 120), chapter: s(x.ch, 120), question: s(x.q, 600), correct: s(x.right, 500), child_answered: s(x.said, 400), times_wrong: Math.max(1, Math.min(9, Number(x.n) || 1)),
    })).filter((x) => x.id && x.question);
    const mix = (Array.isArray(body.mixups) ? body.mixups : []).slice(0, 3).map((m) => ({ title: s(m.title, 120), detail: s(m.detail, 320) })).filter((m) => m.title);
    const chapters = (Array.isArray(body.chapters) ? body.chapters : []).slice(0, 8).map((c) => s(c, 120));
    if (!items.length && !mix.length) return res.end(JSON.stringify({ forget: [], mixups: [], must: [] }));
    const lang = LANGS[body.lang] ? body.lang : 'en';
    const usage = attachLearner(newUsage(), body);
    const text = await callText({
      messages: {
        system: `You are a kind, experienced tutor writing a child's "last look" sheet: what they read on the bus on the way to their ${s(body.subject, 60) || 'school'} test.
It must refresh the things THIS child keeps getting wrong, calmly. It is for reading only: no questions, no quizzes, nothing to solve, nothing that could make them panic.
Use their wrong answers (and the mix-ups already found) to decide what they need to remember. Then write:
- forget: up to 5 things they keep getting wrong, most costly first. rule: the correct idea in ONE short sentence (about 12 words or fewer), written positively ("The remainder is always smaller than the divisor", not "Don't forget…"). steps: a short WORKED example that shows the rule in action, as 2-4 separate lines a child reads top to bottom. For a calculation: the first line is the sum being worked out ("123 × 21"), each next line is ONE step ("123 × 1 = 123", "123 × 20 = 2460"), the last line is the answer ("123 + 2460 = 2583"). Never put two steps on one line. Each step is {"line": the working, "why": what this step is doing, in 2-6 simple words a 9-year-old understands, e.g. "multiply by the ones digit", "tens digit, so add a 0 first", "add the two rows"}. The first line (the sum) has why "". For words: one or two lines like "like → liked" with why "ends in e, so just add d". Use a fresh example, not the exact question they missed.
- mixups: up to 2 pairs of things they confuse. a / b: the two words or ideas; a_means / b_means: what each one is, at most 8 words; steps: 1-2 short lines that show the difference (line + why).
- must: up to 3 must-know facts or formulas for these chapters that their mistakes show are shaky (not covered above). fact: one line; steps: 1-3 lines of example, written the same way (line + why).
Write at the reading level of their grade (ABOUT THIS STUDENT; about age 9 if not given). Only what their answers really show and what the chapters teach. Fewer, better items beat a long list.
Write in ${LANGS[lang]}${lang === 'zh' ? `. ${replyLang('zh')}` : ''}. Keep subject terms as the textbook uses them.
Reply with ONLY JSON: {"forget":[{"rule":"...","steps":[{"line":"...","why":""},{"line":"...","why":"..."}]}],"mixups":[{"a":"...","a_means":"...","b":"...","b_means":"...","steps":[{"line":"...","why":"..."}]}],"must":[{"fact":"...","steps":[{"line":"...","why":"..."}]}]}`,
        list: [{ role: 'user', content: JSON.stringify({ chapters_on_the_test: chapters, wrong_answers: items, mixups_found: mix }) }],
      },
      maxTokens: 1800, usage, step: 'write',
    });
    let o = null;
    try { o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { o = null; }
    const arr = (x) => (Array.isArray(x) ? x : []);
    const st = (x) => (arr(x.steps).length ? arr(x.steps) : x.example ? [x.example] : []).map((l) => (l && typeof l === 'object' ? { line: s(l.line, 120), why: s(l.why, 60) } : { line: s(l, 120), why: '' })).filter((l) => l.line).slice(0, 5);
    const out = {
      forget: arr(o && o.forget).filter((x) => x && x.rule).slice(0, 5).map((x) => ({ rule: s(x.rule, 160), steps: st(x) })),
      mixups: arr(o && o.mixups).filter((x) => x && x.a && x.b).slice(0, 2).map((x) => ({ a: s(x.a, 40), a_means: s(x.a_means, 80), b: s(x.b, 40), b_means: s(x.b_means, 80), steps: st(x) })),
      must: arr(o && o.must).filter((x) => x && x.fact).slice(0, 3).map((x) => ({ fact: s(x.fact, 160), steps: st(x) })),
    };
    res.statusCode = 200;
    res.end(JSON.stringify({ ...out, usage }));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.status ? e.message : 'Something went wrong.' }));
  }
};
