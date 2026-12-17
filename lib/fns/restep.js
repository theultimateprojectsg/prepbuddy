// POST /api/restep — rewrites the explanations of a child's maths questions (ones made on their device) in the
// maths working style: one step per line, each with "(what this step does)". Used once per maths book (17 Dec 2026).
// body: { items: [{ id, q, answer, explanation }], lang, learner } → { out: { id: explanation } }
const { MATH_STEPS, callText, checkAccess, readJson, newUsage, httpError, replyLang, attachLearner } = require('../claude');

const LANGS = { en: 'English', zh: 'Traditional Chinese as used in Hong Kong', fr: 'French', ja: 'Japanese' };
const s = (x, n) => String(x == null ? '' : x).slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw httpError(405, 'Use POST.');
    await checkAccess(req); await require('../spend').gate();
    const body = await readJson(req);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 20).map((x) => ({ id: s(x.id, 120), question: s(x.q, 700), answer: s(x.answer, 400), explanation: s(x.explanation, 900) })).filter((x) => x.id && x.explanation);
    if (!items.length) return res.end(JSON.stringify({ out: {} }));
    const lang = LANGS[body.lang] ? body.lang : 'en';
    const usage = attachLearner(newUsage(), body);
    const text = await callText({
      messages: {
        system: `You rewrite the explanations of maths practice questions for a primary school child so each one is easy to follow.
Keep the same method and the same numbers and answer; do not add new content or change what is right. Rewrite only the layout and add the step notes.
${MATH_STEPS}
Non-calculation sentences (a rule, a conclusion like "So the answer is 24.") stay as short lines of their own. Use "\\n" between lines.
Write in ${LANGS[lang]}${lang === 'zh' ? `. ${replyLang('zh')}` : ''}, the same language as the explanation.
Reply with ONLY JSON: {"out":{"<id>":"line\\nline\\nline"}}`,
        list: [{ role: 'user', content: JSON.stringify(items) }],
      },
      maxTokens: 4000, usage, step: 'write',
    });
    let o = null;
    try { o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { o = null; }
    const known = new Set(items.map((x) => x.id)), out = {};
    for (const [id, ex] of Object.entries((o && o.out) || {})) if (known.has(id) && typeof ex === 'string' && ex.trim()) out[id] = ex.trim().slice(0, 1200);
    res.statusCode = 200;
    res.end(JSON.stringify({ out, usage }));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.status ? e.message : 'Something went wrong.' }));
  }
};
