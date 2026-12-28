// POST /api/homework   — help with the student's own homework, from photos.
// step 'read': body { images: [base64 JPEG], lang }  → { title, subject, level, questions: [{ label, text, student_answer }], note }
// step 'marks': body { images } → { papers: [{ subject, other_name, score, total, kind, month }], note }   marked test/exam papers
// step 'chat': body { homework (text of the questions), ask, history: [{role, text}], lang } → { reply }
const { MATH_STEPS, callTool, callText, checkAccess, readJson, newUsage, httpError, APP_GUIDE } = require('../claude');

const READ = `These are photos of a Hong Kong student's school homework or worksheet (primary 1 to secondary 6).
Transcribe every question exactly as printed, in its original language (e.g. Chinese, English, French or Japanese), in order:
- Keep the numbering and sub-parts (1, 2(a), 甲, ①…), instructions, options (A–D), word banks, tables (as simple lines), and blanks (write ＿＿＿).
- Describe any picture or diagram the question needs in one short line in [brackets].
- Puzzles such as word searches, crosswords and big grids: don't copy the grid letter by letter. Write the instruction and the words or clues, with [word search grid] or [crossword grid] for the grid, and the words the student found or wrote as the answer.
- If the student has already written an answer in handwriting, put it in student_answer exactly as written (spelling mistakes included); otherwise leave it empty. Don't correct it.
- Use LaTeX between $ signs only for real maths (fractions, powers, roots); plain sums stay as plain text.
- ONE ITEM PER NUMBERED QUESTION OR BLANK. A section with several numbered blanks or questions (e.g. a word-bank exercise with blanks ① to ⑧, or reading questions 9 to 14) is NOT one item: list each numbered blank or question separately, in order, each with its own label and only the student's answer for that one blank. Put a short section instruction or word bank at the start of the text of the first item of that section only (e.g. "Word bank: classmate, friend, … — I am Peter. This is my ① ＿＿＿."). Never group several answers into one student_answer.
- Check the numbering runs on without gaps in each section (1, 2, 3 … then 9, 10 …): if a number is missing (e.g. 6 then 9), look again for 7 and 8, which may be on the other page of the spread.
- Numbers printed in circles or badges (①, ❾, a number in a coloured circle) are the question numbers: use them as labels (write ① as 1). If the student moved an answer with an arrow or crossed one out, use where they finally put it.
- label: only the question number as printed (e.g. "4", "2(a)", "甲"). Nothing else in the label.
- If a part of a page can't be read (blurry, cut off), write … where the missing words are and say so in note. Never put remarks like "cut off" or "partly visible" in the label or the question text.
- Write money as printed (e.g. $200) with no LaTeX.
- Photos are often taken from above at an angle, sideways or upside down, with other things on the table: read the pages in whatever direction they face, and ignore anything that isn't the homework.
- ANSWER KEY: a photo (or part of one) may show the book's answer key (a printed list of answers, often headed "Answer Key" / "答案", usually for several units). Its lines are NOT questions: never list them in questions (the homework itself is on the other page or pages). Instead copy into answer_key the answers it gives for this homework (match the unit or section title and the question numbers), exactly as printed, numbers included.
- A key usually covers several units, each numbered from 1 again. For EACH question also fill key_answer: find the key's section for this question's own unit or section (the homework page headed "Unit 2 …" uses the key's "Unit 2" part; a "Vocabulary Booster" page uses the key's "Vocabulary Booster" part), then the same number there. Never take an answer from another unit's part. Leave it empty if that part of the key has no such number.`;

const LIST = `This is a photo of a Hong Kong primary-school dictation list (默書 / spelling list): words, phrases or sentences the child must learn to write.
- List every item to be dictated, in order, exactly as printed (Traditional Chinese characters as printed, or English spelling). Keep punctuation inside sentences.
- Leave out headings, numbering, instructions, dates, page numbers and handwriting that is not part of the list.
- title: a short name, e.g. "中文默書 第五課" or "Spelling Unit 3".
- lang: 'yue' for Chinese read in Cantonese (the usual case in Hong Kong), 'cmn' if it says 普通話 / Putonghua, 'en' for English, 'fr' for French, 'ja' for Japanese.
- check: the items you are not sure of, copied exactly as you wrote them in items: handwriting or print you could not read clearly, or a word that looks spelt wrongly (e.g. "recieve"). Write the item as it appears; don't correct it. Leave check empty when every item is clear.`;

const DMARK = `You are marking a Hong Kong primary-school child's dictation (默書 / spelling). The items read aloud are listed, numbered, in the order they were read.
The child's handwriting is in the images: either photos of their paper (all the items, in order, possibly numbered) or one image per item, labelled with its number.
For every numbered item, give a mark:
- ok: true only if the child wrote it exactly right. Chinese: every character correct and complete (no missing or extra strokes, dots or parts; no wrong character that sounds the same). English: exact spelling; ignore a capital letter at the start and a missing full stop at the end.
- Be fair to a child's handwriting: if a character or letter is untidy but clearly the right one, it is right. If you really can't tell, mark it right and say so in note.
- wrote: what they wrote, as best you can read it ("" if they left it out).
- note: only when wrong, one short kind hint in the item's language or simple English, e.g. "書 is missing the dot", "necessary has one c and two s".
Mark every item, even ones you can't find (ok false, wrote "").`;

const CHECK = `You are checking a Hong Kong student's finished homework (primary 1 to secondary 6), like a careful teacher marking it.
Each question is listed with the answer the student wrote (read from the photos, which are also attached: use them to check pictures, tables and handwriting).
For EVERY question give a status:
- right: the answer is correct. Accept any correct form (equivalent fractions, units written differently, spelling of a name in another accepted form). In language homework, small slips that change the meaning or the grammar are wrong.
- wrong: it is not correct. Give the correct answer (short), one line for the parent saying what went wrong, and one hint for the child that points to the mistake WITHOUT giving the answer away.
- blank: nothing written. Give the answer and a hint to get started.
- unsure: you can't read the answer, or it has no single right answer (a drawing, an opinion, a composition): say nothing else.
The student's answers were transcribed from the photos and can be wrong: before marking anything blank or wrong, look at that question in the photos yourself. Copy only what is really on the page: never put the key's answer or your own answer in "wrote". If the student did write, tick, circle or fill in something there (a word in the blank, a blackened circle, words circled in a word search, letters in a crossword), or moved an answer with an arrow, put what they really answered in "wrote" and mark that. Mark blank only when the photo shows nothing there.
For a word search or crossword, the answer is right when every listed word is found (circled) or filled in correctly; if you can't tell from the photo, use unsure, not blank.
Work each question out yourself before deciding; never mark a correct answer wrong. Write in the same language as the question (English questions in English, Chinese in Traditional Chinese).`;

const KEYRULE = `

The book's ANSWER KEY was photographed with this homework. Where a question shows "Answer key says:", that is the right answer for it: use it. Otherwise use the key given below the questions, matching the question's own unit or section first (keys restart at 1 for every unit; never use another unit's answer), then its number. Where the key gives alternatives (e.g. "classmate/friend"), either one is right. Accept small differences in capitals, spacing and punctuation, but not a different word or a misspelling. The "answer" you give for a wrong question is the key's answer. Only for a question the key has no entry for, work the answer out yourself.`;

const MARKS = `These are photos of a Hong Kong student's MARKED school test or exam papers (usually the front page), taken by a parent.
For each different paper, find the student's total mark for the whole paper and the full marks:
- Use the total the teacher wrote (often in red, circled or in a box, e.g. "78/100", "45 / 60" or "得分 78"). Only if there is no total, add up the per-question marks the teacher gave, and say so in note.
- total = the full marks of the paper (printed, e.g. "滿分 100", "Total: 60", or the number after the slash). If it can't be found, leave it out.
- subject: chi for 中文 / 中國語文 / Chinese; eng for English; math for 數學 / Maths / Mathematics; gs for 常識 / 科學 / 人文 / General Studies / Science / Humanities; otherwise other with other_name.
- kind: exam for 考試 / 期考 / 期中 / 期末 / 學期考試 / Examination; test for 測驗 / 統測 / 小測 / Test / Quiz; otherwise unknown.
- month: YYYY-MM only if a date is printed or written on the paper.
- Several photos of the same paper count as one paper. Never guess a mark you can't read: leave score out and explain in note.`;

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
</app_guide>
${MATH_STEPS}`;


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
      // 28 Dec 2026 (Philip: 4 pages with word searches failed): answer straight into the tool, with room for long homework
      let out; try { out = await callTool({ system: READ, sectionBlock: 'Homework photos from the student.', instruction: 'Transcribe the homework.', toolName: 'save_homework', maxTokens: 16000, usage, step: 'tutor', images, force: true }); }
      catch (e) { if (e.status === 502) throw httpError(502, body.lang === 'zh' ? (e.stop === 'max_tokens' ? '這份功課太長，一次讀不完。請分開幾次，每次拍 1 至 2 頁。' : 'Buddy 這次讀不到，請再試一次。') : (e.stop === 'max_tokens' ? 'This homework is too long to read in one go. Try 1 or 2 pages at a time.' : 'Buddy couldn’t read it this time. Please try again.')); throw e; }
      // 28 Dec 2026 (Philip: a whole section came back as one question, all its answers in one): if an answer holds several
      // numbered answers, read again once, told to list every numbered blank separately
      const grouped = (o) => (Array.isArray(o.questions) ? o.questions : []).some((q) => q && ((String(q.student_answer || '').match(/\(\d{1,2}\)|[①-⑳]|(?:^|[\s,;])\d{1,2}[.)]\s/g) || []).length >= 3));
      if (grouped(out)) { try { const again = await callTool({ system: READ, sectionBlock: 'Homework photos from the student.', instruction: 'Transcribe the homework. Last time you put several numbered blanks or questions into one item with all their answers together. This time list EVERY numbered blank and question as its own item, each with only its own answer.', toolName: 'save_homework', maxTokens: 16000, usage, step: 'tutor', images, force: true });
        if (Array.isArray(again.questions) && again.questions.length > (out.questions || []).length) out = again; } catch (e) { /* keep the first reading */ } }
      const qs = (Array.isArray(out.questions) ? out.questions : []).filter((q) => q && q.text).slice(0, 60)
        .map((q) => ({ label: String(q.label || '').slice(0, 20), section: String(q.section || '').slice(0, 60), text: String(q.text).slice(0, 2000), student_answer: String(q.student_answer || '').slice(0, 1000), key_answer: String(q.key_answer || '').slice(0, 300) }));
      if (!qs.length) throw httpError(422, body.lang === 'zh' ? '看不清楚相片中的題目，請再拍清楚一點。' : 'I couldn’t read any questions in these photos. Try again with brighter, sharper photos.');
      res.statusCode = 200;
      return res.end(JSON.stringify({ title: String(out.title || '').slice(0, 80), subject: String(out.subject || '').slice(0, 40), level: String(out.level || '').slice(0, 20), questions: qs, note: String(out.note || '').slice(0, 300), key: String(out.answer_key || '').slice(0, 3000), usage }));
    }
    if (body.step === 'check') {
      // 28 Dec 2026 (Philip): Check finished homework. The questions and the child's answers were already read from the photos
      // (step 'read'); the photos are sent again so pictures, tables and handwriting can be checked.
      const qs = (Array.isArray(body.questions) ? body.questions : []).filter((q) => q && q.text).slice(0, 60);
      if (!qs.length) throw httpError(400, 'No questions sent.');
      const images = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length > 1000).slice(0, 6)
        .map((d, i) => ({ data: d.replace(/^data:image\/\w+;base64,/, ''), label: `Photo ${i + 1}:` }));
      const list = qs.map((q, i) => `<q n="${i + 1}" label="${String(q.label || '').slice(0, 20)}"${q.section ? ` section="${String(q.section).slice(0, 60)}"` : ''}>\n${String(q.text).slice(0, 2000)}\nStudent's answer: ${String(q.student_answer || '').trim() || '(blank)'}${String(q.key_answer || '').trim() ? `\nAnswer key says: ${String(q.key_answer).slice(0, 300)}` : ''}\n</q>`).join('\n');
      const key = String(body.key || '').trim().slice(0, 3000); // 28 Dec 2026 (Philip): the book's answer key, when it was in the photos
      const out = await callTool({ system: CHECK + (key ? KEYRULE : ''), sectionBlock: `HOMEWORK QUESTIONS AND THE STUDENT'S ANSWERS\n${list}${key ? `\n\nTHE BOOK'S ANSWER KEY (photographed with the homework)\n${key}` : ''}`, instruction: 'Mark every question.', toolName: 'save_checks', maxTokens: 12000, usage, step: 'tutor', images, force: true });
      const S = (x, n) => String(x || '').slice(0, n);
      // 28 Dec 2026 (Philip: "class teacher" and "C" were marked wrong when the key said exactly that): an answer that matches
      // the key's answer for that question (or one of its alternatives) is right, whatever the marker said
      const norm = (x) => String(x || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
      const matchesKey = (q) => { const k = String(q.key_answer || '').trim(), a = String(q.student_answer || '').trim(); if (!k || !a) return false;
        if (/^[A-D]$/i.test(k)) return new RegExp(`^\\(?${k}\\b`, 'i').test(a);
        return k.split(/\s*(?:\/|;|\bor\b)\s*/i).map(norm).filter(Boolean).includes(norm(a)); };
      // 28 Dec 2026 (Philip: Q13's answer landed on crossword A1): a mark only counts for the question whose label it echoes;
      // a mark whose number and label disagree is matched by label, and if that's not unique it's dropped (shown as can't check)
      const L = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff①-⑳]/g, '');
      const all = Array.isArray(out.items) ? out.items.filter(Boolean) : [];
      const outIt = (i) => { const want = L(qs[i].label), byN = all.find((x) => Number(x.n) === i + 1);
        if (byN && (!x_lab(byN) || L(byN.label) === want)) return byN;
        const same = all.filter((x) => L(x.label) === want), dup = qs.filter((q) => L(q.label) === want).length;
        return same.length === 1 && dup === 1 ? same[0] : {}; };
      const x_lab = (x) => String(x.label || '').trim();
      qs.forEach((q, i) => { const w = String(outIt(i).wrote || '').trim(); if (w) q.student_answer = w.slice(0, 1000); }); // 28 Dec 2026: the marker's reading wins (answers the transcription missed, arrows)
      const items = qs.map((q, i) => { const it = outIt(i);
        const st = matchesKey(q) ? 'right' : ['right', 'wrong', 'blank', 'unsure'].includes(it.status) ? it.status : 'unsure';
        return { status: st, answer: st === 'right' ? '' : S(it.answer, 300), hint: S(it.hint, 300), why: S(it.why, 300), wrote: S(it.wrote, 1000) }; });
      res.statusCode = 200;
      return res.end(JSON.stringify({ items, parent_note: S(out.parent_note, 400), practise: S(out.practise, 40), keyUsed: !!key, usage }));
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
    if (body.step === 'dictmark') {
      // 18 Dec 2026 (Philip): Buddy marks a dictation from a photo of the paper, or from what the child wrote on the screen
      const items = (Array.isArray(body.items) ? body.items : []).map((x) => String(x || '').slice(0, 200)).filter(Boolean).slice(0, 60);
      const imgs = (Array.isArray(body.images) ? body.images : []).filter((x) => x && typeof x.data === 'string' && x.data.length > 500).slice(0, 60)
        .map((x) => ({ data: x.data.replace(/^data:image\/\w+;base64,/, ''), label: String(x.label || '').slice(0, 40) }));
      if (!items.length || !imgs.length) throw httpError(400, 'Nothing to mark.');
      const list = items.map((t, i) => `${i + 1}. ${t}`).join('\n');
      const out = await callTool({ system: DMARK, sectionBlock: `The items read aloud, in order:\n${list}`, instruction: 'Mark each item.', toolName: 'save_dictmarks', maxTokens: 3000, usage, step: 'tutor', images: imgs });
      const by = new Map((Array.isArray(out.marks) ? out.marks : []).filter((m) => m && Number.isInteger(m.n)).map((m) => [m.n, m]));
      const marks = items.map((_, i) => { const m = by.get(i + 1) || {}; return { ok: m.ok === true, wrote: String(m.wrote || '').slice(0, 200), note: String(m.note || '').slice(0, 160) }; });
      res.statusCode = 200;
      return res.end(JSON.stringify({ marks, usage }));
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
      const check = (Array.isArray(out.check) ? out.check : []).map((x) => String(x || '').trim()).filter((x) => items.includes(x)).slice(0, 20); // 18 Dec 2026: items Buddy isn't sure of
      return res.end(JSON.stringify({ title: String(out.title || '').slice(0, 60), lang: ['yue', 'cmn', 'en', 'fr', 'ja'].includes(out.lang) ? out.lang : 'yue', items, check, usage }));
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
