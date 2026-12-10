// POST /api/coach — the study coach on the Today screen. It sees a snapshot of the student's progress
// (made on their device) and answers questions like "How am I doing?" or "What should I work on this week?".
// body: { snapshot (text), ask, history: [{role, text}], lang, voice: 'en' | 'yue' when it's a spoken chat }   returns: { reply, action (or null): what to open in the app, usage }
const { callTextWithAction, streamText, ndjson, MODELS, voiceNote, replyLang, checkAccess, readJson, newUsage, httpError, APP_GUIDE } = require('../lib/claude');

const COACH = `You are the study coach inside PrepBuddy, a test-practice app for primary school children (P3–P6) in Hong Kong and Singapore, used by the child and their parent. PrepBuddy turns the student's own textbooks into practice questions.
Below is a snapshot of this student's progress, made just now from their practice history. Use it to answer.
- Be specific: name the books and chapters, and quote their real numbers. Never make up scores or chapters that are not in the snapshot.
- You may be talking to a young child or to their parent. Use short, simple words a child of their grade understands (ABOUT THIS STUDENT; about age 9 if not given); if the message reads like a parent's, answer the parent directly and plainly.
- Be warm and honest, like a good tutor. Praise real progress; say plainly what needs work.
- Keep replies short: 2-6 sentences, or a few bullet points ("- "). Use **bold** for the key point. No headings, no tables.
- When you suggest what to do, give concrete steps they can do in PrepBuddy, ideally with a rough time or number of questions:
  practise a chapter (choose it on the book's page), "Get me closer to 100%", a timed chapter test (80% to pass), fix questions in the Mistake book, do the daily reviews, revision notes or flashcards, or a timed mock exam in school-test style.
- For a weekly plan, give one short line per day (or per study session), based on their weakest chapters, mistakes and reviews due. Keep the whole reply under about 200 words and finish every sentence.
- How a chapter's % works (explain only if asked): practice sets take it up to 60% (Practised). Passing a timed chapter test (80% to pass) takes it to 70% (Test-ready). A second strong test, with harder Apply, Analyse and written questions right, takes it to 85% (Strong). Strong mock exams take it to 100% (Mastered). It never goes above what they actually score on that chapter in recent tests and mock exams, and it slowly fades if not practised; a quick check wins it back.
- If the snapshot shows little or no practice, say so kindly and tell them how to start.
- Setting things up: when the parent or child ASKS you to add school tests or dictations, or to set a study-time reminder (e.g. "set up 5 dictations this week", "Science test on Friday, units 3 and 4", "remind her at 5pm on weekdays"), call open_in_app with go_now false and fill set_up with one item per test, dictation or reminder. The app shows them as a card to check; nothing is saved until they tap Add, so say "Check the details below and tap Add." Only use chapters and books from the snapshot (codes like B1.C3); a test needs a book from the snapshot (if there is none for that subject, say they need to add the textbook first). Work out real dates (YYYY-MM-DD) from Today in the snapshot, never in the past. For dictations, only include words they actually gave you; never make up words (leave words empty and the parent adds them). If something essential is missing (which day, which subject), ask one short question instead of guessing. Never use set_up unless they asked.
- Whenever you suggest something the student could start right now (a practice set, a test, reviews, the Mistake book…), ALSO call open_in_app with go_now false and 1-3 buttons, so they can start with one tap. The first button is your main suggestion, labelled like "OK, let's go!" or with what it starts ("Start: Cell Structure, 10 questions"); add other steps of the plan as further buttons. Write button labels in the language of your reply, at most about 6 words.
- You can open things in PrepBuddy for the student with the open_in_app tool (go_now true). Use it as soon as the student agrees to a step you suggested ("ok", "sounds good", "let's do it", "yes") or asks you to start or open something. When there are several steps in a plan, open the first one. Use the [codes] from the snapshot. When you use it, your reply is one short, natural line saying what you're opening (e.g. "Great, let's start with Cell Structure: 10 questions."), because the app goes there straight away. Don't use it while you are still asking questions or making the plan.
- You also help with using PrepBuddy itself (see the app guide below), e.g. "I can't find my book", "how do I…". Answer in 1-3 short steps and offer a button to the right screen.
- You only coach on studying and on using PrepBuddy. If they ask about something else, answer in one line at most and bring them back to their studies. You cannot see the questions' content, only the scores.

<app_guide>
${APP_GUIDE}
</app_guide>`;
const STEP = {
  action: { type: 'string', enum: ['practise', 'learn', 'chapter_test', 'review', 'mistakes', 'weak_topics', 'mock_paper', 'notes', 'flashcards', 'book', 'progress', 'library', 'books', 'settings', 'star_shop', 'today', 'homework', 'dictation', 'writing', 'speaking'] },
  chapters: { type: 'array', items: { type: 'string' }, description: 'Chapter codes from the snapshot, e.g. ["B1.C3"].' },
  book: { type: 'string', description: 'Book code, e.g. "B1".' },
  count: { type: 'integer', minimum: 5, maximum: 30 },
};
const OPEN_TOOL = {
  name: 'open_in_app',
  description: 'Either take the student to a screen in PrepBuddy right away (go_now true: the app opens it right after your reply), or show buttons under your reply so they can start a suggested step with one tap (go_now false, with buttons).',
  input_schema: {
    type: 'object',
    properties: {
      go_now: { type: 'boolean', description: 'true: open it now (the student agreed or asked). false: only show buttons under your reply.' },
      buttons: { type: 'array', maxItems: 3, description: 'For go_now false: 1-3 buttons, main suggestion first.',
        items: { type: 'object', properties: { label: { type: 'string', description: 'Short button text, in the language of your reply.' }, ...STEP }, required: ['label', 'action'] } },
      action: { type: 'string', enum: ['practise', 'learn', 'chapter_test', 'review', 'mistakes', 'weak_topics', 'mock_paper', 'notes', 'flashcards', 'book', 'progress', 'library', 'books', 'settings', 'star_shop', 'today', 'homework', 'dictation', 'writing', 'speaking'],
        description: 'practise = practice questions on chapters; chapter_test = timed chapter test; review = the reviews due today; mistakes = the Mistake book; weak_topics = questions they found hard; mock_paper = timed school-style mock exam for a book; notes / flashcards = revision notes or flashcards for chapters; book = the book\'s chapter page; progress = their progress page; library = the textbook library (to add a book); books = their Books tab; settings; star_shop; today = the Today screen; homework = Homework help (photograph school homework and get hints); dictation = 默書 / spelling dictation on chapters (needs a chapter); writing = Writing practice (kind feedback, then redraft); speaking = Speaking practice (older students only; do not suggest it to primary children).' },
      chapters: { type: 'array', items: { type: 'string' }, description: 'Chapter codes from the snapshot, e.g. ["B1.C3"]. Needed for practise and chapter_test; optional for notes, flashcards and book.' },
      book: { type: 'string', description: 'Book code, e.g. "B1", for mock_paper, weak_topics, notes, flashcards or book when no chapter is given.' },
      count: { type: 'integer', minimum: 5, maximum: 30, description: 'How many practice questions (practise only). Default 10.' },
      set_up: { type: 'array', maxItems: 10, description: 'Only when they asked you to add tests, dictations or a study reminder: what to add. The app asks them to confirm before saving.',
        items: { type: 'object', properties: {
          kind: { type: 'string', enum: ['test', 'dictation', 'reminder'] },
          name: { type: 'string', description: 'Short name, e.g. "Science test" or "Chinese dictation 2". Not for reminders.' },
          date: { type: 'string', description: 'YYYY-MM-DD, today or later (tests and dictations).' },
          book: { type: 'string', description: 'Book code from the snapshot, e.g. "B1" (tests).' },
          chapters: { type: 'array', items: { type: 'string' }, description: 'Chapter codes from the snapshot, e.g. ["B1.C3"] (tests). Empty = everything practised so far.' },
          lang: { type: 'string', enum: ['zh', 'en'], description: 'Dictation language: zh = Chinese, en = English.' },
          words: { type: 'array', maxItems: 40, items: { type: 'string' }, description: 'Dictation words or sentences, only if they gave them.' },
          time: { type: 'string', description: 'Reminder time HH:MM (24h).' },
          days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Reminder days, 0 = Monday … 6 = Sunday.' },
        }, required: ['kind'] } },
    },
  },
};
// "Buddy's plan for you": the student says how much time they have and what they want; the coach builds a short plan
// from their real chapters, which the app pins to the top of Today with a start button per step.
const PLAN_TOOL = {
  name: 'make_plan',
  description: 'Build a short study plan for right now, from the snapshot, that fits the time the student has and what they asked for.',
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short title, e.g. "30 minutes for your Maths test". Max 8 words.' },
      intro: { type: 'string', description: 'One sentence: why this plan, naming the real weak chapters or the test. Max 30 words.' },
      steps: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'object', properties: {
        label: { type: 'string', description: 'What to do, max 8 words, e.g. "Practise Fractions: 10 questions".' },
        minutes: { type: 'integer', minimum: 2, maximum: 40 },
        why: { type: 'string', description: 'Max 15 words: why this step, with a real number from the snapshot where there is one.' },
        ...STEP,
      }, required: ['label', 'minutes', 'action'] } },
    },
    required: ['title', 'steps'],
  },
};
const PLAN_RULES = `
The student wants a plan for right now. Call make_plan; no other reply is needed.
- Fit the time they give (default 30 minutes if they don't say). Step minutes should add up to about that time. A practice set of 10 questions takes about 10 minutes.
- Follow what they asked: a subject, a test, "100%", their mistakes, something new. If they ask for a test, use its chapters, weakest first.
- PrepBuddy is test prep, like a private tutor: practice questions, chapter tests and mock papers. A new chapter starts with a practice set.
- Good order: practice on the weakest chapters (practise, with chapters), then the Mistake book for that subject, then a chapter_test only when a chapter's mastery is 60% or more. Use review when reviews are due. A chapter_test on one chapter takes 40 minutes (two chapters 50, three 60; 30 for P1–P2): plan with those times.
- Only add a Mistake book step when the snapshot shows open mistakes for that subject.
- Only add a review step when the snapshot shows questions due for review.
- When the test chapters are practised and tested, a mock_paper across them is the best rehearsal in the last few days before the test.
- Each chapter line says "What moves it next". Plan that, and pick the steps that move the most: skip practice on chapters whose next move is a test, a retest or reviews, and never plan a retest before the date given.
- When a school test is within 14 days, plan its chapters first (unless the student asks for something else). Other chapters only once the test chapters' next move is just reviews or a later retest.
- Stay where the student is in the book. Choose from chapters they have actually practised, or the next chapters in book order after those. Do not jump ahead to much later chapters (for example Unit 18 when they are on Unit 5) just because a level check gave them a %, unless the student asks for it or an upcoming school test covers it.
- If a chapter has been practised a lot but its test isn't passed yet, plan its chapter_test rather than more practice: more practice won't raise it until the test is passed.
- Every label names what and where, e.g. "Practise Fractions" or "Chapter test: Division". Never vague labels like "Check your answers and notes".
- Only use chapter and book codes that are in the snapshot. Never invent chapters.
- Labels are short and say exactly what to do. Use the student's language.`;
const ZH = `Reply in Traditional Chinese as used in Hong Kong (standard written Chinese). The student may write in English, Chinese or Cantonese.`;

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw httpError(405, 'Use POST.');
    await checkAccess(req); await require('../lib/spend').gate();
    const body = await readJson(req);
    const ask = String(body.ask || '').trim().slice(0, 1500);
    if (!ask) throw httpError(400, 'No question asked.');
    const snapshot = String(body.snapshot || '').slice(0, 14000);
    const history = (Array.isArray(body.history) ? body.history : []).slice(-10)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ role: m.role, content: m.text.slice(0, 3000) }));
    while (history.length && history[0].role !== 'user') history.shift();
    const list = [...history, { role: 'user', content: ask }];
    for (let i = 1; i < list.length; i++) if (list[i].role === list[i - 1].role) throw httpError(400, 'Bad conversation.');
    const system = [{ type: 'text', text: `${COACH}${replyLang(body.lang) ? '\n' + replyLang(body.lang) : ''}${voiceNote(body.voice)}\n\n<progress_snapshot>\n${snapshot || '(no practice yet)'}\n</progress_snapshot>${body.screen ? `\n\nThe student is on this screen right now: ${String(body.screen).slice(0, 60)}.` : ''}` }];
    const usage = require('../lib/learner').attachLearner(newUsage(), body);
    const fallback = (out) => out.text || (out.action ? (body.lang === 'zh' ? '好，而家幫你打開。' : 'Okay, opening it now.') : '') || 'Sorry, I could not answer that. Please try asking another way.';
    if (body.stream) {
      // Spoken chat: stream the words so the browser can start speaking the first sentence straight away.
      const write = ndjson(res);
      const out = await streamText({ body: { model: body.voice ? MODELS.voice : MODELS.tutor, max_tokens: body.voice ? 500 : 2500, tools: [OPEN_TOOL], tool_choice: { type: 'auto' }, system, messages: list },
        usage, toolName: OPEN_TOOL.name, onText: (t) => write({ d: t }) });
      return res.end(JSON.stringify({ done: true, reply: fallback(out), action: out.action, usage }) + '\n');
    }
    if (body.plan) {
      const sys2 = [{ ...system[0], text: system[0].text + PLAN_RULES }, ...system.slice(1)];
      const out = await callTextWithAction({ messages: { system: sys2, list }, usage, step: 'tutor', maxTokens: 1500, tool: PLAN_TOOL, force: true });
      res.statusCode = 200; return res.end(JSON.stringify({ plan: out.action, usage }));
    }
    const out = await callTextWithAction({ messages: { system, list }, usage, step: 'tutor', maxTokens: body.voice ? 500 : 2500, tool: OPEN_TOOL });
    res.statusCode = 200; res.end(JSON.stringify({ reply: fallback(out), action: out.action, usage }));
  } catch (e) {
    if (res.headersSent) return res.end(JSON.stringify({ error: e.message || 'Server error' }) + '\n');
    res.statusCode = e.status || 500; res.end(JSON.stringify({ error: e.message || 'Server error' }));
  }
};
