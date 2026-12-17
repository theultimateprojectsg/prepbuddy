// POST /api/helptip — the primary parent page's "One way to help" (17 Dec 2026): one question a parent can ask at the
// dinner table about the child's weakest spot this week, and one line on why. Made once a week, saved on the device.
// body: { subject, chapter, mistakes: [{ q, said, answer }], child, lang, learner } → { ask, why }
const { callText, checkAccess, readJson, newUsage, httpError, replyLang, attachLearner } = require('../claude');

const LANGS = { en: 'English', zh: 'Traditional Chinese as used in Hong Kong', fr: 'French', ja: 'Japanese' };
const s = (x, n) => String(x == null ? '' : x).slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw httpError(405, 'Use POST.');
    await checkAccess(req); await require('../spend').gate();
    const body = await readJson(req);
    const info = { subject: s(body.subject, 60), chapter: s(body.chapter, 120), child: s(body.child, 40) || 'your child',
      mistakes: (Array.isArray(body.mistakes) ? body.mistakes : []).slice(0, 4).map((m) => ({ question: s(m.q, 400), childSaid: s(m.said, 200), rightAnswer: s(m.answer, 200) })) };
    if (!info.chapter) return res.end(JSON.stringify({}));
    const lang = LANGS[body.lang] ? body.lang : 'en';
    const usage = attachLearner(newUsage(), body);
    const text = await callText({
      messages: {
        system: `You help the parent of a primary school child. From the child's weak spot this week, write ONE question the parent can ask casually at the dinner table or in the car, with no worksheet, that gets the child talking about the idea they keep getting wrong.
Rules: the question uses everyday things at home (food, toys, the kitchen, shopping, the weather) and simple words. It must not need the parent to know the subject well. Do not quiz with numbers to work out on paper. Under 25 words.
Then one short line for the parent (under 22 words): what the child mixes up or finds hard, in plain words, and why talking about it helps. No jargon, no "Unit" numbers.
Write in ${LANGS[lang]}${lang === 'zh' ? `. ${replyLang('zh')}` : ''}.
Reply with ONLY JSON: {"ask":"...","why":"..."}`,
        list: [{ role: 'user', content: JSON.stringify(info) }],
      },
      maxTokens: 400, usage, step: 'write',
    });
    let o = null;
    try { o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { o = null; }
    const ask = o && typeof o.ask === 'string' ? o.ask.trim().slice(0, 220) : '', why = o && typeof o.why === 'string' ? o.why.trim().slice(0, 220) : '';
    res.statusCode = 200;
    res.end(JSON.stringify(ask ? { ask, why, usage } : { usage }));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.status ? e.message : 'Something went wrong.' }));
  }
};
