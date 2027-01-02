// POST /api/verify
// body: { title, text, question }
// returns: { passed: boolean, problems: [string], level?: the level it really is (relabel the question) }
// Two independent passes: answer blind (without the key), then judge the key against the section.

const { isAdult, VERIFY_SYSTEM, callTool, sectionBlock, questionForChecker, formatProblems, handler, httpError } = require('../lib/claude');

// 28 Dec 2026 (Philip: 0 of 24 kept, 14 "hard to answer on a phone" on an S4-S6 biology book): the phone test was written
// for primary children. Secondary students answer several points in one part all the time ("Name X and state its
// function"), and the marker marks each point, so for secondary books only symbols to type and marks in the text count.
const isSecondary = (lv) => /\b(S[1-6]|F[1-6]|form|secondary|hkdse|dse|igcse|gcse|o level|a level|sec(ondary)? ?[1-5])\b/i.test(String(lv || '')) && !/\b(P[1-6]|primary)\b/i.test(String(lv || ''));
const SEC_NOTE = '\n\nREADER: a SECONDARY school student. phone_friendly is false ONLY if a part needs special symbols or shapes typed or drawn, or the marks are written into the text. Several points in one part ("Name X and state its function", "State two reasons") and parts that build on the scenario are normal in secondary exams: those are phone friendly.';
// What the judge's report says is wrong with a question (shared by one-at-a-time and batch checks).
function verdict(q, check, problems, fig, adult, sec) {
  if (!check.key_correct) problems.push('answer key disputed');
  if (!check.unambiguous) problems.push('ambiguous');
  if (check.makes_sense === false) problems.push(`doesn't make sense as a question${check.sense_problem ? `: ${String(check.sense_problem).slice(0, 200)}` : ''}`);
  if (check.choices_ok === false && ((Array.isArray(q.options) && q.options.length) || (q.parts || []).some((p) => p && Array.isArray(p.options)))) problems.push(`weak wrong choices${check.choices_problem ? `: ${String(check.choices_problem).slice(0, 200)}` : ''}`); // 1 Jan 2027
  if (check.explanation_ok === false) problems.push('explanation disagrees with the answer'); // 1 Jan 2027
  if (check.format_ok === false) problems.push("didn't follow the book's exercise format"); // 2 Jan 2027
  // a wrong level label is not a reason to throw a good question away: it is relabelled instead (3 Dec 2026)
  const lv = Math.round(Number(check.actual_level));
  const level = !check.level_ok && lv >= 1 && lv <= 4 && lv !== q.level ? lv : undefined;
  if (check.self_contained === false) problems.push('not self-contained');
  if (check.fully_specified === false) problems.push('missing a condition (could be read another way)');
  if (!adult && check.grade_fit === false) problems.push('not right for the student\'s grade (content or wording too hard)');
  // the checker AI kept failing secondary questions on the primary phone test even when told not to, so for secondary
  // books its phone verdict is not used at all (marks written in the text are caught by formatProblems)
  if (sec && /\(\s*\d+\s*marks?\s*\)/i.test([q.stem, ...(q.parts || []).map((p) => p && p.prompt)].join(' '))) problems.push('marks written in the question text');
  if (!adult && !sec && check.phone_friendly === false) problems.push('hard to answer on a phone (symbols to type, two answers in one part, a knock-on part, or marks in the text)');
  if (fig && check.figure_complete === false) problems.push('figure cut off or unreadable');
  if (problems.length && check.problems) problems.push('checker notes: ' + check.problems);
  return { passed: problems.length === 0, problems, ...(level ? { level } : {}) };
}

// 18 Dec 2026: body.questions (no figures): all answered blind in ONE request, then all judged in ONE request,
// instead of two requests per question each carrying the whole chapter. Returns { results: [...] } in order.
async function batch(body, usage) {
  const qs = body.questions.slice(0, 10), block = sectionBlock(body.title, body.text);
  const adult = isAdult(body.bookLevel) && !body.learner;
  const existing = (Array.isArray(body.existing) ? body.existing : []).slice(-200).map((x) => String(x).slice(0, 260)); // the chapter's whole history
  const reader = !adult && isSecondary(body.bookLevel) ? SEC_NOTE : adult ? '\n\nREADER: these questions are for an ADULT learner (professional / own study), not a school student: judge them as a professional exam would. Ignore phone and school-grade concerns.' : '';
  // 1 Jan 2027 (Philip's English plan): in a language book the levels mean the language ladder, not the science one (a TV guide with questions is level 3, not 2)
  const langLv = body.kind === 'language' ? '\n\nLEVELS IN THIS LANGUAGE BOOK (use these for level_ok and actual_level): 1 = tap one word or form (vocabulary, one grammar choice); 2 = one grammar or vocabulary item in a sentence, tapped or a typed word, or a one-sentence context; 3 = a short text (notice, post, TV guide, menu, short play or dialogue) with 2-4 questions, or a sentence task (join, rewrite, make a question, correct a mistake); 4 = a longer text with 4-5 questions including why/how and an opinion, or a writing task. In this book, phone_friendly stays true for brackets in a stage direction or in the text to read, and for a part that asks for one typed word, one sentence or one stage direction (2 Jan 2027).' : '';
  const langLessons = body.kind === 'language' ? `\n\n${require('../lib/langlessons').LANG_LESSONS}\nA question that breaks one of these lessons is not ready: report it as a problem (2 Jan 2027).` : '';
  const res = qs.map((q, i) => ({ q, n: i + 1, problems: q && typeof q === 'object' && !q.figure ? formatProblems(q, body.text, { lang: body.kind === 'language' }) : ['not checkable here'] }));
  const live = res.filter((r) => !r.problems.length);
  const blind = {};
  const ask = live.filter((r) => r.q.type !== 'essay');
  if (ask.length) {
    const out = await callTool({
      system: VERIFY_SYSTEM, sectionBlock: block, toolName: 'answer_all', maxTokens: Math.min(24000, 2000 * ask.length + 1500), // 19 Dec 2026: more room (long questions with tables were cut off) usage, step: 'check',
      instruction: ask.map((r) => `<question n="${r.n}">\n${questionForChecker(r.q, false, body.learner)}\n</question>`).join('\n\n') +
        '\n\nAnswer EACH question on its own, as a top student would, using only the section, and give its number n. ' +
        'For each, list any assumption you had to make because the question did not say it.' + reader,
    });
    for (const a of (out.answers || [])) if (a && a.n) blind[a.n] = a;
  }
  for (const r of ask) {
    const b = blind[r.n];
    if (!b) r.problems.push('checker gave no answer');
    else if ((r.q.type === 'mcq' || r.q.type === 'graph') && b.option !== r.q.correct_option) r.problems.push(`checker chose ${b.option || '?'}, key says ${r.q.correct_option}`);
  }
  // judged even when the blind answer disagrees, as before (the report's notes explain why)
  const judge = live.filter((r) => r.q.type === 'essay' || blind[r.n]);
  // 19 Dec 2026: the reports are asked for with more room, and any report that didn't come back is asked for once more
  // (in pieces of 2), instead of the question being thrown away as "checker gave no report"
  const reportOn = async (list) => {
    const out = await callTool({
      system: VERIFY_SYSTEM, sectionBlock: block, toolName: 'report_all', maxTokens: Math.min(24000, 1500 * list.length + 1500), usage, step: 'check',
      instruction: list.map((r) => { const b = blind[r.n] || (r.q.type === 'essay' ? { answer: '(writing task: no single answer)' } : null);
        return `<question n="${r.n}">\n${questionForChecker(r.q, true, body.learner)}\n</question>\n<independent_answer n="${r.n}">\n${b.answer}\n</independent_answer>` +
          (b.assumptions ? `\n<assumptions_the_answerer_had_to_make n="${r.n}">\n${b.assumptions}\n</assumptions_the_answerer_had_to_make>` : ''); }).join('\n\n') +
        (existing.length ? `\n\n<existing_questions>\n- ${existing.join('\n- ')}\n</existing_questions>\nFor same_task: true only when a question is an existing question (or an earlier one in this batch) asked again: the same example (the same element, substance, organism, case or data) and the same ask, reworded or with only the numbers, a person's or company's name, or the story around it changed; the same key fact asked at the same level in the same kind of setting (e.g. "which enzyme is added to crushed apples" again for another juice company) IS the same task (1 Jan 2027). A different example the book's ideas apply to (another element, isotope, substance, organism or set of data) or a different kind of task is NOT the same task (31 Dec 2026). A language exercise (a question with a FORMAT line) asked again with new content (a new text, dialogue, table, programmes or words, so its answers differ) is NOT the same task: the book practises each exercise several times; it is the same task only when it tests the same sentence or words with the same answer (2 Jan 2027).` : '') +
        '\n\nJudge EACH question on its own and give its number n. Judge the answer key: where the independent answer and the key disagree, decide which the section supports. ' +
        'If an assumption the answerer had to make could change the answer, the question is not fully specified. ' +
        'For a writing task: key_correct = the task is clear, fits what the section teaches, and the rubric suits it; unambiguous = the student knows exactly what to write.' + reader + langLv + langLessons,
    }).catch(() => ({}));
    const rep = {}; for (const x of (out.reports || [])) if (x && x.n) rep[x.n] = x;
    return rep;
  };
  if (judge.length) {
    const rep = await reportOn(judge);
    const miss = judge.filter((r) => !rep[r.n]), pieces = []; for (let i = 0; i < miss.length; i += 2) pieces.push(miss.slice(i, i + 2));
    (await Promise.all(pieces.map(reportOn))).forEach((m) => Object.assign(rep, m));
    for (const r of judge) { if (rep[r.n] && rep[r.n].same_task === true) r.problems.unshift('same task as an existing question'); if (rep[r.n]) r.out = verdict(r.q, rep[r.n], r.problems, false, adult, isSecondary(body.bookLevel)); else r.problems.push('checker gave no report'); }
  }
  return { results: res.map((r) => r.out || { passed: false, problems: r.problems.length ? r.problems : ['not checked'] }) };
}

const run = async (body, usage) => {
  if (Array.isArray(body.questions)) return batch(body, usage);
  const q = body.question;
  if (!q || typeof q !== 'object') throw httpError(400, 'No question sent.');
  const block = sectionBlock(body.title, body.text);

  const problems = formatProblems(q, body.text, { lang: body.kind === 'language' });
  if (problems.length) return { passed: false, problems };
  const fig = q.figure && typeof body.figure === 'string' ? [body.figure] : [];
  if (q.figure && !fig.length) return { passed: false, problems: ['figure image missing'] };

  const essay = q.type === 'essay';
  // 31 Dec 2026 (Philip: "can you not do that part too"): the deep check reads one question at a time with the stronger model
  const step = body.deep && !body.cheap ? 'mark' : 'check'; // cheap: a whole-book pass with the checking model (1 Jan 2027)
  const DEEP = body.deep ? ' DEEP CHECK: also decide whether a student would understand exactly what is asked, whether every fact in the question, options and key is scientifically right, and whether the question gives its own answer away. Put every problem you find in problems, in plain words (under 30 words). The "(n marks)" after each part is how the app shows the marks beside it, not part of the question text: do not mention it.' : '';
  const blind = essay ? { answer: '(writing task: no single answer)', option: '' } : await callTool({
    system: VERIFY_SYSTEM, sectionBlock: block, toolName: 'answer', maxTokens: 2000, usage, step,
    images: fig,
    instruction: `<question>\n${questionForChecker(q, false, body.learner)}\n</question>\n\nAnswer this question as a top student would, using only the section${fig.length ? ' and the attached figure' : ''}. ` +
      'List any assumption you had to make because the question did not say it.',
  });
  if ((q.type === 'mcq' || q.type === 'graph') && blind.option !== q.correct_option) {
    problems.push(`checker chose ${blind.option || '?'}, key says ${q.correct_option}`);
  }

  const check = await callTool({
    system: VERIFY_SYSTEM, sectionBlock: block, toolName: 'report', maxTokens: 2000, usage, step,
    instruction: `<question>\n${questionForChecker(q, true, body.learner)}\n</question>\n\n<independent_answer>\n${blind.answer}\n</independent_answer>\n\n` +
      (blind.assumptions ? `<assumptions_the_answerer_had_to_make>\n${blind.assumptions}\n</assumptions_the_answerer_had_to_make>\n\nIf any of these assumptions could change the answer, the question is not fully specified.\n\n` : '') +
      (essay ? 'This is a writing task. key_correct = the task is clear, fits what the section teaches, and the rubric suits it; unambiguous = the student knows exactly what to write.'
        : 'Judge the answer key. Where the independent answer and the key disagree, decide which the section supports.') + DEEP + (!isAdult(body.bookLevel) && isSecondary(body.bookLevel) ? SEC_NOTE : '') +
      (fig.length ? ' The attached image is exactly what the student sees. Mark it ambiguous if the figure is cut off or unreadable, if the question needs something not visible in it, or if the answer is simply printed as a label in the figure.' : '') + (isAdult(body.bookLevel) && !body.learner ? ' READER: these questions are for an ADULT learner (professional / own study), not a school student: judge them as a professional exam would. Ignore phone and school-grade concerns.' : ''),
    images: fig,
  });
  const v = verdict(q, check, problems, fig.length, isAdult(body.bookLevel) && !body.learner, isSecondary(body.bookLevel));
  if (body.deep) { v.notes = String(check.problems || '').slice(0, 400); v.actual = Number(check.actual_level) || 0;
    v.raw = { key: check.key_correct !== false, sense: check.makes_sense !== false, clear: check.makes_sense !== false && check.unambiguous !== false && check.self_contained !== false && check.fully_specified !== false, level: check.level_ok !== false }; }
  return v;
};
module.exports = handler(run);
module.exports.run = run; // used by the server's own question-writing jobs (api/admin.js, 18 Dec 2026)
