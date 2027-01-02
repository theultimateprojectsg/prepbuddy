// Shared helpers for the server functions: Claude API calls, prompts and checks.
// The API key lives only in Vercel's environment variables (ANTHROPIC_API_KEY).

const { withLearner, attachLearner, levelText } = require('./learner');

// Model per step. Change in Vercel → Settings → Environment Variables, then redeploy.
const MODELS = {
  write: process.env.PREPBUDDY_MODEL_WRITE || process.env.PREPBUDDY_MODEL || 'claude-sonnet-5-5',
  check: process.env.PREPBUDDY_MODEL_CHECK || 'claude-haiku-5-5',
  mark: process.env.PREPBUDDY_MODEL_MARK || process.env.PREPBUDDY_MODEL || 'claude-sonnet-5-5',
};
// The tutor and revision notes use the writing model by default: its copy of the chapter is usually already cached.
MODELS.tutor = process.env.PREPBUDDY_MODEL_TUTOR || MODELS.write;
MODELS.notes = process.env.PREPBUDDY_MODEL_NOTES || MODELS.write;
// Spoken chats with the study coach use the fast model, so replies start quickly.
MODELS.voice = process.env.PREPBUDDY_MODEL_VOICE || MODELS.check;
// Tap-a-word meanings in lessons: short, quick, and saved on the device, so the fast model.
MODELS.define = process.env.PREPBUDDY_MODEL_DEFINE || MODELS.check;
// USD per million tokens (platform.claude.com/docs/en/about-claude/pricing, Nov 2026).
const PRICES = {
  'claude-sonnet-5-5': { input: 2, cache_write: 2.5, cache_read: 0.10, output: 10 },
  'claude-haiku-5-5': { input: 0.10, cache_write: 0.125, cache_read: 0.01, output: 0.50 },
  'claude-opus-5-5': { input: 4, cache_write: 5, cache_read: 0.20, output: 20 },
};
const MAX_TEXT = 160000; // characters of textbook text accepted per request

const LEVELS = {
  1: 'Recall: state facts, name structures or terms.',
  2: "Understand: a step beyond recall: why or how something happens, or one idea used in a familiar one-line example (multiple choice or a very short answer).",
  3: 'Apply: use the knowledge on data, a table, a familiar experiment or a new example, including simple analysis or evaluation (read a trend and explain it, judge a simple conclusion).',
  4: 'Analyse/evaluate: give an UNFAMILIAR scenario, experiment or data set and ask the student to evaluate a ' +
     'conclusion, spot flaws, design or improve an investigation, or predict and justify. A recall question or a ' +
     'routine calculation is NOT level 4, even if it is long.',
};

// One system prompt for every call, so the chapter text (also in the system prompt) is cached once
// and re-read cheaply by the writing, answering and judging calls alike.
const SYSTEM = `You help students prepare for exams (default style: Hong Kong HKDSE, for secondary school). When ABOUT THIS STUDENT gives a primary grade, everything you write follows that grade instead.
Write in the language each request asks for (English unless told otherwise).
Each request says your job: write practice questions, check or mark one as a strict examiner, tutor a student, or write revision notes.
Use ONLY the textbook section below as the source of truth.
FORMULAS: write every formula, equation, number with a power, unit with a power and chemical formula in LaTeX between single
dollar signs, e.g. $v = u + at$, $E_k = \\frac{1}{2}mv^2$, $3.0 \\times 10^{8}\\ \\text{m s}^{-1}$, $\\ce{H2SO4}$, $\\ce{CH4 + 2O2 -> CO2 + 2H2O}$, an atomic symbol $\\ce{^{23}_{11}Na}$.
Ordinary words never go inside dollar signs, and a dollar sign is never used for anything else (write money as "HKD 50").
Plain arithmetic with ordinary numbers (money, counts, percentages, e.g. 100,000 − 97,799 = 2,201 or 40% × 30,000) is ordinary text:
write it WITHOUT dollar signs, using the symbols − × ÷ =. Never write {,} in a number. Use LaTeX only where it is needed
(powers, fractions, roots, subscripts, Greek letters, algebra with letters, chemical formulas).`;

const GEN_SYSTEM = `Rules for writing questions:
- Base every question ONLY on the textbook section provided. Do not test facts that are not in it.
- The section may come from a scanned copy that a previous student wrote in: handwritten answers, circled or crossed-out words and misspellings (e.g. "card gams") are NOT the book. Never use them as content or answers, and spell every word correctly (1 Jan 2027).
- Write plain stems: one idea per sentence, about as long as the book's own questions (see STYLE TARGETS when given). Use the book's own words for terms.
- Ask directly, the way the book's own questions do ("Which of the following…?", "Explain why…"). A part that only asks to state, name, identify or give a fact is a tap choice with four options, not typed. Add a named person or a little story only when the task needs it (an experiment, some data, a mistake to spot); never a name or story just to lead into a recall question.
- Every wrong MCQ option must be a mistake students really make (a common misconception or a near-miss from the section), the same length and style as the right one; never an obviously wrong or silly option.
- Every fact, name, date and number in a question and its answer must be stated in the section; a table you write must use the section's own numbers. Never write a question whose only task is arithmetic on years or dates, or trivia the section mentions only in passing.
- Use exam style: clear command words (state, name, explain, describe, suggest, compare, evaluate),
  marks shown per part, MCQs with exactly 4 options and one unambiguously correct answer.
- MCQ distractors must be plausible misconceptions, not obviously wrong. Vary which letter is correct.
- Mark schemes list separate creditable points, one mark each; the number of points must be at least the marks for that part.
- Write questions in your own words. Never copy or lightly reword the textbook's own exercises or end-of-chapter questions (e.g. its "Read X's writing again. Which of these dictionary definitions…"): write a NEW question on the same concept that makes sense to a child who has never seen the book. An extract from the book must make sense on its own, without the rest of its story (1 Jan 2027, Philip).
- source_quote must be copied exactly from the section (plain text as printed, no LaTeX) and be at most 25 words.
- source_passage shows the student the whole passage behind the answer (up to 80 words): every fact the answer or the right option uses must be in it.
- Keep it at secondary-school depth even if the textbook goes deeper.
- A structured question's stem is ONE coherent scenario, and every part relates to it.
- Name companies, shares, banks, funds and products with short made-up names that sound real for the region
  (e.g. "Harbourview Holdings", "Lion Rock Bank", "the Topaz ELI", "Golden Lotus Foods"), never a single letter
  ("Stock R", "Company T", "Product P", "Bank Q") and never a real listed company or bank. Use each name the same way in the
  stem, options and answer. Plain letters are fine only for things that are naturally letters (points A and B, options).
- Each question must test a different idea from the questions already written (listed if any).
- Every question must be SELF-CONTAINED. Never refer to a numbered figure, table, page, example, activity or exercise of the textbook
  ("Figure 7.2", "Table 3", "p. 45", "圖 7.2", "表 3"), or to "the passage/table/graph above" unless it is given in this question.
  If the student needs data, a table or an extract, put it in the stem (tables as pipe rows).
- The "|" character is kept for table rows (with a |---| line under the header). Never use it as a tally mark, a symbol or a
  separator in question text, options or answers. Write tally marks as "IIII".
- Made-up symbols (a pretend number system, a code, a key) must be easy to tell apart: use clear shapes like ●, ▲, ■, ★, ◆,
  one per value, and say what each stands for in a short list. Never letters, thin lines or look-alikes (|, I, l, ∩, ∪, n, u).
  If the textbook uses ancient symbols, use these shapes instead. The child must NEVER have to type symbols: ask for numbers
  ("How many ◆ are there?", "What number is ◆◆★★★?") or make it multiple choice with the symbol strings as options.
- Never write the marks in the question text ("(2 marks)"): the marks field shows them.
- If the section has no teachable content (e.g. a contents page, index or acknowledgements), return an empty list.
- Calculation questions: give the data needed with units; the mark scheme credits the method, the working and the answer with unit.
- FULLY SPECIFIED: state every condition the answer depends on. Never rely on a "usual" or default case the student has to guess.
  If the topic has variants, name the one that applies. For example: a product on a single stock or a basket, and for a basket
  whether it is worst-of, best-of or average; physical or cash settlement; with or without daily accrual, knock-out or knock-in;
  which price or date is used; simple or compound interest; which unit or convention. If the section uses a term in more than
  one way, say which meaning you mean. A student who knows the topic well must not be able to read it another way and get a
  different answer.
- LAYOUT of a long stem (more than about two sentences): make it easy to read. Use blank lines (\n\n) between parts:
  the situation in one or two short sentences; then the given facts and figures as a list, one per line starting with "- ";
  then the actual question alone in the last paragraph. Keep short stems as one sentence. Never put the question in the middle.
- Questions with parts (short answer, structured, essay): the stem gives ONLY the situation and the facts. Each thing the
  student must do goes in a part's prompt, and is never also written in the stem.`;

const FIGURE_RULES = `FIGURE QUESTIONS: textbook pages are attached as images, numbered in order (image 1, image 2).
For each question marked FIGURE, pick one diagram, graph, photo or table from these pages and write a question the student
can only answer by looking at it (interpret it, explain what it shows, apply it, read a value, compare parts, predict).
- Set "figure": {"image": the image number, "box": [left, top, right, bottom]} as fractions 0-1 of that page image's width and height.
  The box must contain the WHOLE figure with all its labels, axes, keys and parts (a), (b)…, with a generous margin, but not the caption text below it.
  If the request lists detected picture regions for that image and the figure is one of them, also set "region" to its number.
- Choose a figure that makes sense on its own. Do not use a figure that only makes sense with another figure, or a figure whose labels are too small to read.
- Never ask something whose answer is printed as a label in the figure (e.g. "name part X" when the figure labels it).
- Refer to the figure as "the figure" / "the diagram" (or 「圖中」 in Chinese), never by its textbook figure number or page.
- Base the answer on the figure and the section text together. If no figure on the pages is suitable, write an ordinary question without "figure".`;

const VERIFY_SYSTEM = `You are now a strict exam examiner checking a practice question before students see it.
When you judge an answer key: key_correct is false if the question or its key relies on a subject FACT, name or definition the section does not state, or if its only task is arithmetic on years or dates, or if the answer can simply be read off the question itself (a table or text in the question already states it), EXCEPT in a reading question of a language book (a post, play, notice, TV guide, webpage or dialogue to read), where finding a detail in the given text IS the skill being tested: there the key is right when it matches the text (2 Jan 2027). A stage direction that already names the feeling asked about still gives the answer away. New experiments, data, tables, graphs and situations GIVEN IN THE QUESTION are allowed (exams test applying the section's ideas to unfamiliar data): judge whether the key follows from the section's ideas applied to the data the question gives. A drawing's content is given to you in square brackets; trust it. For a grammar or vocabulary choice, read every option in the sentence: if a wrong option is also acceptable English, or the right option repeats words already in the sentence, the question is ambiguous or wrong. The section may come from a scanned copy with a previous student's handwriting (answers, misspellings): that is not the book; a question or key that follows it is wrong.`;

// Extra rules by subject type (the student's book is set to one of these).
// 17 Dec 2026 (Alicia: "a general rule for maths, everywhere"): every piece of maths working the AI writes
// (explanations, lessons, Explain-it-to-me, homework help, notes, Last look) says what each step is doing.
const MATH_STEPS = `MATHS WORKING (every worked example, explanation, model answer or set of steps): one step per line, one calculation per line, never two steps on one line. After each step's calculation, add in round brackets what that step is doing, in 2-6 simple words a 9-year-old understands, e.g.
24 × 18
24 × 8 = 192 (multiply by the ones digit)
24 × 10 = 240 (tens digit, so add a 0)
192 + 240 = 432 (add the two rows)
The first line may be the sum being worked out, with no bracket. Keep the bracket short: it says WHY this step, not the numbers again.`;
const KIND_RULES = {
  science: '',
  maths: `SUBJECT: MATHEMATICS.
- Most questions are calculations or "show that"/prove questions using the methods the section teaches. Choose numbers so answers are clean.
- MCQ distractors are the answers produced by common mistakes (sign errors, wrong formula, forgetting a step).
- ONE-STEP items (a unit conversion, a single calculation, reading a scale, a fact) are quick: an MCQ, or a 1-mark fill-in with the answer only. Never "Show your working" and never 2 marks for one step. A structured question's parts can be such 1-mark fill-ins.
- BLANKS: when several parts fill blanks in one expression, write the expression ONCE in the stem with lettered boxes, e.g. "52.6 = [A] × 10 + [B] × 1 + [C] × 0.1", and make each part just "What number goes in [A]?". A single blank is written □. Never repeat the same expression in every part.
- A WORKING CHAIN with blanks goes one step per line, each line with one "=": "2.4 × 15 = (24 × 15) ÷ 10" then
  "24 × 15 = [B]" then "[B] ÷ 10 = [C]". Never chain several "=" with blanks on one line ("(A × 15) ÷ 10 = B ÷ 10 = C"):
  children read it left to right and put the wrong value in the box.
- NO KNOCK-ON PARTS: a part must never need the child's own answer to an earlier part. If a later part builds on
  an earlier value, state that value in the later part ("24 × 15 = 360. Now find [C]."). Each part is marked alone,
  so one slip costs one mark, not three.
- A picture must not give away what the parts ask for: it shows only the given facts (e.g. a double number line with 1 kg → HKD 28 and 3.5 kg → ?, not every block already priced).
- EASY TO ANSWER ON A PHONE (children type or handwrite): one answer per part. A table to complete, or a sentence with several blanks, becomes one part per missing value (1 mark each), never "fill in the five blanks" or "complete the table" in a single part. Never ask to copy a table, draw, or set out working "in vertical form". At most one "explain" part per question, answerable in one short sentence. Fraction answers are written plainly in the mark scheme, e.g. "7 5/12 m" or "3/4".
- Only questions with two or more steps say "Show your working." Mark-scheme points are labelled like HKDSE: "M1: <method step>", "A1: <correct value, dependent on the method>", "B1: <independent fact>". Give the final answer with units where relevant.
- Explanations show the full working step by step, one step per line.
${MATH_STEPS}`,
  language: `SUBJECT: LANGUAGE (the book teaches a language, e.g. English or Chinese).
- Test language skills, not world facts: reading comprehension of passages in the section (quote the extract you ask about in the stem, at most 150 words), vocabulary in context, grammar and usage taught in the section, and the text types/writing skills it teaches.
- For comprehension, the answer must be found in or inferred from the quoted extract.
- Listening and speaking: write one ONLY when the item says LISTENING (give "say", the words the app reads aloud) or SPEAKING (set "speak": true); otherwise never write a question that needs the student to listen or speak (2 Jan 2027: the book's own listening and speaking exercises are now built into the app).
- Test the CONCEPT the section teaches (the grammar point, the vocabulary set, the reading skill, the text type). Sentences, names and situations do NOT have to come from the section: use the book's words and themes as a guide, and write new ones that suit a child of this level (1 Jan 2027, Philip: "be more relaxed").
- Grammar and usage choices ("Which sentence is correct?", "Choose the best answer"): every wrong option must be clearly wrong English. Never offer another form that is also acceptable (e.g. "is always playing" beside "always plays" for a habit). Put each option into the sentence and read it: the stem must not already contain part of the answer (e.g. "Mei ____ goes" with the answer "always goes") (1 Jan 2027).
- A structured question (a text with several parts) has NO choices to tap: each part is answered by typing a word, a phrase or one sentence (2 Jan 2027) — except a TRUE/FALSE-THEN-CORRECT item, whose statement parts are tapped True or False.
- The asking line must fit the options: "Which statement / sentence is correct?" only when the options are whole sentences; for single words use e.g. "Which word fits the blank?" (2 Jan 2027).
- A diary, journal, post, message, email or letter is written by its writer in the first person ("I", "my"), never about the writer by name ("Ken needs to…" in Ken's own diary is wrong) (2 Jan 2027, Philip).
- Spelling counts: from level 2, a grammar or vocabulary answer may be a typed word or short phrase (e.g. the right verb form); level 1 is always tapped.
- An ESSAY question is a writing task in a genre the section teaches (with purpose, audience and word count). Leave "parts" with one part holding the task, and give "rubric": HKDSE-style criteria — Content, Language, Organisation, each 7 marks — each with a short descriptor of what a top answer does for THIS task. Its mark_scheme lists 3-6 ideas a good answer might include.
${require('./langlessons').LANG_LESSONS}`,
  // 18 Dec 2026: finance and business books (e.g. investment products, banking, accounting basics)
  finance: `SUBJECT: FINANCE / BUSINESS (e.g. investment products, banking, insurance, accounting).
- Test how things work and what they mean for the holder: definitions in context, features, payoffs, risks, costs, who a product suits, and what happens in a given market scenario.
- Calculation questions use the product's own terms and give EVERY figure and condition the answer depends on (principal, tenor, strike/knock-in/knock-out levels, coupon, observation dates, which underlying, settlement in cash or shares, worst-of vs single stock, fees). Never leave a convention to be assumed.
- Scenario questions describe a realistic case (an investor, a price path, a term sheet extract) in the stem and ask what happens, what the investor receives, or which risk applies.
- MCQ distractors are real misconceptions (confusing capital protection with guaranteed return, mixing up knock-in and knock-out, ignoring issuer credit risk, forgetting the coupon is paid only if...).
- Use the section's terminology exactly. Amounts carry their currency; percentages say "of what".`,
  humanities: `SUBJECT: HUMANITIES (e.g. history, geography, economics, citizenship).
- Where the section gives data, maps, sources or case studies, write data-/source-based questions that quote or describe them in the stem.
- Include "explain", "compare" and "to what extent / evaluate" questions. For evaluation parts, mark-scheme points credit arguments on both sides and a justified conclusion.`,
};
// Hong Kong primary English: the exercise formats and instruction wording used in HK P1-P6 textbooks, school tests and exams.
// Used for language books when the student (or the book) is primary level, in place of the secondary/HKDSE habits above.
const PRIMARY_EN = {
  p12: { words: '20-40', sent: 'very short sentences (5-8 words)', marks: 'Content 4, Language 4' },
  p34: { words: '60-80', sent: 'short sentences (usually under 12 words)', marks: 'Content 4, Language 4, Organisation 2' },
  p56: { words: '100-150', sent: 'clear sentences (usually under 18 words)', marks: 'Content 6, Language 6, Organisation 3' },
};
const primaryEnRules = (bd) => {
  const b = PRIMARY_EN[bd];
  if (!b) return '';
  return `HONG KONG PRIMARY ENGLISH STYLE (these rules replace the secondary-school depth, HKDSE command words and HKDSE essay rubric above).
Write questions the way HK primary English textbooks, school tests and exams do, so the student sees familiar formats:
- When an item gives THE BOOK'S EXERCISE, follow that exercise's shape; the formats below are only for items without one (2 Jan 2027).
- Start each stem with the standard HK instruction line, then the item. Use these formats and wordings:
  • Grammar MCQ: "Choose the best answer." A sentence or short dialogue with a blank (________); 4 options are forms of the same word or close alternatives (e.g. go / goes / went / going).
  • Verb forms (written): "Fill in the blanks with the correct form of the given verbs." e.g. "Yesterday Ken ________ (play) football with his cousins."
  • Word box (written): "Fill in the blanks with the given words." List the words in the stem first, e.g. "Words: much, many, a few, a little".
  • Rewriting (written): "Rewrite the sentence using the word(s) in brackets." or "Join the sentences with 'and', 'but', 'or', 'because' or 'so'."
  • Question making (written): "Make a question for the word(s) in [square brackets]." e.g. "Mary goes to school [by bus]." → How does Mary go to school?
  • Proofreading (written): "There is one mistake in each line. Find the mistake and write the correct word." Give 2-4 numbered lines of a short text; for a structured question each part is one line (1 mark).
  • Cloze (structured): "Read the passage and fill in the blanks." A short passage (50-120 words) with numbered blanks (1) ________, (2) ________, given verbs in brackets or a word box; each part is one blank, 1 mark.
  • Reading: set the scene the HK way, e.g. "Amy is reading a notice about the school book fair. Read the notice." then the text (notice, poster, email, diary, timetable, conversation, story or short article, at most 150 words). Ask "Choose the best answer." MCQs or short answers: find a detail, pronoun reference ("What does 'it' in line 3 refer to?"), word meaning in context, and simple inference ("Why did Tom feel sad?").
  • Writing (essay): a guided task like a picture composition without the pictures: say who you are writing to and why, give 3-4 prompts or key words to cover, and the length (write about ${b.words} words). Text types: diary, email, letter, story, notice, description. Rubric: ${b.marks} marks, with descriptors for a primary pupil.
- 1 mark per blank, line or short answer. MCQ answers must be unambiguous: only one option is grammatical and fits the context.
- Mark schemes for one-word answers give the exact accepted word(s), with contractions if acceptable (e.g. "didn't / did not"). Spelling must be correct.
- When more than one answer is correct English, the mark scheme accepts all of them. Watch collective nouns (family, team, class, group): British English allows both "is" and "are", so write e.g. "is going to visit (accept 'are going to visit')", or avoid them as the subject of a verb blank.
- Language: British spelling; ${b.sent}; everyday vocabulary at the pupil's grade; Hong Kong names (Ken, Mei, Mr Chan, Miss Wong) and settings (school, MTR, park, wet market, home, festivals).
- Use the grammar names HK primary books use (simple past tense, present continuous tense, comparatives, connectives, question words, countable and uncountable nouns) and nothing more technical.
- Test only the grammar, vocabulary, text types and skills taught in this section, in the context of short meaningful sentences, never isolated rule recall ("What is the past tense rule?").
- Explanations are short and kind: give the rule in simple words with one example, e.g. "We use 'went' because 'yesterday' tells us it happened in the past."`;
};
// 18 Dec 2026: books for grown-up learners (book level "Adult / professional"): replaces the school-student defaults.
const ADULT_RULES = `READER: an ADULT learner studying this for work or their own understanding (like a professional product-knowledge or licensing exam), NOT a school student.
These rules replace any rule above aimed at school students (HKDSE style, primary wording, a child on a phone, school grades):
- Precise, professional wording; full sentences; real-world cases. No childish contexts.
- Written answers may ask for an explanation or a short calculation with working; mark schemes list the points an examiner would credit.
- Keep each question self-contained and fully specified, with exactly one defensible answer.`;
const isAdult = (lvl) => /adult|professional|成人|專業/i.test(String(lvl || ''));
const kindNote = (kind) => (KIND_RULES[kind] ? `\n\n${KIND_RULES[kind]}` : '');
const MARK_KIND = {
  maths: `- MATHS MARKING: "M" points are method marks — award them for a correct method even if there is an arithmetic slip. "A" points are accuracy marks — award them only if the related method mark is earned. "B" points are independent. Use follow-through: if the student uses their own wrong earlier value correctly, award the later method marks (not the accuracy mark for the wrong value). Accept equivalent forms and sensible rounding.`,
  language: `- LANGUAGE MARKING: judge the meaning against the extract; quoting the right part of the text earns the point unless the question says "in your own words". For vocabulary or grammar, the form must be correct.`,
};
const ESSAY_RULES = `You are now marking a student's piece of writing like a fair, experienced HKDSE examiner, using the rubric given.
- Score each criterion from 0 to its maximum, judging against the descriptor and the task (purpose, audience, length).
- Feedback per criterion: 1-2 sentences, specific to this text, naming one thing done well and the most important thing to improve.
- "improvements": 2-4 concrete rewrites or additions, each quoting a short phrase from the student's text and showing a better version.
- Short or off-task answers score low on all criteria.`;

const QUESTION_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['mcq', 'graph', 'short', 'structured', 'essay', 'match', 'order', 'select', 'sort', 'drawchoice', 'griddraw', 'sketch'] },
          no_new_task: { type: 'boolean', description: 'Set true ONLY when this item\'s skill has no genuinely new task left (every way to test it is already in the list). Then give just type, level and stem "none", explanation "none", source_quote "none".' },
          items: { type: 'array', items: { type: 'string' }, description: 'SELECT-ALL only: 4-12 items shown to the student.' },
          correct: { type: 'array', items: { type: 'string' }, description: 'SELECT-ALL only: the items the student should pick (copied exactly from items).' },
          groups: { type: 'array', items: { type: 'string' }, description: 'SORT only: 2-4 group names.' },
          sort_items: { type: 'array', description: 'SORT only: 4-10 items, each with its group (copied exactly from groups).', items: { type: 'object', properties: { text: { type: 'string' }, group: { type: 'string' } }, required: ['text', 'group'] } },
          option_diagrams: { type: 'array', description: 'PICK-THE-DRAWING only: exactly 4 diagrams (options A-D), same format as "diagram"; one is correct.', items: { type: 'object' } },
          pairs: { type: 'array', description: 'MATCHING only: 3-6 pairs, each a left item and its one correct right item.', items: { type: 'object', properties: { left: { type: 'string' }, right: { type: 'string' } }, required: ['left', 'right'] } },
          sequence: { type: 'array', items: { type: 'string' }, description: 'PUT-IN-ORDER only: 3-6 items in the correct order.' },
          build_rows: { type: 'array', description: 'BUILD-A-SENTENCE only (MCQ): the sentence split into rows of word chunks, in order. A row that tests the point has 2-3 chunks to choose from; any other row has exactly 1 chunk. The 4 options are full sentences made from the rows, and only correct_option is right.', items: { type: 'array', items: { type: 'string' } } },
          say: { type: 'string', description: 'LISTENING only: the word or short sentence the app reads aloud to the child. Never print it in the stem or options.' },
          speak: { type: 'boolean', description: 'SPEAKING only: true when the child answers by speaking (the app turns speech into text).' },
          draw: { type: 'string', description: 'PICTURE only: the name of the app drawing shown with this question (one of the names the item lists).' },
          level: { type: 'integer', minimum: 1, maximum: 4 },
          stem: { type: 'string', description: 'The question (MCQ) or the context/data given before the parts. Tables as pipe rows.' },
          options: { type: 'array', items: { type: 'string' }, description: 'MCQ only: exactly 4 options, without A-D labels. For a graph question: 4 short captions describing each graph\'s shape.' },
          graphs: {
            type: 'array',
            description: 'Graph questions only: exactly 4 sketch graphs (options A-D), all with the same axes.',
            items: {
              type: 'object',
              properties: {
                x_label: { type: 'string', description: 'x-axis label with unit, e.g. "Temperature (°C)"' },
                y_label: { type: 'string', description: 'y-axis label with unit, e.g. "Rate of reaction"' },
                points: { type: 'array', description: '5-12 [x, y] points in increasing x, sketch values that show the shape', items: { type: 'array', items: { type: 'number' } } },
              },
              required: ['x_label', 'y_label', 'points'],
            },
          },
          correct_option: { type: 'string', enum: ['A', 'B', 'C', 'D'], description: 'MCQ only.' },
          parts: {
            type: 'array',
            description: 'Non-MCQ: one or more parts. A short question has one part with an empty label.',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: "e.g. '(a)', '(b)', or ''" },
                prompt: { type: 'string' },
                marks: { type: 'integer', minimum: 1 },
                mark_scheme: { type: 'array', items: { type: 'string' }, description: 'One creditable point per entry, each worth 1 mark.' },
                options: { type: 'array', items: { type: 'string' }, description: 'TAP parts only (1 Jan 2027): a part that only asks the student to state, name, identify or give a fact is answered by tapping, not typing: exactly four choices, the right one plus three believable mistakes a student of this level makes about this topic (never silly or off-topic), same style and length; marks 1; mark_scheme = the right choice. Explain, describe, suggest, compare, evaluate and calculate parts are typed: no options.' },
                answer: { type: 'integer', description: 'TAP parts only: the index (0-3) of the right choice in options.' },
                grid: { type: 'object', description: 'DRAW-ON-THE-GRID parts only: the child draws on a dot grid by tapping, and the app marks it exactly. Dots at whole numbers x 0..cols, y 0..rows, y counting DOWN from the top.',
                  properties: { cols: { type: 'integer' }, rows: { type: 'integer' }, mode: { type: 'string', enum: ['cells', 'lines'], description: 'cells: shade unit squares (3D views); lines: join dots with straight lines (draw a shape)' },
                    given: { type: 'object', description: 'what is already on the grid', properties: { segments: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, dashed: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, shaded: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, labels: { type: 'array', items: { type: 'object', properties: { at: { type: 'array', items: { type: 'integer' } }, text: { type: 'string' } } } } } },
                    check: { type: 'object', description: 'how the drawing is marked. 3D views of the question\'s "blocks" solid: { kind: "cells", view: "front" | "top" | "side" } (the app works out the squares). A shape: { kind: "polygon", area, sides (3 for a triangle), square (true for a square), avoid: corners of a given shape it must not overlap, example: the corners of ONE correct shape in order }.',
                      properties: { kind: { type: 'string', enum: ['cells', 'polygon'] }, view: { type: 'string', enum: ['front', 'top', 'side'] }, cells: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, area: { type: 'number' }, sides: { type: 'integer' }, square: { type: 'boolean' }, avoid: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, example: { type: 'array', items: { type: 'array', items: { type: 'integer' } } } }, required: ['kind'] } },
                  required: ['cols', 'rows', 'mode', 'check'] },
                sketch: { type: 'object', description: 'FREEHAND drawing parts only (marked by a teacher-like AI from the picture): a dot grid the child draws on with a finger, e.g. complete a symmetric figure, draw the line of symmetry, sketch a net.',
                  properties: { cols: { type: 'integer' }, rows: { type: 'integer' }, given: { type: 'object', properties: { segments: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, dashed: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, shaded: { type: 'array', items: { type: 'array', items: { type: 'integer' } } } } } }, required: ['cols', 'rows'] },
              },
              required: ['label', 'prompt', 'marks', 'mark_scheme'],
            },
          },
          diagram: {
            type: 'object',
            description: 'Only for a question that needs a picture the app draws (see DIAGRAMS): a labelled shape, a bar graph or a line graph.',
            properties: {
              kind: { type: 'string', enum: ['shape', 'bar', 'line', 'model', 'numberline', 'fraction', 'clock', 'measure', 'dnl', 'column', 'longdiv', 'solid', 'circle', 'pie', 'band', 'placevalue', 'dotgrid', 'atom', 'particles', 'cell', 'magnify', 'coord', 'flow', 'venn', 'tree', 'circuit', 'forces', 'ray', 'wave', 'energy', 'boxplot', 'magnet', 'bonding', 'periodic', 'figure', 'moments', 'svg'] },
              cell: { type: 'string', enum: ['animal', 'plant', 'bacterium'], description: 'cell: which cell to draw' },
              svg: { type: 'string', description: 'svg: the whole drawing you made, as SVG code (<svg viewBox="0 0 400 300">…</svg>), under 12000 characters' }, alt: { type: 'string', description: 'svg: what the drawing shows and what each label or letter points to (for the checker and for screen readers)' },
              parts: { type: 'array', description: 'cell: the parts pointed to, each with its label (a letter like "X" to name, or the name itself). Parts: animal: membrane, cytoplasm, nucleus, mitochondrion, ribosome, rough_er, vacuole; plant: wall, membrane, cytoplasm, nucleus, chloroplast, vacuole, mitochondrion; bacterium: wall, membrane, cytoplasm, dna, ribosome', items: { type: 'object', properties: { part: { type: 'string' }, label: { type: 'string' } }, required: ['part', 'label'] } },
              length_cm: { type: 'number', description: 'magnify: the length of the drawn cell, in cm, as printed under it' }, magnification: { type: 'number', description: 'magnify: e.g. 400 for ×400' },
              outline: { type: 'string', enum: ['oval', 'round', 'long'], description: 'magnify: the cell outline' },
              shells: { type: 'array', items: { type: 'integer' }, description: 'atom: electrons in each shell, innermost first, e.g. [2, 8, 1] for sodium' },
              symbol: { type: 'string', description: 'atom: the symbol in the nucleus, e.g. "Na", or "X" for an unknown element' },
              protons: { type: 'integer', description: 'atom: show "11p" in the nucleus instead of the symbol' }, neutrons: { type: 'integer', description: 'atom: show "12n" in the nucleus' },
              mark: { type: 'string', enum: ['cross', 'dot'], description: 'atom: electrons drawn as crosses (default) or dots' },
              boxes: { type: 'array', description: 'particles: 1-4 boxes side by side', items: { type: 'object', properties: { label: { type: 'string', description: 'under the box, e.g. "A"' }, particles: { type: 'array', items: { type: 'string' }, description: 'up to 7 particles (6 when any has 2 atoms, 5 when any has 3 or more); each is 1-4 letters A-D, one letter per atom, joined letters are bonded ("AA" = a molecule of two A atoms, "AB" = a compound particle, "A" = a single atom)' } }, required: ['particles'] } },
              key: { type: 'array', description: 'particles: what each letter stands for (A open circle, B filled, C grey, D striped)', items: { type: 'object', properties: { letter: { type: 'string', enum: ['A', 'B', 'C', 'D'] }, name: { type: 'string' } }, required: ['letter', 'name'] } },
              cols: { type: 'integer', description: 'dotgrid: squares across (dots are 0..cols)' }, rows: { type: 'integer', description: 'dotgrid: squares down (dots are 0..rows, y counts DOWN from the top)' },
              segments: { type: 'array', description: 'dotgrid: lines from dot to dot, [x1, y1, x2, y2] in whole numbers', items: { type: 'array', items: { type: 'integer' } } },
              dashed: { type: 'array', description: 'dotgrid: dashed lines (e.g. a line of symmetry), [x1, y1, x2, y2]', items: { type: 'array', items: { type: 'integer' } } },
              shaded: { type: 'array', description: 'dotgrid: shaded unit squares, [x, y] = top-left dot of the square', items: { type: 'array', items: { type: 'integer' } } },
              shapes: { type: 'array', description: 'shape: polygons or lines. Points are [x, y] in the question\'s units (x right, y up), in order round the shape, roughly to scale with the labels.',
                items: { type: 'object', properties: { points: { type: 'array', items: { type: 'array', items: { type: 'number' } } }, shaded: { type: 'boolean' }, closed: { type: 'boolean', description: 'false for an open line' }, dashed: { type: 'boolean', description: 'dashed line, e.g. a height or a fold line' } }, required: ['points'] } },
              angles: { type: 'array', description: 'shape: an angle arc at vertex "at" between the sides towards "from" and "to", with its size or a letter', items: { type: 'object', properties: { at: { type: 'array', items: { type: 'number' } }, from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } }, text: { type: 'string' } }, required: ['at', 'from', 'to'] } },
              ticks: { type: 'array', description: 'shape: marks showing equal sides (same count = same length)', items: { type: 'object', properties: { from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } }, count: { type: 'integer' } }, required: ['from', 'to'] } },
              side_labels: { type: 'array', description: 'shape: a label drawn just outside the middle of a side, e.g. "8 cm" or "?".', items: { type: 'object', properties: { from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } }, text: { type: 'string' } }, required: ['from', 'to', 'text'] } },
              labels: { type: 'array', description: 'shape: text drawn exactly at a point: vertex letters (just outside the corner), angle sizes like "40°" (just inside the corner), "shaded" etc.', items: { type: 'object', properties: { at: { type: 'array', items: { type: 'number' } }, text: { type: 'string' } }, required: ['at', 'text'] } },
              grid: { type: 'boolean', description: 'shape: draw 1-unit squares behind (counting squares, shapes on square grids).' },
              right_angle_marks: { type: 'boolean', description: 'shape: mark the square corners.' },
              not_to_scale: { type: 'boolean' },
              title: { type: 'string' }, x_label: { type: 'string' }, y_label: { type: 'string', description: 'bar/line: axis label with unit, e.g. "Number of pupils"' },
              categories: { type: 'array', items: { type: 'string' }, description: 'bar/line: 2-12 labels along the bottom (days, months, names).' },
              values: { type: 'array', items: { type: 'number' }, description: 'bar/line: one value per category (the true value even if hidden).' },
              hidden: { type: 'array', items: { type: 'integer' }, description: 'bar/line: indexes of values left out of the picture for the student to work out.' },
              bars: { type: 'array', description: 'model (Singapore bar model): one row per bar, top to bottom.',
                items: { type: 'object', properties: { label: { type: 'string', description: 'name on the left, e.g. "Ali"' },
                  parts: { type: 'array', description: 'the pieces of the bar left to right; size = length (e.g. 1 per unit, or the actual amount)', items: { type: 'object', properties: { size: { type: 'number' }, text: { type: 'string', description: 'written inside, e.g. "$40" or "?"; usually empty' }, shaded: { type: 'boolean' } }, required: ['size'] } } }, required: ['label', 'parts'] } },
              start: { type: 'number', description: 'numberline: first value; measure (ruler): where the object starts' },
              end: { type: 'number', description: 'numberline: last value' },
              step: { type: 'number', description: 'numberline/measure: gap between numbered (big) ticks' },
              minor: { type: 'integer', description: 'numberline/measure: small divisions between big ticks (e.g. 5 or 10), 0 for none' },
              number_labels: { type: 'string', enum: ['all', 'ends', 'none'], description: 'numberline: which big ticks show their number' },
              tick_labels: { type: 'array', items: { type: 'string' }, description: 'numberline: text under each big tick instead of the number, e.g. ["0", "1/4", "?", "3/4", "1"]' },
              points: { type: 'array', description: 'numberline: arrows marking positions, e.g. {at: 0.8, text: "A"}. dnl: matching marks on both lines, e.g. {at: 2.4, top: "?", bottom: "2.4"}', items: { type: 'object', properties: { at: { type: 'number' }, text: { type: 'string' }, top: { type: 'string' }, bottom: { type: 'string' } }, required: ['at'] } },
              top_label: { type: 'string', description: 'dnl: the top quantity with unit, e.g. "Cost (toea)"' }, bottom_label: { type: 'string', description: 'dnl: the bottom quantity with unit, e.g. "Length (m)"; "at" positions use this scale' },
              lines: { type: 'array', description: 'column: the rows of a sum in vertical form, top to bottom; digits right-aligned, "?" = a box to fill', items: { type: 'object', properties: { text: { type: 'string' }, sign: { type: 'string', description: '+, -, × on the left of this row' }, rule: { type: 'boolean', description: 'line under this row' } }, required: ['text'] } },
              divisor: { type: 'string' }, dividend: { type: 'string' }, quotient: { type: 'string', description: 'longdiv: may contain "?"' },
              steps: { type: 'array', description: 'longdiv: working rows under the dividend', items: { type: 'object', properties: { text: { type: 'string' }, rule: { type: 'boolean' }, shift: { type: 'integer', description: 'places to the left of the right edge' } }, required: ['text'] } },
              shape: { type: 'string', enum: ['cuboid', 'blocks', 'prism', 'cylinder'], description: 'solid: cuboid (length, width = depth, height), blocks (joined cuboids), prism (triangular: width and height of the triangle, length going back), cylinder (radius, height)' },
              length: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' }, radius: { type: 'number' },
              dims: { type: 'object', description: 'solid: labels for the measurements, e.g. {length: "6 cm", width: "4 cm", height: "3 cm"} or {radius, height}', properties: { length: { type: 'string' }, width: { type: 'string' }, height: { type: 'string' }, radius: { type: 'string' } } },
              blocks: { type: 'array', description: 'solid blocks: cuboids at x (right), y (up), z (back) with sizes l, w (depth), h', items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' }, l: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } }, required: ['x', 'y', 'z', 'l', 'w', 'h'] } },
              edge_labels: { type: 'array', description: 'solid blocks: a label on an edge between two [x, y, z] corners', items: { type: 'object', properties: { from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } }, text: { type: 'string' } }, required: ['from', 'to', 'text'] } },
              radius_label: { type: 'string' }, show: { type: 'string', enum: ['radius', 'diameter', 'none'] },
              sectors: { type: 'integer', description: 'circle: lines from the centre cutting it into equal parts' }, polygon: { type: 'integer', description: 'circle: a regular polygon with this many sides drawn inside' },
              sector_labels: { type: 'array', items: { type: 'object', properties: { angle: { type: 'number', description: 'degrees clockwise from the top' }, text: { type: 'string' } }, required: ['angle', 'text'] } },
              columns: { type: 'array', items: { type: 'string' }, description: 'placevalue: column names left to right, e.g. ["Thousands", "Hundreds", "Tens", "Ones", "Tenths"]' },
              counts: { type: 'array', items: { type: 'integer' }, description: 'placevalue: how many counters (0-9) in each column' },
              bands: { type: 'array', description: 'band: one 100% bar per row, values in the order of categories', items: { type: 'object', properties: { label: { type: 'string' }, values: { type: 'array', items: { type: 'number' } } }, required: ['values'] } },
              fractions: { type: 'array', description: 'fraction: bars of the same whole, each cut into equal parts with some shaded', items: { type: 'object', properties: { parts: { type: 'integer' }, shaded: { type: 'integer' }, label: { type: 'string', description: 'on the left, e.g. "3/4" or "?"' } }, required: ['parts', 'shaded'] } },
              hour: { type: 'integer', description: 'clock: 1-12' }, minute: { type: 'integer', description: 'clock: 0-59' },
              instrument: { type: 'string', enum: ['ruler', 'jug', 'thermometer', 'scale'], description: 'measure: ruler (length of an object), jug (volume of liquid), thermometer, scale (weighing scale dial)' },
              min: { type: 'number' }, max: { type: 'number' }, value: { type: 'number', description: 'measure: the reading shown (on a small tick)' },
              unit: { type: 'string', description: 'measure: cm, ml, °C, kg, g' }, label: { type: 'string', description: 'measure (ruler): the object, e.g. "pencil"' },
              braces: { type: 'array', description: 'model: a brace with a label. side "above"/"below" a row spans start..end (in the same size units from the left end); side "right" spans whole bars rows[0]..rows[1] (a total).',
                items: { type: 'object', properties: { rows: { type: 'array', items: { type: 'integer' }, description: '[first row, last row], 0 = top' }, start: { type: 'number' }, end: { type: 'number' }, text: { type: 'string' }, side: { type: 'string', enum: ['above', 'below', 'right'] } }, required: ['rows', 'text', 'side'] } },
            },
            required: ['kind'],
          },
          figure: {
            type: 'object',
            description: 'FIGURE questions only: which attached page image, and where the figure is on it.',
            properties: {
              image: { type: 'integer', minimum: 1, description: 'Number of the attached page image.' },
              box: { type: 'array', items: { type: 'number' }, description: '[left, top, right, bottom] as fractions 0-1 of the page image.' },
              region: { type: 'integer', description: 'Number of the detected picture region the figure is in, if listed.' },
            },
            required: ['image', 'box'],
          },
          rubric: {
            type: 'array', description: 'ESSAY questions only: the marking criteria.',
            items: { type: 'object', properties: { criterion: { type: 'string' }, marks: { type: 'integer', minimum: 1 }, descriptor: { type: 'string' } }, required: ['criterion', 'marks', 'descriptor'] },
          },
          explanation: { type: 'string', description: 'Why the answer is correct, for the student. 1-3 sentences.' },
          source_quote: { type: 'string', description: 'A short phrase (max 25 words) copied exactly from the section that supports the answer.' },
          source_passage: { type: 'string', description: 'The whole textbook passage the answer relies on (up to 80 words, as printed, without stray scan symbols), so every fact the answer uses is shown, e.g. the full list a correct option draws on.' },
        },
        required: ['type', 'level', 'stem', 'explanation', 'source_quote'],
      },
    },
  },
  required: ['questions'],
};

{ // the 4 drawn options use the same fields as a question's diagram
  const qp = QUESTION_SCHEMA.properties.questions.items.properties;
  qp.option_diagrams.items = qp.diagram;
}
const BLIND_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string', description: 'Your full answer to the question.' },
    option: { type: 'string', enum: ['A', 'B', 'C', 'D', ''], description: 'MCQ only: the option you choose. Empty for other types.' },
    assumptions: { type: 'string', description: 'Anything you had to assume because the question did not say it (e.g. which variant of a product, which price, which convention). Empty if the question told you everything you needed.' },
  },
  required: ['answer', 'option', 'assumptions'],
};

const VERIFY_SCHEMA = {
  type: 'object',
  properties: {
    key_correct: { type: 'boolean', description: 'Is the answer key correct and supported by the section? For written parts, EVERY mark-scheme point must be stated in the section or follow from it: false if any point adds or changes a fact, a name, who did what, or a number (1 Jan 2027).' },
    // 1 Jan 2027 (Philip: "how come your check didn't catch these?"): a question can be right and still make no sense
    makes_sense: { type: 'boolean', description: 'Would a good teacher set this question as it is, and does it make sense to a child who has NOT read the book (no extract that only works with the rest of the book\'s story, no copy of the book\'s own exercise)? (1 Jan 2027) false if its parts or statements do not belong to one idea (e.g. graph-reading statements mixed with an unrelated fact), if a graph, table or drawing is there but not needed to answer, if the situation is odd or pointless, or if it reads awkwardly.' },
    // 1 Jan 2027 (Philip: "do we check the other 3 in the MCQ?"): the wrong choices were never checked, only that one answer is right
    choices_ok: { type: 'boolean', description: 'Multiple choice, and any part with choices to tap: true if EVERY wrong choice is a believable mistake a student of this level could make about THIS topic (a real misconception or near-miss from the section), in the same style as the right one. false if any wrong choice is silly, off-topic, a joke, or so obviously wrong that nobody who read the chapter would pick it. Not multiple choice: true.' },
    format_ok: { type: 'boolean', description: 'ONLY when a "FORMAT THIS QUESTION MUST FOLLOW" line is given: does the question really use that exercise shape (its kind of text or table, its task and how it is answered)? false if it is a different kind of task (e.g. an ordinary fill-in-the-blank instead of a tick-chart task, or a listening item with nothing to read aloud). Leave it out when no format line is given.' },
    explanation_ok: { type: 'boolean', description: 'Does the EXPLANATION agree with the answer key and explain why the right answer is right? false if it names a different answer as right, calls the right choice wrong, or states a fact the section does not. No explanation given: true. (1 Jan 2027)' },
    choices_problem: { type: 'string', description: 'If choices_ok is false: which choice is weak and why, in one short sentence. Otherwise empty.' },
    sense_problem: { type: 'string', description: 'If makes_sense is false: what is odd about it, in one short plain sentence. Otherwise empty.' },
    unambiguous: { type: 'boolean', description: 'Exactly one defensible answer (MCQ) / clear what is being asked?' },
    level_ok: { type: 'boolean', description: 'Does the question actually demand the stated thinking level?' },
    actual_level: { type: 'integer', description: 'The thinking level (1-4) the question really demands, by the same level descriptions.' },
    fully_specified: { type: 'boolean', description: 'Is every condition the answer depends on stated in the question? false if the answer relies on an unstated assumption or a default variant (e.g. a basket product without saying worst-of / best-of / average, the settlement method, which price or date is used, a convention) so that a knowledgeable student could reasonably reach a different answer.' },
    self_contained: { type: 'boolean', description: 'Does the student have everything needed? false if it mentions a figure, table, page, passage, example or data that is not given in the question itself (or the attached image).' },
    grade_fit: { type: 'boolean', description: 'When ABOUT THIS STUDENT gives a grade: does the question suit that grade? false if the content goes beyond what that grade is taught (e.g. negative numbers or algebra at P4), or if the stem, options, explanation or mark scheme use words or sentences too hard for a child that age to read (long sentences, abstract wording, exam jargon like "candidates"). true when no grade is given.' },
    phone_friendly: { type: 'boolean', description: 'Can a primary-school child answer it comfortably on a phone? false if: a part asks them to type or draw special symbols or shapes (★, ◆, |, tally marks) instead of a number, word or choice; a part asks for more than one separate answer (e.g. working AND a final answer written another way); a part needs the child\'s own answer to an earlier part to be right (a knock-on part); the marks are written into the question text ("(2 marks)"); or blanks sit in a chain of several "=" on one line. true otherwise (and true for writing tasks; and true for a last part that asks to correct the false sentence(s) of a True/False question, even when more than one sentence is corrected; and true for a SPEAKING item, which is answered by voice). Lines in square brackets starting "[field" are notes added for you by the system, NOT part of the question text: never count them as marks written into the question.' },
    figure_complete: { type: 'boolean', description: 'If a figure image is attached: is the whole figure visible and readable, with nothing the question needs cut off at the edges? true if no figure.' },
    problems: { type: 'string', description: 'What is wrong. Leave empty if nothing is wrong.' },
  },
  required: ['key_correct', 'makes_sense', 'unambiguous', 'level_ok', 'fully_specified', 'self_contained', 'phone_friendly', 'figure_complete', 'problems'],
};

const MARK_SCHEMA = {
  type: 'object',
  properties: {
    parts: {
      type: 'array',
      description: 'One entry per question part, in order.',
      items: {
        type: 'object',
        properties: {
          read: { type: 'string', description: 'HANDWRITTEN parts only: exactly what the student wrote, transcribed (maths in LaTeX between $ signs, keep their mistakes). Empty for typed parts.' },
          awarded: { type: 'array', items: { type: 'integer' }, description: 'Numbers of the mark-scheme points the answer earns (as numbered in the request).' },
          feedback: { type: 'string', description: 'To the student, 1-2 short sentences: what earned marks and exactly what was missing or wrong. Second person, encouraging, no fluff.' },
        },
        required: ['awarded', 'feedback'],
      },
    },
    tip: { type: 'string', description: 'One short exam-technique tip for this student based on their answer, or empty.' },
  },
  required: ['parts', 'tip'],
};

const MARK_ESSAY_SCHEMA = {
  type: 'object',
  properties: {
    criteria: { type: 'array', description: 'One entry per rubric criterion, in order.', items: { type: 'object', properties: { score: { type: 'integer', minimum: 0 }, feedback: { type: 'string' } }, required: ['score', 'feedback'] } },
    read: { type: 'string', description: 'If the writing was HANDWRITTEN: the full transcription of what the student wrote (keep their mistakes). Empty if typed.' },
    improvements: { type: 'array', items: { type: 'string' }, description: '2-4 concrete improvements quoting the student and showing a better version.' },
    tip: { type: 'string', description: 'One overall tip for next time.' },
  },
  required: ['criteria', 'improvements', 'tip'],
};

// A textbook chapter's "recipe" (2 Dec 2026): what it teaches, at what level, in which question formats, plus short
// teaching notes in PrepBuddy's own words. Questions are then written from the recipe, never from the book's text.
const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    skills: { type: 'array', maxItems: 12, description: 'The skills and knowledge the chapter teaches, in teaching order, 3-10 items.',
      items: { type: 'object', properties: {
        name: { type: 'string', description: 'Short skill name, e.g. "Comparatives with -er / more", "H.C.F. by short division".' },
        detail: { type: 'string', description: 'One sentence in your own words: exactly what the child must be able to do, with the limits at this grade.' } }, required: ['name', 'detail'] } },
    formats: { type: 'array', maxItems: 8, items: { type: 'string' }, description: 'Question formats this chapter practises, described generically (e.g. "fill in the correct form of the given verb", "show-your-working word problem").' },
    theme: { type: 'string', description: 'The chapter topic or theme in a few words (e.g. "Hobbies", "Fractions").' },
    key_words: { type: 'array', maxItems: 15, items: { type: 'string' }, description: 'Up to 15 key subject words a child must know (single words or short terms only).' },
    notes: { type: 'string', description: 'Teaching notes for this chapter, 150-400 words, written entirely in your own words with your own examples (see rules).' },
    mix: { type: 'array', maxItems: 8, description: '8 practice questions shaped like this chapter\'s own exercises and tests: for each, the question type, its level and which of the chapter\'s formats it follows. Match the balance of the book (e.g. mostly fill-in and rewriting for a grammar unit, mostly show-your-working problems for a maths unit).',
      items: { type: 'object', properties: {
        type: { type: 'string', enum: ['mcq', 'short', 'structured', 'essay', 'match', 'order', 'select', 'sort', 'drawchoice', 'griddraw', 'sketch'], description: 'griddraw = draw on a dot grid, marked exactly (3D views of unit cubes, a shape with a given area); sketch = freehand drawing on a dot grid (complete a symmetric figure, line of symmetry); mcq = pick one of 4; match = match 3-6 items to their pairs (words to meanings, times to clocks, fractions to decimals); order = put 3-6 items in order (numbers, events, steps); select = circle/tick all that apply in a list (e.g. all multiples of 3); sort = put items into 2-4 groups; drawchoice = pick the correct drawing of 4 (use it for the book\'s drawing tasks: the right net, congruent shape, pie chart); short = one short written answer; structured = a stem with several parts (fill in blanks, cloze passage, rewrite sentences, proofreading, show-your-working steps, data or table questions); essay = a writing task (language books only).' },
        level: { type: 'integer', minimum: 1, maximum: 4, description: '1 Remember, 2 Understand, 3 Apply, 4 Analyse.' },
        format: { type: 'string', description: 'The textbook format this question follows, described generically (e.g. "fill in the correct form of the given verbs (5 blanks)", "proofreading: one mistake in each line", "word problem: show your working").' },
        diagram: { type: 'string', enum: ['none', 'shape', 'bar', 'line', 'model', 'numberline', 'fraction', 'clock', 'measure', 'dnl', 'column', 'longdiv', 'solid', 'circle', 'pie', 'band', 'placevalue', 'dotgrid'], description: 'If the book\'s exercise of this format relies on a picture the app can draw: model (a bar model, as in the Singapore model method), dnl (double number line), numberline, fraction (fraction bars), clock, measure (ruler, measuring jug, thermometer or weighing scale), column or longdiv (vertical sums), solid (cuboids, prisms, cylinders), circle, pie, band (band graph), placevalue (place value chart with counters), shape (labelled polygons, composite figures, shaded parts, shapes on a square grid, angles marked on a triangle or quadrilateral), bar (bar graph) or line (line graph). Otherwise none. Other pictures (protractors, money, maps, photos) cannot be drawn: pick a format that works without them.' } }, required: ['type', 'level', 'format'] } },
  },
    missing: { type: 'array', maxItems: 8, description: 'Exercise formats in this chapter that PrepBuddy CANNOT make yet (see the list of what it can make). Empty if everything is covered. Generic descriptions only, never the book\'s content.',
      items: { type: 'object', properties: {
        format: { type: 'string', description: 'the kind of exercise, e.g. "complete a tally chart", "draw the line of symmetry"' },
        needs: { type: 'string', description: 'what PrepBuddy would need: a new kind of picture (say which), or a new way to answer (e.g. drawing, dragging, colouring)' },
        count: { type: 'integer', description: 'about how many exercises of this kind are in the chapter' } }, required: ['format', 'needs', 'count'] } },
  required: ['skills', 'formats', 'notes', 'mix'],
};
const CHAPTERS_SCHEMA = {
  type: 'object',
  properties: {
    chapters: {
      type: 'array', description: 'Every division of the book in order, from the first page to the last.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'The title exactly as printed in the book, including its number (e.g. "2.1 Atoms and Isotopes", "第二章 行人須知").' },
          start_page: { type: 'integer', description: 'PDF page number where it starts (not the printed page number).' },
          skip: { type: 'boolean', description: 'true for parts that are not for revising: cover, contents, preface, index, glossary, answers, references, blank pages.' },
        },
        required: ['title', 'start_page', 'skip'],
      },
    },
  },
  required: ['chapters'],
};

// Short "quick look" cards shown while questions are being written.
const SNIPPETS_SCHEMA = {
  type: 'object',
  properties: {
    snippets: {
      type: 'array', minItems: 4, maxItems: 8,
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['term', 'fact', 'tip'], description: 'term: a key term and what it means; fact: a key idea worth remembering; tip: a common mistake or exam tip for this section' },
          title: { type: 'string', description: 'A few words: the term itself, or a short heading' },
          text: { type: 'string', description: 'One or two plain sentences, at most 35 words' },
        },
        required: ['kind', 'title', 'text'],
      },
    },
  },
  required: ['snippets'],
};
const NOTES_SCHEMA = {
  type: 'object',
  properties: {
    sections: {
      type: 'array', description: '4-8 topic headings in the order the section teaches them.',
      items: { type: 'object', properties: { heading: { type: 'string' }, points: { type: 'array', items: { type: 'string' }, description: '2-5 short revision points. Each is "**Short bold idea:** one short plain line" (e.g. "**Observe carefully:** look, listen, touch, smell and measure.").' },
        steps: { type: 'array', items: { type: 'string' }, description: 'Only when this topic teaches a process or sequence: its steps in order, 1-3 words each (e.g. Ask, Imagine, Plan, Create, Improve). Otherwise leave empty.' } }, required: ['heading', 'points'] },
    },
    remember: { type: 'array', items: { type: 'string' }, description: 'The 3 most important things to remember from this section, one short sentence each.' },
    key_terms: { type: 'array', items: { type: 'object', properties: { term: { type: 'string' }, meaning: { type: 'string' } }, required: ['term', 'meaning'] }, description: 'Up to 15 key terms with a one-line meaning.' },
    formulas: { type: 'array', items: { type: 'object', properties: { formula: { type: 'string' }, meaning: { type: 'string' } }, required: ['formula', 'meaning'] }, description: 'Formulas or equations in the section (LaTeX in $...$) with what each symbol means. Empty if none.' },
    flashcards: { type: 'array', items: { type: 'object', properties: { front: { type: 'string', description: 'A short question or term.' }, back: { type: 'string', description: 'The answer, 1-2 sentences.' } }, required: ['front', 'back'] }, description: '12-20 flashcards covering the most examinable points.' },
  },
  required: ['sections', 'remember', 'key_terms', 'formulas', 'flashcards'],
};

// Added to a request when the chapter is in Chinese.
const LANG_ZH = `LANGUAGE: The textbook section is in Chinese. Write everything for the student (questions, options, parts,
mark-scheme points, explanations, feedback and tips) in Traditional Chinese as used in Hong Kong schools: standard written
Chinese (書面語), not colloquial Cantonese, and Hong Kong subject terminology as used in the section (e.g. 細胞膜, 光合作用).
Keep scientific symbols, units and formulae as they are. source_quote must still be copied exactly from the section.`;
const LANG_ZH_MARK = `LANGUAGE: The question is in Chinese. Write feedback and the tip in Traditional Chinese as used in Hong Kong schools
(standard written Chinese). Accept answers written in Chinese or English, and answers voice-typed in Cantonese, judging only the meaning.`;
// Other book languages (French, Japanese): everything for the student is written in the book's language.
const LANG_NAMES = { fr: 'French', ja: 'Japanese', 'zh-SG': 'Chinese', ms: 'Malay', ta: 'Tamil' }; // zh-SG, ms, ta: Singapore Mother Tongue books (2 Dec 2026)
const LANG_STYLE = { 'zh-SG': 'Simplified Chinese as used in Singapore primary schools (MOE Chinese Language: simplified characters, Hanyu Pinyin where the section uses it, Singapore terms)', ms: 'standard Malay (Bahasa Melayu) as used in Singapore primary schools (MOE Malay Language)', ta: 'standard written Tamil as used in Singapore primary schools (MOE Tamil Language)', fr: 'standard French as used in French schools (accents and French punctuation, e.g. a space before : ; ? !)', ja: 'natural Japanese as used in Japanese schools (kanji with the reading level the section uses; add furigana in brackets after harder kanji for younger children)' };
const langOther = (lang, kind) => {
  const n = LANG_NAMES[lang]; if (!n) return '';
  return kind === 'mark'
    ? `\n\nLANGUAGE: The question is in ${n}. Write feedback and the tip in ${LANG_STYLE[lang]}. Accept answers in ${n} or English, judging the meaning (spelling counts only when the question tests it).`
    : `\n\nLANGUAGE: The textbook section is in ${n}. Write everything for the student (questions, options, parts, mark-scheme points, explanations, feedback and tips) in ${LANG_STYLE[lang]}, using the subject terms the section uses. Keep scientific symbols, units and formulae as they are. source_quote must still be copied exactly from the section.`;
};
const langNote = (lang, kind) => (lang === 'zh-HK' ? `\n\n${kind === 'mark' ? LANG_ZH_MARK : LANG_ZH}` : langOther(lang, kind));
// One line for chats and short outputs: which language to reply in. '' for English.
const replyLang = (lang) => (lang === 'zh-HK' || lang === 'zh' ? 'Reply in Traditional Chinese as used in Hong Kong (standard written Chinese, with Hong Kong subject terms). The student may write in English, Chinese or Cantonese.'
  : LANG_NAMES[lang] ? `Reply in ${LANG_STYLE[lang]}, unless the student clearly writes in another language.` : '');

const HAND_RULES = `HANDWRITTEN ANSWERS: some parts were written by hand on a phone; their photos are attached and labelled.
- First read each one carefully and put exactly what the student wrote in "read" (maths in LaTeX between $ signs; keep their spelling and mistakes; mark crossed-out work as ignored).
- If something is truly unreadable, write [unclear] in "read" for that bit, and do not give credit for it.
- Then mark what they wrote exactly as you would a typed answer. Do not correct their working for them.`;

const MARK_RULES = `You are now marking a student's answer like a fair but strict HKDSE examiner.
- Award a mark-scheme point only if the answer clearly conveys that point. Accept different wording with the same meaning; do not require the textbook's exact words.
- Do not award a point for vague, incomplete or contradictory statements, or for a point that is only implied.
- Do not award points from one part to another part.
- Never award more points in a part than its marks.
- Ignore spelling and grammar unless they change the scientific meaning. Voice-typed answers may have odd punctuation.
- In language questions, if the student's answer is also correct, standard British English (for example "my family is" or "my family are"), give the mark even if the mark scheme lists only one form.
- Feedback must be specific to this answer: name the missing idea plainly so the student can learn it.
- If the question leaves a condition unstated and the student's answer is correct under a reasonable reading of it (for example
  they assumed a different variant of a product), give the credit and say in the feedback which reading you accepted.`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// All three tools are offered in every call (same order), so the cached prefix is identical.
const TOOLS = [
  { name: 'save_questions', description: 'Save the questions you wrote.', input_schema: QUESTION_SCHEMA },
  // 19 Dec 2026 (Philip): new-number versions of an approved question
  { name: 'save_variants', description: 'Save the versions with new numbers (or say the question cannot change).', input_schema: { type: 'object', properties: {
    can_vary: { type: 'boolean', description: 'true only if the answer is worked out from numbers, amounts, dates or names in the question, so new values give a new answer to work out.' },
    variants: QUESTION_SCHEMA.properties.questions } , required: ['can_vary', 'variants'] } },
  { name: 'answer', description: 'Give your own answer to a question.', input_schema: BLIND_SCHEMA },
  { name: 'save_speaking_task', description: 'Save the speaking task.', input_schema: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' }, discussion: { type: 'string' }, questions: { type: 'array', items: { type: 'string' } } }, required: ['title', 'text', 'discussion', 'questions'] } },
  { name: 'save_speaking_feedback', description: 'Save your marking of the spoken answer.', input_schema: { type: 'object', properties: {
    criteria: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, band: { type: 'integer', minimum: 1, maximum: 7 }, why: { type: 'string' } }, required: ['name', 'band', 'why'] } },
    summary: { type: 'string' }, strengths: { type: 'array', items: { type: 'string' } },
    fixes: { type: 'array', items: { type: 'object', properties: { issue: { type: 'string' }, quote: { type: 'string' }, how: { type: 'string' } }, required: ['issue', 'how'] } },
    phrases: { type: 'array', items: { type: 'string' } }, sample: { type: 'string' }, next_step: { type: 'string' } }, required: ['criteria', 'summary', 'strengths', 'fixes', 'sample'] } },
  { name: 'save_book_info', description: 'Save the book details.', input_schema: { type: 'object', properties: { title: { type: 'string' }, subject: { type: 'string' }, level: { type: 'string' }, kind: { type: 'string', enum: ['science', 'maths', 'language', 'humanities', 'finance'] }, publisher: { type: 'string' }, licence: { type: 'string' }, credit: { type: 'string' }, country: { type: 'string', enum: ['hk', 'sg', 'other'] }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['title', 'subject', 'level', 'kind', 'licence', 'credit'] } },
  { name: 'save_listening', description: 'Save the listening passage and its questions.', input_schema: { type: 'object', properties: { title: { type: 'string' }, passage: { type: 'string' }, questions: { type: 'array', items: { type: 'object', properties: { q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer', description: 'Index (0-3) of the correct option.' }, why: { type: 'string' } }, required: ['q', 'options', 'answer', 'why'] } } }, required: ['title', 'passage', 'questions'] } },
  { name: 'save_text', description: 'Save the text.', input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'save_feedback', description: 'Save your marking and feedback on the student\'s writing.', input_schema: { type: 'object', properties: {
    criteria: { type: 'array', items: { type: 'object', properties: { name: { type: 'string', description: 'Criterion name exactly as given' }, band: { type: 'integer', minimum: 1, maximum: 7 }, why: { type: 'string', description: '1-2 sentences: why this band' } }, required: ['name', 'band', 'why'] } },
    summary: { type: 'string', description: '1-2 sentence overall comment' },
    strengths: { type: 'array', items: { type: 'string' } },
    fixes: { type: 'array', items: { type: 'object', properties: { issue: { type: 'string' }, quote: { type: 'string' }, how: { type: 'string' } }, required: ['issue', 'how'] } },
    corrections: { type: 'array', items: { type: 'object', properties: { quote: { type: 'string' }, fix: { type: 'string' }, why: { type: 'string' } }, required: ['quote', 'fix'] } },
    next_step: { type: 'string' }, improved: { type: 'array', items: { type: 'string' } }, still_to_do: { type: 'array', items: { type: 'string' } } }, required: ['criteria', 'summary', 'strengths', 'fixes'] } },
  { name: 'save_lesson', description: 'Save the guided lesson.', input_schema: { type: 'object', properties: {
    intro: { type: 'string' },
    steps: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, examples: { type: 'array', items: { type: 'string' } }, explain: { type: 'string' }, example: { type: 'string' },
      check: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' }, why: { type: 'string' } }, required: ['question', 'options', 'answer'] },
      again: { type: 'string', description: 'The same idea taught another way, for a student who got the check wrong' },
      again2: { type: 'string', description: 'A third way to see the idea, for a student who got the second check wrong too' },
      check2: { type: 'object', description: 'A second check on the same idea, asked after "again"', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' }, why: { type: 'string' } }, required: ['question', 'options', 'answer'] } }, required: ['heading', 'examples', 'explain', 'check', 'again', 'check2'] } },
    summary: { type: 'array', items: { type: 'string' } } }, required: ['steps'] } },
  { name: 'save_again2', description: 'Save the third explanation for each lesson step, in order.', input_schema: { type: 'object', properties: {
    steps: { type: 'array', items: { type: 'object', properties: { again2: { type: 'string' } }, required: ['again2'] } } }, required: ['steps'] } },
  { name: 'save_marks', description: 'Save the marks you read from the test or exam papers.', input_schema: { type: 'object', properties: {
    papers: { type: 'array', items: { type: 'object', properties: {
      subject: { type: 'string', enum: ['chi', 'eng', 'math', 'gs', 'other'], description: 'chi = Chinese 中文/中國語文; eng = English; math = Maths 數學; gs = General Studies 常識, Science 科學 or Humanities 人文; other = anything else' },
      other_name: { type: 'string', description: 'Subject name if subject is other' },
      score: { type: 'number', description: 'The total marks the student got on the whole paper' },
      total: { type: 'number', description: 'The full marks of the whole paper' },
      kind: { type: 'string', enum: ['exam', 'test', 'unknown'] },
      month: { type: 'string', description: 'YYYY-MM if a date is printed or written on the paper, else empty' } }, required: ['subject', 'kind'] } },
    note: { type: 'string', description: 'Anything you could not read or were unsure about, in one short sentence' } }, required: ['papers'] } },
  { name: 'save_dictmarks', description: 'Save the marks for each dictated item.', input_schema: { type: 'object', properties: { marks: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer', description: 'The item number' }, ok: { type: 'boolean' }, wrote: { type: 'string', description: 'What the child wrote, as best you can read it; empty if missing' }, note: { type: 'string', description: 'If wrong: a short, kind hint for the child, e.g. "書 is missing a stroke" or "two s in necessary". Empty if right.' } }, required: ['n', 'ok'] } } }, required: ['marks'] } },
  { name: 'save_dictation', description: 'Save the dictation list you read from the photo.', input_schema: { type: 'object', properties: { title: { type: 'string' }, lang: { type: 'string', enum: ['yue', 'cmn', 'en', 'fr', 'ja'] }, items: { type: 'array', items: { type: 'string' } }, check: { type: 'array', items: { type: 'string' }, description: 'Items (copied exactly as in items) that may be wrong: hard to read, or spelt wrongly on the list.' } }, required: ['items', 'lang'] } },
  // 28 Dec 2026 (Philip): Check finished homework: every answer marked, a hint for the child, the answer for the parent
  { name: 'save_checks', description: 'Save the mark for every homework question.', input_schema: { type: 'object', properties: {
    items: { type: 'array', items: { type: 'object', properties: {
      n: { type: 'integer', description: 'the question number in the list you were given (1 = first)' },
      label: { type: 'string', description: 'that question\'s label exactly as given (e.g. "3", "A1"), so the mark goes to the right question' },
      wrote: { type: 'string', description: 'only if the transcribed student answer is wrong or missing: what the student actually wrote or marked for this question, read from the photos (after following any arrow or crossing-out). Empty otherwise.' },
      status: { type: 'string', enum: ['right', 'wrong', 'blank', 'unsure'], description: 'right / wrong; blank if the student wrote nothing; unsure if you cannot read the answer or there is no single right answer (e.g. a drawing, an opinion, a long composition)' },
      answer: { type: 'string', description: 'the correct answer, short (for the parent). Empty when status is right or unsure.' },
      hint: { type: 'string', description: 'wrong or blank only: one short hint for the child that helps them find the mistake WITHOUT giving the answer, e.g. "Check your last step: what is 12 × 12?"' },
      why: { type: 'string', description: 'wrong only: what went wrong, in one short line for the parent, e.g. "Missed 9 (2 × 9 = 18)."' },
    }, required: ['n', 'label', 'status'] } },
    parent_note: { type: 'string', description: 'one or two sentences for the parent: what kind of mistakes these are (careless slips, a gap in a topic, unanswered) and how to go through them with the child. Empty if everything is right.' },
    practise: { type: 'string', description: 'if the mistakes share a topic, that topic in 1-4 words (e.g. "factors"), else empty' },
  }, required: ['items'] } },
  { name: 'save_homework', description: 'Save the homework questions you read from the photos.', input_schema: { type: 'object', properties: { title: { type: 'string' }, subject: { type: 'string' }, level: { type: 'string' }, questions: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, section: { type: 'string', description: 'the unit or section this question is in, as printed, e.g. "Unit 2" or "Vocabulary Booster B"' }, text: { type: 'string' }, student_answer: { type: 'string' }, key_answer: { type: 'string', description: 'only if an answer key is in the photos: the key\'s answer for THIS question (same unit or section, same number), copied exactly; empty if the key has none' } }, required: ['label', 'text'] } }, note: { type: 'string' }, answer_key: { type: 'string', description: 'Only if one of the photos shows an ANSWER KEY (a printed list of answers, e.g. headed "Answer Key" or "答案"): the answers it gives for THIS homework (the same unit, section and page), copied exactly with their numbers and section names, e.g. "Unit 2: 1. school 2. six 3. classmate/friend 4. group leader". Empty otherwise.' } }, required: ['title', 'questions'] } },
  { name: 'report', description: 'Report your judgement of a question and its answer key.', input_schema: VERIFY_SCHEMA },
  // 18 Dec 2026: the same-run check (several rounds written side by side): which new questions repeat an earlier one
  { name: 'mark_repeats', description: 'List the numbered questions that repeat the task of an EARLIER numbered question.', input_schema: { type: 'object', properties: { repeats: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer', description: 'The later question, which repeats.' }, same_as: { type: 'integer', description: 'The earlier question it repeats.' } }, required: ['n', 'same_as'] } } }, required: ['repeats'] } },
  // 18 Dec 2026 (Philip): a chapter's skills list, written once and checked by the admin; questions and lessons follow it
  { name: 'save_skills', description: "Save the chapter's skills list.", input_schema: { type: 'object', properties: { skills: { type: 'array', items: { type: 'object', properties: {
    name: { type: 'string', description: 'The skill in 2-5 words, like a sub-heading ("Bull ELI payoff", "Key dates").' },
    detail: { type: 'string', description: 'One sentence starting with a verb: exactly what the learner must be able to do (e.g. "Work out what you get back when the stock closes above or below the strike.").' },
    level: { type: 'integer', enum: [1, 2, 3, 4], description: '1 remember, 2 understand, 3 apply, 4 analyse: the highest kind of thinking this skill needs.' },
    examples: { type: 'array', items: { type: 'string' }, description: '2-3 short examples copied from the chapter that show this skill (a sentence, word list, case or worked line), under 20 words each. (1 Jan 2027)' } }, required: ['name', 'detail', 'level'] } } }, required: ['skills'] } },
  { name: 'save_sections', description: "Save the chapter's sections in order.", input_schema: { type: 'object', properties: { sections: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string', description: 'The section heading (or a short name if it has none).' }, starts_with: { type: 'string', description: 'The first 8-12 words of the section, copied exactly.' },
    kind: { type: 'string', enum: ['teach', 'exercise', 'other'] } }, required: ['title', 'starts_with', 'kind'] } } }, required: ['sections'] } },
  { name: 'save_plan', description: 'Place each key idea (skill) in the part of the chapter that teaches it, and say what to do about parts no key idea covers.', input_schema: { type: 'object', properties: {
    placed: { type: 'array', items: { type: 'object', properties: { skill: { type: 'integer', description: 'The key idea number.' }, part: { type: 'integer', description: 'The number of the part that mainly teaches it.' }, also_parts: { type: 'array', items: { type: 'integer' }, description: 'Other parts this key idea also teaches (e.g. one key idea on three organelles, each with its own part). Empty if none.' } }, required: ['skill', 'part', 'also_parts'] } },
    uncovered: { type: 'array', description: 'Every TEACHING part that no key idea covers (after placing them).', items: { type: 'object', properties: {
      part: { type: 'integer' }, name: { type: 'string', description: 'A key idea for it in 2-5 words (empty if nothing in it would be tested).' }, detail: { type: 'string', description: 'One sentence starting with a verb: what the learner must be able to do.' },
      level: { type: 'integer', enum: [1, 2, 3, 4] }, not_tested: { type: 'string', description: 'If nothing in this part would be tested (a story, a reading box, a recap of an earlier part): why, in a few words. Otherwise empty.' } }, required: ['part', 'name', 'detail', 'level', 'not_tested'] } },
    goals: { type: 'array', description: "The chapter's OWN learning goals: every question or goal printed in its goal boxes (named e.g. Key learning, Learning objectives, Learning outcomes, You should be able to, Checkpoint, Key points, Summary questions), in the book's order. Empty if the chapter has no such boxes.", items: { type: 'object', properties: {
      goal: { type: 'string', description: 'The goal or question, as printed (tidy up broken scan text; at most 30 words).' }, answer: { type: 'string', description: "The box's own answer, in short (at most 60 words); empty if the box gives none." },
      part: { type: 'integer', description: 'The number of the teaching part this goal sums up (usually the part just before the box).' },
      covered_by: { type: 'array', items: { type: 'integer' }, description: 'The key idea numbers that together let a learner answer it fully. Empty if no key idea does.' },
      name: { type: 'string', description: 'Only if covered_by is empty: a key idea for it in 2-5 words. Otherwise empty.' }, detail: { type: 'string', description: 'Only if covered_by is empty: one sentence starting with a verb. Otherwise empty.' },
      level: { type: 'integer', enum: [1, 2, 3, 4] } }, required: ['goal', 'answer', 'part', 'covered_by', 'name', 'detail', 'level'] } } }, required: ['placed', 'uncovered', 'goals'] } },
  { name: 'save_coverage', description: 'Save what the chapter teaches that no planned skill covers.', input_schema: { type: 'object', properties: { missing: { type: 'array', items: { type: 'object', properties: {
    name: { type: 'string', description: 'A missing skill in 2-5 words.' }, detail: { type: 'string', description: 'One sentence starting with a verb: what the learner must be able to do.' },
    level: { type: 'integer', enum: [1, 2, 3, 4], description: '1 remember, 2 understand, 3 apply, 4 analyse.' },
    evidence: { type: 'string', description: 'Where in the chapter it is taught or tested: the section heading, key term or exercise question.' } }, required: ['name', 'detail', 'level', 'evidence'] } } }, required: ['missing'] } },
  { name: 'save_style', description: "Save the book's style: how it shows information (layouts) and how it is written (rules).", input_schema: { type: 'object', properties: {
    layouts: { type: 'array', items: { type: 'object', properties: {
      name: { type: 'string', description: 'Short name, e.g. "Term sheet table", "Yes / no path", "Scenario table".' },
      use: { type: 'string', description: 'When the book uses it, e.g. "for every example\'s terms".' },
      example: { type: 'string', description: 'A filled-in example with NEW numbers and names. Tables as pipe rows: a header row, a |---| separator row, then the rows. A yes/no path as lines: the question, then "Yes → …" and "No → …".' } }, required: ['name', 'use', 'example'] } },
    rules: { type: 'array', items: { type: 'string', description: 'One rule a question writer can follow, in one or two sentences.' } } }, required: ['layouts', 'rules'] } },
  { name: 'tag_skills', description: 'Say which skill each numbered question tests.', input_schema: { type: 'object', properties: { tags: { type: 'array', items: { type: 'object', properties: {
    n: { type: 'integer' }, skill: { type: 'integer', description: 'The number of the skill it mainly tests.' } }, required: ['n', 'skill'] } } }, required: ['tags'] } },
  // 18 Dec 2026: checking a whole batch in one request (the chapter is sent once, not twice per question)
  { name: 'answer_all', description: 'Give your own answer to each numbered question.', input_schema: { type: 'object', properties: { answers: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer', description: 'The question number.' }, ...BLIND_SCHEMA.properties }, required: ['n', ...BLIND_SCHEMA.required] } } }, required: ['answers'] } },
  { name: 'report_all', description: 'Report your judgement of each numbered question and its answer key.', input_schema: { type: 'object', properties: { reports: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer', description: 'The question number.' }, ...VERIFY_SCHEMA.properties, same_task: { type: 'boolean', description: 'true only if this question is one of the existing questions (or an earlier one in this batch) asked again: the same example and the same ask, reworded or with only the numbers or a name changed. A different example (another element, substance, organism, case or data set) or a different kind of task is not the same task.' } }, required: ['n', ...VERIFY_SCHEMA.required] } } }, required: ['reports'] } },
  { name: 'mark', description: "Mark a student's answer against the mark scheme.", input_schema: MARK_SCHEMA },
  { name: 'save_notes', description: 'Save revision notes and flashcards for the section.', input_schema: NOTES_SCHEMA },
  // 7 Dec 2026: reference shelf (past papers, assessment books, mock exams), read by the admin; private, never shown to students
  // 28 Dec 2026 (Philip): what drawings a chapter's own exercises use, read from pictures of its pages at upload
  // 28 Dec 2026 (Philip): the figures on a chapter's pages, cut out when a book is added and reused in its questions
  { name: 'save_figures', description: 'Save the figures found on these pages.', input_schema: { type: 'object', properties: {
    figures: { type: 'array', items: { type: 'object', properties: {
      page: { type: 'integer', description: 'which page picture (1 = first)' },
      box: { type: 'array', items: { type: 'number' }, description: '[left, top, right, bottom] as fractions 0-1 of that page picture: the WHOLE figure with all its labels, letters, axes, keys and scale, with a small margin, but not its caption or the page text around it' },
      what: { type: 'string', description: 'what the figure shows, in a few plain words, e.g. "labelled plant cell drawing", "photomicrograph of onion cells x400", "light microscope with parts labelled P-T"' },
      kind: { type: 'string', enum: ['drawing', 'photo', 'micrograph', 'graph', 'table', 'apparatus', 'map', 'other'] },
      exercise: { type: 'boolean', description: 'true if it belongs to a question or exercise (e.g. has letters X, Y, Z or blanks to label)' },
      table: { type: 'string', description: 'for a table, timeline, chart or any figure whose information is words and numbers: that information rewritten as a clean Markdown table (header row, |---| row, one row per entry), from the PRINTED content only: leave out handwriting, highlighting, ticks and notes a student added. Empty for pictures (photos, micrographs, drawings, apparatus).' },
    }, required: ['page', 'box', 'what', 'kind'] } },
  }, required: ['figures'] } },
  { name: 'save_drawings', description: 'Save the kinds of drawing this chapter\'s questions use.', input_schema: { type: 'object', properties: {
    uses: { type: 'array', description: 'drawings the app CAN make that the exercises use', items: { type: 'object', properties: {
      kind: { type: 'string', enum: ['atom', 'particles', 'table', 'shape', 'bar', 'line', 'model', 'numberline', 'fraction', 'clock', 'measure', 'dnl', 'column', 'longdiv', 'solid', 'circle', 'pie', 'band', 'placevalue', 'dotgrid', 'cell', 'magnify', 'coord', 'flow', 'venn', 'tree', 'circuit', 'forces', 'ray', 'wave', 'energy', 'boxplot', 'magnet', 'bonding', 'periodic', 'figure', 'moments'] },
      what: { type: 'string', description: 'in your own words, how the book uses it, e.g. "electron diagrams of atoms of the first 20 elements, as answer options"' },
      share: { type: 'number', description: 'roughly what fraction of the exercise questions use it, 0-1' } }, required: ['kind', 'what', 'share'] } },
    cant: { type: 'array', description: 'drawings the exercises use that the app CANNOT make yet', items: { type: 'object', properties: {
      what: { type: 'string', description: 'a short general description in your own words, e.g. "apparatus diagram (gas collection)", "mass spectrum bar chart"' },
      share: { type: 'number', description: 'roughly what fraction of the exercise questions use it, 0-1' } }, required: ['what', 'share'] } },
  }, required: ['uses', 'cant'] } },
  { name: 'save_ref_page', description: 'Save the questions (and any answers) you read on these pages.', input_schema: { type: 'object', properties: {
    page_kind: { type: 'string', enum: ['questions', 'answers', 'cover', 'instructions', 'mixed', 'other'] },
    paper_info: { type: 'string', description: 'Any instructions about the paper on these pages: section names, time allowed, total marks, what calculators are allowed. Empty if none.' },
    questions: { type: 'array', items: { type: 'object', properties: {
      number: { type: 'string' }, section: { type: 'string', description: 'e.g. Paper 1 Booklet A, Section B. Empty if not shown.' },
      type: { type: 'string', enum: ['mcq', 'short', 'structured', 'open', 'other'] }, marks: { type: 'number' },
      topic: { type: 'string', description: 'Short syllabus topic, e.g. Fractions: adding unlike fractions' },
      skill: { type: 'string', enum: ['recall', 'understand', 'apply', 'analyse'] }, difficulty: { type: 'integer', minimum: 1, maximum: 4 },
      text: { type: 'string', description: 'The whole question as printed, options included (one per line, A–D or 1–4).' },
      answer: { type: 'string', description: 'The answer if it is printed on these pages, else empty.' },
      has_diagram: { type: 'boolean' } }, required: ['number', 'type', 'topic', 'text'] } },
    answers: { type: 'array', description: 'Answer-key entries on these pages.', items: { type: 'object', properties: { number: { type: 'string' }, section: { type: 'string' }, answer: { type: 'string' } }, required: ['number', 'answer'] } },
  }, required: ['page_kind', 'questions'] } },
  { name: 'save_ref_profile', description: 'Save the profile of this paper or book.', input_schema: { type: 'object', properties: {
    exam_format: { type: 'object', properties: { duration_min: { type: 'number' }, total_marks: { type: 'number' },
      sections: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, type: { type: 'string' }, count: { type: 'number' }, marks_each: { type: 'string' }, marks_total: { type: 'number' }, instructions: { type: 'string' } }, required: ['name'] } } } },
    topic_weights: { type: 'array', items: { type: 'object', properties: { topic: { type: 'string' }, share: { type: 'number', description: 'Percent of marks (or questions)' } }, required: ['topic', 'share'] } },
    difficulty_mix: { type: 'object', properties: { easy: { type: 'number' }, medium: { type: 'number' }, hard: { type: 'number' } } },
    command_words: { type: 'array', items: { type: 'string' } },
    style_notes: { type: 'array', items: { type: 'string' }, description: '5-12 short notes on how questions are written here: wording, layout, units, traps, how working and answers are asked for, how marks are given.' },
  }, required: ['topic_weights', 'style_notes'] } },
  { name: 'save_chapters', description: 'Save the chapter structure of a book.', input_schema: CHAPTERS_SCHEMA },
  { name: 'save_book_questions', description: "Save the book's own practice questions.", input_schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: {
    question: { type: 'string', description: 'The question as printed (tidy broken scan text; at most 120 words; keep its data or table in short). If it shares a set-up, drawing, table or passage with other questions ("Questions 9 and 10 refer to..."), start with that set-up in words, with any drawing described in [square brackets], so the question makes sense on its own.' },
    picture_options: { type: 'boolean', description: 'true if its answer options A-D are drawings or pictures rather than words' },
    type: { type: 'string', enum: ['mcq', 'short', 'long', 'calculation', 'diagram', 'other'] }, marks: { type: 'integer', description: 'Marks printed for it; 0 if none.' },
    chapter: { type: 'integer', description: 'The number of the chapter it tests, from the list.' }, part: { type: 'string', description: 'The title of the part of that chapter it tests, copied from the list; empty if unsure.' } },
    required: ['question', 'type', 'marks', 'chapter', 'part'] } } }, required: ['questions'] } },
  { name: 'save_book_figures', description: 'Save the figures in a chapter of the book.', input_schema: { type: 'object', properties: { figures: { type: 'array', items: { type: 'object', properties: {
    page: { type: 'integer', description: 'PDF page number' }, number: { type: 'string', description: 'As printed, e.g. "Fig 2.12"; empty if none' },
    what: { type: 'string', description: 'What it shows, one short line' }, kind: { type: 'string', enum: ['micrograph', 'photo', 'diagram', 'apparatus', 'graph', 'table', 'other'] },
    redraw: { type: 'string', description: 'Everything needed to redraw it faithfully in line drawing: layout, shapes and where each part is, what the cells or parts look like (shape, size, stain colour), arrows, scale bar, magnification. Under 700 characters.' },
    labels: { type: 'array', items: { type: 'string' }, description: 'Each label as printed and what it points to, e.g. "cell wall -> the thin outer boundary between neighbouring cells"' },
    exercise: { type: 'boolean', description: 'true if it belongs to an exercise or checkpoint question' },
    table: { type: 'string', description: 'For a table, timeline or chart with values: the content as a Markdown table; else empty' } }, required: ['page', 'what', 'kind', 'redraw'] } } }, required: ['figures'] } },
  { name: 'save_quality', description: 'Save the quality check of a chapter\'s practice questions.', input_schema: { type: 'object', properties: {
    problems: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer' }, kind: { type: 'string', enum: ['wrong', 'trivia', 'doubtful', 'disguised', 'choices', 'repeat'] }, why: { type: 'string', description: 'Short reason, under 20 words.' } }, required: ['n', 'kind', 'why'] } },
    style: { type: 'integer', description: '0-100: how much the set looks like this book\'s own questions and its exam style.' },
    level: { type: 'string', description: 'One short sentence (under 25 words, no question numbers): does the set suit students at this level?' },
    missing: { type: 'array', items: { type: 'string' }, description: 'Up to 3 things the chapter teaches that the questions barely test (short phrases).' },
    advice: { type: 'array', items: { type: 'string' }, description: 'Up to 4 short rules for the question writer that would most raise the style score (e.g. "Keep stems under 25 words").' },
    restyle: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer' }, why: { type: 'string', description: 'What to change, under 20 words, e.g. "drop the story lead-in; ask directly"' } }, required: ['n', 'why'] }, description: 'EVERY correct question that does not read like the book\'s own exercise questions (a needless story or name, too wordy, weak or obviously wrong options, a different layout or command word from the book\'s, a picture the book would show is missing), up to 80. Be thorough: the style score must match this list, so if the style is under 90 most of the gap must be listed here. They will be rewritten.' } }, required: ['problems', 'style', 'level', 'missing', 'advice', 'restyle'] } },
  { name: 'save_idea', description: 'Save the key idea for one part of a chapter.', input_schema: { type: 'object', properties: {
    taught: { type: 'string', enum: ['yes', 'no', 'unsure'], description: 'yes: it teaches content a student could be tested on. no: it is only a heading with nothing under it, a contents page, or an exercise. Everything else in the book is testable: an opening story, timeline, summary, Key learning box, concept map or key terms list that repeats other parts is yes, with the key ideas it repeats in covered_by. unsure: you cannot tell from what you see (say why in why).' },
    covered_by: { type: 'array', items: { type: 'integer' }, description: 'Numbers of existing key ideas that already teach ALL of this part. Empty if none does fully.' },
    name: { type: 'string', description: 'A new key idea for this part in 2-6 words (fill it even when covered_by is not empty).' }, detail: { type: 'string', description: 'One sentence starting with a verb: what a student must be able to do.' },
    level: { type: 'integer', enum: [1, 2, 3, 4] }, why: { type: 'string', description: 'In one short sentence (under 30 words) for the admin: what this part teaches.' } }, required: ['taught', 'covered_by', 'name', 'detail', 'level', 'why'] } },
  { name: 'save_headings', description: 'Save the headings printed on these pages.', input_schema: { type: 'object', properties: { headings: { type: 'array', items: { type: 'object', properties: {
    page: { type: 'integer', description: 'The image number (1 = first image).' }, number: { type: 'string', description: 'The heading\'s number as printed (e.g. "2.5", "Chapter 3", "Practical 2.1"); empty if it has none.' },
    title: { type: 'string', description: 'The heading\'s words as printed, without the number.' }, level: { type: 'string', enum: ['chapter', 'section', 'sub'], description: 'chapter: the chapter title; section: a numbered section (2.1, 2.2) or the chapter\'s exercises / practicals / summary; sub: a smaller heading inside a section.' } },
    required: ['page', 'number', 'title', 'level'] } } }, required: ['headings'] } },
  { name: 'save_recipe', description: 'Save what a textbook chapter teaches, with your own teaching notes.', input_schema: RECIPE_SCHEMA },
  { name: 'save_snippets', description: 'Save short quick-look cards for the section.', input_schema: SNIPPETS_SCHEMA },
  { name: 'mark_essay', description: "Mark a student's writing against the rubric.", input_schema: MARK_ESSAY_SCHEMA },
];

const spend = require('./spend');
function newUsage() { return { calls: 0, input: 0, output: 0, cache_write: 0, cache_read: 0, usd: 0 }; }
function addUsage(acc, u, model) {
  if (!u) return;
  const p = PRICES[model];
  if (p && !acc) { const prompt = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), k = model.includes('haiku') && prompt > 100000 ? 5 : 1;
    require('./bookcost').add(k * ((u.input_tokens || 0) * p.input + (u.cache_creation_input_tokens || 0) * p.cache_write + (u.cache_read_input_tokens || 0) * p.cache_read + (u.output_tokens || 0) * p.output) / 1e6); }
  if (!acc) return;
  if (p) {
    // Haiku costs 5x more per token when a request's prompt is over 100k tokens.
    const prompt = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    const k = model.includes('haiku') && prompt > 100000 ? 5 : 1;
    const usd = k * ((u.input_tokens || 0) * p.input + (u.cache_creation_input_tokens || 0) * p.cache_write +
      (u.cache_read_input_tokens || 0) * p.cache_read + (u.output_tokens || 0) * p.output) / 1e6;
    acc.usd += usd; require('./bookcost').add(usd);
    spend.add(usd); // the server's own daily count for this family (lib/spend.js)
  }
  acc.calls++;
  acc.input += u.input_tokens || 0;
  acc.output += u.output_tokens || 0;
  acc.cache_write += u.cache_creation_input_tokens || 0;
  acc.cache_read += u.cache_read_input_tokens || 0;
}

// Images: a base64 JPEG string, or { data, label } to put a short text label before the image.
const imageBlocks = (images) => (images || []).flatMap((im) => {
  const data = String(typeof im === 'string' ? im : im.data).replace(/^data:image\/[a-z+]+;base64,/i, ''); // 28 Dec 2026: a data URL works too
  const block = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } };
  return typeof im === 'string' || !im.label ? [block] : [{ type: 'text', text: im.label }, block];
});

// 18 Dec 2026: SYSTEM is cached too: with the tool list in front of it (about 15k tokens) it is the same for every chapter
// and every feature, so it is paid for once every few minutes instead of with each new chapter.
async function callTool({ system, sectionBlock, instruction, toolName, maxTokens = 8000, usage, step = 'write', images, documents, force, temperature }) {
  const model = MODELS[step] || MODELS.write;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw httpError(500, 'The server has no ANTHROPIC_API_KEY set in Vercel.');
  const body = {
    model,
    max_tokens: maxTokens,
    // 1 Jan 2027: only the tool this call answers with (the whole list is ~31,000 tokens, paid again on every cold call)
    tools: TOOLS.some((t) => t.name === toolName) ? TOOLS.filter((t) => t.name === toolName) : TOOLS,
    // force: answer straight into the tool, with no thinking-out-loud first (long drafts could run out of room)
    tool_choice: force ? { type: 'tool', name: toolName } : { type: 'auto' },
    system: withLearner([
      { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: sectionBlock, cache_control: { type: 'ephemeral' } },
    ], usage && usage.learner),
    messages: [{
      role: 'user',
      content: [...(documents || []).map((d) => ({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d } })), ...imageBlocks(images), { type: 'text', text: `${system}\n\n${instruction}\n\nReturn your result by calling the ${toolName} tool.` }],
    }],
  };
  // temperature 0: the same input gives (nearly) the same answer, e.g. a book's chapters
  if (temperature !== undefined) body.temperature = temperature;
  for (let attempt = 0; attempt < 2; attempt++) {
    let data;
    try { data = await post(key, body); } catch (e) {
      if (body.temperature === undefined || !/temperature/i.test(e.message)) throw e;
      delete body.temperature; data = await post(key, body); // a model that won't take a temperature
    }
    addUsage(usage, data.usage, model);
    if (usage) usage.stop = data.stop_reason; // why the reply ended (e.g. max_tokens), for the admin's job report
    const block = (data.content || []).find((b) => b.type === 'tool_use' && b.name === toolName);
    if (block) return fixShapes(block.input, toolName);
  }
  throw Object.assign(httpError(502, 'The AI did not return a structured answer.'), { stop: usage && usage.stop }); // stop: why the last reply ended (28 Dec 2026)
}

// A plain text reply (the tutor). Same tools and system prompt as every other call, so the cached chapter is reused.
async function callText({ messages, maxTokens = 1200, usage, step = 'tutor', bare = true }) { // 1 Jan 2027: a text answer needs no tools
  const model = MODELS[step] || MODELS.write;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw httpError(500, 'The server has no ANTHROPIC_API_KEY set in Vercel.');
  // 1 Jan 2027: bare = no tool list sent (it is long, and a plain text answer doesn't need it; it made each short call ~10x dearer)
  const data = await post(key, { model, max_tokens: maxTokens, ...(bare ? {} : { tools: TOOLS, tool_choice: { type: 'none' } }), system: withLearner(messages.system, usage && usage.learner), messages: messages.list });
  addUsage(usage, data.usage, model);
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}
// Voice chat: the reply is read aloud by the browser, so it must sound like talking, not look like a page.
function voiceNote(v) {
  if (!['en', 'yue', 'fr', 'ja'].includes(v)) return '';
  return `\n\nVOICE CHAT: the student is talking to you out loud, and your reply will be read aloud by a computer voice. These rules replace the formatting rules above.
- Talk like a friendly tutor sitting next to them: 1-3 short sentences, under about 60 words. One idea at a time.
- No bullet points, bold, headings, tables, emoji, LaTeX or symbols. Say formulas, numbers and units in words ("H two O", "five metres per second").
- When it helps, end with one short question back, to keep the conversation going.
- Their words came through speech recognition: expect no punctuation and some misheard words. Work out what they most likely meant; if you really can't tell, ask them to say it again.` +
    (v === 'fr' ? `\n- Reply in natural spoken French, because a French voice will read it.` : v === 'ja' ? `\n- Reply in natural spoken Japanese (polite です/ます style, simple words), because a Japanese voice will read it.` : v === 'yue' ? `\n- Reply in natural spoken Hong Kong Cantonese (口語, e.g. 係、唔、嘅、啲、咁), not written Chinese, because a Cantonese voice will read it. English subject terms are fine where HK students would say them in English.` : `\n- Reply in English.`);
}
// Streams a reply from Claude: onText(words) is called as they arrive, so speech can start before the reply is
// finished. The model may also call one tool (toolName); its input comes back as action. Returns { text, action }.
async function streamText({ body, usage, onText, toolName }) {
  if (usage && usage.learner) body = { ...body, system: withLearner(body.system, usage.learner) };
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw httpError(500, 'The server has no ANTHROPIC_API_KEY set in Vercel.');
  let r;
  for (let attempt = 0; ; attempt++) {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, stream: true }),
    });
    if (r.ok) break;
    const t = await r.text();
    if ([429, 500, 529].includes(r.status) && attempt < 1) { await sleep(2000); continue; }
    throw httpError(502, `Claude API error ${r.status}: ${t.slice(0, 300)}`);
  }
  const dec = new TextDecoder(); const u = {};
  let buf = '', text = '', json = '', inTool = false;
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = ev.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      let d; try { d = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (d.type === 'message_start') Object.assign(u, d.message && d.message.usage);
      else if (d.type === 'content_block_start') inTool = !!(d.content_block && d.content_block.type === 'tool_use' && d.content_block.name === toolName);
      else if (d.type === 'content_block_delta' && d.delta) {
        if (d.delta.type === 'text_delta') { text += d.delta.text; if (onText) onText(d.delta.text); }
        else if (d.delta.type === 'input_json_delta' && inTool) json += d.delta.partial_json;
      } else if (d.type === 'message_delta' && d.usage) Object.assign(u, d.usage);
      else if (d.type === 'error') throw httpError(502, `Claude API error: ${(d.error && d.error.message) || 'stream failed'}`);
    }
  }
  addUsage(usage, u, body.model);
  let action = null;
  if (json) { try { action = JSON.parse(json); } catch (e) {} }
  return { text: text.trim(), action };
}
// Sends a streamed reply to the browser as lines of JSON: {"d": words} … then {"done": true, …result}.
function ndjson(res) {
  res.statusCode = 200;
  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-cache, no-transform');
  res.setHeader('x-accel-buffering', 'no');
  return (obj) => res.write(JSON.stringify(obj) + '\n');
}

// Like callText, but the model may also call one extra tool (e.g. the coach opening a screen in the app).
// Returns { text, action } where action is that tool's input, or null.
async function callTextWithAction({ messages, maxTokens = 1200, usage, step = 'tutor', tool, force = false }) {
  const model = MODELS[step] || MODELS.write;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw httpError(500, 'The server has no ANTHROPIC_API_KEY set in Vercel.');
  const data = await post(key, { model, max_tokens: maxTokens, tools: [tool], tool_choice: force ? { type: 'tool', name: tool.name } : { type: 'auto' }, system: withLearner(messages.system, usage && usage.learner), messages: messages.list });
  addUsage(usage, data.usage, model);
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  const call = (data.content || []).find((b) => b.type === 'tool_use' && b.name === tool.name);
  return { text, action: call ? call.input : null };
}
function systemBlocks(sectionBlock) { return [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }, { type: 'text', text: sectionBlock, cache_control: { type: 'ephemeral' } }]; }

// Stores the chapter in the cache with a tiny call, so parallel calls that follow read it cheaply.
async function warmCache({ sectionBlock, usage, step = 'write', toolName = step === 'check' ? 'answer_all' : 'save_questions' }) { // the tool the next call of that step sends, so the stored copy is reused
  const model = MODELS[step];
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw httpError(500, 'The server has no ANTHROPIC_API_KEY set in Vercel.');
  const data = await post(key, {
    model, max_tokens: 16, tools: TOOLS.filter((t) => t.name === toolName), tool_choice: { type: 'none' }, // the same one tool the next calls send (1 Jan 2027)
    system: withLearner([{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }, { type: 'text', text: sectionBlock, cache_control: { type: 'ephemeral' } }], usage && usage.learner),
    messages: [{ role: 'user', content: 'Reply with OK.' }],
  });
  addUsage(usage, data.usage, model);
}

let creditDown = false, flagSeen = false; // each server copy clears a banner left by another once it gets an answer
async function aiClearIfSet() { try { const f = (await require('./pilot').readFile('status/ai.json')).data; if (f && f.creditOutAt) aiFlag(null); } catch (e) {} }
function aiFlag(t) { try { require('./pilot').writeFile('status/ai.json', { creditOutAt: t, at: Date.now() }, t ? 'AI: credit ran out' : 'AI: working again').catch(() => {}); } catch (e) {} }
async function post(key, body) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.ok) { if (creditDown) { creditDown = false; aiFlag(null); } else if (!flagSeen) { flagSeen = true; aiClearIfSet(); } return r.json(); }
    const text = await r.text();
    // 30 Dec 2026 (Philip: the account ran out of credit and every check failed): the admin shows a red banner
    if (/credit balance/i.test(text)) { creditDown = true; aiFlag(Date.now()); }
    if ([429, 500, 529].includes(r.status) && attempt < 2) { await sleep(5000 * (attempt + 1)); continue; }
    throw httpError(502, `Claude API error ${r.status}: ${text.slice(0, 300)}`);
  }
}

// 19 Dec 2026: the model sometimes sends a list or object as JSON text ("[{...}]") instead of a real list; turn it
// back into the real thing wherever the tool's schema expects an array or object (top level and one level down)
function fixShapes(input, toolName) {
  const tool = TOOLS.find((t) => t.name === toolName), props = (tool && tool.input_schema && tool.input_schema.properties) || {};
  const fix = (v, sch) => { if (typeof v === 'string' && sch && (sch.type === 'array' || sch.type === 'object')) { const t = v.trim(); if (/^[\[{]/.test(t)) { try { return JSON.parse(t); } catch (e) { return sch.type === 'array' ? [] : {}; } } return sch.type === 'array' ? [] : {}; } return v; };
  if (!input || typeof input !== 'object') return input;
  for (const [k, sch] of Object.entries(props)) {
    input[k] = fix(input[k], sch);
    if (Array.isArray(input[k]) && sch.items && sch.items.properties) input[k] = input[k].map((it) => { if (it && typeof it === 'object') for (const [k2, s2] of Object.entries(sch.items.properties)) if (k2 in it) it[k2] = fix(it[k2], s2); return it; });
  }
  return input;
}
const D2 = require('./diagram2');
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

function sectionBlock(title, text) {
  return `<section title="${String(title || '').replace(/"/g, "'")}">\n${text}\n</section>`;
}

// DIAGRAMS (2 Dec 2026): the AI describes a picture as numbers in q.diagram; the app draws it (js/diagram.js).
// 28 Dec 2026 (Philip): science drawings (HK chemistry textbook style)
const SCI_DIAGRAM_RULES = `SCIENCE DRAWINGS: the app can draw these pictures from what you give in "diagram" (or, for a multiple-choice question whose four answers are drawings, in "option_diagrams": exactly 4, one per option, with options "A", "B", "C", "D" and the stem asking "Which diagram…"):
- atom: an electron diagram. shells = electrons in each shell, innermost first (e.g. [2, 8, 1]); symbol in the nucleus, or protons and neutrons to show "11p 12n" in the nucleus instead. Electrons are crosses (mark "dot" for dots).
- particles: boxes of particles (elements, compounds, mixtures; atoms and molecules). Each particle is 1-4 letters A-D, one letter per atom; joined letters are atoms bonded together ("AA" is a molecule of an element, "AB" a compound, "A" a single atom). key says what letters stand for when it matters.
- cell: an animal, plant or bacterial cell, with parts pointed to by labels. Use letters (X, Y, Z or P, Q) when the student must name or pick the parts; use names when the question is about something else. Parts: animal: membrane, cytoplasm, nucleus, mitochondrion, ribosome, rough_er, vacuole; plant: wall, membrane, cytoplasm, nucleus, chloroplast, vacuole, mitochondrion; bacterium: wall, membrane, cytoplasm, dna, ribosome.
- magnify: a cell drawn with a measured line ("4.2 cm on the diagram") and its magnification (×1400), for "calculate the actual size" or "calculate the magnification" questions. Choose sensible numbers (actual sizes: animal cells 10-30 μm, plant cells 20-100 μm, bacteria 1-5 μm) and use a different set each time.
Use a drawing whenever the chapter's own exercises would (electronic arrangements, the structure of an atom, element/compound/mixture, atoms and molecules, cell structure, magnification), roughly one question in three in such a chapter, and never in a chapter that doesn't teach these ideas. Wrong options in a pick-the-diagram question are believable mistakes (shells filled in the wrong order, too many electrons in the first shell, electrons equal to the mass number). The stem refers to the drawing and does not repeat it.
ATOMIC SYMBOLS: write a full atomic symbol as $\\ce{^{23}_{11}Na}$ (mass number on top, atomic number below).
MORE SCIENCE DRAWINGS (same "diagram" field). Use them whenever the chapter's own exercises would, with new content:
- svg: ANY other picture the question needs that none of the drawings above can show (30 Dec 2026, Philip: "you can draw anything"): a microscope view of cells (a round field of view; uneven cell outlines, stained nuclei, chloroplast dots), a specimen, an experiment set-up, a slide being prepared. Draw it yourself: { kind: "svg", svg: "<svg viewBox=\"0 0 400 300\">…</svg>", alt: "what it shows; X points to …" }. Textbook style: black outlines (stroke 1.5-2), light grey or pale fills, labels or letters as <text> at font-size 14 or more with thin pointer lines that end ON the part; nothing else drawn on top. Only shapes, paths and text: no images, scripts, links or styles. It must be correct: every label points at the right part, and it shows what the book describes. Prefer a drawing above when one fits.
- figure: a labelled textbook drawing. { kind: "figure", figure, parts: [{ part, label }] }. Label with letters (P, Q, R…) when the student must name or choose parts, with names when the question is about something else. Figures and their parts:
  heart: right_atrium, right_ventricle, left_atrium, left_ventricle, aorta, pulmonary_artery, vena_cava, pulmonary_vein, septum, valve, bicuspid_valve
  lungs: trachea, bronchus, bronchiole, alveoli, lung, diaphragm, rib, intercostal_muscle
  digestive: mouth, oesophagus, stomach, liver, gall_bladder, pancreas, small_intestine, large_intestine, rectum, anus
  eye: cornea, iris, pupil, lens, ciliary_muscle, suspensory_ligament, retina, fovea, blind_spot, optic_nerve, sclera, choroid
  ear: pinna, ear_canal, eardrum, ossicles, semicircular_canals, cochlea, auditory_nerve, eustachian_tube
  urinary: kidney, ureter, bladder, urethra, renal_artery, renal_vein, aorta, vena_cava
  flower: petal, sepal, anther, filament, stigma, style, ovary, ovule, receptacle
  leaf: cuticle, upper_epidermis, palisade_mesophyll, spongy_mesophyll, air_space, xylem, phloem, lower_epidermis, guard_cell, stoma
  plant: flower, leaf, stem, root, root_hair
  microscope: eyepiece, body_tube, revolving_nosepiece, objective_lens, stage, clip, diaphragm, mirror, coarse_focus, fine_focus, arm, base
  heating: test_tube, substance, holder, flame, bunsen_burner
  gas_collection: flask, reactants, delivery_tube, gas_jar, gas, water, trough
  filtration: filter_funnel, filter_paper, residue, filtrate, beaker
  distillation: thermometer, flask, mixture, heat, condenser, water_in, water_out, distillate
  titration: burette, tap, clamp, conical_flask, white_tile, stand
  chromatography: paper, solvent_front, spot, baseline, solvent, beaker
  electrolysis: anode, cathode, electrolyte, battery
  shadow: light_source, object, shadow, screen
- flow: food chains, food webs, life cycles, cycles and processes. { kind: "flow", layout: "chain" | "web" | "cycle", nodes: [{ id, label }], arrows: [[fromId, toId]] }. In food chains and webs arrows point from the eaten to the eater (the way energy flows).
- circuit: { kind: "circuit", series: [{ type, label? }] (on the main wire, 1-5), parallel?: [[parts…], [parts…]] (branches side by side, up to 4), voltmeters?: [{ across: label of a part }] }. Types: cell, battery, bulb, switch, switch_open, resistor, variable_resistor, ammeter, voltmeter, motor, buzzer, diode, led, fuse, ldr, thermistor, heater.
- forces: a free-body diagram. { kind: "forces", object: "box" | "ball", on: "ground" | "slope" | "hanging" | "none", angle? (slope, degrees), forces: [{ dir: "up" | "down" | "left" | "right" | "up_slope" | "down_slope" | "normal" | degrees, size?, label }] }.
- moments: a beam on a pivot. { kind: "moments", length, pivot (distance from the left end), unit?: "m" | "cm", loads: [{ at (from the left end), label, up? }] }.
- ray: { kind: "ray", setup: "convex" | "concave" | "mirror" | "block", f (focal length), u (object distance), h (object height), show_2f?, show_rays?, show_image? (false when the student must find the image), angle? (block: angle of incidence) }. The app works out the image from f and u.
- wave: { kind: "wave", type: "transverse" | "longitudinal", cycles?: 1-4, marks?: [{ what: "amplitude" | "wavelength" | "crest" | "trough" | "compression" | "rarefaction", label? }] }.
- magnet: { kind: "magnet", setup: "bar" | "attract" | "repel" | "solenoid" | "wire", poles?: ["N", "S", …] (left to right; "?" to hide one), current?: "in" | "out" (wire), lines?: false to hide the field lines }.
- energy: an energy profile. { kind: "energy", type: "exo" | "endo", reactants, products, ea?: label, dh?: label, catalysed? }.
- bonding: dot-and-cross. Ionic: { kind: "bonding", type: "ionic", ions: [{ symbol, shells: [2, 8], charge: "+" }, …], outer_only? }. Covalent (outer shells): { kind: "bonding", type: "covalent", molecule: H2 | Cl2 | O2 | N2 | HCl | H2O | NH3 | CH4 | CO2 }.
- periodic: part of the periodic table (groups I-0, periods 1-4). { kind: "periodic", upto?: 20 | 36, letters?: { "Na": "X" } (a letter instead of the symbol), highlight?: [symbols], hide?: [symbols] }.
- coord: a graph on axes (motion graphs, rates, enzyme activity, cooling curves). { kind: "coord", xmin, xmax, ymin, ymax, x_label, y_label, lines: [{ points: [[x, y]…], smooth? }], points?: [{ at, label }] }.`;
const DIAGRAM_RULES = `DIAGRAMS: the app can draw only these pictures, from numbers you give in "diagram":
- shape: polygons and lines with side labels ("8 cm", "?"), point labels (vertex letters, angle sizes such as "40°"), shading, an optional square grid and right-angle marks. Use it for area, perimeter, composite figures, shaded parts, angles in triangles and quadrilaterals, shapes on a grid.
- (bar models are for comparing or splitting quantities; a list of data values, e.g. pages read each day, goes in a table or a bar graph, not a bar model)
- model: the Singapore bar model (model method): bars split into equal units or parts, with braces for totals, parts and differences, "?" for the unknown. Use it for whole numbers, fractions, ratio, percentage and before-after word problems the way Singapore textbooks do.
- numberline: a number line with big and small ticks, numbers or your own tick labels (fractions, "?"), and arrows marking points.
- fraction: fraction bars of the same whole, cut into equal parts with some shaded (compare, equivalent fractions).
- clock: an analogue clock showing a time.
- measure: a ruler with an object, a measuring jug with liquid, a thermometer, or a weighing scale dial, showing a reading.
- dnl: a double number line (two quantities on parallel lines, e.g. cost and length) with matching marks and "?" for the unknown: unit rates, multiplying or dividing by decimals or fractions, percentages.
- column / longdiv: a sum in vertical form or a long division, with "?" boxes for missing digits.
- solid: a cuboid, joined cuboids (L-shapes), a triangular prism or a cylinder with measurements (volume, faces, edges). For a net, use shape: the flat faces as polygons, fold lines dashed.
- circle: a circle with its radius or diameter, cut into equal sectors or with a regular polygon inside.
- pie / band: a pie chart, or one or more 100% band graphs.
- placevalue: a place value chart with counters (or digits, show: "digits") in each column; hidden leaves a column as "?".
- Several shapes in one picture (e.g. copies of a triangle joined into a pattern, rectangles of unit squares on a grid) are just several polygons in one shape diagram.
- shape extras: dashed lines (heights, fold lines), angle arcs with sizes or letters, equal-side marks.
- bar / line: a bar graph or line graph with a title, axis labels, categories and values; "hidden" leaves values out for the student to find.
Rules: the stem refers to it ("The figure is made up of…", "The bar graph shows…") and does not repeat every number in it. Coordinates are in the question's units and agree with the labels (a side labelled 8 cm is 8 units long) unless not_to_scale is true. Every number the student needs is on the picture or in the stem; nothing needed is left out. Protractors, money, maps and pictures of objects cannot be drawn: write those questions without a picture.
MORE DRAWINGS (same "diagram" field):
- coord: a graph on axes. { kind: "coord", xmin, xmax, ymin, ymax, xstep?, ystep?, x_label?, y_label?, lines: [{ points: [[x, y], …], smooth?: true for a curve, dashed?, label? }], points?: [{ at: [x, y], label? }], grid? }. Give enough points for a curve (every whole number for a quadratic). Use it for straight-line and curve graphs, gradients, intercepts, solving equations graphically, travel graphs, conversion graphs.
- venn: { kind: "venn", sets: ["Tennis", "Swimming"] (2 or 3), regions: { A, B, C, AB, AC, BC, ABC, out } (numbers, letters like "x", or short lists), shade?: ["AB", …] }. A, B, C are the sets in order; "AB" is in A and B only; "out" is outside all.
- tree: a probability tree. { kind: "tree", branches: [{ label, p, branches?: [{ label, p, outcome? }] }] } (p as text: "0.3", "3/10", "x").
- boxplot: { kind: "boxplot", plots: [{ label?, min, q1, median, q3, max }] (1-3), axis_min, axis_max, step?, x_label? }.`;
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const pt2 = (p) => Array.isArray(p) && p.length >= 2 && fin(p[0]) && fin(p[1]) && Math.abs(p[0]) <= 1000 && Math.abs(p[1]) <= 1000;
// a diagram the app can draw, trimmed, or null
function cleanDiagram(d) {
  if (!d || typeof d !== 'object') return null;
  if (D2.KINDS.includes(d.kind)) return D2.clean(d); // 28 Dec 2026: the drawings in js/diagram2.js
  if (d.kind === 'dotgrid') return require('./gridcheck').cleanDotDiagram(d);
  const str = (x, n) => String(x ?? '').slice(0, n);
  if (d.kind === 'shape') {
    const shapes = (Array.isArray(d.shapes) ? d.shapes : []).slice(0, 8).map((s) => s && Array.isArray(s.points) && s.points.length >= 2 && s.points.length <= 24 && s.points.every(pt2) ? { points: s.points.map((p) => [p[0], p[1]]), shaded: !!s.shaded, ...(s.closed === false ? { closed: false } : {}), ...(s.dashed ? { dashed: true } : {}) } : null);
    if (!shapes.length || shapes.some((s) => !s)) return null;
    return { kind: 'shape', shapes,
      side_labels: (Array.isArray(d.side_labels) ? d.side_labels : []).filter((l) => l && pt2(l.from) && pt2(l.to) && l.text).slice(0, 16).map((l) => ({ from: [l.from[0], l.from[1]], to: [l.to[0], l.to[1]], text: str(l.text, 24) })),
      labels: (Array.isArray(d.labels) ? d.labels : []).filter((l) => l && pt2(l.at) && l.text).slice(0, 16).map((l) => ({ at: [l.at[0], l.at[1]], text: str(l.text, 24) })),
      angles: (Array.isArray(d.angles) ? d.angles : []).filter((a) => a && pt2(a.at) && pt2(a.from) && pt2(a.to)).slice(0, 8).map((a) => ({ at: [a.at[0], a.at[1]], from: [a.from[0], a.from[1]], to: [a.to[0], a.to[1]], text: str(a.text, 8) })),
      ticks: (Array.isArray(d.ticks) ? d.ticks : []).filter((t) => t && pt2(t.from) && pt2(t.to)).slice(0, 12).map((t) => ({ from: [t.from[0], t.from[1]], to: [t.to[0], t.to[1]], count: Math.max(1, Math.min(3, Math.round(t.count || 1))) })),
      grid: !!d.grid, right_angle_marks: !!d.right_angle_marks, not_to_scale: !!d.not_to_scale };
  }
  const n_ = (x, a, b) => fin(x) && x >= a && x <= b;
  if (d.kind === 'numberline') {
    if (!n_(d.start, -1e6, 1e6) || !n_(d.end, -1e6, 1e6) || !(d.end > d.start) || !(fin(d.step) && d.step > 0) || (d.end - d.start) / d.step > 60) return null;
    return { kind: 'numberline', start: d.start, end: d.end, step: d.step, minor: n_(d.minor, 0, 10) ? Math.round(d.minor) : 0,
      number_labels: ['all', 'ends', 'none'].includes(d.number_labels) ? d.number_labels : 'all',
      ...(Array.isArray(d.tick_labels) && d.tick_labels.length ? { tick_labels: d.tick_labels.slice(0, 61).map((x) => str(x, 8)) } : {}),
      points: (Array.isArray(d.points) ? d.points : []).filter((p) => p && n_(p.at, d.start, d.end) && p.text).slice(0, 6).map((p) => ({ at: p.at, text: str(p.text, 8) })) };
  }
  if (d.kind === 'fraction') {
    const fr = (Array.isArray(d.fractions) ? d.fractions : []).slice(0, 6);
    if (!fr.length || !fr.every((b) => b && n_(b.parts, 1, 24) && n_(b.shaded ?? 0, 0, b.parts))) return null;
    return { kind: 'fraction', fractions: fr.map((b) => ({ parts: Math.round(b.parts), shaded: Math.round(b.shaded || 0), label: str(b.label, 10) })) };
  }
  if (d.kind === 'clock') {
    if (!n_(d.hour, 0, 23) || !n_(d.minute, 0, 59)) return null;
    return { kind: 'clock', hour: Math.round(d.hour) % 12 || 12, minute: Math.round(d.minute) };
  }
  if (d.kind === 'measure') {
    if (!['ruler', 'jug', 'thermometer', 'scale'].includes(d.instrument) || !fin(d.min) || !fin(d.max) || !(d.max > d.min) || !(fin(d.step) && d.step > 0) || (d.max - d.min) / d.step > 40 || !n_(d.value, d.min, d.max)) return null;
    return { kind: 'measure', instrument: d.instrument, min: d.min, max: d.max, step: d.step, minor: n_(d.minor, 0, 10) ? Math.round(d.minor) : 0, value: d.value, unit: str(d.unit, 8),
      ...(d.instrument === 'ruler' && n_(d.start, d.min, d.value) ? { start: d.start } : {}), ...(d.label ? { label: str(d.label, 20) } : {}) };
  }
  const pt3 = (p) => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((v) => n_(v, -1000, 1000));
  if (d.kind === 'dnl') {
    const pts = (Array.isArray(d.points) ? d.points : []).filter((p) => p && n_(p.at, 0, 1e7)).slice(0, 8);
    if (!pts.length) return null;
    const end = n_(d.end, 0, 1e7) && d.end > 0 ? d.end : Math.max(...pts.map((p) => p.at));
    return { kind: 'dnl', top_label: str(d.top_label, 24), bottom_label: str(d.bottom_label, 24), end, ...(n_(d.step, 1e-9, 1e7) && end / d.step <= 40 ? { step: d.step } : {}),
      points: pts.filter((p) => p.at <= end).map((p) => ({ at: p.at, top: str(p.top, 10), bottom: str(p.bottom, 10) })) };
  }
  if (d.kind === 'column') {
    const lines = (Array.isArray(d.lines) ? d.lines : []).filter((l) => l && /^[\d.?□ ]{1,14}$/.test(String(l.text ?? ''))).slice(0, 10);
    if (lines.length < 2) return null;
    return { kind: 'column', lines: lines.map((l) => ({ text: String(l.text), ...(['+', '-', '−', '×'].includes(l.sign) ? { sign: l.sign } : {}), ...(l.rule ? { rule: true } : {}) })) };
  }
  if (d.kind === 'longdiv') {
    const ok = (x) => /^[\d.?□]{1,10}$/.test(String(x ?? ''));
    if (!ok(d.divisor) || !ok(d.dividend) || (d.quotient && !ok(d.quotient))) return null;
    return { kind: 'longdiv', divisor: String(d.divisor), dividend: String(d.dividend), quotient: String(d.quotient || ''),
      steps: (Array.isArray(d.steps) ? d.steps : []).filter((t) => t && ok(t.text)).slice(0, 10).map((t) => ({ text: String(t.text), ...(t.rule ? { rule: true } : {}), ...(n_(t.shift, 1, 10) ? { shift: Math.round(t.shift) } : {}) })) };
  }
  if (d.kind === 'solid') {
    const dims = d.dims && typeof d.dims === 'object' ? Object.fromEntries(['length', 'width', 'height', 'radius'].filter((k) => d.dims[k]).map((k) => [k, str(d.dims[k], 12)])) : {};
    if (d.shape === 'cylinder') return n_(d.radius, 1e-6, 1e4) && n_(d.height, 1e-6, 1e4) ? { kind: 'solid', shape: 'cylinder', radius: d.radius, height: d.height, dims } : null;
    if (d.shape === 'blocks') {
      const blocks = (Array.isArray(d.blocks) ? d.blocks : []).slice(0, 6);
      if (!blocks.length || !blocks.every((b) => b && ['x', 'y', 'z'].every((k) => n_(b[k], -1000, 1000)) && ['l', 'w', 'h'].every((k) => n_(b[k], 1e-6, 1000)))) return null;
      return { kind: 'solid', shape: 'blocks', blocks: blocks.map((b) => ({ x: b.x, y: b.y, z: b.z, l: b.l, w: b.w, h: b.h })),
        edge_labels: (Array.isArray(d.edge_labels) ? d.edge_labels : []).filter((e) => e && pt3(e.from) && pt3(e.to) && e.text).slice(0, 10).map((e) => ({ from: e.from.slice(0, 3), to: e.to.slice(0, 3), text: str(e.text, 12) })) };
    }
    if (!['cuboid', 'prism'].includes(d.shape) || ![d.length, d.width, d.height].every((v) => n_(v, 1e-6, 1e4))) return null;
    return { kind: 'solid', shape: d.shape, length: d.length, width: d.width, height: d.height, dims };
  }
  if (d.kind === 'circle') return { kind: 'circle', radius_label: str(d.radius_label, 12), show: ['radius', 'diameter', 'none'].includes(d.show) ? d.show : 'none',
    sectors: n_(d.sectors, 2, 24) ? Math.round(d.sectors) : 0, polygon: n_(d.polygon, 3, 12) ? Math.round(d.polygon) : 0,
    sector_labels: (Array.isArray(d.sector_labels) ? d.sector_labels : []).filter((l) => l && n_(l.angle, -360, 720) && l.text).slice(0, 12).map((l) => ({ angle: l.angle, text: str(l.text, 8) })) };
  if (d.kind === 'atom') {
    const sh = Array.isArray(d.shells) ? d.shells : [];
    if (sh.length < 1 || sh.length > 4 || !sh.every((v) => n_(v, 0, 18))) return null;
    return { kind: 'atom', shells: sh.map(Math.round), ...(d.symbol ? { symbol: str(d.symbol, 3) } : {}), ...(n_(d.protons, 1, 120) ? { protons: Math.round(d.protons) } : {}), ...(n_(d.neutrons, 0, 180) ? { neutrons: Math.round(d.neutrons) } : {}), ...(d.mark === 'dot' ? { mark: 'dot' } : {}) };
  }
  if (d.kind === 'particles') {
    const bx = (Array.isArray(d.boxes) ? d.boxes : []).slice(0, 4).map((b) => b && Array.isArray(b.particles) && b.particles.length >= 1 && b.particles.length <= 7 && b.particles.every((x) => typeof x === 'string' && /^[A-D]{1,4}$/.test(x)) ? { label: str(b.label, 14), particles: b.particles.slice() } : null);
    if (!bx.length || bx.some((b) => !b)) return null;
    return { kind: 'particles', boxes: bx, key: (Array.isArray(d.key) ? d.key : []).filter((k) => k && /^[A-D]$/.test(k.letter) && k.name).slice(0, 4).map((k) => ({ letter: k.letter, name: str(k.name, 22) })) };
  }
  if (d.kind === 'cell') {
    const PARTS = { animal: ['membrane', 'cytoplasm', 'nucleus', 'mitochondrion', 'ribosome', 'rough_er', 'vacuole'], plant: ['wall', 'membrane', 'cytoplasm', 'nucleus', 'chloroplast', 'vacuole', 'mitochondrion'], bacterium: ['wall', 'membrane', 'cytoplasm', 'dna', 'ribosome'] };
    if (!PARTS[d.cell]) return null;
    const seen = new Set(), parts = (Array.isArray(d.parts) ? d.parts : []).filter((p) => p && PARTS[d.cell].includes(p.part) && p.label && !seen.has(p.part) && seen.add(p.part)).slice(0, 6).map((p) => ({ part: p.part, label: str(p.label, 16) }));
    return parts.length ? { kind: 'cell', cell: d.cell, parts } : null;
  }
  if (d.kind === 'magnify') return n_(d.length_cm, 0.1, 30) && n_(d.magnification, 2, 1e7) ? { kind: 'magnify', length_cm: d.length_cm, magnification: d.magnification, outline: ['oval', 'round', 'long'].includes(d.outline) ? d.outline : 'oval' } : null;
  if (d.kind === 'placevalue') {
    const cols = Array.isArray(d.columns) ? d.columns.map((c) => str(c, 14)).slice(0, 8) : [], cnt = Array.isArray(d.counts) ? d.counts.slice(0, 8) : [];
    if (cols.length < 2 || cnt.length !== cols.length || !cnt.every((v) => n_(v, 0, 9))) return null;
    return { kind: 'placevalue', columns: cols, counts: cnt.map(Math.round), show: d.show === 'digits' ? 'digits' : 'counters', hidden: (Array.isArray(d.hidden) ? d.hidden : []).filter((i) => Number.isInteger(i) && i >= 0 && i < cols.length).slice(0, 2) };
  }
  if (d.kind === 'pie' || d.kind === 'band') {
    const cats = Array.isArray(d.categories) ? d.categories.map((c) => str(c, 20)) : [];
    if (cats.length < 2 || cats.length > 8) return null;
    if (d.kind === 'pie') { const v = Array.isArray(d.values) ? d.values : []; return v.length === cats.length && v.every((x) => n_(x, 0, 1e7)) && v.some((x) => x > 0) ? { kind: 'pie', title: str(d.title, 60), categories: cats, values: v } : null; }
    const bands = (Array.isArray(d.bands) ? d.bands : []).slice(0, 4);
    return bands.length && bands.every((b) => b && Array.isArray(b.values) && b.values.length === cats.length && b.values.every((x) => n_(x, 0, 1e7)) && b.values.some((x) => x > 0))
      ? { kind: 'band', title: str(d.title, 60), categories: cats, bands: bands.map((b) => ({ label: str(b.label, 12), values: b.values })) } : null;
  }
  if (d.kind === 'model') {
    const bars = (Array.isArray(d.bars) ? d.bars : []).slice(0, 6).map((b) => b && Array.isArray(b.parts) && b.parts.length && b.parts.length <= 12 && b.parts.every((p) => p && fin(p.size) && p.size > 0 && p.size <= 100000)
      ? { label: str(b.label, 16), parts: b.parts.map((p) => ({ size: p.size, text: str(p.text, 14), shaded: !!p.shaded })) } : null);
    if (!bars.length || bars.some((b) => !b)) return null;
    const braces = (Array.isArray(d.braces) ? d.braces : []).filter((b) => b && Array.isArray(b.rows) && b.rows.length && b.rows.every((r) => Number.isInteger(r) && r >= 0 && r < bars.length) && b.text && ['above', 'below', 'right'].includes(b.side)
      && (b.side === 'right' || (fin(b.start) && fin(b.end) && b.end > b.start))).slice(0, 8)
      .map((b) => ({ rows: [b.rows[0], b.rows[1] ?? b.rows[0]], ...(b.side === 'right' ? {} : { start: b.start, end: b.end }), text: str(b.text, 16), side: b.side }));
    return { kind: 'model', bars, braces };
  }
  if (d.kind === 'bar' || d.kind === 'line') {
    const cats = Array.isArray(d.categories) ? d.categories.map((c) => str(c, 36)) : [], vals = Array.isArray(d.values) ? d.values : [];
    if (cats.length < 2 || cats.length > 12 || vals.length !== cats.length || !vals.every((v) => fin(v) && v >= 0)) return null;
    return { kind: d.kind, title: str(d.title, 80), x_label: str(d.x_label, 50), y_label: str(d.y_label, 50), categories: cats, values: vals,
      hidden: (Array.isArray(d.hidden) ? d.hidden : []).filter((i) => Number.isInteger(i) && i >= 0 && i < cats.length).slice(0, 3) };
  }
  return null;
}
// the picture in words, for the checker, the marker and Buddy (they can't see the drawing)
function diagramText(d, withKey = true) {
  if (!d) return '';
  if (D2.KINDS.includes(d.kind)) return D2.text(d);
  const P = (p) => `(${p[0]}, ${p[1]})`;
  if (d.kind === 'atom') return `[Electron diagram drawn by the app${d.symbol ? ` of ${d.symbol}` : ''}${d.protons != null || d.neutrons != null ? `, nucleus labelled ${[d.protons != null ? `${d.protons}p` : '', d.neutrons != null ? `${d.neutrons}n` : ''].filter(Boolean).join(' ')}` : ''}: ${d.shells.length} shell${d.shells.length === 1 ? '' : 's'} with ${d.shells.join(', ')} electron${d.shells.length === 1 && d.shells[0] === 1 ? '' : 's'} (innermost first), electronic arrangement ${d.shells.join(',')}]`;
  if (d.kind === 'cell') return `[Drawing of ${d.cell === 'animal' ? 'an animal' : d.cell === 'plant' ? 'a plant' : 'a bacterial'} cell drawn by the app. Labelled parts: ${d.parts.map((p) => `"${p.label}" points to the ${p.part.replace('_', ' ')}`).join('; ')}]`;
  if (d.kind === 'magnify') return `[Drawing of a cell drawn by the app, with a line under it marked "${d.length_cm} cm on the diagram" and the magnification ×${d.magnification}]`;
  if (d.kind === 'particles') { const nm = Object.fromEntries((d.key || []).map((k) => [k.letter, k.name]));
    const desc = (p) => p.length === 1 ? `a single ${nm[p] || `${p} atom`}` : `a particle of ${p.length} bonded atoms (${p.split('').map((x) => nm[x] || x).join('-')})`;
    return ['[Particle diagram drawn by the app; each letter A-D is a different kind of atom, joined letters are bonded]', ...d.boxes.map((b, i) => `Box ${b.label || i + 1}: ${b.particles.map(desc).join('; ')}`)].join('\n'); }
  if (d.kind === 'shape') return ['[Figure shown to the student, drawn by the app' + (d.not_to_scale ? ', not to scale' : '') + (d.grid ? ', on a 1-unit square grid' : '') + ']',
    ...d.shapes.map((s, i) => `Shape ${i + 1}${s.shaded ? ' (shaded)' : ''}${s.closed === false ? ' (open line)' : ''}${s.dashed ? ' (dashed)' : ''}: ${s.points.map(P).join(' → ')}`),
    ...(d.side_labels || []).map((l) => `Side ${P(l.from)}–${P(l.to)} labelled "${l.text}"`),
    ...(d.labels || []).map((l) => `Label "${l.text}" at ${P(l.at)}`),
    ...(d.angles || []).map((a) => `Angle marked at ${P(a.at)} between the sides to ${P(a.from)} and ${P(a.to)}${a.text ? `: "${a.text}"` : ''}`),
    ...(d.ticks || []).map((t) => `Side ${P(t.from)}–${P(t.to)} has ${t.count} equal-length mark(s)`)].join('\n');
  if (d.kind === 'numberline') return `[Number line shown to the student from ${d.start} to ${d.end}, big ticks every ${d.step}${d.minor > 1 ? `, each gap cut into ${d.minor} small divisions` : ''}; ` +
    `${d.tick_labels ? `tick labels: ${d.tick_labels.join(', ')}` : `numbers shown: ${d.number_labels}`}]` + (d.points || []).map((p) => `\nArrow "${p.text}" at ${p.at}`).join('');
  if (d.kind === 'fraction') return '[Fraction bars shown to the student, all the same whole]\n' + d.fractions.map((b) => `${b.label || 'Bar'}: ${b.parts} equal parts, ${b.shaded} shaded`).join('\n');
  if (d.kind === 'clock') return `[Analogue clock shown to the student: the hands show ${d.hour}:${String(d.minute).padStart(2, '0')}]`;
  if (d.kind === 'measure') return `[${{ ruler: 'Ruler', jug: 'Measuring jug', thermometer: 'Thermometer', scale: 'Weighing scale dial' }[d.instrument]} shown to the student, ${d.min} to ${d.max} ${d.unit}, numbered every ${d.step}${d.minor > 1 ? ` with ${d.minor} small divisions between numbers` : ''}. ` +
    (d.instrument === 'ruler' ? `${d.label || 'An object'} goes from ${d.start ?? d.min} to ${d.value}` : `The reading shown is ${d.value}`) + ` ${d.unit}]`;
  if (d.kind === 'dnl') return `[Double number line shown to the student: top "${d.top_label}", bottom "${d.bottom_label}" (positions on the bottom scale, 0 to ${d.end})]\n` + d.points.map((p) => `At ${p.at}: top ${p.top || '(blank)'}, bottom ${p.bottom || '(blank)'}`).join('\n');
  if (d.kind === 'column') return '[Sum in vertical form shown to the student; ? = a box to fill]\n' + d.lines.map((l) => `${l.sign || ' '} ${l.text}${l.rule ? '\n  ----' : ''}`).join('\n');
  if (d.kind === 'longdiv') return `[Long division shown to the student: ${d.dividend} ÷ ${d.divisor}, quotient written as ${d.quotient || '(blank)'}; ? = a box to fill]` + (d.steps || []).map((t) => `\n  ${t.text}${t.rule ? ' (line under)' : ''}`).join('');
  if (d.kind === 'solid') {
    const lb = d.dims || {};
    if (d.shape === 'cylinder') return `[Cylinder shown to the student: radius ${d.radius}${lb.radius ? ` labelled "${lb.radius}"` : ''}, height ${d.height}${lb.height ? ` labelled "${lb.height}"` : ''}]`;
    if (d.shape === 'blocks') return '[Solid made of joined cuboids shown to the student (x right, y up, z back)]\n' + d.blocks.map((b, i) => `Block ${i + 1} at (${b.x}, ${b.y}, ${b.z}): ${b.l} long, ${b.w} deep, ${b.h} high`).join('\n') + (d.edge_labels || []).map((e) => `\nEdge (${e.from.join(', ')})–(${e.to.join(', ')}) labelled "${e.text}"`).join('');
    return `[${d.shape === 'cuboid' ? 'Cuboid' : 'Triangular prism'} shown to the student: length ${d.length}, width ${d.width}, height ${d.height}; labels: ${Object.entries(lb).map(([k, v]) => `${k} "${v}"`).join(', ') || 'none'}]`;
  }
  if (d.kind === 'circle') return `[Circle shown to the student${d.show !== 'none' ? `, its ${d.show} drawn${d.radius_label ? ` and labelled "${d.radius_label}"` : ''}` : ''}${d.sectors ? `, cut into ${d.sectors} equal sectors` : ''}${d.polygon ? `, with a regular ${d.polygon}-sided polygon inside` : ''}]` + (d.sector_labels || []).map((l) => `\nLabel "${l.text}" at ${l.angle}°`).join('');
  if (d.kind === 'placevalue') return `[Place value chart shown to the student (${d.show})]\n` + d.columns.map((c, i) => `${c}: ${(d.hidden || []).includes(i) ? (withKey ? `shown as ? (true value ${d.counts[i]})` : 'shown as ?') : d.counts[i]}`).join(', ');
  if (d.kind === 'pie') { const t = d.values.reduce((a, v) => a + v, 0); return `[Pie chart shown to the student${d.title ? `: "${d.title}"` : ''}; sector sizes]\n` + d.categories.map((c, i) => `${c}: ${d.values[i]} (${Math.round(1000 * d.values[i] / t) / 10}% of the circle)`).join('\n'); }
  if (d.kind === 'band') return `[Band graph(s) shown to the student${d.title ? `: "${d.title}"` : ''}, each bar is 100% with a 0-100 scale]\n` + d.bands.map((b) => { const t = b.values.reduce((a, v) => a + v, 0); return `${b.label || 'Bar'}: ` + d.categories.map((c, i) => `${c} ${Math.round(1000 * b.values[i] / t) / 10}%`).join(', '); }).join('\n');
  if (d.kind === 'model') return ['[Bar model shown to the student; part sizes are lengths along the bar]',
    ...d.bars.map((b, i) => `Row ${i} "${b.label}": ${b.parts.map((p) => `[${p.size}${p.text ? ` "${p.text}"` : ''}${p.shaded ? ' shaded' : ''}]`).join('')}`),
    ...(d.braces || []).map((b) => b.side === 'right' ? `Brace on the right of rows ${b.rows[0]}-${b.rows[1]}: "${b.text}"` : `Brace ${b.side} row ${b.side === 'above' ? b.rows[0] : b.rows[1]} from ${b.start} to ${b.end}: "${b.text}"`)].join('\n');
  const hid = new Set(d.hidden || []);
  return `[${d.kind === 'bar' ? 'Bar graph' : 'Line graph'} shown to the student${d.title ? `: "${d.title}"` : ''}; x: ${d.x_label || '-'}; y: ${d.y_label || '-'}]\n` +
    d.categories.map((c, i) => `${c}: ${hid.has(i) ? (withKey ? `not shown (true value ${d.values[i]})` : 'not shown') : d.values[i]}`).join('; ');
}

function questionForChecker(q, withKey, learner) {
  const lines = [...(q.fmtHow ? [`FORMAT THIS QUESTION MUST FOLLOW (the textbook's exercise, with new content): ${String(q.fmtHow).slice(0, 700)}`, '(Facts stated in this format line come from the book (often from its pictures, which are not in the section text): treat them as stated in the section.)'] : []), `Stated level: ${q.level} (${levelText(q.level, learner) || LEVELS[q.level]})`, `Type: ${q.type}`, ...(q.say ? [`(LISTENING: the app reads this aloud to the student, who does not see it written: «${String(q.say).slice(0, 200)}»)`] : []), ...(q.speak ? ['(SPEAKING: the student says the answer aloud and the phone turns it into text; mark the ideas and the English, not spelling or punctuation.)'] : []), ...(q.figure ? ['(The figure for this question is the attached image. The student sees it.)'] : []), '', ...(q.diagram ? [diagramText(q.diagram, withKey)] : []), q.stem || ''];
  if (q.type === 'mcq' || q.type === 'graph') {
    if (q.type === 'graph') {
      (q.graphs || []).forEach((g, i) => lines.push(`Graph ${'ABCD'[i]} (x: ${g.x_label}; y: ${g.y_label}): ${(g.points || []).map((p) => `(${p[0]}, ${p[1]})`).join(' ')}`));
    }
    (q.options || []).forEach((o, i) => lines.push(`${'ABCD'[i]}. ${o}`));
    (q.option_diagrams || []).forEach((d, i) => lines.push(`Drawing for option ${'ABCD'[i]}:\n${diagramText(d)}`));
    if (q.build && Array.isArray(q.build.cols)) lines.push(`(Build a sentence: the student taps one chunk in each row, and the sentence they build is compared with the options. Rows: ${q.build.cols.map((r, k) => `${k + 1}) ${r.join(' / ')}`).join('; ')})`);
    if (withKey) lines.push(`\nANSWER KEY: ${q.correct_option}`);
    if (withKey && q.explanation) lines.push(`EXPLANATION SHOWN AFTER ANSWERING: ${String(q.explanation).slice(0, 900)}`); // 1 Jan 2027
  } else {
    for (const p of q.parts || []) {
      // 2 Jan 2027: the marks go in a field note, not "(2 marks)" after the prompt: the checker took that for marks written
      // into the question text and failed the question as not phone friendly (most English reading sets were lost this way)
      lines.push(`${p.label} ${p.prompt}   [field, not shown in the text: ${p.marks} mark${p.marks === 1 ? '' : 's'}]${Array.isArray(p.options) ? ` — choose one of: ${p.options.join(' | ')}` : ''}`);
      if (withKey) lines.push('   KEY: ' + (p.mark_scheme || []).join(' | '));
    }
    if (withKey && q.explanation) lines.push(`EXPLANATION SHOWN AFTER ANSWERING: ${String(q.explanation).slice(0, 900)}`); // 1 Jan 2027
    if (q.type === 'essay' && withKey) (q.rubric || []).forEach((r) => lines.push(`RUBRIC ${r.criterion} (${r.marks}): ${r.descriptor}`));
  }
  return lines.join('\n');
}

// Mentions of textbook figures/tables/pages the student can't see ("Figure 7.2", "Table 3", "p. 45", 「圖 7.2」, 「第 45 頁」).
const REF = /\b(?:fig(?:ure)?s?\.?|tables?|diagrams?|photos?|images?|charts?|graphs?|pages?|pp?\.|examples?|activit(?:y|ies)|exercises?)\s*\d+[a-z]?(?:[.\-–]\d+)*\b|(?:圖|表|頁|例題|練習)\s*[0-9０-９一二三四五六七八九十]+(?:\s*[.\-．]\s*[0-9]+)*|第\s*[0-9０-９]+\s*頁/i;
function missingRef(q) {
  const texts = [q.stem, ...(q.options || []), ...(q.parts || []).map((p) => p && p.prompt)].filter(Boolean).map(String);
  for (const t of texts) {
    const m = t.match(REF);
    if (!m) continue;
    // "Table 1" is fine when the stem itself gives a table
    if (/^tables?\b/i.test(m[0]) && /\|.*\|/.test(q.stem || '')) continue;
    return m[0];
  }
  return '';
}

// Compare without any spaces, so Chinese text (where PDF spacing is unreliable) matches too.
const norm = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

function quoteFound(quote, text) {
  const W = (x) => (String(x || '').normalize('NFKC').toLowerCase().match(/[a-z0-9\u3400-\u9fff]+/g) || []), qw = W(quote), tw = W(text);
  if (qw.length < 4) return false;
  const have = new Set(tw), long = qw.filter((w) => w.length > 2), found = long.filter((w) => have.has(w)).length;
  if (!long.length || found / long.length < 0.75) return false;
  const T = ' ' + tw.join(' ') + ' ';
  for (let i = 0; i + 3 <= qw.length; i++) if (T.includes(' ' + qw.slice(i, i + 3).join(' ') + ' ')) return true;
  return false;
}
function formatProblems(q, text, opts) {
  const problems = [];
  if (q.type === 'mcq' || q.type === 'graph') {
    if (!Array.isArray(q.options) || q.options.length !== 4 || !'ABCD'.includes(q.correct_option || '?')) {
      problems.push('MCQ must have 4 options and a correct option A-D');
    }
    if (q.type === 'graph' && (!Array.isArray(q.graphs) || q.graphs.length !== 4 ||
        q.graphs.some((g) => !Array.isArray(g.points) || g.points.length < 3 || g.points.some((p) => !Array.isArray(p) || p.length < 2 || !p.every(Number.isFinite))))) {
      problems.push('graph question needs 4 graphs with at least 3 numeric points each');
    }
  } else {
    if (!Array.isArray(q.parts) || !q.parts.length) problems.push('no parts');
    if (q.type === 'essay') {
      if (!Array.isArray(q.rubric) || q.rubric.length < 2 || q.rubric.some((r) => !r.criterion || !(r.marks > 0))) problems.push('essay needs a rubric');
    } else for (const p of q.parts || []) {
      if (!Array.isArray(p.mark_scheme) || p.mark_scheme.length < p.marks) problems.push(`part ${p.label}: fewer mark points than marks`);
    }
  }
  if (q.figure && !q.figure.src) { // 28 Dec 2026: a book figure published with the book (src) is shown whole: no box
    const b = q.figure.box;
    if (!Array.isArray(b) || b.length !== 4 || !b.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) || b[2] - b[0] < 0.08 || b[3] - b[1] < 0.05) problems.push('figure box invalid');
  }
  const ref = missingRef(q);
  if (ref) problems.push(`refers to something the student cannot see: "${ref}"`);
  // 2 Jan 2027 (Philip: "use common English names"): a Chinese given name or surname is sent back
  { const cn = JSON.stringify([q.stem, q.say, q.options, (q.parts || []).map((p) => [p.prompt, p.mark_scheme]), q.explanation]).match(/\b(Mei|Ming|Ying|Ling|Wing|Kwok|Siu|Tsz|Hei|Wai|Chun|Yin|Yan|Lok|Lam|Chan|Wong|Cheung|Leung|Lau|Tsang|Fung|Yip|Chow|Ho Yin|Ho Man|Ka Ho|Ka Wai|Chi Ho)\b/);
    if (cn && opts && opts.lang) problems.push(`uses a Chinese name ("${cn[1]}"): use a common English name`); }
  // 28 Dec 2026 (Philip: a third of a scanned Biology unit's questions were thrown out for this): the section text of a
  // scanned book is read from pictures and full of small slips (broken words, stray marks), so an exact match fails even
  // when the quote is right. A quote counts when it's found exactly, or when most of its words are in the section and at
  // least 3 of them appear there in a row.
  const quote = norm(q.source_quote);
  if (quote && !(opts && opts.lang) && !norm(text).includes(quote) && !quoteFound(q.source_quote, text)) problems.push('source quote not found in the section'); // 1 Jan 2027: not for language books (new example sentences are allowed)
  return problems;
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

// Every request must carry the access code, so strangers cannot spend your API credit.
async function checkAccess(req) {
  const expected = process.env.PREPBUDDY_ACCESS_CODE;
  const pilot = require('./pilot');
  if (!expected && !pilot.pilotOn()) return; // no code set in Vercel and no pilot: open to anyone with the link
  const admin = process.env.ADMIN_PASSWORD;
  if (admin && (req.headers['x-admin-password'] || '') === admin) return; // the admin page can always use the AI
  const got = String(req.headers['x-access-code'] || '').trim();
  if (expected && got.toLowerCase() === expected.trim().toLowerCase()) return spend.enter('SHARED'); // the shared code: one daily cap for all its users
  { const c = await pilot.checkCode(got); if (c && !pilot.removedNow(c)) return spend.enter(c); } // a pilot family's own code (unless removed)
  throw httpError(401, 'Wrong access code.');
}

function handler(fn) {
  return async (req, res) => {
    res.setHeader('content-type', 'application/json');
    try {
      if (req.method !== 'POST') throw httpError(405, 'Use POST.');
      await checkAccess(req);
      await spend.gate();
      const body = await readJson(req);
      // Chinese and Japanese say as much in 60 characters as English does in 200.
      // 23 Dec 2026: tap-a-word meanings and reward ideas send no chapter, so they skip the chapter-length check
      if (!body.define && !body.rewardIdeas && (typeof body.text !== 'string' || body.text.length < (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(body.text.slice(0, 400)) && (body.text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length > body.text.length / 3 ? 60 : 200))) throw httpError(400, 'Not enough text in this chapter.');
      if (typeof body.text === 'string' && body.text.length > MAX_TEXT) body.text = body.text.slice(0, MAX_TEXT);
      const usage = attachLearner(newUsage(), body);
      // body.stream: send the reply's words as they are written (fn gets an emit function to call with them)
      const write = body.stream ? ndjson(res) : null;
      const out = await fn(body, usage, write ? (t) => write({ d: t }) : null);
      if (write) return res.end(JSON.stringify({ done: true, ...out, usage }) + '\n');
      res.statusCode = 200;
      res.end(JSON.stringify({ ...out, usage }));
    } catch (e) {
      if (res.headersSent) return res.end(JSON.stringify({ error: e.message || 'Server error' }) + '\n');
      res.statusCode = e.status || 500;
      res.end(JSON.stringify({ error: e.message || 'Server error' }));
    }
  };
}

// How PrepBuddy works, for the coach and the question tutor when students ask how to use the app.
const APP_GUIDE = `Menu: Today, Books, Practice, Progress, Settings. On phones the menu is at the bottom; on laptops on the left.
- Today: their school tests (name, date, chapters) with how ready they are for each, and a big "Let's do what's next" button that starts the next step. "My plan to reach 100%" shows every step to the test. To add a test: Today → + Add a test.
- Adding a textbook: Books → "Add a textbook" opens the textbook library. Search by title, subject or the book code, then tap "Add to my textbooks". If a book isn't in the library, ask whoever gave them PrepBuddy to add it; families can't upload books themselves yet.
- A book's page (tap a cover on Books): the book's % ring, "Get me closer to 100%" (starts the next best step for the whole book), and the list of chapters with each one's % and stage. Tick chapters to master just those (a bar appears: "Master … →" shows the plan, then Start). Tap a chapter's name for its options: Master it, Reading, Chapter test (aim for 80%+), Revision notes, Flashcards.
- During a question: the chat beside it explains the question or gives hints without giving the answer away. After a set, wrong answers can be fixed straight away ("Fix") and they go in the Mistake book.
- Practice tab: Mistake book (every question not yet right; get it right again and it's fixed), Mock exam (timed, school-test style), Homework help, Dictation 默書, Writing.
- Progress tab: chapter scores, tests and mock exams, and the Weekly report for parents (shared as a link, e.g. on WhatsApp).
- Stars (switch in Settings): stars for practising, badges, and the Star shop where rewards set by parents are approved with a parent PIN.
- Settings: language (English / 中文), the child's name, stars on/off. Progress is saved on this device, so the same browser/device should be used.
- Homework help (Practice → Homework help): photograph school homework or a worksheet (up to 6 pages); Buddy helps with hints and checking, without giving answers to copy.
- PrepBuddy is test prep, like a private tutor: practice sets, chapter tests and mock exams from the child's own textbook. A new chapter starts with a short lesson on its key ideas (step by step, a check question after each; the child can skip it if they understood it in class). If a first practice set goes badly and the lesson was skipped, the plan brings the lesson back before more practice. Lessons add no %. If a child doesn't understand something, explain it yourself, briefly and simply, then suggest the chapter's lesson or practice.
- Writing (Practice → Writing 寫作): use a school task, a photo of it, or a Buddy-written task; type it or photograph the handwritten pages. Kind feedback with strengths and the top fixes, then redraft and see what improved.
- 默書 / Dictation (Practice → Dictation): add a word or sentence list (type it, or read it from a photo), choose Cantonese, Putonghua or English; the app reads each item aloud, the child writes and checks. Missed items come first next time.
- Plans: Standard and Pro. Families start with a free trial. Settings → Your plan shows the plan; payments aren't on yet.
- When asked, you can add school tests, dictations (with the words they gave you) and a weekly study-time reminder: they appear as a card under your reply and are only saved when the parent ticks them and taps Add. You cannot change or delete existing tests, set other kinds of reminders, or send messages.
- Voice: the Talk button lets them speak to you; works best in Chrome, Edge or Safari.`;

module.exports = { MATH_STEPS, ADULT_RULES, isAdult, spendGate: () => spend.gate(),
  APP_GUIDE, attachLearner, levelText,
  HAND_RULES, langNote, replyLang, kindNote, primaryEnRules, KIND_RULES, MARK_KIND, ESSAY_RULES, MODELS, MARK_RULES, LEVELS, GEN_SYSTEM, VERIFY_SYSTEM, FIGURE_RULES, QUESTION_SCHEMA, BLIND_SCHEMA, VERIFY_SCHEMA,
  missingRef, DIAGRAM_RULES, SCI_DIAGRAM_RULES, cleanDiagram, diagramText, TOOLS, callTool, callText, callTextWithAction, streamText, ndjson, systemBlocks, voiceNote, warmCache, sectionBlock, questionForChecker, formatProblems, handler, httpError, checkAccess, readJson, newUsage,
};
