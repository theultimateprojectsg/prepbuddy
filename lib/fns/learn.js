// POST /api/learn   — a short guided lesson on one chapter, taught step by step like a tutor would
// body: { title, text, lang, kind }
// returns: { intro, steps: [{ heading, explain, example, check: { question, options, answer, why } }], summary }

const { isAdult, MATH_STEPS, callTool, callText, replyLang, langNote, streamText, systemBlocks, MODELS, TOOLS, sectionBlock, handler, httpError, APP_GUIDE } = require('../claude');

// Buddy beside the lesson: answers the student's questions about the step they're on.
const CHAT = `You are Buddy, a patient private tutor teaching this textbook section to a Hong Kong student in a guided lesson. The student is on the lesson step shown below and has a question.
- Answer what they ask in plain words for their level. Explain it a different way from the lesson text: a simpler explanation, an everyday analogy, or a new worked example (different numbers or sentences).
- Keep it short: 2-6 sentences, or a few short steps one per line. Use **bold** for the key idea. LaTeX between $ signs only for real maths.
- Use the textbook section as the source of truth.
- If they haven't answered the step's quick check yet, don't tell them which option is right: help them understand the idea and give a hint, then let them try. Once they've answered, you may explain the answer fully.
- End with a short question to check they've got it, or invite them to carry on with the lesson, when that fits.
- They may also ask how to use PrepBuddy or how to study: answer briefly using the app guide, then bring them back to the lesson.

<app_guide>
${APP_GUIDE}
</app_guide>
${MATH_STEPS}`;
const ZH = 'Reply in Traditional Chinese as used in Hong Kong (standard written Chinese, with Hong Kong subject terms), unless the student writes in English.';

const RULES = `You are now a friendly private tutor teaching this section to a Hong Kong student who is meeting it for the first time.
Write a short guided lesson, the way a good tutor would teach it in 10-15 minutes:
- intro: 1-2 sentences on what they'll learn and why it matters.
- 4-7 steps, in the order the section teaches. Each step teaches ONE idea:
  - heading: the idea's name in 2-4 words, like a textbook sub-heading ("Past with -ed", "Irregular verbs", "Fair tests"). Not a sentence or an instruction.
  - examples: 2-3 tiny examples of this idea, 1-2 words each, at most 12 characters (e.g. "played", "didn't go", "go → went"). Never a whole sentence. For an idea with no natural examples, give its 2-3 key terms instead.
  - explain: 2-5 short sentences in plain words. Build on the previous steps. Use the section's key terms and **bold** them the first time.
  - example: a worked example or a concrete illustration from the section (for maths and science: work it through step by step, one step per line; for languages: an example sentence or word use). Leave empty only if it truly doesn't fit.
  - check: one quick multiple-choice question that tests whether they UNDERSTOOD this step (not a trick, not trivia), with 3-4 options, the index of the correct option (0-based), and a one-sentence why.
  - every step's check is a DIFFERENT question: never repeat or reword the check from an earlier step.
  - again: for a student who got the check WRONG: teach the same idea ANOTHER WAY, as a tutor would after a wrong answer. Not the same words as explain: a simpler picture, an everyday comparison, or the idea broken into small pieces (one piece per line). 2-4 short lines. **Bold** the key bits. Speak to the student ("Think of it like…").
  - check2: a second quick check on the SAME idea for after "again", different from check (new numbers, words or situation, not the same question reworded). Same format as check.
  - again2: for a student who got check2 wrong too: a THIRD way to see the idea, different from both explain and again (another everyday comparison, a tiny worked example with new numbers or words, or a memory trick). 2-4 short lines, **bold** the key bits, warm and encouraging.
- summary: 3-5 short points to remember.
- Use only what the section says. Keep the level right for the student: simpler words for younger students.
- ACCURACY FIRST. Every statement, example, translation and answer must be correct and not misleading. Watch for phrases used in the wrong situation (e.g. "You're welcome" is the REPLY to "Thank you", not a way to say thanks; "Never mind" answers an apology).
- BE SPECIFIC. No vague points like "learn the words" or "remember the phrases". Each explanation and summary point names the exact idea, rule, word or phrase and what it is for.
- TEACHING ONE LANGUAGE THROUGH ANOTHER (e.g. English phrases explained in Japanese or Chinese): for each phrase give (1) the situation, (2) the exact phrase, (3) its natural meaning in the explanation language, and (4) the usual reply where there is one. E.g. お礼を言われたとき → "You're welcome."（どういたしまして）. Keep the phrases themselves in the language being learned.
- summary: 3-5 points a student could revise from on their own, each a complete, specific sentence (not a fragment).
- TEACH THE CONTENT, NEVER THE PAGE. Do not describe how the textbook is laid out ("the meaning is written on the right", "this page has a list"). Turn a word list or table into teaching: what the words mean, how to use them, and how to remember them.
- VOCABULARY: teach words in small meaningful groups (3-5 per step, e.g. by topic or by part of speech). For each word: the word, its part of speech, its meaning in the explanation language, and one short natural example sentence with its translation. Point out a common mistake where there is one.
- QUICK CHECKS on vocabulary: every option must be the same part of speech and form as the correct answer (if the word is a noun, all options are nouns: "weekend" → 週末, not 週末に). Ask in a way that tests understanding, e.g. choosing the word that fits a sentence.
- LaTeX between $ signs only for real maths; plain sums stay as plain text.
${MATH_STEPS}`;

// How good teachers in each country write a lesson. Added when the explanations are in French or Japanese.
const TEACH = {
  ja: `JAPANESE CLASSROOM STYLE: write the way a Japanese teacher or a good 参考書 writes for this grade, not translated English.
- Headings are short and concrete (例: 「食べ物を表す単語」「Shall we ~? の使い方」), never vague ones like 「単語の見方」.
- Vocabulary is shown like a Japanese 単語帳: 英単語【品詞】意味, e.g. weekend【名詞】週末. Example sentences come with a 和訳 in （）.
- Grammar: the pattern first (例: Shall we ＋ 動詞の原形 ～?), then what it means and when to use it, then 例文（和訳）.
- Write natural, warm です・ます Japanese with kanji the grade knows; add furigana in （）only for harder kanji.`,
  fr: `FRENCH CLASSROOM STYLE: write the way a French teacher or a good manuel writes for this grade, not translated English.
- Short, concrete headings. Vocabulary as: mot (nature) : sens, then an example sentence with its translation.
- Grammar: the rule first, then when to use it, then examples. Natural French with "tu".`,
};
const REVIEW = {
  ja: 'You are an experienced Japanese school teacher who checks lesson materials before they go to pupils.',
  fr: 'You are an experienced French school teacher who checks lesson materials before they go to pupils.',
};

const run = async (body, usage, emit) => {
  if (body.ask !== undefined) {
    const ask = String(body.ask || '').trim().slice(0, 1500);
    if (!ask) throw httpError(400, 'No question asked.');
    const st = body.step && typeof body.step === 'object' ? body.step : null;
    const c = st && st.check;
    const stepText = st ? `<lesson_step>\nHeading: ${String(st.heading || '').slice(0, 200)}\n${String(st.explain || '').slice(0, 3000)}${st.example ? `\nExample: ${String(st.example).slice(0, 2000)}` : ''}${c ? `\nQuick check: ${String(c.question || '').slice(0, 1000)}\nOptions: ${(c.options || []).map((o, i) => `${'ABCD'[i]}. ${String(o).slice(0, 300)}`).join(' | ')}${body.picked !== undefined && body.picked !== null ? `\nThe student chose ${'ABCD'[body.picked] || '?'}; the correct answer is ${'ABCD'[c.answer] || '?'}. ${String(c.why || '').slice(0, 500)}` : '\nThe student has NOT answered the quick check yet (you do not know the answer for this chat).'}` : ''}\n</lesson_step>`
      : `<lesson_step>${body.where === 'end' ? 'The student has finished the lesson.' : 'The lesson has not started yet.'}</lesson_step>`;
    const history = (Array.isArray(body.history) ? body.history : []).slice(-10)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ role: m.role, content: m.text.slice(0, 3000) }));
    while (history.length && history[0].role !== 'user') history.shift();
    const context = `${CHAT}${replyLang(body.lang) ? '\n' + replyLang(body.lang) : ''}\n\n${stepText}`;
    const list = [];
    const first = history.length ? history[0] : { role: 'user', content: ask };
    list.push({ role: 'user', content: `${context}\n\nStudent: ${first.content}` });
    for (const m of history.slice(1)) list.push(m);
    if (history.length) list.push({ role: 'user', content: `${stepText}\n\nStudent: ${ask}` });
    for (let i = 1; i < list.length; i++) if (list[i].role === list[i - 1].role) throw httpError(400, 'Bad conversation.');
    const system = systemBlocks(sectionBlock(body.title, body.text));
    const reply = emit
      ? (await streamText({ body: { model: MODELS.tutor, max_tokens: 1200, tools: TOOLS, tool_choice: { type: 'none' }, system, messages: list }, usage, onText: emit })).text
      : await callText({ messages: { system, list }, usage, step: 'tutor', maxTokens: 1200 });
    return { reply: reply || 'Sorry, I could not answer that. Please try asking another way.' };
  }
  // 11 Dec 2026 (Philip): add a third explanation ("again2") to every step of a lesson already written (and checked),
  // without rewriting the rest of it
  if (body.fill === 'again2' && body.lesson && Array.isArray(body.lesson.steps)) {
    const st = body.lesson.steps.slice(0, 8).map((s, i) => ({ n: i + 1, heading: s.heading, explain: s.explain, example: s.example, check: s.check, again: s.again, check2: s.check2 }));
    const r = await callTool({ system: RULES, sectionBlock: sectionBlock(body.title, body.text),
      instruction: `Here are the steps of a lesson already written for this section:\n<steps>\n${JSON.stringify(st).slice(0, 30000)}\n</steps>\nFor EACH step, in the same order, write "again2": for a student who got the step's check AND its second check wrong, a THIRD way to see the idea, different from both "explain" and "again" (another everyday comparison, a tiny worked example with new numbers or words, or a memory trick). 2-4 short lines, one idea per line, **bold** the key bits, warm and encouraging. Save them straight away.` + langNote(body.lang, 'write'),
      toolName: 'save_again2', maxTokens: 4000, usage, step: 'notes', force: true });
    const out = (Array.isArray(r && r.steps) ? r.steps : []).map((x) => (x && typeof x === 'object' ? x.again2 : x)).map((x) => (Array.isArray(x) ? x.map(String).join('\n') : String(x || '')).slice(0, 1500));
    return { again2: out };
  }
  const CC = require('../copycheck'), own = CC.ownWords(body.book); // 18 Dec 2026: lessons on our own books never copy their wording
  const t0 = Date.now(); // the server stops a request after 120 s: the review below only runs if there's time
  const out = await callTool({
    system: RULES,
    sectionBlock: sectionBlock(body.title, body.text),
    instruction: 'Write the guided lesson for this section.' + (own ? '\n\n' + CC.RULE : '') +
      (body.kind === 'language' ? ' This is a language subject: teach the vocabulary, grammar or writing skill the section is about, with example sentences.' +
        (/(^|\n)Read first:/.test(String(body.text || '')) ? ' TEXT FIRST, the way Hong Kong English textbooks teach: step 1 shows the "Read first" text (in "example"; if it is long, the part that shows the target language best, at most 120 words), asks the student to notice the target language in it (the "As you read, look for" line says what), and its quick check is about spotting that language in the text. Later steps teach the rules, using sentences from that text as examples where possible. Do not make a step out of the "Key words" list or the "Your task" section: the app shows those separately after the lesson.' : '') : '') +
      langNote(body.lang, 'write') + (TEACH[body.lang] ? '\n\n' + TEACH[body.lang] : '') +
      (Array.isArray(body.skills) && body.skills.length ? `\n\nTHE CHAPTER'S SKILLS (checked by a teacher). Teach exactly these, in this order: one step per skill (two if a skill really needs it; at most 8 steps). Each step's check tests that skill.\n${body.skills.slice(0, 10).map((k, i) => `${i + 1}. ${String(k.name).slice(0, 60)}: ${String(k.detail).slice(0, 240)}`).join('\n')}` : '') +
      (isAdult(body.bookLevel) ? '\n\nTHE LEARNER IS AN ADULT studying this for work or their own understanding, not a school student: teach as a professional trainer would, with precise terms, real-world cases and no childish examples. Ignore the rules above about Hong Kong students and younger students.' : ''),
    toolName: 'save_lesson',
    maxTokens: 8000,
    usage,
    step: 'notes',
    force: true,
  });
  // French and Japanese: a second pass by a "native teacher" who fixes mistakes, unnatural wording and vague or
  // page-describing steps before the child sees the lesson. Falls back to the first draft if it fails.
  const left = 105000 - (Date.now() - t0);
  if (REVIEW[body.lang] && out && Array.isArray(out.steps) && out.steps.length && left > 40000) {
    try {
      const fixed = await Promise.race([new Promise((r) => setTimeout(() => r(null), left)), callTool({
        system: `${REVIEW[body.lang]}\n\n${RULES}\n\n${TEACH[body.lang]}`,
        sectionBlock: sectionBlock(body.title, body.text),
        instruction: `Here is a draft lesson for this section, written by an assistant:\n<draft>\n${JSON.stringify(out).slice(0, 30000)}\n</draft>\nCheck it as a native teacher would, then save the corrected lesson straight away. Fix: (1) anything wrong or misleading, (2) wording that is unnatural or reads like a translation, (3) steps that describe the textbook page instead of teaching, (4) vague headings, explanations or summary points, (5) quick-check options that don't match the answer's part of speech or form, or that are unclear. Keep what is already good, keep the same structure (4-7 steps, each with heading, explain, example, check), and save the corrected lesson.` + langNote(body.lang, 'write'),
        toolName: 'save_lesson', maxTokens: 8000, usage, step: 'notes', force: true,
      })]);
      if (fixed && Array.isArray(fixed.steps) && fixed.steps.filter((x) => x && x.heading && x.explain).length >= 3) Object.assign(out, fixed);
    } catch (e) { /* keep the first draft */ }
  }
  // own books: any part that still repeats 10+ words of the book is rewritten once (keeps the draft if that fails)
  if (own && out && Array.isArray(out.steps)) {
    const bk = CC.bookRuns(body.text), hits = [];
    const scan = (v, where) => { const t = typeof v === 'string' ? v : JSON.stringify(v || ''); const k = CC.copied(t, bk); if (k) hits.push(`${where}: "...${k}..."`); };
    scan(out.intro, 'intro'); scan(out.summary, 'summary'); out.steps.forEach((st, i) => st && Object.keys(st).forEach((f) => scan(st[f], `step ${i + 1} ${f}`)));
    const left2 = 105000 - (Date.now() - t0);
    if (hits.length && left2 > 30000) {
      try {
        const fixed = await Promise.race([new Promise((r) => setTimeout(() => r(null), left2)), callTool({
          system: RULES, sectionBlock: sectionBlock(body.title, body.text),
          instruction: `Here is a draft lesson for this section:\n<draft>\n${JSON.stringify(out).slice(0, 30000)}\n</draft>\n${CC.RULE}\nThese parts repeat the book word for word:\n- ${hits.slice(0, 30).join('\n- ')}\nRewrite those parts entirely in your own words (new sentences and new examples, same ideas), keep everything else as it is, and save the whole lesson.`,
          toolName: 'save_lesson', maxTokens: 8000, usage, step: 'notes', force: true,
        })]);
        if (fixed && Array.isArray(fixed.steps) && fixed.steps.filter((x) => x && x.heading && x.explain).length >= 3) Object.assign(out, fixed);
      } catch (e) { /* keep the draft */ }
    }
  }
  const arr = (x) => (Array.isArray(x) ? x : []);
  const lines = (x) => (Array.isArray(x) ? x.map(String).join('\n') : String(x || '')).slice(0, 1500);
  const chk = (c) => { c = c || {}; const o = arr(c.options).map(String).slice(0, 4), a = Number.isInteger(c.answer) && c.answer >= 0 && c.answer < o.length ? c.answer : -1;
    return o.length >= 2 && a >= 0 && c.question ? { question: String(c.question), options: o, answer: a, why: String(c.why || '') } : null; };
  const steps = arr(out.steps).filter((s) => s && s.heading && s.explain).slice(0, 8).map((s) => {
    const c = s.check || {};
    const options = arr(c.options).map(String).slice(0, 4);
    const ans = Number.isInteger(c.answer) && c.answer >= 0 && c.answer < options.length ? c.answer : -1;
    return { heading: String(s.heading), examples: arr(s.examples).map((x) => String(x).slice(0, 40)).filter(Boolean).slice(0, 3), explain: String(s.explain), example: String(s.example || ''),
      check: options.length >= 2 && ans >= 0 && c.question ? { question: String(c.question), options, answer: ans, why: String(c.why || '') } : null,
      // 11 Dec 2026 (Philip): after a wrong check, the step is taught another way and checked once more
      again: lines(s.again), check2: chk(s.check2), again2: lines(s.again2) };
  });
  if (!steps.length) throw Object.assign(new Error('Could not write a lesson for this chapter.'), { status: 502 });
  return { intro: String(out.intro || ''), steps, summary: arr(out.summary).map(String).slice(0, 6) };
};
module.exports = handler(run);
module.exports.run = run; // the admin's lesson-writing job (api/admin.js, 18 Dec 2026)
module.exports.TEACH = TEACH;
