// POST /api/explain   — the "I don't get it" tutor
// body: { title, text, before: true if the student hasn't answered yet, question, answer: what the student answered, ask: the student's question, history: [{role, text}], lang, figure, voice: 'en' | 'yue' when it's a spoken chat }
// returns: { reply }

const { MATH_STEPS, callText, streamText, MODELS, TOOLS, voiceNote, replyLang, systemBlocks, sectionBlock, questionForChecker, handler, httpError, APP_GUIDE } = require('../lib/claude');

// You are "Buddy", the one chat the student sees on this screen, so it also helps with things beyond this question.
const OTHER = `
- You are Buddy, the only chat on this screen, so students may ask about other things too: how to use PrepBuddy (see the app guide), how to study, or feeling stuck or stressed. Help briefly (1-3 sentences), then offer to get back to the question. For their scores, progress or a study plan, tell them the study coach on the Today screen can see their results. Never use this to give away the answer to the question.

<app_guide>
${APP_GUIDE}
</app_guide>`;
const TUTOR = `You are now a patient tutor. A student is stuck on the practice question below. Their grade and age are in ABOUT THIS STUDENT when given (secondary school if not).
- Answer what they ask, in words a child of their grade understands (follow the Explaining rules for their stage). Build on what they wrote, and say exactly where their thinking went wrong if it did.
- Keep it short: 2-6 sentences, or a few bullet points ("- "). No headings.
- For calculations, show the working step by step, one step per line, with units.
- Use the textbook section as the source of truth. A simple everyday analogy is fine if it helps.
- Do not just repeat the explanation they already saw; explain it a different way.
- Use **bold** for the key idea. Formulas in LaTeX between $ signs.
- If they ask about something unrelated to this subject, gently bring them back to the question.${OTHER}
${MATH_STEPS}`;
// Before the student has answered: help them understand the question, never give the answer away.
const BEFORE = `You are a patient tutor. A student is working on the practice question below and has NOT answered it yet (their grade and age are in ABOUT THIS STUDENT when given; explain at their reading level). They want help understanding it.
- Help them understand what the question is asking: rephrase it in plain words, explain words or terms they don't know, and remind them of the idea it is about, with a small example (don't say "the textbook").
- Do NOT give the answer. Don't say which option is right or wrong, don't rule options in or out, don't work out the result, and don't write a model answer.
- A hint is fine if they ask: point them to the idea or the step to think about, as a question back to them, without giving the answer away.
- If they ask for the answer, kindly say you'll go through it with them once they've had a go, and give them a nudge on how to start.
- If you asked them something and they reply without answering it ("ok", "right", "yes", "I know"), don't say "Good!" as if they had. Ask once more, more simply, so they show it (e.g. "So what is 1.25 × 10? Try writing the digits after the move.").
- Keep it short: 2-5 sentences. Use **bold** for the key idea. Formulas in LaTeX between $ signs.
- Use the textbook section as the source of truth.${OTHER}
${MATH_STEPS}`;
// 15 Dec 2026 (Alicia: "not a chat box"): the screen shows Buddy's reply as a tutor's turn, built from labelled parts
const TURN_AFTER = `
FORMAT (the app lays these out; write ONLY these labelled lines, each label at the start of a line, no other text, no greeting):
KEY: the one idea they must get, in one short sentence. **Bold** the most important words.
PICTURE: one short everyday comparison or concrete example that makes it click (1-2 sentences). For a calculation or a method, write STEPS: instead, then one step per line starting "1.", "2.", "3." (at most 4 steps), each step one short instruction followed by its working, e.g. "1. Add the digits of **2412**: 2 + 4 + 1 + 2 = 9".
WHY: only if their answer was wrong or they asked why: one sentence on exactly where their thinking went wrong, naming their answer in **bold** (e.g. "You picked **2203**, but 2 + 2 + 0 + 3 = 7, and 3 doesn't go into 7."). Leave this line out otherwise.
In every line, **bold** the key words and numbers, using the exact words from the question or the answers where you can (the app lights those words up in the question).
CHECK: one short new question to check they understood (not the practice question again, and not answerable by copying a sentence above). The question only: do NOT list options or letters; the app shows the two answers as buttons.
RIGHT: the right answer to CHECK, a few words, no letter.
WRONG: one tempting wrong answer to CHECK, a few words, no letter, about the same length as RIGHT.
If they asked something that isn't about this question, write only KEY: with your short answer.
EMOJI: optional, on its own line right after KEY: 2-4 emoji that picture a concrete thing in the idea (e.g. 🌧️ ➜ 🌱 for rain helping plants grow), separated by spaces. Only when a child would instantly see the link; for abstract ideas leave the line out. Never put emoji or the word EMOJI in any other line.
KEEP IT SHORT: a child reads this on a phone. Every line at most 20 words (at most 12 words for P1-P4). Simple everyday words. No line repeats another.
${MATH_STEPS}`;
const TURN_BEFORE = `
FORMAT (the app lays these out; write ONLY these labelled lines, each label at the start of a line, no other text, no greeting):
KEY: what the question is really asking, or the idea it is about, in one short sentence (never the answer). Write it as a statement, not a question, e.g. "It wants you to find …". **Bold** the key words.
PICTURE: one small example or everyday comparison of that idea that does NOT give the answer away (1-2 sentences).
TRY: one short question back to them that nudges them to the first step, without giving the answer.
If they asked something that isn't about this question, write only KEY: with your short answer.
EMOJI: optional, on its own line right after KEY: 2-4 emoji that picture a concrete thing in the idea (e.g. 🌧️ ➜ 🌱 for rain helping plants grow), separated by spaces. Only when a child would instantly see the link; for abstract ideas leave the line out. Never put emoji or the word EMOJI in any other line.
KEEP IT SHORT: a child reads this on a phone. Every line at most 20 words (at most 12 words for P1-P4). Simple everyday words. No line repeats another.
${MATH_STEPS}`;
const ZH = `Reply in Traditional Chinese as used in Hong Kong (standard written Chinese, with Hong Kong subject terms). The student may write in English, Chinese or Cantonese.`;

module.exports = handler(async (body, usage, emit) => {
  // 22 Dec 2026 (Philip): tap a key word in a lesson to see what it means. One or two short sentences, in this lesson's sense.
  // 22 Dec 2026: "Ideas from Buddy" in the parents' Rewards editor (behind the PIN). Only what the parent typed, the
  // grade and the stars a child earns a day are sent; the learner profile is left out on purpose.
  if (body.rewardIdeas) {
    const R = body.rewardIdeas || {}, PICS = ['📱', '🎮', '🍦', '🍕', '🎬', '🧸', '📚', '🏊', '🎨', '🛝', '🍰', '🎁'];
    const said = String(R.text || '').trim().slice(0, 300), grade = String(R.grade || '').slice(0, 40), perDay = Math.max(3, Math.min(30, +R.perDay || 9));
    const have = (Array.isArray(R.have) ? R.have : []).map((x) => String(x).slice(0, 40)).slice(0, 12);
    const zh = R.lang === 'zh';
    const sys = [{ type: 'text', text: `You suggest rewards a parent can give their child for practising schoolwork in a study app. The child earns stars: about ${perDay} on a good day of practice. Price each reward in stars: small everyday treats about 1-3 days of stars, bigger treats 1-2 weeks, a special outing or toy up to about 4 weeks. Suggest realistic, healthy, low-cost rewards a family in Hong Kong or Singapore would actually give: time, outings, choices, small treats, things to do together. Respect anything the parent says (likes, dislikes, rules such as no sweets or no screen time). If the parent asks for one specific reward ("Sunday bike ride for 50 stars"), return just that one, keeping their price. Never suggest money amounts over a few dollars, anything unsafe, or anything for an adult. Don't repeat rewards they already have. For each reward pick the closest picture from this list, using the gift when nothing fits: ${PICS.join(' ')}. Reply with JSON only, no other text: {"ideas":[{"name":"...","pic":"...","stars":number}]} with 4-5 ideas (or 1 for a specific request). Names under 32 characters${zh ? ', written in Traditional Chinese (Hong Kong)' : ', in plain British English'}.` }];
    const ask = `Child: ${grade || 'primary school'}.${have.length ? ` Rewards they already have: ${have.join('; ')}.` : ''}\nParent says: ${said || '(nothing: just suggest good everyday ideas)'}`;
    const keep = usage && usage.learner; if (usage) usage.learner = null;
    let reply = '';
    try { reply = await callText({ messages: { system: sys, list: [{ role: 'user', content: ask }] }, usage, step: 'define', maxTokens: 500 }); } finally { if (usage) usage.learner = keep; }
    let ideas = [];
    try { const m = String(reply).match(/\{[\s\S]*\}/); ideas = (JSON.parse(m ? m[0] : '{}').ideas || []); } catch (e) { ideas = []; }
    ideas = ideas.filter((x) => x && x.name).slice(0, 6).map((x) => ({ name: String(x.name).trim().slice(0, 40), pic: PICS.includes(x.pic) ? x.pic : '🎁', stars: Math.max(1, Math.min(999, Math.round(+x.stars || perDay * 3))) }));
    if (!ideas.length) throw httpError(502, 'Buddy could not think of ideas just now. Please try again.');
    return { ideas };
  }
  if (body.define) {
    const term = String(body.define).trim().slice(0, 80);
    if (!term) throw httpError(400, 'No word sent.');
    const ask = `A student reading this lesson tapped the words "${term}". Say what "${term}" means here, in 1-2 short sentences a student of their grade understands (see ABOUT THIS STUDENT). Plain words, no headings, no greeting, no bullet points. You may **bold** the word itself once. If it is a calculation step or example rather than a term, say in one sentence what it shows.${replyLang(body.lang) ? '\n' + replyLang(body.lang) : ''}\n\n<lesson_step>\n${String(body.context || '').slice(0, 1500)}\n</lesson_step>`;
    const system = systemBlocks(sectionBlock(body.title, String(body.context || '').slice(0, 4000)));
    const reply = await callText({ messages: { system, list: [{ role: 'user', content: ask }] }, usage, step: 'define', maxTokens: 200 });
    return { reply: String(reply || '').trim() };
  }
  const q = body.question;
  if (!q || typeof q !== 'object') throw httpError(400, 'No question sent.');
  const ask = String(body.ask || '').trim().slice(0, 1500);
  if (!ask) throw httpError(400, 'No question asked.');
  const history = (Array.isArray(body.history) ? body.history : []).slice(-8)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role, content: m.text.slice(0, 3000) }));
  const fig = q.figure && typeof body.figure === 'string' ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: body.figure } }] : [];
  // Before answering, the tutor doesn't even see the answer key, so it can't give it away.
  const turn = body.turn && !body.voice ? (body.before ? TURN_BEFORE : TURN_AFTER) : '';
  const context = body.before
    ? `${BEFORE}${turn}${replyLang(body.lang) ? '\n' + replyLang(body.lang) : ''}${voiceNote(body.voice)}\n\n<question>\n${questionForChecker(q, false, body.learner)}\n</question>`
    : `${TUTOR}${turn}${replyLang(body.lang) ? '\n' + replyLang(body.lang) : ''}${voiceNote(body.voice)}\n\n<question>\n${questionForChecker(q, true, body.learner)}\n</question>\n` +
      `<explanation_shown>${String(q.explanation || '')}</explanation_shown>\n<student_answer>${String(body.answer || '(none)').slice(0, 3000)}</student_answer>`;
  // First turn carries the context; later turns are the conversation so far.
  const list = [];
  const first = history.length ? history[0] : { role: 'user', content: ask };
  if (first.role !== 'user') throw httpError(400, 'Bad conversation.');
  list.push({ role: 'user', content: [...fig, { type: 'text', text: `${context}\n\nStudent: ${first.content}` }] });
  for (const m of history.slice(1)) list.push(m);
  if (history.length) list.push({ role: 'user', content: ask });
  // turns must alternate
  for (let i = 1; i < list.length; i++) if (list[i].role === list[i - 1].role) throw httpError(400, 'Bad conversation.');
  const system = systemBlocks(sectionBlock(body.title, body.text));
  const reply = emit
    ? (await streamText({ body: { model: MODELS.tutor, max_tokens: body.voice ? 500 : 1200, tools: TOOLS, tool_choice: { type: 'none' }, system, messages: list }, usage, onText: emit })).text
    : await callText({ messages: { system, list }, usage, step: 'tutor', maxTokens: body.voice ? 500 : 1200 });
  return { reply: reply || 'Sorry, I could not answer that. Please try asking another way.' };
});
