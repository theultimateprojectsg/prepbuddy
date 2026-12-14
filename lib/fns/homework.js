// POST /api/homework   — help with the student's own homework, from photos.
// step 'read': body { images: [base64 JPEG], lang }  → { title, subject, level, questions: [{ label, text, student_answer }], note }
// step 'marks': body { images } → { papers: [{ subject, other_name, score, total, kind, month }], note }   marked test/exam papers
// step 'paper': body { images, chapters: [titles], subject, lang } → { score, total, lost: [{ label, topic, chapter, why, tip, marks }], note }   go through a marked paper
// step 'chat': body { homework (text of the questions), ask, history: [{role, text}], lang } → { reply }
const { callTool, callText, checkAccess, readJson, newUsage, httpError, APP_GUIDE } = require('../claude');

const READ = `These are photos of a Hong Kong student's school homework or worksheet (primary 1 to secondary 6).
Transcribe every question exactly as printed, in its original language (e.g. Chinese, English, French or Japanese), in order:
- Keep the numbering and sub-parts (1, 2(a), 甲, ①…), instructions, options (A–D), word banks, tables (as simple lines), and blanks (write ＿＿＿).
- Describe any picture or diagram the question needs in one short line in [brackets].
- If the student has already written an answer in handwriting, put it in student_answer exactly as written (spelling mistakes included); otherwise leave it empty. Don't correct it.
- Use LaTeX between $ signs only for real maths (fractions, powers, roots); plain sums stay as plain text.
- label: only the question number as printed (e.g. "4", "2(a)", "甲"). Nothing else in the label.
- If a part of a page can't be read (blurry, cut off), write … where the missing words are and say so in note. Never put remarks like "cut off" or "partly visible" in the label or the question text.
- Write money as printed (e.g. $200) with no LaTeX.`;

const LIST = `This is a photo of a Hong Kong primary-school dictation list (默書 / spelling list): words, phrases or sentences the child must learn to write.
- List every item to be dictated, in order, exactly as printed (Traditional Chinese characters as printed, or English spelling). Keep punctuation inside sentences.
- Leave out headings, numbering, instructions, dates, page numbers and handwriting that is not part of the list.
- title: a short name, e.g. "中文默書 第五課" or "Spelling Unit 3".
- lang: 'yue' for Chinese read in Cantonese (the usual case in Hong Kong), 'cmn' if it says 普通話 / Putonghua, 'en' for English, 'fr' for French, 'ja' for Japanese.`;

const MARKS = `These are photos of a Hong Kong student's MARKED school test or exam papers (usually the front page), taken by a parent.
For each different paper, find the student's total mark for the whole paper and the full marks:
- Use the total the teacher wrote (often in red, circled or in a box, e.g. "78/100", "45 / 60" or "得分 78"). Only if there is no total, add up the per-question marks the teacher gave, and say so in note.
- total = the full marks of the paper (printed, e.g. "滿分 100", "Total: 60", or the number after the slash). If it can't be found, leave it out.
- subject: chi for 中文 / 中國語文 / Chinese; eng for English; math for 數學 / Maths / Mathematics; gs for 常識 / 科學 / 人文 / General Studies / Science / Humanities; otherwise other with other_name.
- kind: exam for 考試 / 期考 / 期中 / 期末 / 學期考試 / Examination; test for 測驗 / 統測 / 小測 / Test / Quiz; otherwise unknown.
- month: YYYY-MM only if a date is printed or written on the paper.
- Several photos of the same paper count as one paper. Never guess a mark you can't read: leave score out and explain in note.`;

const PAPER = `These are photos of a student's MARKED school test or exam paper, taken after the teacher returned it. Go through it like a good private tutor going through the returned paper with the child.
For every question where marks were lost (a cross, a deduction, or fewer marks than the question is worth):
- label: the question number as printed (e.g. "3", "5(b)").
- topic: what the question is about, in a few words (e.g. "Adding fractions with different denominators").
- chapter: the one chapter from the list below it belongs to, copied exactly, or "" if none fits.
- why: careless (the method is right but a slip: copying, sign, units, arithmetic, spelling of a known word), concept (the student didn't understand the idea), or working (the answer may be right but working, units or a required step was missing, so this school took marks off).
- tip: one short sentence the child can act on next time, in simple words for their age, never the full answer to copy.
- marks: the marks lost on that question, if you can tell.
Also give the paper's total and full marks if written. Only list questions you can actually see. If a page is unclear, say so in note. Never invent questions.`;

const TUTOR = `You are Buddy, a patient private tutor helping a Hong Kong student with their own school homework, shown below. A good tutor helps the student do it themselves:
- Don't give the final answers for them to copy. First make sure they understand what the question asks, teach the idea (with a similar example that uses different numbers or words), and give a hint. Ask them to try.
- When they give an answer, check it: say clearly if it's right. If it's wrong, point to where it goes wrong and give a hint; don't give the correct answer straight away.
- If they're still stuck after two or three hints, go through it step by step, asking them to do each step. For language questions (fill in the blank, grammar, 詞語, 句式), explain the rule and show it in a different sentence.
- Match their age: for young children (P1–P3) use very simple words and short sentences, and be encouraging.
- Keep replies short: 2-4 short sentences. Use **bold** for the key idea. LaTeX between $ signs only for real maths.
- If you show a worked example, put it on its own line starting with "Example:" (Chinese: "例子：").
- End with ONE short question or task for the student, in **bold**, so they always know what to do next.
- Work on one step at a time: break the current question into small steps (2 to 6) and guide them through them in order.
- After your reply, on a new last line, add a status line exactly in this form (it's hidden from the student, never mention it):
[[step=1/3;name=Do ÷ and × first;ok=-;done=no;hint=no]]
  step = the step the student is on now / how many steps this question has (your best estimate); name = that step in 2-6 words, in the student's language;
  ok = yes if the student's last message gave a right answer for the step, no if it was wrong, - if it had no answer; done = yes once the whole question is correctly answered;
  hint = yes if this reply gives a hint.
- Reply in the language the student writes in (Chinese: Traditional Chinese as used in Hong Kong).
- If the photos were hard to read for a question, ask them to type the question.
- They may also ask how to use PrepBuddy: answer briefly using the app guide.

<app_guide>
${APP_GUIDE}
</app_guide>`;


module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw httpError(405, 'Use POST.');
    await checkAccess(req); await require('../../lib/spend').gate();
    const body = await readJson(req);
    const usage = require('../learner').attachLearner(newUsage(), body);
    if (body.step === 'read') {
      const images = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length > 1000).slice(0, 6)
        .map((d, i) => ({ data: d.replace(/^data:image\/\w+;base64,/, ''), label: `Photo ${i + 1}:` }));
      if (!images.length) throw httpError(400, 'No photos sent.');
      const out = await callTool({ system: READ, sectionBlock: 'Homework photos from the student.', instruction: 'Transcribe the homework.', toolName: 'save_homework', maxTokens: 6000, usage, step: 'tutor', images });
      const qs = (Array.isArray(out.questions) ? out.questions : []).filter((q) => q && q.text).slice(0, 60)
        .map((q) => ({ label: String(q.label || '').slice(0, 20), text: String(q.text).slice(0, 2000), student_answer: String(q.student_answer || '').slice(0, 1000) }));
      if (!qs.length) throw httpError(422, body.lang === 'zh' ? '看不清楚相片中的題目，請再拍清楚一點。' : 'I couldn’t read any questions in these photos. Try again with brighter, sharper photos.');
      res.statusCode = 200;
      return res.end(JSON.stringify({ title: String(out.title || '').slice(0, 80), subject: String(out.subject || '').slice(0, 40), level: String(out.level || '').slice(0, 20), questions: qs, note: String(out.note || '').slice(0, 300), usage }));
    }
    if (body.step === 'marks') {
      // Marked test / exam papers photographed by a parent: just each paper's subject, score and full marks. The photos aren't kept.
      const images = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length > 1000).slice(0, 6)
        .map((d, i) => ({ data: d.replace(/^data:image\/\w+;base64,/, ''), label: `Photo ${i + 1}:` }));
      if (!images.length) throw httpError(400, 'No photos sent.');
      const out = await callTool({ system: MARKS, sectionBlock: 'Photos of marked test or exam papers.', instruction: 'Read the marks.', toolName: 'save_marks', maxTokens: 1500, usage, step: 'tutor', images });
      const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : null);
      const papers = (Array.isArray(out.papers) ? out.papers : []).slice(0, 8).map((p) => ({
        subject: ['chi', 'eng', 'math', 'gs', 'other'].includes(p.subject) ? p.subject : 'other', other_name: String(p.other_name || '').replace(/[<>]/g, '').slice(0, 20),
        score: num(p.score), total: num(p.total), kind: ['exam', 'test'].includes(p.kind) ? p.kind : '', month: /^\d{4}-\d{2}$/.test(String(p.month || '')) ? p.month : '' }));
      res.statusCode = 200;
      return res.end(JSON.stringify({ papers, note: String(out.note || '').slice(0, 300), usage }));
    }
    if (body.step === 'paper') {
      // 14 Dec 2026 (stage 5, "Go through my paper"): where the marks went on a returned paper. The photos aren't kept.
      const images = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length > 1000).slice(0, 8)
        .map((d, i) => ({ data: d.replace(/^data:image\/\w+;base64,/, ''), label: `Page ${i + 1}:` }));
      if (!images.length) throw httpError(400, 'No photos sent.');
      const chapters = (Array.isArray(body.chapters) ? body.chapters : []).map((x) => String(x || '').slice(0, 120)).filter(Boolean).slice(0, 20);
      const lang = body.lang === 'zh' ? '\nWrite topic and tip in Traditional Chinese as used in Hong Kong.' : '\nWrite topic and tip in English.';
      const out = await callTool({ system: PAPER + lang, sectionBlock: `Subject: ${String(body.subject || '').slice(0, 40)}\nChapters this test covered:\n${chapters.map((c) => '- ' + c).join('\n') || '(not given)'}`,
        instruction: 'Go through the marked paper.', toolName: 'save_paper', maxTokens: 4000, usage, step: 'tutor', images });
      const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : null);
      const lost = (Array.isArray(out.lost) ? out.lost : []).slice(0, 40).map((q) => ({ label: String(q.label || '').slice(0, 20), topic: String(q.topic || '').slice(0, 120),
        chapter: chapters.includes(q.chapter) ? q.chapter : '', why: ['careless', 'concept', 'working'].includes(q.why) ? q.why : 'concept', tip: String(q.tip || '').slice(0, 240), marks: num(q.marks) }));
      res.statusCode = 200;
      return res.end(JSON.stringify({ score: num(out.score), total: num(out.total), lost, note: String(out.note || '').slice(0, 300), usage }));
    }
    if (body.step === 'list') {
      // A 默書 / spelling list from a photo: just the words or sentences to be dictated, in order.
      const images = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length > 1000).slice(0, 3)
        .map((d) => d.replace(/^data:image\/\w+;base64,/, ''));
      if (!images.length) throw httpError(400, 'No photos sent.');
      const out = await callTool({ system: LIST, sectionBlock: 'A dictation list photo.', instruction: 'Read the dictation list.', toolName: 'save_dictation', maxTokens: 3000, usage, step: 'tutor', images });
      const items = (Array.isArray(out.items) ? out.items : []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 60).map((x) => x.slice(0, 200));
      if (!items.length) throw httpError(422, body.lang === 'zh' ? '看不清楚相片中的默書內容，請再拍清楚一點。' : 'I couldn’t find a word list in this photo. Try a clearer photo.');
      res.statusCode = 200;
      return res.end(JSON.stringify({ title: String(out.title || '').slice(0, 60), lang: ['yue', 'cmn', 'en', 'fr', 'ja'].includes(out.lang) ? out.lang : 'yue', items, usage }));
    }
    const ask = String(body.ask || '').trim().slice(0, 1500);
    if (!ask) throw httpError(400, 'No question asked.');
    const hw = String(body.homework || '').slice(0, 20000);
    const history = (Array.isArray(body.history) ? body.history : []).slice(-12)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ role: m.role, content: m.text.slice(0, 3000) }));
    while (history.length && history[0].role !== 'user') history.shift();
    const list = [...history, { role: 'user', content: ask }];
    for (let i = 1; i < list.length; i++) if (list[i].role === list[i - 1].role) throw httpError(400, 'Bad conversation.');
    const system = [{ type: 'text', text: `${TUTOR}${body.lang === 'zh' ? '\nReply in Traditional Chinese as used in Hong Kong unless the student writes in English.' : ''}\n\n<homework>\n${hw}\n</homework>` }];
    let reply = await callText({ messages: { system, list }, usage, step: 'tutor', maxTokens: 1200 }) || '';
    // the hidden status line: which step, was the answer right, is the question done
    let meta = null; const m = reply.match(/\[\[([^\]]*)\]\]\s*$/);
    if (m) { reply = reply.slice(0, m.index).trim(); const kv = Object.fromEntries(m[1].split(';').map((x) => { const i = x.indexOf('='); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }));
      const sm = String(kv.step || '').match(/(\d+)\s*\/\s*(\d+)/);
      meta = { step: sm ? Math.min(9, +sm[1]) : null, steps: sm ? Math.min(9, Math.max(+sm[1], +sm[2])) : null, name: String(kv.name || '').slice(0, 60), ok: kv.ok === 'yes' ? 1 : kv.ok === 'no' ? 0 : null, done: kv.done === 'yes', hint: kv.hint === 'yes' }; }
    reply = reply.replace(/\[\[[^\]]*\]\]/g, '').trim();
    res.statusCode = 200;
    res.end(JSON.stringify({ reply: reply || 'Sorry, I could not answer that. Please try again.', meta, usage }));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.message || 'Server error' }));
  }
};
