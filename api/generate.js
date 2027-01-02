// POST /api/generate
// body: { title, text, items: [{level, type}] (up to 8), avoid: [string] }
// returns: { questions: [...] } in the same order as items (possibly fewer)

const { GRADES, band } = require('../lib/learner');
const { levelText, langNote, kindNote, ADULT_RULES, isAdult, primaryEnRules, KIND_RULES, LEVELS, GEN_SYSTEM, FIGURE_RULES, DIAGRAM_RULES, SCI_DIAGRAM_RULES, cleanDiagram, callTool, sectionBlock, handler, httpError } = require('../lib/claude');

const DRAW = { read: 'a drawing the student MUST read to answer: pick the kind from DIAGRAMS that suits this part of the chapter (for example atom, bonding, a bar or line graph, apparatus), or make it a pick-the-drawing question with 4 drawings in "option_diagrams". The answer must come from reading the drawing (count, compare, read a value, identify); never say in the question or the options what its labelled parts are (31 Dec 2026)', svg: 'a drawing you make yourself (kind "svg", see DIAGRAMS)', shape: 'a labelled shape (kind "shape")', bar: 'a bar graph (kind "bar")', line: 'a line graph (kind "line")', model: 'a bar model (kind "model")', numberline: 'a number line (kind "numberline")', fraction: 'fraction bars (kind "fraction")', clock: 'a clock (kind "clock")', measure: 'a measuring instrument (kind "measure")', dnl: 'a double number line (kind "dnl")', column: 'a sum in vertical form (kind "column")', longdiv: 'a long division (kind "longdiv")', solid: 'a solid (kind "solid")', circle: 'a circle (kind "circle")', pie: 'a pie chart (kind "pie")', band: 'a band graph (kind "band")', placevalue: 'a place value chart (kind "placevalue")', dotgrid: 'a figure on a dot grid (kind "dotgrid")', atom: 'an electron diagram (kind "atom")', particles: 'a particle diagram (kind "particles")', cell: 'a labelled cell drawing (kind "cell")', magnify: 'a cell drawing with its magnification (kind "magnify")', coord: 'a graph on axes (kind "coord")', flow: 'a flow diagram (kind "flow")', venn: 'a Venn diagram (kind "venn")', tree: 'a probability tree (kind "tree")', circuit: 'a circuit diagram (kind "circuit")', forces: 'a forces diagram (kind "forces")', ray: 'a ray diagram (kind "ray")', wave: 'a wave diagram (kind "wave")', energy: 'an energy profile (kind "energy")', boxplot: 'a box plot (kind "boxplot")', magnet: 'a magnetic field diagram (kind "magnet")', bonding: 'a dot-and-cross diagram (kind "bonding")', periodic: 'part of the periodic table (kind "periodic")', figure: 'a labelled drawing (kind "figure")', moments: 'a beam on a pivot (kind "moments")' };
const TYPES = { select: 'SELECT-ALL', sort: 'SORT-INTO-GROUPS', drawchoice: 'PICK-THE-DRAWING', griddraw: 'DRAW-ON-THE-GRID', sketch: 'FREEHAND-DRAWING', match: 'MATCHING', order: 'PUT-IN-ORDER', mcq: 'MCQ', graph: 'CHOOSE-THE-GRAPH', short: 'SHORT-ANSWER', structured: 'STRUCTURED', essay: 'ESSAY (extended writing)' };

const run = async (body, usage) => {
  const items = Array.isArray(body.items) ? body.items.slice(0, 8) : [];
  if (!items.length) throw httpError(400, 'No questions requested.');
  for (const it of items) {
    if (!LEVELS[it.level] || !TYPES[it.type]) throw httpError(400, 'Bad question request.');
  }
  // Page images for FIGURE questions (base64 JPEG), at most 2 per call.
  const figures = (Array.isArray(body.figures) ? body.figures : []).filter((f) => typeof f === 'string' && f.length < 900000).slice(0, 2);
  // Picture regions found in each page image (from the PDF itself), to help the AI box the whole figure.
  const regions = (Array.isArray(body.figureRegions) ? body.figureRegions : []).slice(0, figures.length)
    .map((rs) => (Array.isArray(rs) ? rs.filter((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)).slice(0, 8) : []));
  const regionText = regions.some((rs) => rs.length)
    ? '\n\nDetected picture regions ([left, top, right, bottom] fractions):\n' + regions.map((rs, i) => rs.length ? `Image ${i + 1}: ${rs.map((r, k) => `R${k + 1} [${r.join(', ')}]`).join('; ')}` : '').filter(Boolean).join('\n')
    : '';
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).slice(-200).map((s) => String(s).slice(0, 260)); // the chapter's whole history (18 Dec 2026)
  const taken = (Array.isArray(body.taken) ? body.taken : []).slice(0, 30).map((s) => String(s).slice(0, 220));

  // How big written questions are depends on the student's grade (when a parent has set it).
  // The student's grade decides; with no profile (e.g. admin starter questions) the book's level does.
  const lg = body.learner && String(body.learner.grade || '').toUpperCase();
  const bl = String(body.bookLevel || '').toUpperCase().replace(/^PRIMARY\s*/, 'P').replace(/^SECONDARY\s*/, 'S').trim();
  const g = GRADES.includes(lg) ? lg : GRADES.includes(bl) ? bl : '';
  const bd = g ? band(g) : '';
  // 18 Dec 2026 (Philip): "put in order" only for primary (ordering numbers, fractions, story events). For older students and
  // adults it tests memory of a sequence, not understanding: it becomes one multiple-choice question about the sequence instead.
  const primary = /^P[1-6]$/.test(g);
  if (!primary) for (let i = 0; i < items.length; i++) if (items[i].type === 'order') items[i] = { skill: items[i].skill, type: 'mcq', level: Math.max(2, Number(items[i].level) || 2),
    format: 'One multiple-choice question about a sequence the section describes: WHEN something happens, or WHAT happens next and what it means (not a full put-in-order list)' };
  const primaryEn = body.kind === 'language' && (body.lang || 'en') === 'en' ? primaryEnRules(bd) : '';
  const SIZE = { p12: { structured: '2 short parts totalling 2-3 marks', short: '1 mark' }, p34: { structured: '2-3 short parts totalling 3-5 marks', short: '1-2 marks' },
    p56: { structured: '2-3 parts totalling 4-6 marks', short: '1-3 marks' } }[bd] || { structured: '2-3 parts totalling 4-7 marks (never more than 3 parts)', short: '2-3 marks' }; // 29 Dec 2026 (Philip): long ones 2-3 parts
  // 2 Jan 2027 (Philip: "why so many off-format questions?"): a question ordered to a book exercise format gets a short order
  // built around that exercise and a model question, and none of the generic lines that pulled it towards other tasks
  const fmtLine = (it, i) => `${i + 1}. EXERCISE "${String(it.format || '').slice(0, 80)}" (the book's page ${String(it.page || '?').slice(0, 12)}), level ${it.level}. What the book does: ${String(it.how).slice(0, 700)}` +
    (it.model ? ` WRITE ONE LIKE THIS MODEL: copy ONLY its structure (same kind of text or table, same task, same way of answering, same fields). Everything else must be new and in your own words: a different opening line, title, site or club name, situation, people, places, activities and sentences. Never reuse any name, title, place or phrase of 4 or more words from the model: ${String(it.model).slice(0, 1500)}` : '') +
    (it.kind === 'build' ? ' Give "build_rows" and 4 options made from the rows, one correct.' : '') +
    (it.kind === 'tf' ? ' Exactly 3 statement parts with options ["True", "False"] and answer 0 or 1, exactly ONE of them false, and put the false one at (a), (b) or (c) by chance, not always the same place (2 Jan 2027); the last part is typed: "Correct the false sentence." and must never say which statement is false.' : '') +
    (it.kind === 'listen' ? ' Give "say" (what the app reads aloud); never show it in the stem or the options.' : '') +
    (it.kind === 'speak' ? ' Set "speak": true; the child answers out loud; one mark per idea in the mark scheme.' : '') +
    (Array.isArray(it.pics) && it.pics.length ? ` PICTURE: set "draw" to ONE of these drawings made by the app: ${it.pics.map((x) => `"${String(x).slice(0, 40)}"`).join(', ')}. The app shows that drawing with the question; the answer must come from the drawing, and the stem must never name or describe it. Choose a different drawing each time.` : '') +
    (it.skill && it.skill.name ? ` It tests "${String(it.skill.name).slice(0, 60)}": ${String(it.skill.detail || '').slice(0, 200)}` : '') +
    ` Give "type": "${it.type}". If two items share this exercise, make them clearly different (other people, activities and wording).`;
  const allFmt = items.length && items.every((it) => it.how);
  const wanted = items.map((it, i) => it.how ? fmtLine(it, i) :
    `${i + 1}. A level ${it.level} ${TYPES[it.type]} ${it.figure && figures.length && it.type !== 'graph' ? 'FIGURE ' : ''}question. Level ${it.level} means: ${levelText(it.level, body.learner || (g ? { grade: g } : null)) || LEVELS[it.level]}` +
    (it.format ? ` Follow this format (shape only; all content must be new): ${String(it.format).slice(0, 160)}.` : '') +
    // 2 Jan 2027 (Philip: build each unit from the book's own exercises): the book's exercise format, in full, and what the app needs for it
    (it.how ? ` THE BOOK'S EXERCISE (page ${String(it.page || '?').slice(0, 12)}): ${String(it.how).slice(0, 700)} Use its shape with NEW content (new names, text, sentences and situations), never the book's own.` : '') +
    (it.kind === 'build' ? ' BUILD-A-SENTENCE: give "build_rows" (the sentence in rows; only the rows that test the point have 2-3 chunks, the rest have 1) and 4 options that are full sentences made from those rows, one correct. The instruction says \'Tap one part in each row\' (never the word \'chunk\': children don\'t know it). The stem says what sentence to build and about whom.' : '') +
    (it.kind === 'tf' ? ' TRUE/FALSE THEN CORRECT: a structured question. The stem is a short new text. Give exactly 3 parts that are each one statement about the text with options ["True", "False"] and answer 0 or 1 (exactly one false, a near-miss); then a last typed part "Correct the false sentence." (never saying which one) whose mark scheme gives the corrected sentence.' : '') +
    (it.kind === 'listen' ? ' LISTENING: give "say" (what the app reads aloud). The stem tells the child to listen and never shows what is said; the options must not give it away either.' : '') +
    (it.kind === 'speak' ? ' SPEAKING: set "speak": true. The child answers out loud; the mark scheme lists the ideas to say (one per mark) and accepts any clear English.' : '') +
    (it.section && it.section.title ? ` Write it about the section "${String(it.section.title).slice(0, 80)}" (its text is given below the outline); quote its own line as the source.` : '') +
    (it.skill && it.skill.free ? ` It is NOT tied to the chapter's planned skills (${(it.skill.names || []).map((n) => `"${String(n).slice(0, 60)}"`).join(', ')}): test something the chapter teaches that these skills miss, or the part of the chapter the existing questions cover least.` : '') +
    (it.skill && it.skill.name ? ` It must test this skill: "${String(it.skill.name).slice(0, 60)}": ${String(it.skill.detail || '').slice(0, 240)}` : '') +
    // 1 Jan 2027 (Philip: "use the book's examples as a guide, but be more relaxed"): the key idea's own examples from the book
    (it.skill && Array.isArray(it.skill.ex) && it.skill.ex.length ? ` The book's own examples for this skill (a guide to its words, situations and level; ${body.kind === 'language' || body.kind === 'maths' ? 'new sentences, names and situations in the same spirit are welcome' : 'new everyday situations are fine, but every subject fact must be one the book teaches'}): ${it.skill.ex.slice(0, 3).map((g) => `«${String(g).slice(0, 160)}»`).join(' ')}.` : '') +
    (it.skill && Array.isArray(it.skill.goal) && it.skill.goal.length ? ` The book's own learning goal for this skill: ${it.skill.goal.slice(0, 3).map((g) => `«${String(g).slice(0, 240)}»`).join(' ')}. Write a question that checks the learner can really answer it (in an exam style, not by repeating the goal word for word).` : '') +
    // 20 Dec 2026 (Philip): a well-covered skill gets a different KIND of task, or an honest "nothing new left"
    (it.skill && Array.isArray(it.skill.have) && it.skill.have.length >= 3 ? ` This skill already has ${it.skill.n || it.skill.have.length} questions, e.g.: ${it.skill.have.slice(0, 8).map((g) => `«${String(g).slice(0, 200)}»`).join(' ')}. Do NOT reword one of these. A new question tests the skill in a NEW way or on a NEW example: another element, substance, organism, case or set of data the book's ideas apply to; a different kind of task (spot the wrong statement, compare two cases, find the mistake in someone's working, read a table, apply it to a situation not used yet); or a different step of the idea. There is almost always a new question to ask; set no_new_task only if every one of these is truly used up.` : '') +
    // 30 Dec 2026 (Philip: "just add simpler questions"): a key idea with a short part of the book still gets its 3
    (it.skill && it.skill.id != null && ((it.skill.aim && Number(it.skill.n) < it.skill.aim) || Number(it.skill.n || 0) < 6 || body.kind === 'language') ? /* language: new sentences never run out */ /* 1 Jan 2027: Haiku said "no new task" for 8 of 18 items on a chapter with no questions at all */ ` This skill has ${Number(it.skill.n) || 0} ${it.skill.aim ? `of the ${it.skill.aim} questions its share of the book needs` : 'questions so far'}, so never set no_new_task for it: test another fact or example from its part of the book, or a different kind of task.` : '') +
    (it.skill && it.skill.name && it.skill.thin && Number(it.skill.n) < 3 ? ` This skill has only ${Number(it.skill.n) || 0} question${Number(it.skill.n) === 1 ? '' : 's'} and its part of the book may be short. A SIMPLE recall question is right here: ask a fact from that part in a different form from the questions it already has (true or false with a correction, fill in the missing word, a one-line multiple choice, the term for a description). The same fact asked in a different form counts as new for this skill. Never set no_new_task for it.${Array.isArray(it.skill.have) && it.skill.have.length ? ` Its questions so far: ${it.skill.have.slice(0, 3).map((g) => `«${String(g).slice(0, 160)}»`).join(' ')}` : ''}` : '') +
    // 30 Dec 2026 (Philip: "all those questions are very valid"): the book's own exercise question, used as it is
    (it.adopt ? ` THIS ITEM IS THE BOOK'S OWN QUESTION. Use it as written (fix only obvious scan errors; keep its wording and statements): «${String(it.adopt).slice(0, 1500)}». If it depends on a set-up, drawing, table or earlier question that is not included here (it mentions "the set-up", "the graph", "he" or "the water level" without saying what they are), or its answer options were drawings, set no_new_task to true and skip it: never copy a question that can't stand on its own (31 Dec 2026). If its answer options are not given, write them in the book's style (for statements (1), (2), (3) use the usual combinations). Write the correct answer, mark scheme and explanation from the section. For this item the rule that content must be new does not apply.` : '') +
    (DRAW[it.diagram] && it.type !== 'graph' ? ` It needs a picture: give ${DRAW[it.diagram]} in "diagram".` : '') +
    (it.type === 'structured' ? ` Give a short scenario or data in the stem, then ${SIZE.structured}.` : '') +
    (it.type === 'short' ? ` One part, ${SIZE.short}.` : '') +
    (it.type === 'match' ? ' The student matches each item on the left to one on the right. Give 3-6 pairs in "pairs" (left, its right match); every right item different and only one sensible match each. The stem says what to match. Leave "parts" empty.' : '') +
    (it.type === 'select' ? ' The student taps every item that fits (e.g. "Circle all the multiples of 3."). Give 4-12 items in "items" and the right ones in "correct" (at least 1, not all). Leave "parts" empty.' : '') +
    (it.type === 'sort' ? ' The student sorts items into groups. Give 2-4 group names in "groups" and 4-10 items in "sort_items", each with its one correct group. Leave "parts" empty.' : '') +
    (it.type === 'drawchoice' ? ' A multiple-choice question whose 4 options are drawings (e.g. "Which is the net of this prism?", "Which triangle is congruent to triangle ABC?", "Which pie chart shows the table?"). Give exactly 4 diagrams in "option_diagrams" (any diagram kind), 4 short captions in "options" and correct_option. Wrong drawings show common mistakes.' : '') +
    (it.type === 'griddraw' ? ' The student draws on a dot grid by tapping dots or squares; the app marks it exactly. 1-2 parts, each with "grid" (and 1-2 marks). For 3D views: give the stack of unit cubes as diagram kind "solid", shape "blocks" (unit blocks l=w=h=1, x right, y up, z going back), and parts like "Shade the front view on the grid." with grid { cols, rows, mode: "cells", check: { kind: "cells", view: "front" } } (also "top" or "side"); the grid must be big enough. For shapes: grid { mode: "lines", given: the shape already drawn (segments and corner labels), check: { kind: "polygon", area, sides or square, avoid: the given shape\'s corners if it must not overlap, example: one correct answer\'s corners } }, e.g. "Draw triangle ACD with the same area as triangle ABC." or "Draw a square with twice the area of the rectangle." Work the area out exactly in grid squares; the example must have exactly that area.' : '') +
    (it.type === 'sketch' ? ' The student draws freehand on a dot grid with a finger; a marker looks at the picture. One part with "sketch" { cols, rows, given } (dashed for a line of symmetry), e.g. "Complete the figure so that the dashed line is its line of symmetry." The mark scheme says exactly what a correct drawing shows (e.g. "each corner reflected the same number of squares from the line"), 1-2 marks.' : '') +
    (it.type === 'order' ? ' The student puts 3-6 items in order. Give them in "sequence" in the CORRECT order; the stem says the rule (e.g. "Arrange from the smallest to the largest."), and only one order is correct. Leave "parts" empty.' : '') +
    (it.type === 'essay' ? ' One part holding the writing task (genre, purpose, audience, about 200-400 words), with a rubric.' : '') +
    (it.type === 'graph' ? ' The student picks which of 4 sketch graphs correctly shows a relationship the section describes ' +
      '(e.g. enzyme activity against temperature, population against time). Give the 4 graphs in "graphs" with identical axes and ' +
      'labels, 5-12 points each, as sketch values that show the shape; make the wrong graphs plausible misconceptions. ' +
      'Options are 4 short captions of each shape; correct_option is the right graph. If the section describes no such ' +
      'relationship, write an ordinary MCQ instead and leave "graphs" empty.' : '')
  ).join('\n');

  const f = body.focus && Number(body.focus.of) > 1 ? body.focus : null;
  const focusText = f
    ? `\n\nSplit the section into ${Number(f.of)} roughly equal parts by position. Take these questions mainly from part ${Number(f.part)}, so that batches made in parallel cover different material.`
    : '';
  const target = typeof body.target === 'string' && body.target.trim() ? body.target.slice(0, 1500) : '';
  const targetText = target
    ? `\n\nThis is a DRILL for a student who just lost marks. Every question must practise this exact idea, from different angles ` +
      `(recall it, explain it, apply it), using only what the section says about it:\n<missed_idea>\n${target}\n</missed_idea>\n` +
      'Do not repeat the original question or simply reword it.'
    : '';
  // 28 Dec 2026: drawings the book's own exercises use (from drawings.json, read at upload)
  const drawUses = (Array.isArray(body.drawings) ? body.drawings : []).filter((u) => u && u.kind && u.what).slice(0, 8), drawKinds = drawUses.map((u) => String(u.kind));
  const SCI_DRAW = ['atom', 'particles', 'cell', 'magnify', 'flow', 'circuit', 'forces', 'ray', 'wave', 'energy', 'magnet', 'bonding', 'periodic', 'figure', 'moments'];
  const MATH_DRAW = ['shape', 'bar', 'line', 'model', 'numberline', 'fraction', 'clock', 'measure', 'dnl', 'column', 'longdiv', 'solid', 'circle', 'pie', 'band', 'placevalue', 'dotgrid', 'coord', 'venn', 'tree', 'boxplot'];
  const instruction =
    `Write exactly these ${items.length} questions, in this order:\n${wanted}` + (items.some((it) => it.how) ? '\n\nTHE BOOK\'S EXERCISE comes first: where an item gives one, its shape, kind of text or table and way of answering decide the question, even where a general rule below says otherwise (e.g. a level 2 item may have a named child and a small table if the exercise has them).' : '') + (KIND_RULES[body.kind] !== undefined ? kindNote(body.kind) : '') + (isAdult(body.bookLevel) && !body.learner ? `\n\n${ADULT_RULES}` : '') + (primaryEn && !allFmt ? `\n\n${primaryEn}` : '') + (primaryEn && allFmt ? '\n\nLANGUAGE: British spelling; short sentences (usually under 12 words); everyday words for a primary pupil; Hong Kong names (Ken, Mei, Mr Chan) and settings. Explanations are short and kind: the rule in simple words with one example.' : '') + focusText + targetText +
    (figures.length && items.some((it) => it.figure) ? `\n\n${FIGURE_RULES}${regionText}` : '') +
    (figures.length && Array.isArray(body.figureCrops) && body.figureCrops.length ? `\n\nThe attached images are not whole pages: each is ONE figure already cut from the book (${body.figureCrops.map((w, i) => `image ${i + 1}: ${String(w).slice(0, 100)}`).join('; ')}). The student sees the whole image, so set "box" to [0, 0, 1, 1]. If the figure has letters (X, Y, P, Q…) or numbered parts, ask about those; if it labels its parts with names, ask what a part does, why, or how, never what it is called.` : '') +
    (body.kind === 'maths' || items.some((it) => DRAW[it.diagram]) ? `\n\n${DIAGRAM_RULES}` : '') +
    // 29 Dec 2026: the book's own practice questions on these parts: how this book tests them
    (!allFmt && Array.isArray(body.bookQuestions) && body.bookQuestions.length ? `\n\nTHE BOOK'S OWN PRACTICE QUESTIONS ON THIS (how this book tests it): match their style, difficulty, command words and mark scheme, but write new questions; never copy one or just change a number:\n${body.bookQuestions.slice(0, 5).map((q, i) => `${i + 1}. ${String(q).slice(0, 600)}`).join('\n')}` : '') +
    // 30 Dec 2026 (Philip: "if we're drawing pictures it needs to match the book's pictures"): redraw the book's own figures
    (Array.isArray(body.bookFigures) && body.bookFigures.length ? `\n\nTHE BOOK'S FIGURES (described from the book's pages). When a question needs a picture, redraw the matching figure from its description: the same content, layout, parts and labels (letters X, Y, Z instead of names when the student must name a part), as a clean line drawing (kind "svg", or one of the app's drawings when it fits exactly). Never invent a different picture when the book has one for it.\n${body.bookFigures.slice(0, 14).map((f, i) => `${i + 1}. ${f.number ? `${String(f.number).slice(0, 20)} ` : ''}(${String(f.kind || '').slice(0, 20)}) ${String(f.what || '').slice(0, 160)}. Redraw: ${String(f.redraw || '').slice(0, 800)}${Array.isArray(f.labels) && f.labels.length ? ` Labels: ${f.labels.slice(0, 12).map((x) => String(x).slice(0, 120)).join('; ')}` : ''}`).join('\n')}` : '') +
    (!allFmt && Array.isArray(body.bookTables) && body.bookTables.length ? `\n\nTABLES FROM THIS CHAPTER (rewritten cleanly from the book): ${body.profile && body.profile.table < 15 ? 'the book\'s own exercises rarely give tables, so use one of these only when a question needs that data; then give the student the part it needs' : 'about one question in three should give the student one of these tables, or the part of it the question needs'}, inside the stem as a Markdown table (header row, |---| row, one row per entry), and ask them to read, compare or apply it. Don't refer to it as a figure or by its book number; say "the table below".\n${body.bookTables.slice(0, 6).map((t, i) => `Table ${i + 1} (${String(t.what || '').slice(0, 80)}):\n${String(t.table || '').slice(0, 2500)}`).join('\n\n')}` : '') + (body.kind === 'science' || drawKinds.some((k) => SCI_DRAW.includes(k)) || items.some((it) => SCI_DRAW.includes(it.diagram)) ? `\n\n${SCI_DIAGRAM_RULES}` : '') +
    (body.kind !== 'maths' && !items.some((it) => DRAW[it.diagram]) && drawKinds.some((k) => MATH_DRAW.includes(k)) ? `\n\n${DIAGRAM_RULES}` : '') +
    (drawUses.length ? `\n\nTHIS CHAPTER'S DRAWINGS (seen on the textbook's own exercise pages): use the same kinds of drawing in about the same share of questions, with new content:\n- ${drawUses.map((u) => `${u.kind === 'table' ? 'a table (written as rows with | between cells)' : `"${u.kind}"`}: ${String(u.what).slice(0, 200)} (about ${Math.round(100 * (Number(u.share) || 0))}% of questions)`).join('\n- ')}` : '') + langNote(body.lang, 'write') +
    // 1 Jan 2027 (Philip): what has gone wrong before, so the writer doesn't repeat it
    '\n\nMISTAKES FOUND IN EARLIER QUESTIONS (never make these): a question that does not make sense or mixes unrelated ideas; silly or off-topic wrong choices; recall typed instead of tapped; a level 1-2 part that asks two things; the same fact asked again with a new company or story; a fact, name or credit the chapter does not state; textbook text pasted in as the question; an explanation that disagrees with the answer.' +
    (Array.isArray(body.mistakes) && body.mistakes.length ? `\nIn THIS book, questions were taken off or noted for: ${body.mistakes.slice(0, 20).map((m) => String(m).slice(0, 160)).join('; ')}.` : '') +
    (avoid.length ? `\n\nQuestions already written for this section (test different ideas):\n- ${avoid.join('\n- ')}` : '') +
    (body.ownWords ? `\n\n${require('../lib/copycheck').RULE}` : '') +
    // 18 Dec 2026 (Philip): question mechanics for every question, and the book's own style (checked by the admin)
    '\n\nWRITTEN QUESTIONS (31 Dec 2026): in a level 3-4 written question every part must USE the question\'s own information (its data, the named cell, substance, organism or situation), so the student has to apply what they know; never a plain recall (a definition or what a part does) dressed up with a context the answer ignores. Plain recall is fine as its own short level 1-2 question, asked as a choice to tap ("What is the function of ribosomes?" with four options, or a part with four options), never typed (1 Jan 2027).\n\nQUESTION MECHANICS: vary how harder questions are built (a calculation, data to read, a comparison, an unfamiliar example, an error to spot); "a student claims... which statement best evaluates the claim" at most once per set, and never with three options that start the same way. Never give the answer away in the question (an ordering question (put levels, stages or steps in order) is ALWAYS multiple choice: four orders, each wrong one swapping just one pair, never typed (1 Jan 2027); list the items JUMBLED in the stem, never already in the right order; with a drawing, never say what its labelled parts are: the student must work it out from the drawing, and a question that does not need the drawing gets none): a table, text or drawing in the question may give data to reason with, but the student must never be able to just find the answer written there (no "the table lists X and its function… which one has that function?"). The app shuffles the options, so the explanation never names an option by its letter or position (no "option B", "the first one"): quote its words (2 Jan 2027). Multiple-choice options are about the same length and style, with exactly one right answer and never "all of the above" or "none of the above". The explanation shows the working step by step, then says in a few words what each wrong option gets wrong; keep it under about 120 words. Keep any table to the rows the question needs (at most 8).' +
    // 28 Dec 2026: the checker throws away questions that are hard to answer on a phone; most of those were written with two answers in one part
    (/\b(P[1-6]|primary)\b/i.test(String(body.bookLevel || '')) || !String(body.bookLevel || '').trim()
      ? ' PHONE RULES (the student answers on a phone, and the checker rejects questions that break these): each part asks for exactly ONE thing (one name, one number, one reason, or one explanation): split "Name X and state its function" into two parts (a) and (b); no part may need the student\'s own answer to an earlier part; never write marks in the text ("(2 marks)"): use the marks field; answers are words, numbers or choices, never symbols or shapes to type or draw.'
      : ' PHONE RULES (the student answers on a phone): never write marks in the text ("(2 marks)"): use the marks field; answers are words, numbers or sentences, never symbols or shapes to type or draw.') +
    // 30 Dec 2026 (Philip: "easy, then medium, then exam"): the ladder. Only level 3-4 items take the exam's style
    // 1 Jan 2027 (Philip): each level has its own kinds of question
    '\n\nMARK SCHEMES: each point says only what the section says. Never add or change a fact, a name, who discovered or proposed what, or a number (1 Jan 2027).\n\nTHE LADDER (what each level looks like):\n- Level 1 EASY: recall of one fact, under 20 words, always answered by tapping (multiple choice, or four choices on a part), e.g. "What are enzymes made of?".\n- Level 2 MEDIUM: a step beyond recall (why or how, or one idea used in a familiar one-sentence example such as "A student boils an amylase solution. What happens to its activity?"), under 40 words; multiple choice, or a very short answer (one part, 1-2 marks, one or two sentences) that asks about ONE idea in ONE situation: never join two unrelated ideas or situations with "and". No named person, no invented data, no (1)(2)(3) statements, short options (except when the item gives THE BOOK\'S EXERCISE and its shape needs a name or a small table: then follow the exercise).\n- Level 3 EXAM: a longer application: data, a table, a graph or an experiment to use, with simple analysis or evaluation (read a trend and explain it, judge a simple conclusion); multiple choice or a short answer (1-2 parts, up to 4 marks). Never a long structured question.\n- Level 4 EXAM-HARD: an unfamiliar situation to analyse, evaluate, predict or design; long structured questions (several parts) belong here only.\nThe exam style below is for level 3-4 items only.' +
    (body.kind === 'language' ? '\nFOR THIS LANGUAGE BOOK the ladder is: level 1 tap (vocabulary or grammar choice); level 2 one grammar or vocabulary item, tapped or a typed word/short phrase (spelling counts); level 3 a short passage or dialogue (under 120 words) with 2-4 questions, or a sentence-level task (rewrite, join, complete); level 4 a longer passage with several questions including why/how and an opinion with a reason, or, ONLY if this section has its own writing task (e.g. "Writing a play", "Write a journal"), a short writing task like it (purpose, audience, word count); no writing task in the section means a longer text with 4-5 questions instead (1 Jan 2027, Philip).\nREADING SET RECIPE (levels 3-4, 2 Jan 2027): a NEW text of 60-100 words (level 4: up to 150) in the unit\'s text type (post, notice, TV guide, menu, short play, journal), then 3 parts (level 4: 4-5). Each part asks ONE thing and is answered by TYPING (a word, a phrase or one sentence): no choices to tap in a structured question (2 Jan 2027, Philip: "structured questions should not be multiple choice"); multiple choice stays for level 1-2 single questions. Ask about feelings only when the text shows them (a stage direction or a feeling word), and then only one choice may fit. An opinion part says whose opinion ("What does Ken think of game shows?") or asks for the child\'s own with one reason. Every answer must be found in or clearly follow from the text. At most ONE part may be a straight find-the-fact; the others must make the child USE the text: put two facts together, work something out (how much for two months? which day can Tom go if he is busy on Wednesdays?), infer a feeling or reason, or decide what a person should do. The mark scheme lists the answer and the accepted other wordings (2 Jan 2027, Philip: "too easy"). A typed part must have ONE clear answer: never "Which information is NOT given?" as a typed part (a child can name many things). Give a text only when the question needs it, and keep it short (level 2: under 60 words). Each numbered line or sentence to correct is its OWN part. Vary the texts: use everyday text types a child of this age reads (club poster, weekly timetable, message or email from a friend, sign-up form, leaflet, notice, post, TV guide, menu, short play, journal), pick one the chapter has few of, and do NOT copy the book\'s layout or headings (e.g. Time / Fee / Note / Remarks every time). Vary the task too: compare two options, decide what suits a person, fill in a form from the text, reply to a message. Say the instruction once (no "Write the correct word in the blank" after "Fill in the blank") (2 Jan 2027, from Philip\'s Unit 1 notes).' : '') +
    (body.profile && items.some((it) => Number(it.level) >= 3) ? require('../lib/stylefit').targets(body.profile, items.filter((it) => Number(it.level) >= 3).length) : '') +
    (!allFmt && Array.isArray(body.style) && body.style.length ? `\n\nTHIS BOOK'S STYLE (checked by its author). Follow its SHAPE: layout, order of information, kinds of scenario and working. All content (wording, names, numbers) must be new:\n- ${body.style.slice(0, 12).map((x) => String(x).slice(0, 300)).join('\n- ')}` : '') +
    (!allFmt && Array.isArray(body.layouts) && body.layouts.length ? `\n\nTHIS BOOK'S LAYOUTS. Whenever a question gives this kind of information, set it out EXACTLY like this (same columns or rows, same order), with new numbers and names. Tables are pipe rows in the stem: a header row, a |---| separator row, then the rows; never a list of "label: value" lines instead.\n${body.layouts.slice(0, 8).map((x) => `### ${String(x.name).slice(0, 60)} (${String(x.use || '').slice(0, 160)})\n${String(x.example).slice(0, 1500)}`).join('\n\n')}` : '') +
    (body.rewrite && body.rewrite.old ? `\n\nREWRITE: the book's author didn't like this question:\n<old_question>\n${String(body.rewrite.old).slice(0, 3000)}\n</old_question>\nWhat to change: ${(Array.isArray(body.rewrite.reasons) ? body.rewrite.reasons : []).map(String).join('; ') || 'improve it'}.${body.rewrite.note ? ` Their note: "${String(body.rewrite.note).slice(0, 500)}"` : ''}\nWrite ONE new question that tests the same idea, fixing exactly that. Don't keep the old wording.` : '') +
    (taken.length ? `\n\nTASKS THIS CHAPTER ALREADY HAS (with how many of each). Each new question must be a clearly DIFFERENT task: a different skill, a different kind of reasoning or a different situation. Changing the company, the names or the numbers does NOT make a new task:\n- ${taken.join('\n- ')}` : '');

  const out = await callTool({
    system: GEN_SYSTEM,
    sectionBlock: sectionBlock(body.title, body.text),
    instruction,
    toolName: 'save_questions',
    maxTokens: Math.min(30000, 5000 * items.length + 2000), // 28 Dec 2026: more room again (a 3-question piece ended at max_tokens with nothing written) // 19 Dec 2026: tables + fuller explanations need more room (replies were cut off)
    usage,
    images: items.some((it) => it.figure) ? figures : [],
  });

  // matching and ordering (2 Dec 2026) become multi-part questions whose parts are choices (marked on the device):
  // match: one part per left item, choosing from all the right items; order: one part per position.
  const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
  const asChoices = (q, type) => {
    const S = (x) => String(x ?? '').trim().slice(0, 120);
    if (type === 'select') {
      const items = [...new Set((Array.isArray(q.items) ? q.items : []).map(S).filter(Boolean))].slice(0, 12), right = new Set((Array.isArray(q.correct) ? q.correct : []).map(S));
      if (items.length < 4 || !items.some((x) => right.has(x)) || items.every((x) => right.has(x))) return null;
      return { ...q, type: 'structured', layout: 'select', items: undefined, correct: undefined, parts: items.map((x) => ({ label: '', prompt: x, marks: 1, options: ['Yes', 'No'], answer: right.has(x) ? 0 : 1, mark_scheme: [right.has(x) ? 'Yes' : 'No'] })) };
    }
    if (type === 'sort') {
      const groups = [...new Set((Array.isArray(q.groups) ? q.groups : []).map(S).filter(Boolean))].slice(0, 4);
      const its = (Array.isArray(q.sort_items) ? q.sort_items : []).map((x) => x && [S(x.text), S(x.group)]).filter((x) => x && x[0] && groups.includes(x[1])).slice(0, 10);
      if (groups.length < 2 || its.length < 4) return null;
      return { ...q, type: 'structured', layout: 'sort', groups: undefined, sort_items: undefined, parts: its.map(([t, g]) => ({ label: '', prompt: t, marks: 1, options: groups, answer: groups.indexOf(g), mark_scheme: [g] })) };
    }
    if (type === 'match') {
      const pairs = (Array.isArray(q.pairs) ? q.pairs : []).map((p) => p && [S(p.left), S(p.right)]).filter((p) => p && p[0] && p[1]).slice(0, 6);
      const rights = pairs.map((p) => p[1]);
      if (pairs.length < 3 || new Set(rights).size !== rights.length) return null;
      const opts = shuffle(rights);
      return { ...q, type: 'structured', layout: 'match', pairs: undefined, parts: pairs.map(([l, r]) => ({ label: '', prompt: l, marks: 1, options: opts, answer: opts.indexOf(r), mark_scheme: [r] })) };
    }
    const seq = (Array.isArray(q.sequence) ? q.sequence : []).map(S).filter(Boolean).slice(0, 6);
    if (seq.length < 3 || new Set(seq).size !== seq.length) return null;
    let opts = shuffle(seq); if (opts.every((x, k) => x === seq[k])) opts = [...opts.slice(1), opts[0]]; // never already in order
    return { ...q, type: 'structured', layout: 'order', sequence: undefined, parts: seq.map((x, k) => ({ label: '', prompt: ORD[k], marks: 1, options: opts, answer: opts.indexOf(x), mark_scheme: [x] })) };
  };
  const noNew = [];
  const questions = (out.questions || []).slice(0, items.length).map((q, i) => {
    if (q && q.no_new_task === true) { noNew.push(items[i] && items[i].skill ? String(items[i].skill.id) : '*'); return null; }
    if (items[i].type === 'griddraw' || items[i].type === 'sketch' || (Array.isArray(q.parts) && q.parts.some((p) => p && (p.grid || p.sketch)))) {
      const G = require('../lib/gridcheck'), diagram = cleanDiagram(q.diagram) || undefined;
      const parts = (Array.isArray(q.parts) ? q.parts : []).map((p) => {
        if (!p) return null;
        if (p.grid) { const g = G.cleanGrid(p.grid, diagram); return g ? { ...p, grid: g, sketch: undefined, mark_scheme: (p.mark_scheme && p.mark_scheme.length ? p.mark_scheme : ['Correct drawing']).slice(0, Math.max(1, p.marks || 1)) } : null; }
        if (p.sketch) { const g = G.cleanSketch(p.sketch); return g ? { ...p, sketch: g, grid: undefined } : null; }
        return p;
      });
      if (!parts.length || parts.some((p) => !p) || !parts.some((p) => p.grid || p.sketch)) return null;
      return { ...q, type: 'structured', level: items[i].level, parts, diagram, options: undefined, correct_option: undefined, graphs: undefined, rubric: undefined, figure: undefined,
        format: items[i].format ? String(items[i].format).slice(0, 160) : undefined };
    }
    if (items[i].type === 'drawchoice') {
      const ds = (Array.isArray(q.option_diagrams) ? q.option_diagrams : []).map(cleanDiagram);
      if (ds.length !== 4 || ds.some((x) => !x) || !Array.isArray(q.options) || q.options.length !== 4 || !'ABCD'.includes(q.correct_option || '?')) return null;
      return { ...q, type: 'mcq', level: items[i].level, option_diagrams: ds, parts: [], graphs: undefined, rubric: undefined, figure: undefined, items: undefined, correct: undefined,
        format: items[i].format ? String(items[i].format).slice(0, 160) : undefined, diagram: cleanDiagram(q.diagram) || undefined };
    }
    if (['match', 'order', 'select', 'sort'].includes(items[i].type)) {
      const c = asChoices(q, items[i].type);
      return c && { ...c, level: items[i].level, options: undefined, correct_option: undefined, graphs: undefined, rubric: undefined, figure: undefined,
        format: items[i].format ? String(items[i].format).slice(0, 160) : undefined, diagram: cleanDiagram(q.diagram) || undefined };
    }
    let type = items[i].type;
    // A graph request the section couldn't support comes back as an ordinary MCQ.
    if (type === 'graph' && !(Array.isArray(q.graphs) && q.graphs.length === 4)) type = 'mcq';
    // An essay the section can't support (not a language book) comes back as a structured question.
    if (type === 'essay' && !(Array.isArray(q.rubric) && q.rubric.length >= 2)) type = 'structured';
    const choice = type === 'mcq' || type === 'graph';
    return {
      ...q,
      level: items[i].level,
      type,
      format: items[i].format ? String(items[i].format).slice(0, 160) : undefined, // the textbook format it was written to
      fmt: items[i].fmt || undefined, fmtKind: items[i].fmt ? items[i].kind : undefined, fmtPic: Array.isArray(items[i].pics) && items[i].pics.length ? true : undefined, fmtModel: items[i].fmt && items[i].model ? String(items[i].model).slice(0, 3000) : undefined, fmtHow: items[i].fmt && items[i].how ? String(items[i].how).slice(0, 700) : undefined, // for the checker only (removed before saving) // 2 Jan 2027: the book exercise format id (library/<book>/formats.json)
      build: items[i].kind === 'build' && Array.isArray(q.build_rows) && q.build_rows.length >= 2 && q.build_rows.length <= 10 && q.build_rows.every((r) => Array.isArray(r) && r.length >= 1 && r.length <= 3 && r.every((w) => typeof w === 'string' && w.trim()))
        ? { cols: q.build_rows.map((r) => r.map((w) => String(w).trim().slice(0, 40))) } : undefined,
      build_rows: undefined,
      say: items[i].kind === 'listen' && q.say ? String(q.say).slice(0, 700) : undefined, // 2 Jan 2027: an interview to listen to is longer than one sentence
      speak: items[i].kind === 'speak' ? true : undefined,
      draw: Array.isArray(items[i].pics) && items[i].pics.includes(q.draw) ? q.draw : undefined, // 2 Jan 2027: one of the book's app drawings (library/<book>/draw.json); admin swaps it for the drawing
      diagram: type !== 'graph' ? cleanDiagram(q.diagram) || undefined : undefined, // drawn by the app (js/diagram.js)
      // 28 Dec 2026: four drawings as the answers (e.g. "Which diagram shows…"), kept only when all four can be drawn
      option_diagrams: type === 'mcq' && Array.isArray(q.option_diagrams) && q.option_diagrams.length === 4 && q.option_diagrams.map(cleanDiagram).every(Boolean) ? q.option_diagrams.map(cleanDiagram) : undefined,
      options: choice ? q.options : undefined,
      correct_option: choice ? q.correct_option : undefined,
      graphs: type === 'graph' ? q.graphs : undefined,
      parts: choice ? [] : type === 'essay' ? [{ ...((q.parts || [])[0] || { label: '', prompt: q.stem || '' }), label: '', marks: q.rubric.reduce((t, r) => t + (Number(r.marks) || 0), 0), mark_scheme: ((q.parts || [])[0] || {}).mark_scheme || [] }] : (q.parts || []),
      rubric: type === 'essay' ? q.rubric : undefined,
      figure: items[i].figure && type !== 'graph' && q.figure && Number(q.figure.image) >= 1 && Number(q.figure.image) <= figures.length ? q.figure : undefined,
    };
  });
  const kept = questions.map((q, i) => (q && items[i] && items[i].adopt ? { ...q, src: 'book' } : q)).map((q, i) => (q && items[i] && items[i].skill && items[i].skill.id ? { ...q, skill: String(items[i].skill.id) } : q)).filter(Boolean); // 18 Dec 2026: the skill it was written for
  // 18 Dec 2026: say why when fewer came back than asked for (the admin's job report shows it)
  return { questions: kept, ...(noNew.length ? { noNew } : {}), ...(kept.length + noNew.length < items.length ? { short: { asked: items.length, wrote: (out.questions || []).length, usable: kept.length, stop: usage && usage.stop } } : {}) };
};
module.exports = handler(run);
module.exports.run = run; // used by the server's own question-writing jobs (api/admin.js, 18 Dec 2026)
