// POST /api/cando — for the junior Progress page's "I can do this now!" card (17 Dec 2026): turns a question a child
// got wrong before and right later into one short skill line ("Check a division answer"). Made once per question, saved.
// body: { items: [{ id, q, answer, subject }], lang, learner } → { out: { id: line } }
const { callText, checkAccess, readJson, newUsage, httpError, replyLang, attachLearner } = require('../claude');

const LANGS = { en: 'English', zh: 'Traditional Chinese as used in Hong Kong', fr: 'French', ja: 'Japanese' };
const s = (x, n) => String(x == null ? '' : x).slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw httpError(405, 'Use POST.');
    await checkAccess(req); await require('../spend').gate();
    const body = await readJson(req);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 8).map((x) => ({ id: s(x.id, 120), subject: s(x.subject, 60), question: s(x.q, 600), answer: s(x.answer, 200) })).filter((x) => x.id && x.question);
    if (!items.length) return res.end(JSON.stringify({ out: {} }));
    const lang = LANGS[body.lang] ? body.lang : 'en';
    const usage = attachLearner(newUsage(), body);
    const text = await callText({
      messages: {
        system: `A primary school child got each of these questions wrong before and now gets it right. For each one, write the skill they can now do, to show under the heading "I can do this now!".
Rules: 3 to 7 words. Start with a verb. Name the general skill, not this question's numbers or names ("Check a division answer", "Tell a solid from a liquid", "Use the past tense of go"). Simple words a 7-year-old knows. Sentence case, no full stop, no "I can".
Write in ${LANGS[lang]}${lang === 'zh' ? `. ${replyLang('zh')}` : ''}.
Reply with ONLY JSON: {"out":{"<id>":"skill line"}}`,
        list: [{ role: 'user', content: JSON.stringify(items) }],
      },
      maxTokens: 800, usage, step: 'write',
    });
    let o = null;
    try { o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { o = null; }
    const known = new Set(items.map((x) => x.id)), out = {};
    for (const [id, l] of Object.entries((o && o.out) || {})) if (known.has(id) && typeof l === 'string' && l.trim()) out[id] = l.trim().replace(/[.。]$/, '').slice(0, 80);
    res.statusCode = 200;
    res.end(JSON.stringify({ out, usage }));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.status ? e.message : 'Something went wrong.' }));
  }
};
