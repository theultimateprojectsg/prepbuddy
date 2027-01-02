// 2 Jan 2027 (Philip: "From all your reviews you will remember the mistakes so later on when we create more units it won't be a problem again right?")
// The mistakes three independent reviews of Longman 4A Units 1-2 kept finding, turned into rules the writer follows and the checker enforces.
const LESSONS = [
  'ONE RIGHT ANSWER: try every wrong option in the sentence; if one also works (e.g. "and" in a negative sentence, "neither ... nor", "boring" beside "silly", "in the middle" with four events), replace it. A question must not depend on a fact the text never gives (e.g. when someone enrols, an activity the table never records).',
  'NO GIVE-AWAYS: the stem or text must not contain the answer or its word family (a stage direction "(in a sad voice)" when asking how he feels; "newspaper" when spelling "news"; a quote repeating the post\'s key word; the key repeating a word from the stem). The right option must not be the only one of its kind (the only noun, the only long one).',
  'TEXTS MAKE SENSE: in a play, post, dialogue or TV guide, check times, days, names, who says what and what each line answers; no character contradicts themselves or the setting (lunch in the afternoon, a kite with no wind, a plan nobody made); no unsafe acts (diving in the shallow end).',
  "THE BOOK'S WORDS: use the unit's own terms (cookery programme, game show, the news, I like ... I think they're ...), not near-synonyms (cooking show, quiz show, enjoy, dull); never copy the book's own sentences word for word.",
  'MARKS MATCH THE TASK: one mark per idea the question asks for; ask for exactly what the mark scheme marks (three sentences for 3 marks; "use because" if the reason must use because); accept every correct form (times without a colon, singular/plural programme types, any fitting stage direction, any pronoun when a name gives no gender).',
  'EXPLANATIONS: quote the options\' words, never a letter or a position (the app shuffles them); say what each wrong option gets wrong; after ANY change to a question (an option, a word, a name), re-read the whole question and its explanation and mark scheme: a word swapped in one place can break a sentence elsewhere.',
  'VARIETY: no two questions with the same frame, names or setting; the false statement in a True/False set moves between (a), (b) and (c).',
];
const LANG_LESSONS = `LESSONS FROM REVIEWING THIS APP'S ENGLISH QUESTIONS (apply to every question):\n- ${LESSONS.join('\n- ')}`;
module.exports = { LESSONS, LANG_LESSONS };
