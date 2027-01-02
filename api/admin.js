// POST /api/admin   — the admin page publishes library books here. Files are saved to the GitHub repo
// in ONE commit, and Vercel then redeploys the site with the book in the library.
// Vercel environment variables: ADMIN_PASSWORD, GITHUB_TOKEN (fine-grained, Contents: read & write on this repo),
// optional GITHUB_REPO (default theultimateprojectsg/prepbuddy) and GITHUB_BRANCH (default main).
//
// actions:
//   { action: 'draw_look', title, subject, level, text, images } -> { uses, cant }  drawings a chapter's pages use (28 Dec 2026)
//   { action: 'ref_list' | 'ref_get' | 'ref_read' | 'ref_profile' | 'ref_save' | 'ref_remove' }  the private reference shelf (lib/refs.js)
//   { action: 'check' }                                  -> { ok, github }
//   { action: 'job_start', id, units?, pending?, replace?, per?, rounds? } -> { job }  per = questions per chapter (rounds of the book's usual set, up to 4); counts = { unit id: questions } (28 Dec 2026: longer chapters get more; up to 6 rounds, the last cut short)   writes + checks questions on the server (18 Dec 2026)
//   { action: 'lesson_start', id, units? }               -> { job }   writes chapter lessons on the server; they wait for approval
//   { action: 'lessons', id, sha, note? }                -> { ok }    saves library/<id>/lessons.json (approvals)
//   { action: 'job_status', job }                        -> progress per chapter; adds the questions to the bank once all are done
//   { action: 'blob', content (base64) }                 -> { sha }      one file at a time (keeps requests small)
//   { action: 'publish', entry, files: [{ path, sha }] } -> { ok, commit } adds/replaces the book in library/catalog.json
//   { action: 'update', id, changes }                    -> { ok, commit } edits a book's details in the catalog
//   { action: 'bank', id, sha, count }                  -> { ok, commit } publishes a book's starter question bank (questions.json)
//   { action: 'remove', id }                             -> { ok, commit } takes a book out of the library (and deletes its files)
//   { action: 'reports' }                                -> { reports, stats } questions students flagged (newest first) + totals of checked ones
//   { action: 'resolve', path, sha, verdict }            -> { ok }        'right' (question was bad) or 'fine'; moves it to reports/done/

const REPO = () => process.env.GITHUB_REPO || 'theultimateprojectsg/prepbuddy';
const BRANCH = () => process.env.GITHUB_BRANCH || 'main';
const CATALOG = 'library/catalog.json';
// Who can find a library book: true = every family, a list of family codes = only those families, false = nobody.
const famVal = (v) => (Array.isArray(v) ? ((a) => (a.length ? a : false))([...new Set(v.map((c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean))].slice(0, 300)) : !!v);
const { listReports, resolveReport } = require('../lib/github');

function err(status, message) { const e = new Error(message); e.status = status; return e; }

async function gh(path, opts = {}) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw err(500, 'GITHUB_TOKEN is not set in Vercel.');
  const r = await fetch(`https://api.github.com/repos/${REPO()}${path}`, {
    method: opts.method || 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'prepbuddy-admin' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await r.text();
  let data = {}; try { data = JSON.parse(text); } catch (e) {}
  if (!r.ok) throw err(502, `GitHub ${r.status}: ${(data && data.message) || text.slice(0, 200)}`);
  return data;
}

// Read the current catalog, change it, and commit the change together with any new/deleted files.
async function commitWith({ change, files = [], deletePrefix = null, message }) {
  const ref = await gh(`/git/ref/heads/${BRANCH()}`);
  const head = ref.object.sha;
  const commit = await gh(`/git/commits/${head}`);
  const baseTree = commit.tree.sha;
  const cur = await gh(`/contents/${CATALOG}?ref=${head}`);
  const catalog = JSON.parse(Buffer.from(cur.content, 'base64').toString('utf8'));
  const next = change(catalog);
  const catBlob = await gh('/git/blobs', { method: 'POST', body: { content: JSON.stringify(next, null, 1) + '\n', encoding: 'utf-8' } });
  const tree = [{ path: CATALOG, mode: '100644', type: 'blob', sha: catBlob.sha }, ...files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', sha: f.sha }))];
  if (deletePrefix) {
    const all = await gh(`/git/trees/${baseTree}?recursive=1`);
    for (const t of all.tree || []) if (t.type === 'blob' && t.path.startsWith(deletePrefix)) tree.push({ path: t.path, mode: '100644', type: 'blob', sha: null });
  }
  const newTree = await gh('/git/trees', { method: 'POST', body: { base_tree: baseTree, tree } });
  const newCommit = await gh('/git/commits', { method: 'POST', body: { message, tree: newTree.sha, parents: [head] } });
  await gh(`/git/refs/heads/${BRANCH()}`, { method: 'PATCH', body: { sha: newCommit.sha } });
  return newCommit.sha;
}

const safeId = (s) => /^[a-z0-9][a-z0-9-]{1,40}$/.test(String(s || ''));

// WhatsApp number: digits only, with country code (Hong Kong 852 added to 8-digit local numbers).
function phoneOf(v) { let d = String(v || '').replace(/[^0-9]/g, '').slice(0, 15); if (d.length === 8) d = '852' + d; return d || null; }

// ---------- 18 Dec 2026: question-writing jobs that run on the server ----------
// The admin taps "Make more" / "Replace all" / starter questions; the server writes and checks every chapter by itself
// (all chapters at the same time) and adds the passing questions to the book's bank, so the page can be closed.
// Progress is kept in the private pilot repo (jobs/<job>/<chapter>.json); the admin page only reads it.
const pilot = require('../lib/pilot');
const STARTER = [{ level: 1, type: 'mcq' }, { level: 2, type: 'mcq' }, { level: 3, type: 'mcq' }, { level: 2, type: 'short' }];
const STARTER_PEN = [{ level: 1, type: 'mcq' }, { level: 2, type: 'mcq' }, { level: 2, type: 'short' }, { level: 3, type: 'structured' }];
const STARTER_ADULT = [{ level: 1, type: 'mcq' }, { level: 2, type: 'mcq' }, { level: 3, type: 'mcq' }, { level: 3, type: 'short' }, { level: 4, type: 'mcq' }, { level: 4, type: 'short' }]; // 18 Dec 2026: adult books, half apply/analyse
const starterItems = (e) => require('../lib/claude').isAdult(e.level) ? STARTER_ADULT : (e.kind === 'language' && (e.lang || 'en') === 'en' && /^P[1-6]$/i.test(String(e.level || '').trim()) ? STARTER_PEN : STARTER);
// 1 Jan 2027 (Philip: textbook text pasted in as a "question"): 25+ words in a row from the chapter in the stem, or a stem that says its passage is from the textbook
// 2 Jan 2027 (Philip took off the copied "dictionary definitions of 'work'" question; the writer wrote it again): choices or
// parts copied from the book's own exercise. 3+ seven-word runs from the chapter in the choices and part prompts.
// 2 Jan 2027: the exercise kinds of a unit's formats (library/<book>/formats.json) and the question types they are written as
const FMT_TYPE = { tap: 'mcq', build: 'mcq', listen: 'mcq', tf: 'structured', speak: 'short', short: 'short', structured: 'structured', essay: 'essay' };
const fmtNorm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
// 2 Jan 2027: the runs of 5 words a question shares with its format's model question, leaving out the asking lines and
// instructions that every question of the format shares ("Who do you think says this?", "Correct the false sentence.")
const MWORDS = (t) => String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
function modelText(o) { const lines = []; const add = (t) => String(t || '').split('\n').forEach((l) => { l = l.trim(); if (l && !/\?\s*$/.test(l) && !/^(read|look at|listen|choose|build|tap|say|write|correct|fill|complete)\b/i.test(l) && !/\||=/.test(l) && !/^\s*(?:[-•*]\s*)?(time|fee|fees|date|dates|day|bring|note|remarks?|venue|price)\s*:/i.test(l)) lines.push(l); }); // not tables, keys or a notice's fields
  add(o.stem); (o.options || []).forEach((x) => { if (MWORDS(x).length >= 5) add(x); }); return lines.join('\n'); }
function modelCopy(q, model, shape) { let m; try { m = typeof model === 'string' ? JSON.parse(model) : model; } catch (e) { return []; }
  const grams = (t) => { const out = new Set(); String(t).split('\n').forEach((l) => { const w = MWORDS(l); for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(' ')); }); return out; };
  const a = grams(modelText(m)), b = grams(modelText(q)), sh = grams(MWORDS(shape || q.fmtHow || '').join(' ')); const hit = [...b].filter((g) => a.has(g) && !sh.has(g)); return hit.length >= 2 ? hit : []; } // words the book's exercise itself uses are fine; one shared 5-word phrase is allowed (everyday words)
function fmtOK(q) { // a build question whose right answer can really be built; listening and speaking with what they need
  if (!q) return true;
  if ((q.parts || []).some((p) => /correct the false sentences?\s+(in|of|for)\s*\(?[a-z0-9]\)?/i.test(String(p.prompt || '')))) return false; // 2 Jan 2027: a correction part must not say which one is false
  if (!q.fmt) return true;
  if (q.fmtPic && !q.diagram) return false; // a picture format without its drawing
  if (q.fmtModel && modelCopy(q, q.fmtModel).length) return false; // 2 Jan 2027 (Philip: "Fun Time Kids"): wording copied from the model question
  if (q.type === 'structured' && (q.parts || []).length > 4) return false; // 2 Jan 2027 (Philip: "6 marks, is it too long"): at most 4 parts
  if (q.fmtKind === 'listen' && !q.say) return false;
  if (q.fmtKind === 'build' && !q.build) return false;
  if (q.fmtKind === 'tf' && !(q.parts || []).some((p) => Array.isArray(p.options) && p.options.length === 2)) return false;
  if (q.build) { const rows = q.build.cols, right = fmtNorm((q.options || [])['ABCD'.indexOf(q.correct_option)]); if (!right) return false;
    let opts = ['']; for (const r of rows) { opts = opts.flatMap((x) => r.map((w) => `${x} ${w}`)); if (opts.length > 400) return false; }
    if (!opts.some((x) => fmtNorm(x) === right)) return false; }
  return true;
}
function copiedExercise(q, runs7) { // the asking sentences (ending in ?) and the choices: 7+ words in a row from the book's text
  const asks = [q.stem, ...(q.parts || []).map((p) => p && p.prompt)].join(' \n ').match(/[^.!?\n]*\?/g) || [];
  const w7 = (t) => { const w = (String(t).toLowerCase().match(/[a-z0-9']+/g) || []).map((x) => x.replace(/^'+|'+$/g, '')).filter(Boolean); let hit = 0; for (let i = 0; i + 7 <= w.length; i++) if (runs7.has(w.slice(i, i + 7).join(' '))) hit++; return hit; };
  if (asks.some((a) => w7(a) >= 2)) return true;
  return w7([...(q.options || []), ...(q.parts || []).flatMap((p) => (p && p.options) || [])].join(' . ')) >= 3; }
function pasted(q, runs) { const st = String(q.stem || ''); if (/\b(passage|extract|text|paragraph)\b[^.]{0,30}\b(is )?(taken )?from (the|your) (text)?book\b/i.test(st)) return true;
  const w = st.toLowerCase().match(/[a-z0-9']+/g) || []; let hit = 0; for (let i = 0; i + 10 <= w.length; i++) if (runs.has(w.slice(i, i + 10).join(' ')) && ++hit >= 12) return true; return false; } // 12+ ten-word runs from the book
// 1 Jan 2027 (Philip): the kind of question each level may be. L1 tap only; L2 multiple choice or a very short answer;
// L3 multiple choice or a short answer (longer application); L4 long structured questions (multiple choice with data allowed)
const TAP_T = new Set(['mcq', 'graph', 'drawchoice', 'select', 'order', 'match', 'sort']), LONG_T = new Set(['structured', 'essay']);
// language books (1 Jan 2027, Philip): a level 3 question may be a short reading passage with several questions (structured)
function fitLevelType(it, lang) { if (!it) return it; const lv = Number(it.level) || 2, t = it.type; let nt = t;
  if (lv <= 1 && !TAP_T.has(t)) nt = 'mcq'; else if (lv <= 3 && LONG_T.has(t) && !(lang && lv === 3)) nt = 'short';
  else if (lang && lv >= 3 && t === 'mcq') nt = 'structured'; // 1 Jan 2027: an English level 3-4 item is a text with several questions (one question on a text is level 2) else if (lv >= 4 && t === 'short') nt = 'structured';
  if (nt === t) return it; const { format, layout, ...rest } = it; return { ...rest, type: nt }; } // the written format belonged to the old type
const levelTypeOK = (q, lang) => { const lv = Number(q && q.level) || 2; return !(lv <= 1 && !TAP_T.has(q.type) && !(q.parts || []).every((p) => p && p.options)) && !(lv <= 3 && LONG_T.has(q.type) && !(lang && lv === 3)); };
const okQ = (q) => q && (q.type === 'mcq' ? Array.isArray(q.options) && q.options.length === 4 && 'ABCD'.includes(q.correct_option || '?')
  : Array.isArray(q.parts) && q.parts.length > 0 && q.parts.every((p) => p && p.prompt && Array.isArray(p.mark_scheme) && p.marks > 0));
// 18 Dec 2026: more kinds of question for finance books, used when the chapter's own types are already well covered
const VARIETY = { finance: [
  { type: 'mcq', level: 2, format: 'Spot the risk: from a short situation, choose which risk applies (market, issuer credit, liquidity, early call, currency)' },
  { type: 'mcq', level: 2, format: 'Suitability: choose which investor the product suits or does not suit, from short investor profiles' },
  { type: 'mcq', level: 3, format: 'Compare two term sheets and choose the better one for a stated goal' },
  { type: 'mcq', level: 1, format: 'Common misconception: choose the one correct statement among plausible wrong beliefs about the product' },
  { type: 'short', level: 2, format: 'Read a short term-sheet extract and state one figure or condition from it' },
  { type: 'short', level: 3, format: 'What-if: the share moves by a given percentage; state what the investor receives and why' },
  { type: 'mcq', level: 3, format: 'Follow a price path over the observation period and choose which outcome happens' },
  { type: 'short', level: 2, format: 'Explain in one or two sentences what a given feature is for and who it benefits' },
] };
// 28 Dec 2026 (Philip: "make Write more questions fill a chapter's gaps"): with the usual (balanced) mix, each question in
// the run is turned into the kind the chapter has least of compared with the target mix (choice 50%, short 30%, long
// 20%), and, when the chapter has no skills plan setting the levels, the level furthest below its share
// (level 1 20%, 2 35%, 3 30%, 4 15%). Counts the chapter's questions already written (approved and waiting).
const KIND_OF = (q) => (['structured', 'essay'].includes(q && q.type) ? 'long' : ['short', 'sketch', 'griddraw'].includes(q && q.type) ? 'short' : 'choice');
// 28 Dec 2026 (Philip): different targets for primary and secondary books (secondary is closer to HKDSE papers: more
// structured long answers). Keep in step with MIXES in js/admin.js.
const SEC_LV = (lv) => /\b(S[1-6]|F\.?[1-6]|form|secondary|hkdse|dse|igcse|gcse|o level|a level|sec(ondary)? ?[1-5])\b/i.test(String(lv || '')) && !/\b(P[1-6]|primary)\b/i.test(String(lv || ''));
// 29 Dec 2026 (Philip: "too many long questions"): every book 60% multiple choice, 20% short, 20% long
const AIMS = { primary: { kind: { choice: 0.6, short: 0.2, long: 0.2 }, level: { 1: 0.25, 2: 0.4, 3: 0.25, 4: 0.1 } },
  secondary: { kind: { choice: 0.65, short: 0.2, long: 0.15 }, /* 1 Jan 2027: long structured only at level 4 (17% of questions) */ level: { 1: 0.26, 2: 0.32, 3: 0.25, 4: 0.17 } } }; // 31 Dec 2026: the ladder per chapter: ~45 easy, ~55 medium, ~70 exam-style
const KIND_TYPE = { choice: 'mcq', short: 'short', long: 'structured' };
function fillGaps(sets, have, levels, bookLevel, lang) {
  const A = AIMS[SEC_LV(bookLevel) ? 'secondary' : 'primary'], KIND_AIM = A.kind, LEVEL_AIM = A.level;
  const kc = { choice: 0, short: 0, long: 0 }, lc = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const q of have || []) { kc[KIND_OF(q)]++; lc[Math.min(4, Math.max(1, Number(q && q.level) || 2))]++; }
  const most = (c, aim) => { const t = Object.values(c).reduce((a, b) => a + b, 0) + 1; return Object.keys(aim).reduce((b, k) => (aim[k] * t - c[k] > aim[b] * t - c[b] ? k : b), Object.keys(aim)[0]); };
  return sets.map((its) => its.map((it) => {
    const k = most(kc, KIND_AIM), lv = levels ? Number(most(lc, LEVEL_AIM)) : it.level, cur = KIND_OF(it);
    const out = cur === k ? { ...it } : { type: KIND_TYPE[k], level: it.level, ...(it.skill ? { skill: it.skill } : {}) }; // a written format doesn't fit another kind: dropped
    if (levels) out.level = lv;
    if (!out.adopt) { const f = fitLevelType(out, lang); if (f !== out) { for (const k of Object.keys(out)) delete out[k]; Object.assign(out, f); } } // 1 Jan 2027: counted as the kind it will really be
    kc[KIND_OF(out)]++; lc[Math.min(4, Math.max(1, Number(out.level) || 2))]++; return out;
  }));
}
// This run's 8 question types: the chapter's own types and the variety list, least-used first; a type that already
// has 2 questions in the chapter is used only when nothing else is left.
// 18 Dec 2026: the admin's choice of difficulty (easier / balanced / harder) and type (all / multiple choice only)
const M = (type, level) => ({ type, level });
const PRESET = { easier: [M('mcq', 1), M('mcq', 1), M('mcq', 2), M('mcq', 2), M('mcq', 2), M('short', 2), M('mcq', 1), M('mcq', 2)],
  harder: [M('mcq', 3), M('short', 3), M('mcq', 4), M('short', 4), M('structured', 3), M('mcq', 3), M('short', 4), M('mcq', 4)] };
function shaped(own, mix) {
  const lv = mix && mix.level, mcq = mix && mix.type === 'mcq';
  if ((!lv || lv === 'balanced') && !mcq) return own;
  const fitL = (it) => (lv === 'easier' || lv === 'ladder' || lv === 'easy' || lv === 'medium' ? it.level <= 2 : lv === 'harder' ? it.level >= 3 : true);
  const asMcq = (it) => (it.type === 'mcq' ? it : { type: 'mcq', level: it.level }); // a written type's format doesn't fit an MCQ: dropped
  const base = (PRESET[['ladder', 'easy', 'medium'].includes(lv) ? 'easier' : lv] || own).map((it) => (mcq ? asMcq(it) : it));
  const ownFit = own.filter((it) => it.format && fitL(it) && (!mcq || it.type === 'mcq')); // the book's own styles that fit the choice
  return [...ownFit, ...base].slice(0, Math.max(own.length, 4));
}
const fitsMix = (mix) => (it) => (!mix || mix.type !== 'mcq' || it.type === 'mcq') && (!mix || !['easier', 'ladder', 'easy', 'medium'].includes(mix.level) || it.level <= 2) && (!mix || mix.level !== 'harder' || it.level >= 3);
function pickItems(book, unit, have, rounds = 1, mix = null) {
  const own = shaped(Array.isArray(unit.mix) && unit.mix.length >= 4 ? unit.mix : starterItems(book), mix);
  const pool = [...own, ...(VARIETY[book.kind] || []).filter(fitsMix(mix))];
  const used = {}; for (const q of have) { const f = q.format || ''; used[f] = (used[f] || 0) + 1; }
  const n = (it) => (it.format ? used[it.format] || 0 : 0);
  const ranked = pool.map((it, i) => ({ it, i, c: n(it) })).sort((a, b) => (a.c >= 2) - (b.c >= 2) || a.c - b.c || a.i - b.i);
  const size = Math.min(8, Math.max(own.length, 4));
  // several rounds (18 Dec 2026: "how many per chapter"): each round takes the next types down the list, so rounds differ
  return Array.from({ length: Math.max(1, Math.min(6, rounds)) }, (_, r) => Array.from({ length: size }, (_, k) => ranked[(r * size + k) % ranked.length].it));
}
const roundSize = (book, unit) => Math.min(8, Math.max(Array.isArray(unit.mix) && unit.mix.length >= 4 ? unit.mix.length : starterItems(book).length, 4));

// ---- 18 Dec 2026 (Philip): chapter skills. library/<id>/skills.json = { <unit id>: { skills: [{ id, name, detail, level }], pending, at } }.
// A chapter's skills are written once, checked by the admin, and then questions are aimed at the skills (and the
// difficulties) with the fewest questions; lessons teach them in order.
const SK_FILE = (id) => `library/${id}/skills.json`;
const SEC_FILE = (id) => `library/${id}/sections.json`; // 29 Dec 2026: each chapter's sections (lib/sections.js)
// 30 Dec 2026 (Philip: "it needs easy then medium"): the ladder of every key idea: 0 easy (level 1), 1 medium (level 2),
// 2 exam (level 3), 3 exam-hard (level 4). Easy and medium are written short and plain; only levels 3-4 take the exam's style.
const diffOf = (q) => Math.min(4, Math.max(1, Number(q && q.level) || 2)) - 1;
const DIFF_LV = [1, 2, 3, 4];
const SHARE = { balanced: [0.26, 0.32, 0.25, 0.17], primary: [0.3, 0.35, 0.25, 0.1], easy: [1, 0, 0, 0], medium: [0, 1, 0, 0], easier: [0.4, 0.4, 0.15, 0.05], harder: [0.1, 0.25, 0.35, 0.3], ladder: [0.45, 0.55, 0, 0] };
const approvedSkills = (all, uid) => { const e = all && all[uid]; return e && !e.pending && Array.isArray(e.skills) && e.skills.length ? e.skills : null; };
// 20 Dec 2026 (Philip): a skill (or a chapter without skills, key '*') is FULL when a run mostly brought back repeats
// or "no new task left". questions.json _full[unit][skill] = how many questions it had then; it stays full while it
// still has at least that many (deleting some frees it again). Full skills are skipped when writing more.
function fullSet(bank, uid) {
  const F = ((bank && bank._full) || {})[uid] || {}, L = Array.isArray(bank && bank[uid]) ? bank[uid] : [], c = {};
  for (const q of L) { const k = q && q.skill ? String(q.skill) : ''; if (k) c[k] = (c[k] || 0) + 1; }
  // 29 Dec 2026 (Philip: "I never get 100% coverage"): a key idea is never full below 3 questions (coverage needs 3)
  return new Set(Object.keys(F).filter((k) => (k === '*' || F[k] >= 20) && /* 31 Dec 2026 (Philip: "you can always come up with more questions"): never full below 20 */ (k === '*' ? L.length : c[k] || 0) >= F[k]));
}
// 1 Jan 2027 (Philip: the 5 pectinase questions): at most this many questions on one key idea at one level
const IDEA_CAP = 6;
function planSkills(skills, have, n, mix, bookLevel) {
  const lv = (mix && mix.level) || 'balanced', share = lv === 'balanced' && !SEC_LV(bookLevel) ? SHARE.primary : SHARE[lv] || SHARE.balanced;
  const c = {}; for (const sk of skills) c[sk.id] = [0, 0, 0, 0];
  for (const q of have) if (q && q.skill && c[q.skill]) c[q.skill][diffOf(q)]++;
  const tot = (id) => c[id][0] + c[id][1] + c[id][2] + c[id][3];
  const plan = [], runN = {}, cap = Math.max(3, Math.ceil(n / 2)); // one skill takes at most half a run, so a run isn't 8 near-identical questions
  for (let k = 0; k < n; k++) {
    const roomy = skills.filter((x) => c[x.id].some((v) => v < IDEA_CAP)); if (!roomy.length) break; // 1 Jan 2027: every key idea full at every level: write no more
    const open = roomy.filter((x) => (runN[x.id] || 0) < cap), pool0 = open.length ? open : roomy;
    // 30 Dec 2026 (Philip: balance by the book): key ideas under 3 first; then the one furthest below its share of the chapter (k.w)
    const low = pool0.filter((x) => tot(x.id) < 3), pool = low.length ? low : pool0, sc = (x) => (low.length ? tot(x.id) : tot(x.id) / (x.w || 1 / skills.length));
    const sk = pool.reduce((b, x) => (sc(x) < sc(b) ? x : b), pool[0]); runN[sk.id] = (runN[sk.id] || 0) + 1; // the skill with the fewest (earlier skills win ties)
    const t = tot(sk.id) + 1, gap = (d) => share[d] * t - c[sk.id][d];
    const dOK = [0, 1, 2, 3].filter((x) => c[sk.id][x] < IDEA_CAP), d = dOK.reduce((b, x) => (gap(x) > gap(b) ? x : b), dOK[0]); // the step of the ladder furthest below its share (and under the cap)
    c[sk.id][d]++; plan.push({ sk, d });
  }
  return plan;
}
function pickSkillItems(book, unit, have, rounds, mix, skills) {
  const size = roundSize(book, unit), r = Math.max(1, Math.min(12, rounds)); // 31 Dec 2026: 12 rounds (was 6; 16 requests at once now): with 4 a round, a fill-up could only ever ask 24 of its 48
  const ranked = pickItems(book, unit, have, 6, mix).flat(); // the usual type rotation (least-used formats first)
  const used = new Set(), plan = planSkills(skills, have, size * r, mix, book.level);
  const items = plan.map((p, k) => {
    let j = ranked.findIndex((it, i) => !used.has(i) && diffOf(it) === p.d);
    if (j < 0) j = ranked.findIndex((it, i) => !used.has(i));
    if (j < 0) j = k % ranked.length; else used.add(j);
    const base = ranked[j];
    const mine = have.filter((q) => q && String(q.skill) === String(p.sk.id));
    // 29 Dec 2026 (Philip: "what if we are not capturing all the necessary skills"): about 1 question in 5 is not tied
    // to a skill, so parts of the chapter the skills list misses still get questions
    if (k % 5 === 4) return { ...base, level: diffOf(base) === p.d ? base.level : DIFF_LV[p.d], skill: { free: true, names: skills.map((x) => x.name).slice(0, 12) } };
    if (p.sk.thin && mine.length < 3 && k % 5 !== 4) return { type: base.type === 'structured' ? 'short' : base.type, level: 1, skill: { id: p.sk.id, name: p.sk.name, detail: p.sk.detail, thin: true, n: mine.length, have: mine.slice(-3).map(gist) } }; // 30 Dec 2026 (Philip): only a key idea where Buddy already ran out of ideas below 3 gets simple recall questions
    return { ...base, level: diffOf(base) === p.d ? base.level : DIFF_LV[p.d], skill: { id: p.sk.id, name: p.sk.name, detail: p.sk.detail, ...(Array.isArray(p.sk.ex) && p.sk.ex.length ? { ex: p.sk.ex.slice(0, 3) } : {}), ...(Array.isArray(p.sk.goal) && p.sk.goal.length ? { goal: p.sk.goal.slice(0, 3) } : {}), n: mine.length, ...(p.sk.aim && mine.length < p.sk.aim ? { aim: p.sk.aim } : {}), have: mine.slice(-8).map(gist) } };
  });
  const f = {}; plan.forEach((p, k) => { const nm = k % 5 === 4 ? 'Anything the skills miss' : p.sk.name; f[nm] = (f[nm] || 0) + 1; });
  return { sets: Array.from({ length: r }, (_, i) => items.slice(i * size, (i + 1) * size)), focus: Object.entries(f).map(([name, n]) => ({ name, n })) };
}
// 18 Dec 2026: the WHOLE chapter's history, one short line per question: the end of the stem (where the actual question
// usually is, after the set-up) and the parts asked, so Buddy and the checker can see every task already used.
const gist = (q) => { const st = String(q.stem || '').replace(/\s+/g, ' ').trim(), ps = (q.parts || []).map((p) => String(p.prompt || '').replace(/\s+/g, ' ').slice(0, 70)).filter(Boolean).slice(0, 3).join(' / ');
  // 1 Jan 2027: the level, both ends of the stem and the right answer (the 5 pectinase questions passed: their summaries cut the apples off)
  const L = 'ABCD', ri = typeof q.correct_option === 'string' ? L.indexOf(q.correct_option) : -1, ans = ri >= 0 && q.options ? q.options[ri] : (q.parts || []).map((p) => (p && Array.isArray(p.options) ? p.options[p.answer] : (p && p.mark_scheme || [])[0])).filter(Boolean).slice(0, 2).join(' / ');
  return (`L${q.level || '?'} ` + (st.length > 170 ? st.slice(0, 80) + ' … ' + st.slice(-80) : st) + (ps ? ` [${ps}]` : '') + (ans ? ` → ${String(ans).slice(0, 60)}` : '')).slice(0, 340); };
// "Tasks already covered" for Buddy and the checker: the question types used so far, with how many of each.
function takenList(have) {
  const c = {}; for (const q of have) { const f = q.format || String(q.stem || '').slice(0, 100); c[f] = (c[f] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([f, k]) => `${f} (${k} already)`);
}
const newUse = () => ({ calls: 0, input: 0, output: 0, cache_write: 0, cache_read: 0, usd: 0 });
const USE_KEYS = ['calls', 'input', 'output', 'cache_write', 'cache_read', 'usd'];
// Vercel keeps the function running after the reply for work handed to waitUntil (up to maxDuration).
// 31 Dec 2026 (Philip: "why does it stall sometimes"): the server stops background work after 300 s. Work cut off there
// never said it had finished, so nothing started the next step until someone opened the book page. Now work that is
// still running at 280 s hands over first (rescue): a writing job merges what it has, an autopilot step starts again.
function later(p, rescue) {
  const ctx = globalThis[Symbol.for('@vercel/request-context')];
  const wu = ctx && ctx.get && ctx.get() && ctx.get().waitUntil;
  if (!wu) return false;
  if (!rescue) { wu(p); return true; }
  wu(new Promise((res) => { let fired = false; const t = setTimeout(() => { fired = true; Promise.resolve().then(rescue).catch((e) => console.error('rescue', e)).then(res); }, 280e3);
    Promise.resolve(p).catch(() => {}).then(() => { clearTimeout(t); if (!fired) res(); }); }));
  return true;
}
async function ghFile(path) {
  const f = await gh(`/contents/${path}?ref=${BRANCH()}`);
  if (f.content) return Buffer.from(f.content, 'base64').toString('utf8');
  const b = await gh(`/git/blobs/${f.sha}`); return Buffer.from(b.content, 'base64').toString('utf8'); // files over 1 MB
}
async function ghBin(path) { // 28 Dec 2026: a binary file (a figure picture) as base64
  const f = await gh(`/contents/${path}?ref=${BRANCH()}`);
  if (f.content) return String(f.content).replace(/\s+/g, '');
  const b = await gh(`/git/blobs/${f.sha}`); return String(b.content).replace(/\s+/g, '');
}
async function ghJson(path, dflt) { try { return JSON.parse(await ghFile(path)); } catch (e) { if (/GitHub 404/.test(e.message)) return dflt; throw e; } }
const jobPath = (job, f) => `jobs/${pilot.safe(job)}/${f}.json`;

// 30 Dec 2026: the book's style profile, measured from all of its own exercise questions (lib/stylefit.js)
async function bookProfile(id, book) { const R = (await ghJson(REFS_FILE(id), {}).catch(() => ({}))).items || []; return require('../lib/stylefit').profileFrom(R, book); }
// the book's table layouts come from its notes; they only steer questions when its exercises use tables too
const layoutsFor = (layouts, P) => (P && P.table < 10 ? null : layouts);
// at most 16 writing requests at once on this server (31 Dec 2026; Philip's limits: 5K requests and 1M output tokens a minute, peak use under 30%)
let writeBusy = 0; const writeWait = [];
async function writeGate(fn) { while (writeBusy >= 16) await new Promise((res) => writeWait.push(res)); writeBusy++; try { return await fn(); } finally { writeBusy--; const n = writeWait.shift(); if (n) n(); } }
async function jobChapter(job, book, unit, have, rounds = 1, mix = null, skills = null, style = null, layouts = null, full = null, drawings = null, want = 0, figs = [], secs = null, refs = []) {
  const PROF = await bookProfile(book.id, book).catch(() => null); layouts = layoutsFor(layouts, PROF);
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse(), why = {}, errs = [];
  const W = (p) => { const k = String((p || [])[0] || 'other').replace(/^checker chose.*/, 'checker got a different answer').replace(/^checker notes:.*/, 'other'); why[k] = (why[k] || 0) + 1; };
  const add = (u) => { if (u) for (const k of USE_KEYS) use[k] += u[k] || 0; };
  try {
    const whole = await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '');
    let text = whole.slice(0, 160000); // 29 Dec 2026: long chapters (40+ pages) were cut off at about 30 pages
    if (text.length < 300) return save({ state: 'done', kept: [], wrote: 0, why: { 'no chapter text': 1 }, use });
    // 29 Dec 2026: the chapter's sections (made once), so questions go to the thinnest sections, from that section's text
    const SC = require('../lib/sections'); let newSecs = null;
    if (!Array.isArray(secs) || !secs.length) { const u0 = newUse(); try { secs = newSecs = await SC.makeSections(require('../lib/claude'), unit.title, whole, u0); } finally { add(u0); } }
    const G = require('./generate').run, V = require('./verify').run;
    // 20 Dec 2026: full skills are left out; a chapter with nothing left to write ends here
    const open = skills ? skills.filter((k) => !(full && full.has(String(k.id)))) : null;
    if ((skills && skills.length && !open.length) || (!skills && full && full.has('*'))) return save({ state: 'done', kept: [], wrote: 0, full: true, why: {}, use });
    const plan = open && open.length ? pickSkillItems(book, unit, have, rounds, mix, open) : null; // 18 Dec 2026: aimed at the skills with the fewest questions
    let DRAWS = {}; // 2 Jan 2027: the book's app drawings (library/<book>/draw.json), for picture formats
    let sets = plan ? plan.sets : pickItems(book, unit, have, rounds, mix); const taken = takenList(have);
    if (!mix || ((mix.level || 'balanced') === 'balanced' && mix.type !== 'mcq')) sets = fillGaps(sets, have, !plan, book.level, book.kind === 'language'); // 28 Dec 2026: aim at what the chapter is short of
    sets = sets.map((its) => its.map((it) => (it && it.adopt ? it : fitLevelType(it, book.kind === 'language')))); // 1 Jan 2027: each level its own kinds of question (the book's own questions keep theirs)
    // 2 Jan 2027 (Philip: "build our Unit 1 around those exercises"): the unit's agreed exercise formats decide every question
    if (mix && mix.formats) { DRAWS = await ghJson(`library/${book.id}/draw.json`, {}).catch(() => ({})); const FM = ((await ghJson(`library/${book.id}/formats.json`, {}).catch(() => ({})))[unit.id] || []).filter((f) => f && f.id && !f.off && (!Array.isArray(mix.fmts) || mix.fmts.includes(f.id)));
      if (FM.length) { const items = [], have0 = have || [], skAll = skills || [];
        for (const f of FM) { const n0 = have0.filter((q) => q && q.fmt === f.id).length, need = Math.max(0, (Number(f.n) || 2) - n0), L = (f.levels && f.levels.length ? f.levels : [2]);
          for (let j = 0; j < need; j++) { const lv = L[(n0 + j) % L.length], sid = (f.skills || [])[(n0 + j) % Math.max(1, (f.skills || []).length)], sk = skAll.find((x) => String(x.id) === String(sid));
            const fo = Array.isArray(f.focus) && f.focus.length ? f.focus[j % f.focus.length] : ''; // 2 Jan 2027: a teaching point the new questions must use
            items.push({ type: (f.type && ['mcq', 'short', 'structured'].includes(f.type) ? f.type : FMT_TYPE[f.kind]) || 'short', level: lv, kind: f.kind, fmt: f.id, how: f.shape + (fo ? ` THIS question must use: ${fo}.` : ''), page: f.page, format: f.name, model: f.model ? JSON.stringify(f.model) : undefined, ...(f.pic && Array.isArray(f.draws) && f.draws.length ? { pics: f.draws } : {}), ...(sk ? { skill: { id: sk.id, name: sk.name, detail: sk.detail, ex: sk.ex, n: 0 } } : {}) }); } }
        sets = []; for (const f of FM) { const its = items.filter((x) => x.fmt === f.id); if (its.length) sets.push(its); } // one exercise per call
        if (!sets.length) return save({ state: 'done', kept: [], wrote: 0, full: true, why: { 'every format has its questions': 1 }, use }); } }
    else     { const RF = refFormats(refs, book); let rn = 0; if (RF.length) sets = sets.map((its) => its.map((it, k) => { if (k % 4 !== 1 || it.format || it.layout || it.adopt) return it; const f = RF.filter((x) => x.type === it.type); return f.length ? { ...it, format: f[rn++ % f.length].format } : it; })); }
    if (want > 0) { let left = want; sets = sets.map((x) => { const k = Math.max(0, Math.min(x.length, left)); left -= k; return x.slice(0, k); }).filter((x) => x.length); } // 28 Dec 2026: the last round cut to the count asked for
    // 30 Dec 2026 (Philip): the book's own exercise questions go into the bank, once, on top of the count asked for (with answers Buddy writes)
    if (!(mix && mix.formats) && full && Array.isArray(refs) && refs.length && !(have || []).some((q) => q && q.src === 'book')) {
      const T = { mcq: 'mcq', short: 'short', structured: 'structured', essay: 'structured', other: 'short', select: 'mcq' };
      const ad = refs.filter((r) => r && r.q && String(r.q).length > 15 && !r.pics /* 31 Dec 2026: answers that are drawings can't be copied */).slice(0, 60).map((r) => { const k = (skills || []).find((x) => covered(x, r.sec));
        return { type: T[r.type] || 'short', level: 2, adopt: r.q, ...(k ? { skill: { id: k.id, name: k.name, detail: k.detail, n: 0 } } : {}) }; });
      if (ad.length) { const A = []; for (let i = 0; i < ad.length; i += 6) A.push(ad.slice(i, i + 6)); sets = [...A, ...sets]; } }
    // 29 Dec 2026: sections with fewer questions than half the chapter's average (or none) get questions first, written
    // from their own text; a chapter too long to send whole is written section by section throughout
    // 29 Dec 2026: a question aimed at a key idea placed in a part of the chapter is written from that part's text
    for (const its of sets) for (const it of its) if (it.skill && it.skill.id && it.sec == null) { const k = (skills || []).find((x) => String(x.id) === String(it.skill.id)), j = k && k.sec ? secs.findIndex((x) => x.t === k.sec) : -1; if (j >= 0) it.sec = j; }
    const longCh = whole.length > 160000, thin = SC.thinFirst(whole, secs, have), avg = thin.length ? thin.reduce((a, r) => a + r.d, 0) / thin.length : 0;
    const need = longCh ? thin : thin.filter((r) => r.n === 0 || r.d < avg / 2), nItems = sets.reduce((a, x) => a + x.length, 0);
    const nSec = longCh ? nItems : Math.min(need.length, Math.ceil(nItems / 2)); let si = 0; const secFocus = {};
    // 30 Dec 2026: a book with key ideas keeps every question on its key idea (key ideas already follow the book's parts);
    // taking the key idea off half the questions left them untagged and stopped the autopilot after one round
    if (nSec && !(Array.isArray(skills) && skills.length)) sets = sets.map((its) => its.map((it) => { if (si >= nSec || !need.length) return it; const r = need[si++ % need.length]; secFocus[r.x.t] = (secFocus[r.x.t] || 0) + 1;
      const { skill, ...rest } = it; return { ...rest, sec: r.i, section: { title: r.x.t } }; }).sort((a, b) => (a.sec ?? 999) - (b.sec ?? 999)));
    const secText = (its) => { const ix = [...new Set(its.filter((it) => it.sec != null).map((it) => it.sec))]; if (!ix.length) return null;
      return `CHAPTER OUTLINE (for context only; write from the section text below):\n${SC.outline(secs)}\n\n${ix.map((i) => `=== SECTION: ${secs[i].t} ===\n${SC.sectionText(whole, secs[i])}`).join('\n\n')}`; };
    // 28 Dec 2026: the chapter's own figures. Roughly one question in three uses one (more when the book's exercises are
    // built on figures); each piece of 3 questions is shown two of them, taking turns so the figures are spread around.
    // 28 Dec 2026 (Philip: "you can't just copy and paste the jpeg"): pictures cut from the page are no longer shown. A
    // table, timeline or chart is used as a clean table Buddy rewrote from the printed page; other pictures wait for Buddy's
    // own drawings.
    const TB = (Array.isArray(figs) ? figs : []).filter((f) => f && f.table).slice(0, 12);
    const FG = [], figData = {};
    const figImg = async (f) => { if (!(f.file in figData)) figData[f.file] = await ghBin(`library/${book.id}/figs/${f.file}`).then((b) => `data:image/jpeg;base64,${b}`).catch(() => null); return figData[f.file]; };
    let figTurn = 0;
    if (FG.length) { const share = FG.some((f) => f.exercise) ? 0.45 : 0.34; let k = 0;
      sets = sets.map((its) => its.map((it) => (['graph', 'drawchoice', 'sketch'].includes(it.type) || it.diagram ? it : ((k++ % Math.round(1 / share)) === 0 ? { ...it, figure: true } : it)))); }
    // 31 Dec 2026 (Philip: "a lot of it is just words"): in science, about 1 question in 5 is built on a drawing the child must read
    if (book.kind === 'science') { let k = 0; sets = sets.map((its) => its.map((it) => (it.figure || it.diagram || ['graph', 'drawchoice', 'sketch', 'essay'].includes(it.type) ? it : (k++ % 5 === 2 ? { ...it, diagram: 'read' } : it)))); }
    const CC = require('../lib/copycheck'), own = CC.ownWords(book.id), bk = own ? CC.bookRuns(text) : null; // 18 Dec 2026: no copying from our own books
    const RF2 = (Array.isArray(figs) ? figs : []).filter((f) => f && f.redraw && !f.table).slice(0, 14); // 30 Dec 2026: the book's figures, described for redrawing
    // 1 Jan 2027 (Philip: learn from the review): why questions were taken off this book, and the admin's notes, go to the writer
    const bk0 = await ghJson(`library/${book.id}/questions.json`, {}).catch(() => ({})), why0 = Object.values(bk0._removedWhy || {}).filter((x) => x && !x.clear).sort((a, b) => (b.at || 0) - (a.at || 0)).map((x) => String(x.why || '').slice(0, 160));
    const notes0 = Object.entries(bk0).filter(([k, l]) => !k.startsWith('_') && Array.isArray(l)).flatMap(([, l]) => l.filter((q) => q && (q.anote || q.afix)).map((q) => `${q.afix ? `the admin fixed (${String(q.afix).slice(0, 80)})` : 'note on'} "${String(q.stem || '').slice(0, 60)}"${q.anote ? `: ${String(q.anote).slice(0, 140)}` : ''}`));
    const mistakes = [...new Set([...why0, ...notes0])].slice(0, 20);
    const base = { mistakes, profile: PROF || undefined, bookFigures: RF2.length ? RF2.map((f) => ({ number: f.number, what: f.what, kind: f.kind, redraw: f.redraw, labels: f.labels })) : undefined, bookTables: TB.length ? TB.map((f) => ({ what: f.what, table: f.table })) : undefined, ownWords: own, style, layouts, drawings: drawings && Array.isArray(drawings.uses) && drawings.uses.length ? drawings.uses : undefined, title: unit.title, text, kind: book.kind, bookLevel: book.level || '', lang: book.lang || 'en', avoid: have.map(gist).slice(-200), taken };
    // a reply with no usable questions counts as a failure (so it is retried), and says why
    const T = {}, tal = (k) => (T[k] || (T[k] = { asked: 0, kept: 0, rep: 0, skip: 0 })), skOf = (x) => (x && x.skill ? String(x.skill.id || x.skill) : '*');
    sets.forEach((its) => its.forEach((it) => tal(skOf(it)).asked++));
    const write = async (its) => { const u = newUse(); try {
      let figPick = [];
      if (FG.length && its.some((it) => it.figure)) { for (let j = 0; j < Math.min(2, FG.length); j++) figPick.push(FG[(figTurn + j) % FG.length]); figTurn += 2;
        const imgs = await Promise.all(figPick.map(figImg)); figPick = figPick.filter((f, j) => imgs[j]); var figUrls = imgs.filter(Boolean).map((u) => u.split(',')[1]); } // raw base64, as the app sends
      // 29 Dec 2026: the book's own questions on the parts these items aim at (else on the chapter), as examples
      const tl = new Set(its.map((it) => (it.sec != null && secs && secs[it.sec] ? secs[it.sec].t : it.skill && it.skill.sec)).filter(Boolean));
      const bq = [...(refs || []).filter((x) => x.sec && tl.has(x.sec)), ...(refs || []).filter((x) => !x.sec || !tl.has(x.sec))].slice(0, 5);
      const st = secText(its), r = await G({ ...base, ...(bq.length ? { bookQuestions: bq.map((x) => `${x.q}${x.marks ? ` (${x.marks} marks)` : ''}`) } : {}), ...(st ? { text: st } : {}), items: its, ...(figPick.length ? { figures: figUrls, figureCrops: figPick.map((f) => f.what) } : { items: its.map((it) => (it.figure ? { ...it, figure: false } : it)) }) }, u); const qs = (r.questions || []).map((q) => {
        if (!q || !q.figure) return q; const f = figPick[Number(q.figure.image) - 1]; // the book's own figure, shown whole
        return f ? { ...q, figure: { src: `library/${book.id}/figs/${f.file}`, what: f.what } } : { ...q, figure: undefined, drop: true }; }).filter((q) => q && !q.drop);
      (r.noNew || []).forEach((k) => { tal(k).skip++; W(['no new task left']); });
      if (!qs.length && (r.noNew || []).length) return [];
      if (!qs.length) { const sh = r.short || {}; throw new Error(`Buddy wrote no usable questions (${sh.wrote || 0} written, reply ended: ${sh.stop || u.stop || 'unknown'})`); }
      if (r.short) errs.push(`asked for ${r.short.asked}, ${r.short.usable} usable (reply ended: ${r.short.stop || 'unknown'})`);
      return qs; } finally { add(u); } };
    const existing = have.map(gist).slice(-200);
    const runsAll = CC.runs(text); // 1 Jan 2027: every 10-word run of the chapter, to spot a pasted passage
    const SRC = require('../lib/sourcecheck'), srcIx = SRC.index(whole), SFx = require('../lib/stylefit');
    const runs7 = (() => { const w = (String(whole).toLowerCase().match(/[a-z0-9']+/g) || []).map((x) => x.replace(/^'+|'+$/g, '')).filter(Boolean), r = new Set(); for (let i = 0; i + 7 <= w.length; i++) r.add(w.slice(i, i + 7).join(' ')); return r; })(); // 1 Jan 2027: is the quoted textbook line really in the chapter
    // one round: write (if all at once fails, two halves), then check the round in one batch
    // 19 Dec 2026: a round is written in small parallel pieces (3 questions each), and a failed piece is tried once more
    // only if there's time left: one big reply for 6-8 long questions (tables, price paths) could outlast the server's
    // 5-minute limit, which left the chapter stuck on "writing" with nothing kept.
    const t0 = Date.now(), PIECE = 3;
    // 31 Dec 2026 (Philip: "why does each round keep so few"): a 48-question round sent 16-18 writing requests at once;
    // most hit the AI's rate limit and were lost. Now at most 16 run at once (the rest wait their turn).
    const piece = async (its) => {
      try { return await writeGate(() => write(its)); } catch (e) { errs.push(String(e.message).slice(0, 200)); }
      if (Date.now() - t0 > 150e3) return null; // not enough time for another try
      try { return await writeGate(() => write(its)); } catch (e) { errs.push(String(e.message).slice(0, 200)); return null; }
    };
    const round = async (items) => {
      const parts = []; for (let i = 0; i < items.length; i += PIECE) parts.push(items.slice(i, i + PIECE));
      const outs2 = await Promise.all(parts.map(piece));
      outs2.forEach((o) => { if (!o) W(['request failed']); });
      const got = outs2.some(Boolean) ? outs2.flatMap((o) => o || []) : null;
      if (!got) return { qs: [], res: [] };
      const qs = got.map((q) => (q ? cfix(unorder(toTable(q, layouts))) : q)).map((q) => { if (!q || q.src === 'book') return q;
        if (q.draw) { const sv = DRAWS && DRAWS[q.draw]; if (sv) q.diagram = { kind: 'svg', svg: sv, alt: `a cartoon drawing the app made of: ${q.draw}` }; q.pic = q.draw; delete q.draw; } // 2 Jan 2027: the format's picture
        // 1 Jan 2027 (Philip: instructions into guarantees): the quoted textbook line must be in the chapter; a level 1-2 question must look like one
        if (book.kind === 'language' && q.type === 'structured') (q.parts || []).forEach((p) => { if (p && Array.isArray(p.options) && !(p.options.length === 2 && /^(t|true)$/i.test(String(p.options[0]).trim()) && /^(f|false)$/i.test(String(p.options[1]).trim()))) { /* 2 Jan 2027: a True/False part stays a tap (the book's T/F-then-correct) */ const r = p.options[Number(p.answer)]; if (r && !(p.mark_scheme || []).length) p.mark_scheme = [String(r)]; else if (r && !(p.mark_scheme || []).includes(r)) p.mark_scheme = [String(r), ...(p.mark_scheme || [])]; delete p.options; delete p.answer; p.prompt = String(p.prompt || '').replace(/\s*choose the (best|correct) answer\.?\s*/ig, ' ').trim(); } }); // 2 Jan 2027 (Philip): English structured parts are typed, not tapped
        if (book.kind !== 'language' && SRC.found(q.source_quote, srcIx) !== true) { /* language books: grammar questions use new sentences (1 Jan 2027) */ q.pending = true; q.qnote = `${q.qnote ? q.qnote + '; ' : 'Automatic check: '}its textbook line wasn't found in the chapter (the fact may not be from the book)`; }
        const nl = q.fmt ? null : SFx.relevel(q); if (nl && fitLevelType({ type: q.type, level: nl }, book.kind === 'language').type === q.type) q.level = nl; return q; }).filter((q) => { const ok = (!q.figure || !!q.figure.src) && okQ(q) && fmtOK(q) && !(book.kind === 'language' && /^P\d/i.test(String(book.level || '')) && q.type === 'structured' && (q.parts || []).length > 4); if (!ok) W(['badly formed']); else if (bk && CC.copied(CC.qText(q), bk)) { W(["copied the book's wording"]); return false; } else if (ignoresTable(q, layouts)) { W(["didn't use the book's table layout"]); return false; } else if (ok && book.kind !== 'language' && q.src !== 'book' && pasted(q, runsAll)) { W(['pasted a passage from the textbook']); return false; } else if (ok && book.kind === 'language' && q.src !== 'book' && copiedExercise(q, runs7)) { /* science questions rightly reuse the book's wording for facts */ W(["copied the book's own exercise"]); return false; } return ok; });
      let res = null;
      if (qs.length) { const u = newUse(); try {
          // 28 Dec 2026: questions on a figure are checked one by one with the figure (the batch check is text only)
          const plain = qs.map((q, k) => [q, k]).filter(([q]) => !q.figure), withFig = qs.map((q, k) => [q, k]).filter(([q]) => q.figure);
          res = new Array(qs.length);
          const vt = longCh ? (secText(items) || text) : text;
          const ksk = new Set(items.map((it) => (it.skill && it.skill.id != null ? String(it.skill.id) : null)).filter(Boolean)); // 1 Jan 2027: the chapter's questions on these key ideas first
          const exR = ksk.size ? [...have.filter((q) => ksk.has(String(q.skill))), ...have.filter((q) => !ksk.has(String(q.skill)))].map(gist).slice(0, 200) : existing;
          if (plain.length) (await V({ title: unit.title, text: vt, questions: plain.map(([q]) => q), bookLevel: book.level || '', kind: book.kind, existing: exR }, u)).results.forEach((r, j) => { res[plain[j][1]] = r; });
          await Promise.all(withFig.map(async ([q, k]) => { const f = FG.find((x) => q.figure.src.endsWith('/' + x.file)), img = f && (await figImg(f));
            try { res[k] = img ? await V({ title: unit.title, text, question: q, figure: img.split(',')[1], bookLevel: book.level || '', kind: book.kind }, u) : { passed: false, problems: ['figure image missing'] }; }
            catch (e) { res[k] = { passed: false, problems: ['check failed'] }; } }));
        } catch (e) { errs.push(String(e.message).slice(0, 200)); res = null; } finally { add(u); } }
      return { qs, res: res || qs.map(() => ({ passed: false, problems: ['check failed'] })) };
    };
    const n = sets.reduce((a, x) => a + x.length, 0);
    const focus = [...(plan ? plan.focus.filter((f) => f.name !== 'Anything the skills miss' || !nSec) : []), ...Object.entries(secFocus).map(([name, k]) => ({ name: `§ ${name}`, n: k }))];
    await save({ state: 'writing', n, focus: focus.length ? focus : null });
    const outs = await Promise.all(sets.map(round)); // all rounds at the same time
    const qs = outs.flatMap((o) => o.qs);
    if (!qs.length && outs.every((o) => !o.qs.length) && errs.length) return save({ state: 'failed', kept: [], wrote: 0, why, errs, use });
    let kept = [];
    const rejected = []; outs.forEach((o) => o.res.forEach((v, k) => { if (!(v && v.passed) && rejected.length < 12 && o.qs[k]) rejected.push({ why: (v && v.problems || []).slice(0, 2).map((x) => String(x).slice(0, 160)), level: o.qs[k].level, type: o.qs[k].type, stem: String(o.qs[k].stem || '').slice(0, 300), parts: (o.qs[k].parts || []).slice(0, 5).map((p) => String(p.prompt || '').slice(0, 160)) }); })); // 1 Jan 2027: a sample of what the checker threw away, for the job report
    outs.forEach((o) => o.res.forEach((v, k) => { if (v && v.passed) { const q2 = { ...o.qs[k], ...(v.level ? { level: v.level } : {}) }; delete q2.fmtHow; delete q2.fmtKind; delete q2.fmtModel; delete q2.fmtPic; if (q2.src !== 'book' && !q2.fmt && !levelTypeOK(q2, book.kind === 'language')) { q2.pending = true; q2.qnote = `Automatic check: a level ${q2.level} question shouldn't be ${q2.type === 'structured' ? 'a long structured question' : 'typed'} (the checker changed its level)`; } kept.push(q2); } else { W(v && v.problems); if (v && (v.problems || []).some((x) => /same task/.test(x))) tal(skOf(o.qs[k])).rep++; } }));
    // same-run check: rounds written side by side can't see each other, so compare this run's kept questions once
    if (sets.length > 1 && kept.length > 1) {
      const C = require('../lib/claude'), u = newUse();
      try {
        const full = (q) => [String(q.stem || '').replace(/\s+/g, ' ').slice(0, 500), ...(q.options || []).map((o, k) => `${'ABCD'[k]}. ${String(o).slice(0, 80)}`), ...(q.parts || []).map((p) => String(p.prompt || '').slice(0, 160))].join(' | ');
        const out = await C.callTool({ system: C.VERIFY_SYSTEM, sectionBlock: C.sectionBlock(unit.title, text), toolName: 'mark_repeats', maxTokens: 1500, usage: u, step: 'check',
          instruction: kept.map((q, i) => `<question n="${i + 1}">${full(q)}</question>`).join('\n') +
            '\n\nThese questions were written for the same chapter at the same time. List every question that tests the SAME task as an EARLIER question in this list (same idea or skill, only the names, products, numbers or wording changed), with the earlier one it repeats. Questions on different ideas, or that need clearly different reasoning, are not repeats. If there are none, give an empty list.' });
        const drop = new Set((out.repeats || []).filter((r) => r && r.n > r.same_as && r.n <= kept.length).map((r) => r.n - 1));
        if (drop.size) { drop.forEach((i) => { W(['same task as another new question']); tal(skOf(kept[i])).rep++; }); kept = kept.filter((_, i) => !drop.has(i)); }
      } catch (e) { errs.push('same-run check: ' + String(e.message).slice(0, 160)); } finally { add(u); }
    }
    // 1 Jan 2027 (Philip): typed State/Name parts become four tap choices before they reach the bank (Haiku)
    { const TT = require('../lib/taptap'), C2 = require('../lib/claude'), u = newUse(); try { await Promise.all(kept.filter((q) => TT.recallParts(q).length).map((q) => TT.convert(C2, book, q, u, 'check').catch(() => 0))); } finally { add(u); } }
    kept.forEach((q) => tal(skOf(q)).kept++);
    return save({ state: 'done', kept, rejected, wrote: qs.length, why, errs, use, focus: focus.length ? focus : null, sk: T, ...(newSecs ? { sections: newSecs } : {}) });
  } catch (e) { return save({ state: 'failed', kept: [], wrote: 0, why: { 'request failed': 1 }, errs: [...errs, String(e.message).slice(0, 200)], use }); }
}

// 18 Dec 2026 (Philip): a chapter's lesson is written ONCE on the server and waits for the admin to read and approve it;
// every family then gets that same lesson (js/app.js getLesson uses only approved library lessons).
async function jobLesson(job, book, unit) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000);
    if (text.length < 300) return save({ state: 'failed', errs: ['no chapter text'], use });
    await save({ state: 'writing', n: 1 });
    const L = require('../lib/fns/learn').run;
    const sk = approvedSkills(await ghJson(SK_FILE(book.id), {}).catch(() => ({})), unit.id); // 18 Dec 2026: the lesson teaches the approved skills
    const lang = book.lang || 'en';
    let l = null, err = '';
    for (let t = 0; t < 2 && !l; t++) { const u = newUse(); try { l = await L({ title: unit.title, text, kind: book.kind || 'science', lang, bookLevel: book.level || '', book: book.id, skills: (sk || []).map((k) => ({ name: k.name, detail: k.detail })) }, u); } catch (e) { err = String(e.message).slice(0, 200); } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; } }
    if (!l || !Array.isArray(l.steps) || !l.steps.length) return save({ state: 'failed', errs: [err || 'no lesson came back'], use });
    delete l.usage;
    return save({ state: 'done', lesson: { ...l, v: book.kind === 'maths' ? 7 : 6, lang, at: Date.now(), from: 'library', checked: false, pending: true }, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergeLessons(job, meta, chs) {
  const all = await ghJson(`library/${meta.id}/lessons.json`, {});
  let added = 0;
  for (const c of chs) if (c.lesson && (!all[c.id] || (all[c.id].at || 0) < c.lesson.at)) { all[c.id] = meta.autopilot ? { ...c.lesson, pending: false } : c.lesson; added++; }
  if (added) {
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(all, null, 1)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: `library/${meta.id}/lessons.json`, sha: b.sha }], message: `Library: ${added} lesson${added === 1 ? '' : 's'} to review for ${meta.id} (job ${job})`, change: (cat) => cat });
  }
  return added;
}
// 28 Dec 2026 (Philip, option C): which questions may go live without the admin. They have already passed every check
// (the blind answer agrees with the key, the key is right for the chapter, clear, complete, right for the grade, easy on a
// phone, not a repeat, drawings and tables well formed). For now only kinds with one clear answer; longer written
// questions, drawings to make, and anything on a picture from the book still come to the admin.
const AUTO_TYPES = new Set(['mcq', 'graph', 'drawchoice', 'select', 'order', 'match', 'sort', 'short']);
const SPOT_N = 5;
const autoOK = (q) => !!q && !q.pending && AUTO_TYPES.has(q.type) && !q.figure && !q.rewritten; // 1 Jan 2027: one held by an automatic check stays in review
// Adds every finished chapter's questions to the book's bank in one commit. Safe to run twice (ids are checked).
// the kind of text a language question is built on ("Read the notice…"), or null
const TTYPES = ['notice', 'poster', 'timetable', 'email', 'message', 'post', 'webpage', 'tv guide', 'menu', 'play', 'journal', 'diary', 'form', 'leaflet', 'advertisement', 'letter', 'conversation', 'interview'];
const ttypeOf = (q) => { const m = String(q && q.stem || '').toLowerCase().match(/\bread (?:the|this|a|an|[a-z]+'s)\s+(?:short\s+|new\s+)?([a-z ]{3,20}?)(?:\s+(?:about|for|below|from|on|and)\b|[.:,]|$)/); if (!m) return null; return TTYPES.find((t) => m[1].includes(t)) || null; };
async function jobMerge(job, meta, chs) {
  const bank = await ghJson(`library/${meta.id}/questions.json`, {});
  if (meta.replace && !bank._replaced?.includes(job)) {
    const old = Object.entries(bank).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => l.map((q) => String(q.id)));
    for (const k of Object.keys(bank)) if (!k.startsWith('_')) delete bank[k];
    bank._removed = [...new Set([...(bank._removed || []), ...old])].slice(-2000);
    bank._replaced = [...(bank._replaced || []), job].slice(-20);
  }
  const have = new Set(Object.entries(bank).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => l.map((q) => String(q.id))));
  let added = 0, auto = 0, spot = 0, sameN = 0; const SC = require('../lib/samecheck'), fresh = {}; // fresh: this job's new questions, per chapter
  const bk1 = (await ghJson(CATALOG, []).catch(() => [])).find((b) => b.id === meta.id), TTYPE = bk1 && bk1.kind === 'language' ? ttypeOf : null;
  chs.forEach((c, ci) => { const autoIds = [];
    (c.kept || []).forEach((q, k) => {
      const id = `j${String(job).slice(-5)}${ci}${k}`;
      if (have.has(id)) return;
      // 1 Jan 2027: batches written at the same time can't see each other: the same question twice at one level → keep one
      if (q.skill != null && q.src !== 'book' && !q.fmt) { const L0 = bank[c.id] || [], lv = Number(q.level) || 2, n0 = L0.filter((x) => x && String(x.skill) === String(q.skill) && (Number(x.level) || 2) === lv).length; if (n0 >= IDEA_CAP) { sameN++; return; } } // 1 Jan 2027: key idea full at this level
      if (TTYPE && q.src !== 'book' && !q.fmt) { const tt = TTYPE(q); if (tt) { const all = [...(bank[c.id] || []), ...(fresh[c.id] || [])], n0 = all.filter((x) => x && TTYPE(x) === tt).length; if (n0 >= 2) { sameN++; return; } } } // 2 Jan 2027 (Philip: the notices "all look the same"): at most 2 of one text type per chapter (language books)
      const w = SC.words(q), F = (fresh[c.id] = fresh[c.id] || []);
      if (F.some((x) => SC.same(q, x.q, w, x.w))) { sameN++; return; }
      F.push({ q, w });
      // 28 Dec 2026 (Philip): a question that passed every check, of a kind with one clear answer, goes straight to
      // children; the rest wait in "To review"
      const ok = meta.pending && meta.auto && autoOK(q);
      (bank[c.id] = bank[c.id] || []).push({ ...q, ...(meta.pending && !ok ? { pending: true } : {}), ...(ok ? { auto: job } : {}), id }); added++;
      if (ok) { auto++; autoIds.push(id); }
    });
    // up to 5 of them, picked at random, for the admin to glance at on the child's screen
    const L = bank[c.id] || [];
    for (const id of autoIds.sort(() => Math.random() - 0.5).slice(0, SPOT_N)) { const q = L.find((x) => x.id === id); if (q) { q.spot = 1; spot++; } }
  });
  meta.auto_n = auto; meta.spot_n = spot; meta.same_n = sameN;
  // 20 Dec 2026: mostly repeats or "no new task left" and at most 1 kept → that skill is full for now; 2+ kept → not full
  let fullCh = false;
  if (meta.replace && bank._full && !bank._replaced?.includes('full:' + job)) { delete bank._full; fullCh = true; }
  for (const c of chs) for (const [k, t] of Object.entries(c.sk || {})) {
    const L = Array.isArray(bank[c.id]) ? bank[c.id] : [], n = k === '*' ? L.length : L.filter((q) => String(q.skill) === k).length, F = bank._full || (bank._full = {});
    if (t.asked >= 2 && t.kept <= 1 && t.rep + t.skip >= Math.ceil(t.asked / 2)) { (F[c.id] = F[c.id] || {})[k] = n; fullCh = true; }
    else if (t.kept >= 2 && F[c.id] && F[c.id][k] != null) { delete F[c.id][k]; fullCh = true; }
  }
  // 29 Dec 2026: sections made during the run are kept for next time (and for the chapter map)
  const newSec = chs.filter((c) => Array.isArray(c.sections) && c.sections.length), files = [];
  if (newSec.length) { const sf = await ghJson(SEC_FILE(meta.id), {}).catch(() => ({})); for (const c of newSec) if (!(sf[c.id] && sf[c.id].list)) sf[c.id] = { at: Date.now(), list: c.sections };
    const sb = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sf)).toString('base64'), encoding: 'base64' } }); files.push({ path: SEC_FILE(meta.id), sha: sb.sha }); }
  if (added || meta.replace || fullCh || files.length) {
    const total = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + l.length, 0);
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(bank)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: `library/${meta.id}/questions.json`, sha: b.sha }, ...files], message: `Library: ${added} new questions for ${meta.id} (job ${job})`,
      change: (cat) => cat.map((x) => (x.id === meta.id ? { ...x, questionCount: total, rev: (x.rev || 1) + 1 } : x)) });
  }
  // the ones that went live get their new-number versions, as approved ones do
  if (auto) { try { const book = (await ghJson(CATALOG, [])).find((x) => x.id === meta.id), ids = new Set(Object.entries(bank).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => l.filter((q) => q.auto === job).map((q) => String(q.id))));
    if (book) { const v = await variantsStart(book, needVariants(bank, book.units || [], ids)).catch(() => null); if (v && v.job) meta.vjob = v.job; } } catch (e) {} }
  return added;
}

async function jobStatus(job, force) {
  const meta = (await pilot.readFile(jobPath(job, 'job'))).data;
  if (!meta) throw err(404, 'No such job.');
  const files = await pilot.listDir(`jobs/${pilot.safe(job)}`);
  const chs = (await Promise.all(meta.units.map((u) => (files.some((f) => f.name === `${u.id}.json`) ? pilot.readFile(jobPath(job, u.id)).then((r) => r.data) : null))))
    .map((c, i) => c || { id: meta.units[i].id, title: meta.units[i].title, state: 'waiting' });
  // a chapter not updated for 6 minutes was cut off (the server's time limit)
  for (const c of chs) if (!['done', 'failed'].includes(c.state) && (force || Date.now() - (c.t || meta.t0) > 360000)) { c.state = 'failed'; c.why = { 'ran out of time': 1 }; }
  const finished = chs.every((c) => c.state === 'done' || c.state === 'failed');
  if (finished && !meta.merged) {
    meta.added = meta.what === 'lessons' ? await jobMergeLessons(job, meta, chs) : meta.what === 'skills' ? await jobMergeSkills(job, meta, chs) : meta.what === 'tag' ? await jobMergeTags(job, meta, chs) : meta.what === 'style' ? await jobMergeStyle(job, meta, chs) : meta.what === 'sections' ? await jobMergeSections(job, meta, chs) : meta.what === 'plan' ? await jobMergePlan(job, meta, chs) : meta.what === 'refs' ? await jobMergeRefs(job, meta, chs) : meta.what === 'variants' ? await jobMergeVariants(job, meta, chs) : await jobMerge(job, meta, chs); meta.merged = Date.now();
    await pilot.writeFile(jobPath(job, 'job'), meta, `Job ${job}: merged`);
    if (meta.autopilot) { const st = await autoGet(meta.id).catch(() => null); if (st && !(st.mergedJobs || []).includes(job)) { st.mergedJobs = [...(st.mergedJobs || []), job].slice(-40); /* 31 Dec 2026: a job merged twice at once ("0 kept of 57" after "38 kept of 57") is reported and costed once */ { const usd = chs.reduce((a, c) => a + (Number((c.use || {}).usd) || 0), 0); if (usd > 0) { st.cost = Math.round(((st.cost || 0) + usd) * 10000) / 10000; if ((meta.what || 'questions') !== 'questions') await autoPut(st); } } // 31 Dec 2026: a writing job's cost, from its own report
      if ((meta.what || 'questions') === 'questions' && typeof meta.added === 'number') { { const wr = chs.reduce((a, c) => a + (Number(c.wrote) || 0), 0), Wh = {}; for (const c of chs) for (const [k, v] of Object.entries(c.why || {})) Wh[k] = (Wh[k] || 0) + v;
        const top = Object.entries(Wh).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${v} ${k}`).join(', '); // 31 Dec 2026: why the rest were dropped, so it can be seen
        st.log.push(`${meta.added} new question${meta.added === 1 ? '' : 's'} kept${wr ? ` of ${wr} written` : ''}${top ? ` (dropped: ${top})` : ''}${meta.same_n ? ` · ${meta.same_n} repeat${meta.same_n === 1 ? '' : 's'} of each other dropped` : ''}`); } await autoPut(st); } await autoKick(st, { after: meta.what || 'questions', job }); } }
  }
  const use = chs.reduce((a, c) => { for (const k of Object.keys(a)) a[k] += (c.use || {})[k] || 0; return a; }, newUse());
  return { job, what: meta.what || 'questions', id: meta.id, title: meta.title, t0: meta.t0, merged: meta.merged || null, added: meta.added || 0, pending: !!meta.pending, auto_n: meta.auto_n || 0, spot_n: meta.spot_n || 0, replace: !!meta.replace, use,
    chapters: chs.map((c) => ({ id: c.id, title: c.title, state: c.state, ...(c.rejected ? { rejected: c.rejected } : {}), n: c.n || 0, full: !!c.full, fullNow: Object.values(c.sk || {}).some((t) => t.asked >= 2 && t.kept <= 1 && t.rep + t.skip >= Math.ceil(t.asked / 2)), wrote: c.wrote || 0, kept: (c.kept || []).length, steps: c.lesson ? c.lesson.steps.length : 0, skills: (c.skills || c.rules || []).length, missing: Array.isArray(c.cover) ? c.cover.length : Array.isArray(c.suggest) ? c.suggest.length : null, tagged: Object.keys(c.tags || {}).length, varied: Object.values(c.made || {}).filter((r) => r && r.variants && r.variants.length).length, focus: c.focus || null, why: c.why || {}, errs: c.errs || [] })) };
}

async function lessonStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
  if (!book) throw err(404, 'That book is not in the library.');
  const have = await ghJson(`library/${book.id}/lessons.json`, {});
  const only = Array.isArray(body.units) && body.units.length ? new Set(body.units.map(String)) : null;
  // without a choice of chapters: only the chapters that have no lesson yet
  const units = (book.units || []).filter((u) => (only ? only.has(u.id) : !(have[u.id] && have[u.id].steps))).slice(0, 40);
  if (!units.length) throw err(400, 'Every chapter already has a lesson. Choose a chapter to rewrite it.');
  const job = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const meta = { job, what: 'lessons', id: book.id, title: book.title, t0: Date.now(), ...(body.autopilot === true ? { autopilot: true } : {}), units: units.map((u) => ({ id: u.id, title: u.title })) };
  await pilot.writeFile(jobPath(job, 'job'), meta, `Job ${job}: lessons for ${book.id}`);
  // 6 chapters at a time
  const queue = [...units], work = require('../lib/bookcost').none(() => Promise.all(Array.from({ length: Math.min(6, units.length) }, async () => { while (queue.length) await jobLesson(job, book, queue.shift()); })))
    .then(() => jobStatus(job)).catch(() => {});
  if (!later(work, () => jobStatus(job, true))) await work;
  return { job };
}
// ---- skills jobs (18 Dec 2026) ----
const newJobId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
async function runUnits(meta, units, fn, at = 6) {
  await pilot.writeFile(jobPath(meta.job, 'job'), meta, `Job ${meta.job}: ${meta.what} for ${meta.id}`);
  const queue = [...units], work = require('../lib/bookcost').none(() => Promise.all(Array.from({ length: Math.min(at, units.length) }, async () => { while (queue.length) await fn(queue.shift()); })))
    .then(() => jobStatus(meta.job)).catch(() => {});
  if (!later(work, () => jobStatus(meta.job, true))) await work;
  return { job: meta.job };
}
const SKILL_SYSTEM = 'You plan what a learner must be able to do after studying a textbook chapter, the way an experienced teacher writes a scheme of work.';
// 29 Dec 2026 (Philip): after the skills are written (or when asked), a second look compares them with the whole chapter,
// exercises included, and lists anything a question could test that no skill covers. The admin adds the ones that matter.
// 29 Dec 2026 (Philip: "I ran this a few times and each time it gave me more skills"): the check is told that most
// chapters have nothing missing, only a heading or exercise question counts as evidence, and what the admin already said
// is "not needed" is never suggested again; suggestions too close to an existing skill are dropped.
const words = (t) => new Set(String(t || '').toLowerCase().match(/[a-z]{4,}/g) || []);
const closeTo = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size) >= 0.6; };
// 29 Dec 2026 (Philip: "what if a chapter has more than 10 skills?"): how many skills a chapter gets grows with its length,
// about one per 3 printed pages (a page is about 2,500 characters of text): at least 4, at most 20.
const skillRange = (text) => { const pages = String(text || '').length / 2500, hi = Math.max(8, Math.min(20, Math.round(pages / 3))); return { lo: Math.min(4, hi), hi, pages: Math.round(pages) }; };
async function coverCheck(C, book, unit, text, skills, use, dismissed = []) {
  if (skills.length >= skillRange(text).hi) return []; // as many skills as a chapter this long needs
  const u = newUse();
  try {
    const out = await C.callTool({ system: SKILL_SYSTEM, sectionBlock: C.sectionBlock(unit.title, text), toolName: 'save_coverage', maxTokens: 1800, usage: u, step: 'check', force: true,
      instruction: `<skills>\n${skills.map((k, i) => `${i + 1}. ${k.name}: ${k.detail}`).join('\n')}\n</skills>\n\nThese are the skills planned for this chapter. Go through the chapter section by section, including its key terms, worked examples and exercise questions. ` +
        'List only a MAIN point of the chapter that NONE of these skills covers, even partly: something with its own section heading, or tested by one of the chapter\'s own exercise questions (quote that heading or question as evidence). ' +
        'Do not split an existing skill into smaller ones, and leave out introductions, contents, side notes and examples of something a skill already covers. Most chapters have nothing missing: an empty list is the usual answer. At most 3.' +
        (dismissed.length ? `\n\nThe teacher already decided these are NOT needed; never suggest them or anything like them: ${dismissed.map((d) => `"${String(d).slice(0, 60)}"`).join(', ')}.` : '') });
    return ((out && out.missing) || []).filter((x) => x && x.name && x.detail && x.evidence)
      .filter((x) => !skills.some((k) => closeTo(`${x.name} ${x.detail}`, `${k.name} ${k.detail}`)) && !dismissed.some((d) => closeTo(x.name, d))).slice(0, 3)
      .map((x) => ({ name: String(x.name).slice(0, 60), detail: String(x.detail).slice(0, 240), level: [1, 2, 3, 4].includes(x.level) ? x.level : 2, from: String(x.evidence || '').slice(0, 160) }));
  } catch (e) { return []; } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; }
}
async function jobSkill(job, book, unit, coverOnly, opts = {}) {
  const save = (st) => opts.returnOnly ? Promise.resolve(st) : pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000);
    if (text.length < 300) return save({ state: 'failed', errs: ['no chapter text'], use });
    await save({ state: 'writing', n: 1 });
    const C = require('../lib/claude'), CC = require('../lib/copycheck'), adult = C.isAdult(book.level || '');
    if (coverOnly) { const cover = await coverCheck(C, book, unit, text, coverOnly.skills, use, coverOnly.dismissed); return save({ state: 'done', cover, use }); }
    // 29 Dec 2026: with the chapter's parts, enough skills to give every teaching part at least one
    const R = skillRange(text); if (Array.isArray(opts.parts)) R.hi = Math.min(20, Math.max(R.hi, opts.parts.filter((x) => x.k === 'teach').length));
    let out = null, e1 = '';
    for (let t = 0; t < 2 && !out; t++) {
      const u = newUse();
      try {
        out = await C.callTool({ system: SKILL_SYSTEM, sectionBlock: C.sectionBlock(unit.title, text), toolName: 'save_skills', maxTokens: 4000, usage: u, step: 'check', force: true,
          instruction: `List the skills ${adult ? 'an adult learner' : `a ${book.level || 'school'} student`} must have after this chapter: ${R.lo}-${R.hi} skills (the chapter is about ${R.pages} pages) that together cover EVERYTHING the chapter teaches, in the order it teaches them. One skill = one idea a test question could check; a longer chapter needs more skills, not broader ones.\n` +
            '- Each skill is something the learner can DO and a question could test (not just a topic name).\n- Keep unrelated ideas apart and don\'t split one idea into several skills.\n' +
            '- Leave out the book\'s introductions, contents pages, publisher information and exercises themselves.\n' +
            '- Start from what the book itself says the chapter teaches: its learning-goal boxes (You will learn to, Key learning, Learning objectives, You should be able to, Checkpoint, Language focus and the like) and its chapter summary. Every goal in them must be covered by the skills. (1 Jan 2027)\n' +
            '- Only skills a question in a phone app can test (typing, tapping, choosing, writing). Leave out listening, speaking, pair or group work, games, presentations, research projects, and pronunciation by sound (a spelling pattern is fine). A book page may also carry a previous student\'s handwriting: that is not the book.\n' +
            '- For each skill give 2-3 short examples copied from the chapter (sentences, words or cases that show it): the question writer uses them as a guide.\n' +
            (CC.ownWords(book.id) ? `- ${CC.RULE}\n` : '') + `- Write in ${book.lang && book.lang !== 'en' ? 'the chapter\'s language' : 'English'}.` +
            (Array.isArray(opts.parts) && opts.parts.length ? `\n- The chapter's parts are below. Every part marked teach must be covered by at least one skill:\n${opts.parts.map((x, i) => `${i + 1}. [${x.k}] ${x.t}`).join('\n')}` : '') });
      } catch (e) { e1 = String(e.message).slice(0, 200); } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; }
    }
    const tag = Math.random().toString(36).slice(2, 6);
    const skills = ((out && out.skills) || []).filter((x) => x && x.name && x.detail && !/\b(excluded|spoken practice|not tested|cannot be tested)\b/i.test(String(x.detail))).slice(0, R.hi) /* 1 Jan 2027: it sometimes lists a speaking skill and notes it's excluded */
      .map((x, i) => ({ id: `${tag}${i + 1}`, name: String(x.name).slice(0, 60), detail: String(x.detail).slice(0, 240), level: [1, 2, 3, 4].includes(x.level) ? x.level : 2, ...(Array.isArray(x.examples) && x.examples.length ? { ex: x.examples.slice(0, 3).map((e) => String(e).slice(0, 160)) } : {}) }));
    if (skills.length < 2) return save({ state: 'failed', errs: [e1 || 'no skills came back'], use });
    if (opts.returnOnly) return { skills, use };
    const suggest = await coverCheck(C, book, unit, text, skills, use);
    return save({ state: 'done', skills, suggest, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergeSkills(job, meta, chs) {
  const all = await ghJson(SK_FILE(meta.id), {});
  let added = 0;
  for (const c of chs) if (c.skills && c.skills.length) { all[c.id] = { skills: c.skills, pending: true, at: Date.now(), ...(c.suggest && c.suggest.length ? { suggest: c.suggest } : {}) }; added++; }
    else if (Array.isArray(c.cover) && all[c.id]) { if (c.cover.length) all[c.id].suggest = c.cover; else delete all[c.id].suggest; added++; } // a coverage check on approved skills
  if (added) {
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(all, null, 1)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: SK_FILE(meta.id), sha: b.sha }], message: `Library: skills to review for ${added} chapter${added === 1 ? '' : 's'} of ${meta.id} (job ${job})`, change: (cat) => cat });
  }
  return added;
}
// 29 Dec 2026 (Philip: "I need to be confident that we cover every aspect of the book"): the CHAPTER PLAN. For each
// chapter: its sections (made if missing), its key ideas (skills, written if missing), each key idea placed in the part
// that teaches it, and for every teaching part no key idea covers, a suggested key idea (or why it wouldn't be tested).
// The admin reviews it on the Chapter plan page (renderSkills), part by part, and approves it.
async function jobPlan(job, book, unit, secs, skillsIn) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    const text = await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '');
    if (text.length < 300) return save({ state: 'failed', errs: ['no chapter text'], use });
    await save({ state: 'writing', n: 1 });
    const C = require('../lib/claude'), SC = require('../lib/sections');
    let newSecs = null; if (!Array.isArray(secs) || !secs.length) secs = newSecs = await SC.makeSections(C, unit.title, text, use);
    let skills = skillsIn, newSkills = null;
    if (!Array.isArray(skills) || !skills.length) {
      // write the key ideas part by part: tell the writer the parts so it covers each teaching part
      await jobSkill(`${job}`, book, unit, null, { returnOnly: true, parts: secs }).then((r) => { if (r && r.skills) { skills = newSkills = r.skills; if (r.use) for (const k of USE_KEYS) use[k] += r.use[k] || 0; } });
      if (!skills || !skills.length) return save({ state: 'failed', errs: ['no key ideas came back'], use, ...(newSecs ? { sections: newSecs } : {}) });
    }
    const parts = secs.map((x, i) => `${i + 1}. [${x.k}] ${x.t} (p. ${Math.floor(x.s / 2500) + 1}-${Math.max(Math.floor(x.s / 2500) + 1, Math.ceil(x.e / 2500))})`).join('\n');
    const u = newUse(); let out = null;
    try {
      out = await C.callTool({ system: SKILL_SYSTEM, sectionBlock: C.sectionBlock(unit.title, text.slice(0, 160000)), toolName: 'save_plan', maxTokens: 4000, usage: u, step: 'check', force: true,
        instruction: `<parts>\n${parts}\n</parts>\n<key_ideas>\n${skills.map((k, i) => `${i + 1}. ${k.name}: ${k.detail}`).join('\n')}\n</key_ideas>\n\n` +
          'The chapter is divided into the parts above (teach = teaches something; exercise and other are not taught). Place EVERY key idea in the teaching part that mainly teaches it. ' +
          'A key idea that teaches several parts (e.g. one key idea on three organelles, each in its own part) gets its main part plus also_parts, so each of those parts counts as covered. ' +
          'Then list every teaching part that no key idea covers: suggest one key idea for it, or, if nothing in it would ever be tested (a story, a reading box, a recap), say why in not_tested. ' +
          'Finally list the chapter\'s OWN learning goals (every question or goal in boxes such as Key learning, Learning objectives, You should be able to, Checkpoint), say which part each sums up and which key ideas cover it; if none does, suggest one. These boxes are what the book itself says must be learnt, so be strict: a key idea covers a goal only if a learner who has it could answer the goal fully. A part that one of these goals sums up IS tested: never give it a not_tested reason.' });
    } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; }
    const T = (n) => (secs[n - 1] ? secs[n - 1].t : null);
    const placed = ((out && out.placed) || []).filter((p) => p && skills[p.skill - 1] && T(p.part)).map((p) => ({ i: p.skill - 1, sec: T(p.part), also: [...new Set((p.also_parts || []).map(T).filter((t) => t && t !== T(p.part)))] }));
    const sugg = ((out && out.uncovered) || []).filter((x) => x && T(x.part) && secs[x.part - 1].k === 'teach').map((x) => ({ sec: T(x.part), name: String(x.name || '').slice(0, 60), detail: String(x.detail || '').slice(0, 240), level: [1, 2, 3, 4].includes(x.level) ? x.level : 2, not_tested: String(x.not_tested || '').slice(0, 160) }))
      .filter((x) => x.not_tested || (x.name && x.detail)).slice(0, 20);
    const goals = ((out && out.goals) || []).filter((g) => g && String(g.goal || '').trim()).slice(0, 30).map((g) => ({ q: String(g.goal).trim().slice(0, 240), a: String(g.answer || '').trim().slice(0, 500), sec: T(g.part) || null,
      by: [...new Set((g.covered_by || []).filter((n) => skills[n - 1]).map((n) => skills[n - 1].name))], ...((g.covered_by || []).some((n) => skills[n - 1]) || !g.name ? {} : { name: String(g.name).slice(0, 60), detail: String(g.detail || '').slice(0, 240), level: [1, 2, 3, 4].includes(g.level) ? g.level : 2 }) }));
    return save({ state: 'done', placed, secSuggest: sugg, goals, skills: skills.length, use, ...(newSecs ? { sections: newSecs } : {}), ...(newSkills ? { newSkills } : {}) });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergePlan(job, meta, chs) {
  const sf = await ghJson(SEC_FILE(meta.id), {}).catch(() => ({})), sk = await ghJson(SK_FILE(meta.id), {}).catch(() => ({}));
  let n = 0, secCh = false;
  for (const c of chs) {
    if (c.state !== 'done') continue;
    if (Array.isArray(c.sections) && c.sections.length && !(sf[c.id] && sf[c.id].list)) { sf[c.id] = { at: Date.now(), list: c.sections }; secCh = true; }
    const e = sk[c.id] && Array.isArray(sk[c.id].skills) && sk[c.id].skills.length ? sk[c.id] : (c.newSkills ? (sk[c.id] = { skills: c.newSkills, pending: true, at: Date.now() }) : null);
    if (!e) continue;
    const kept = e.skills.length && e.skills.every((k) => k.sec); // already placed (maybe by the admin): keep it
    if (!kept) for (const p of c.placed || []) if (e.skills[p.i]) { e.skills[p.i].sec = p.sec; if ((p.also || []).length) e.skills[p.i].also = p.also; }
    // 29 Dec 2026 (Philip: "why do I need to do it"): a chapter already placed keeps its main parts and only gains the other
    // parts each key idea also teaches; its Key learning (with the admin's links and "not needed") is kept if already there
    if (kept) for (const p of c.placed || []) { const k = e.skills[p.i]; if (!k) continue; const add = (p.also || []).filter((t) => t !== k.sec); if (add.length) k.also = [...new Set([...(k.also || []), ...add])]; }
    e.linkAt = Date.now();
    if (Array.isArray(c.goals) && !(kept && Array.isArray(e.goals))) { e.goals = c.goals.map(({ by, ...g }) => g); for (const g of c.goals) for (const nm of g.by || []) { const k = e.skills.find((x) => x.name === nm); if (k) k.goal = [...new Set([...(k.goal || []), g.q])]; } }
    e.secSuggest = (c.secSuggest || []).filter((x) => !(e.dismissed || []).includes(x.name)); if (!e.secSuggest.length) delete e.secSuggest;
    n++;
  }
  const files = [];
  if (secCh) { const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sf)).toString('base64'), encoding: 'base64' } }); files.push({ path: SEC_FILE(meta.id), sha: b.sha }); }
  if (n) { const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sk, null, 1)).toString('base64'), encoding: 'base64' } }); files.push({ path: SK_FILE(meta.id), sha: b.sha }); }
  if (files.length) await commitWith({ files, message: `Library: chapter plans for ${n} chapter${n === 1 ? '' : 's'} of ${meta.id} (job ${job})`, change: (cat) => cat });
  return n;
}
async function planStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
  if (!book) throw err(404, 'That book is not in the library.');
  const sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({})), sk = await ghJson(SK_FILE(book.id), {}).catch(() => ({}));
  const only = Array.isArray(body.units) && body.units.length ? new Set(body.units.map(String)) : null;
  const units = (book.units || []).filter((u) => !only || only.has(u.id)).slice(0, 40);
  if (!units.length) throw err(400, 'No chapters chosen.');
  const job = newJobId();
  return runUnits({ job, what: 'plan', id: book.id, title: `${book.title} · chapter plans`, t0: Date.now(), ...(body.autopilot === true ? { autopilot: true } : {}), units: units.map((u) => ({ id: u.id, title: u.title })) }, units,
    (u) => jobPlan(job, book, u, sf[u.id] && sf[u.id].list, sk[u.id] && sk[u.id].skills));
}
// 29 Dec 2026: chapter maps for chapters that don't have one yet (or the ones asked for)
async function jobSections(job, book, unit) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    const text = await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '');
    if (text.length < 300) return save({ state: 'failed', errs: ['no chapter text'], use });
    await save({ state: 'writing', n: 1 });
    const list = await require('../lib/sections').makeSections(require('../lib/claude'), unit.title, text, use);
    return save({ state: 'done', sections: list, skills: list.length, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergeSections(job, meta, chs) {
  const sf = await ghJson(SEC_FILE(meta.id), {}).catch(() => ({})); let added = 0;
  for (const c of chs) if (Array.isArray(c.sections) && c.sections.length) { sf[c.id] = { at: Date.now(), list: c.sections }; added++; }
  if (added) { const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sf)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: SEC_FILE(meta.id), sha: b.sha }], message: `Library: chapter maps for ${added} chapter${added === 1 ? '' : 's'} of ${meta.id} (job ${job})`, change: (cat) => cat }); }
  return added;
}
async function sectionsStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
  if (!book) throw err(404, 'That book is not in the library.');
  const have = await ghJson(SEC_FILE(book.id), {}).catch(() => ({}));
  const only = Array.isArray(body.units) && body.units.length ? new Set(body.units.map(String)) : null;
  const units = (book.units || []).filter((u) => (only ? only.has(u.id) : !(have[u.id] && have[u.id].list))).slice(0, 40);
  if (!units.length) throw err(400, 'Every chapter already has its map.');
  const job = newJobId();
  return runUnits({ job, what: 'sections', id: book.id, title: `${book.title} · chapter maps`, t0: Date.now(), units: units.map((u) => ({ id: u.id, title: u.title })) }, units, (u) => jobSections(job, book, u));
}
async function skillsStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
  if (!book) throw err(404, 'That book is not in the library.');
  const have = await ghJson(SK_FILE(book.id), {});
  const only = Array.isArray(body.units) && body.units.length ? new Set(body.units.map(String)) : null;
  const sk = (u) => (have[u.id] && have[u.id].skills) || [];
  if (body.cover) { // 29 Dec 2026: check the existing skills for anything missing
    const cu = (book.units || []).filter((u) => (!only || only.has(u.id)) && sk(u).length).slice(0, 40);
    if (!cu.length) throw err(400, 'No chapter has skills yet.');
    const job = newJobId();
    return runUnits({ job, what: 'skills', id: book.id, title: `${book.title} · missing skills check`, t0: Date.now(), units: cu.map((u) => ({ id: u.id, title: u.title })) }, cu, (u) => jobSkill(job, book, u, { skills: sk(u), dismissed: (have[u.id] && have[u.id].dismissed) || [] }));
  }
  const units = (book.units || []).filter((u) => (only ? only.has(u.id) : !sk(u).length)).slice(0, 40);
  if (!units.length) throw err(400, 'Every chapter already has its skills. Choose a chapter to write them again.');
  const job = newJobId();
  return runUnits({ job, what: 'skills', id: book.id, title: `${book.title} · skills`, t0: Date.now(), units: units.map((u) => ({ id: u.id, title: u.title })) }, units, (u) => jobSkill(job, book, u));
}
// Sorting a chapter's existing questions into its approved skills (after approval, or when asked).
async function jobTag(job, book, unit, skills, qs) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse(), tags = {}, errs = [];
  try {
    if (!qs.length) return save({ state: 'done', tags, n: 0, use });
    await save({ state: 'writing', n: qs.length });
    const C = require('../lib/claude');
    const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000);
    const skl = skills.map((k, i) => `${i + 1}. ${k.name}: ${k.detail}`).join('\n');
    const full = (q) => [String(q.stem || '').replace(/\s+/g, ' ').slice(0, 400), ...(q.options || []).map((o, k) => `${'ABCD'[k]}. ${String(o).slice(0, 60)}`), ...(q.parts || []).map((p) => String(p.prompt || '').slice(0, 140))].join(' | ');
    for (let a = 0; a < qs.length; a += 50) {
      const chunk = qs.slice(a, a + 50), u = newUse();
      try {
        const out = await C.callTool({ system: SKILL_SYSTEM, sectionBlock: C.sectionBlock(unit.title, text), toolName: 'tag_skills', maxTokens: 2000, usage: u, step: 'check', force: true,
          instruction: `The chapter's skills:\n${skl}\n\nQuestions:\n${chunk.map((q, i) => `<question n="${i + 1}">${full(q)}</question>`).join('\n')}\n\nFor EVERY question, give the number of the one skill it mainly tests.` });
        for (const t of (out && out.tags) || []) { const q = chunk[t.n - 1], k = skills[t.skill - 1]; if (q && k) tags[q.id] = k.id; }
      } catch (e) { errs.push(String(e.message).slice(0, 200)); } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; }
    }
    return save({ state: errs.length && !Object.keys(tags).length ? 'failed' : 'done', tags, n: qs.length, errs, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergeTags(job, meta, chs) {
  const bank = await ghJson(`library/${meta.id}/questions.json`, {});
  let added = 0;
  for (const c of chs) for (const q of bank[c.id] || []) { const k = (c.tags || {})[q.id]; if (k && q.skill !== k) { q.skill = k; added++; } }
  if (added) {
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(bank)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: `library/${meta.id}/questions.json`, sha: b.sha }], message: `Library: ${added} questions sorted into skills for ${meta.id} (job ${job})`, change: (cat) => cat });
  }
  return added;
}
async function tagStart(book, unitIds) {
  const sk = await ghJson(SK_FILE(book.id), {}), bank = await ghJson(`library/${book.id}/questions.json`, {});
  const units = (book.units || []).filter((u) => unitIds.includes(u.id) && approvedSkills(sk, u.id) && (bank[u.id] || []).length);
  if (!units.length) return null;
  const job = newJobId();
  return runUnits({ job, what: 'tag', id: book.id, title: `${book.title} · sorting questions into skills`, t0: Date.now(), units: units.map((u) => ({ id: u.id, title: u.title })) }, units,
    (u) => jobTag(job, book, u, approvedSkills(sk, u.id), bank[u.id] || []));
}
// ---- 18 Dec 2026 (Philip): reviewing one by one, "Fix it", and each book's own style ----
const STYLE_FILE = (id) => `library/${id}/style.json`;
const approvedStyle = (m) => (m && !m.pending && Array.isArray(m.rules) && m.rules.length ? m.rules : null);
const approvedLayouts = (m) => (m && !m.pending && Array.isArray(m.layouts) && m.layouts.length ? m.layouts : null);
const cleanLayouts = (l) => (Array.isArray(l) ? l : []).filter((x) => x && x.name && x.example).slice(0, 8).map((x) => ({ name: String(x.name).slice(0, 60), use: String(x.use || '').slice(0, 160), example: String(x.example).slice(0, 1500) }));
// 30 Dec 2026 (Philip: an ordering question listed the steps already in the right order, so the answer was (1)-(5)):
// when the right option is the listed order, the steps are jumbled and every option renumbered to match
// 2 Jan 2027 (Philip's Unit 1 review): the app shuffles the options, so "Option B" in an explanation points at the wrong one: quote the option's words instead
function letterfix(q) { if (!q || !Array.isArray(q.options) || q.options.length < 2 || !q.explanation) return q;
  const T = (L) => { const o = q.options['ABCDEF'.indexOf(L)]; if (o == null) return null; let t = String(o).split(/,\s*e\.g\./)[0].replace(/[.!?]+$/, ''); if (t.length > 70) t = t.slice(0, 70).replace(/\s+\S*$/, '') + ' ...'; return `'${t}'`; };
  let e = String(q.explanation);
  e = e.replace(/\b[Oo]ptions?\s+([A-F])((?:\s*(?:,|and|or)\s*(?:option\s+)?[A-F])*)\b/g, (m, a, rest) => { const Ls = [a, ...(rest.match(/[A-F]/g) || [])], ts = Ls.map(T); if (ts.some((x) => !x)) return m; return ts.length === 1 ? ts[0] : `${ts.slice(0, -1).join(', ')} and ${ts[ts.length - 1]}`; });
  e = e.replace(/\b(the (?:correct )?answer is|so the answer is|answer)\s+\(?([A-F])\)?(?=[\s.,;:]|$)/gi, (m, w, L) => (T(L) ? `${w} ${T(L)}` : m));
  e = e.replace(/^'([a-z])/, (m, c) => `'${c.toUpperCase()}`);
  q.explanation = e; return q; }
const cfix = (q) => { letterfix(q); if (q && Array.isArray(q.parts)) q.parts.forEach((p) => { if (p && p.marks === 1 && Array.isArray(p.mark_scheme) && p.mark_scheme.length > 1) p.mark_scheme = [p.mark_scheme.join(' OR ')]; }); /* 2 Jan 2027: one line per mark */ const f = q && require('../lib/stylefit').combofix(q); if (f) { q.stem = f.stem; q.options = f.options; } if (q) require('../lib/stylefit').choicefix(q); if (q && q.type === 'mcq' && q.stem && !q.build && !/\?|\b(which|what|why|how|choose|select|identify|true or false|build|tap|listen)\b/i.test(q.stem)) q.stem = `${String(q.stem).trim()} ${/_{3,}/.test(q.stem) && (q.options || []).every((o) => String(o).split(/\s+/).length <= 3) ? 'Which answer fits the blank?' : 'Which statement is correct?'}`; /* 2 Jan 2027: not after a blank with one-word choices, nor on a build-a-sentence */ /* 31 Dec 2026: an MCQ that never asked anything */ if (q) { const r = require('../lib/qcheck').check(q); if (r.flags.length) { q.pending = true; q.qnote = `Automatic check: ${r.flags.join('; ')}`; } } return q; }; // 31 Dec 2026: (1)(2)(3) statements back in the question
function unorder(q) {
  if (!q || !Array.isArray(q.options) || typeof q.correct_option !== 'string') return q;
  const lines = String(q.stem || '').split('\n'), at = [], re = /^(\s*[-•*]?\s*)\((\d)\)\s*(.*)$/;
  lines.forEach((l, i) => { const m = l.match(re); if (m) at.push({ i, pre: m[1], n: Number(m[2]), t: m[3] }); });
  const n = at.length; if (n < 3 || at.some((x, k) => x.n !== k + 1)) return q;
  const ans = String(q.options['ABCD'.indexOf(q.correct_option)] || ''), seq = (ans.match(/\((\d)\)/g) || []).map((x) => Number(x[1]));
  if (seq.length !== n || seq.some((x, k) => x !== k + 1) || /\bonly\b|\band\b/i.test(ans)) return q;
  let p; do { p = [...Array(n).keys()].sort(() => Math.random() - 0.5); } while (p.every((x, k) => x === k));
  const newNum = {}; p.forEach((old, k) => { newNum[old + 1] = k + 1; });
  const out = [...lines]; p.forEach((old, k) => { const src = at[old]; out[at[k].i] = `${at[k].pre}(${k + 1}) ${src.t}`; });
  const ren = (t) => String(t).replace(/\((\d)\)/g, (m, d) => (newNum[d] ? `(${newNum[d]})` : m));
  return { ...q, stem: out.join('\n'), options: q.options.map(ren), ...(q.explanation ? { explanation: ren(q.explanation) } : {}) };
}
// 19 Dec 2026: a question that lists 3+ "label: value" lines where the book uses a table is turned INTO the book's table
// (same header row), instead of being thrown away.
function toTable(q, layouts) {
  const L = layouts && layouts.find((x) => /\|/.test(x.example)); if (!L || /\|.*\|/.test(String(q.stem || ''))) return q;
  const head = String(L.example).split('\n').find((l) => /^\s*\|.*\|\s*$/.test(l)), cols = head ? head.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()) : [];
  const hdr = cols.length === 2 ? cols : ['Item', 'Terms'];
  const lines = String(q.stem || '').split('\n'), out = []; let run = [];
  const kv = (l) => l.match(/^\s*[-•*]?\s*([A-Za-z][^:\n|]{1,60}?):\s+(\S.*)$/);
  const flush = () => { if (run.length >= 3) { if (out.length && out[out.length - 1].trim()) out.push(''); out.push(`| ${hdr[0]} | ${hdr[1]} |`, '|---|---|', ...run.map((m) => `| ${m[1].trim()} | ${m[2].trim().replace(/\|/g, '/')} |`), ''); } else out.push(...run.map((m) => m[0])); run = []; };
  for (const l of lines) { const m = kv(l); if (m) run.push(m); else { flush(); out.push(l); } }
  flush();
  return { ...q, stem: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}
// A book that sets terms out in a table: a question listing 3+ "label: value" lines instead of a table ignored the layout
const ignoresTable = (q, layouts) => !!(layouts && layouts.some((x) => /\|/.test(x.example)) && !/\|.*\|/.test(String(q.stem || '')) && (String(q.stem || '').match(/^\s*[-•*]?\s*[A-Za-z][^:\n|]{2,40}:\s*\S/gm) || []).length >= 3);
async function saveBank(id, bank, message) {
  const total = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + (Array.isArray(l) ? l.length : 0), 0);
  const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(bank)).toString('base64'), encoding: 'base64' } });
  await commitWith({ files: [{ path: `library/${id}/questions.json`, sha: b.sha }], message, change: (cat) => cat.map((x) => (x.id === id ? { ...x, questionCount: total, rev: (x.rev || 1) + 1 } : x)) });
  return total;
}
// approve / delete a batch of questions, applied to the bank as it is NOW on GitHub (so jobs merging at the same time aren't lost)
async function qDecide(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const bank = await ghJson(`library/${body.id}/questions.json`, {}), removed = new Set(Array.isArray(bank._removed) ? bank._removed : []);
  let a = 0, r = 0, s = 0, more = 0;
  for (const x of (Array.isArray(body.approve) ? body.approve : []).slice(0, 500)) { const q = (bank[x.u] || []).find((y) => String(y.id) === String(x.id)); if (q && q.pending) { delete q.pending; q.ok = Math.max(Date.now(), ((q.chg && q.chg.at) || 0) + 1); a++; } else if (q && (!q.ok || q.okBy || (q.chg && q.ok < (q.chg.at || 0)))) { delete q.spot; delete q.okBy; q.ok = Math.max(Date.now(), ((q.chg && q.chg.at) || 0) + 1); s++; /* 3 Jan 2027: your approval always counts as after Claude's last change (some change times were stamped wrong) */ } } // a question Claude changed needs your approval again // 1 Jan 2027: any live question you approve is marked as checked by you // 28 Dec 2026: ok = checked by the admin
  for (const x of (Array.isArray(body.remove) ? body.remove : []).slice(0, 500)) { const l = bank[x.u] || [], i = l.findIndex((y) => String(y.id) === String(x.id));
    if (i >= 0) { const [q] = l.splice(i, 1); removed.add(String(x.id)); r++;
      // 28 Dec 2026: Buddy approved one you didn't like, so every other question it approved in that chapter in the same
      // run joins your spot check
      if (q.auto) l.forEach((y) => { if (y.auto === q.auto && !y.spot && !y.pending) { y.spot = 1; more++; } }); } }
  for (const x of (Array.isArray(body.novary) ? body.novary : []).slice(0, 500)) { const q = (bank[x.u] || []).find((y) => String(y.id) === String(x.id)); if (q) { q.vary = false; delete q.variants; } }
  bank._removed = [...removed].slice(-2000);
  const total = a || r || s ? await saveBank(body.id, bank, `Library: ${a} approved, ${s} spot-checked, ${r} deleted in ${body.id}`) : null;
  // the approved ones get their new-number versions in the background
  let job = null;
  if (a) { const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (book) job = await variantsStart(book, needVariants(bank, book.units || [], new Set((body.approve || []).map((x) => String(x.id))))).catch(() => null); }
  return { approved: a, removed: r, spot: s, more, total, job: job && job.job };
}
const qFull = (q) => [String(q.stem || ''), ...(q.options || []).map((o, k) => `${'ABCD'[k]}. ${o}`), q.correct_option ? `Answer: ${q.correct_option}` : '',
  ...(q.parts || []).map((p) => `${p.label || ''} ${p.prompt || ''} [answer: ${(p.mark_scheme || []).join('; ')}]`), q.explanation ? `Why: ${q.explanation}` : ''].filter(Boolean).join('\n');
// "Fix it" → Buddy writes a new version of one question (same chapter, same skill), checked before it comes back
// 30 Dec 2026 (Philip: "do the restyle pass", aiming for about 95%): up to 24 questions per call are rewritten (6 at once) in the book's
// style (checked as usual; one that fails stays as it was), then the next call carries on; at the end the book is checked again
// the trial chapter is checked: under 85% the autopilot pauses and asks the admin; else the rest of the book is written,
// with the quality check's writing tips (they reach the writer through st.quality.advice)
async function autoTrialDecide(book, st) {
  if (!st.trial || st.trial.done || st.paused) return;
  const sc = st.quality && st.quality.overall, Q = st.quality || {};
  // 30 Dec 2026 (Philip): pause only for real quality problems (wrong answers, a style far from the exam). Key ideas short
  // of questions (often because doubtful ones wait in Review) are filled later, so they don't stop the book
  // 31 Dec 2026 (Philip's Biology trial "passed (–%)"): a trial whose check didn't come back is checked once more before it passes
  if (sc == null && !st.trial.rechecked) { st.trial.rechecked = Date.now(); st.qualityRun = null; st.log.push("The trial chapter's check didn't come back: checking it once more"); await autoPut(st); await autoQuality(book, st).catch(() => {}); return autoTrialDecide(book, st); }
  if (sc == null) st.log.push("The trial chapter's check didn't come back twice: carrying on (the full check runs after the fill-up)");
  const bad = (Q.acc != null && Q.acc < 90) || (Q.style != null && Q.style < 75);
  // 1 Jan 2027 (Philip: "generate a few test questions" for the first English book): the first book of its kind stops after
  // the trial chapter, whatever its score, so the admin sees the questions before the rest are written
  const firstOfKind = !(await ghJson(CATALOG, []).catch(() => [])).some((b) => b && b.id !== book.id && !b.trashed && (b.kind || 'science') === (book.kind || 'science') && b.upload);
  if (firstOfKind && !bad) { st.paused = Date.now(); st.needs = [...(st.needs || []).filter((n) => n.kind !== 'trial'), { kind: 'trial', u: st.trial.u, t: st.trial.t, score: sc, why: [`the first ${book.kind || 'science'} book: look at the trial chapter's questions before the rest are written`] }];
    st.log.push(`Trial chapter done (${sc ?? '–'}%): the first ${book.kind || 'science'} book, so paused for you to look at its questions`); await autoPut(st); return; }
  if (sc != null && bad) { st.paused = Date.now(); st.needs = [...(st.needs || []).filter((n) => n.kind !== 'trial'), { kind: 'trial', u: st.trial.u, t: st.trial.t, score: sc, why: [...(Q.acc != null && Q.acc < 90 ? [`answers right ${Q.acc}%`, ...(Q.notes || []).slice(0, 2)] : []), ...(Q.style != null && Q.style < 75 ? [`exam style ${Q.style}%`, ...(Q.gaps || []).slice(0, 2)] : [])].slice(0, 4) }];
    st.log.push(`Trial chapter scored ${sc}%: paused for the admin`); await autoPut(st); return; }
  await autoTrialGo(book, st);
}
async function autoTrialGo(book, st) {
  st.trial.done = Date.now(); st.paused = null; st.restyleRounds = 0; st.needs = (st.needs || []).filter((n) => n.kind !== 'trial');
  const rest = (book.units || []).filter((u) => u.id !== st.trial.u);
  st.round = 0; st.lastMiss = null; st.evalRound = -1; st.log.push(`Trial chapter passed (${(st.quality && st.quality.overall) ?? '–'}%): writing the other ${rest.length} chapters`); await autoPut(st);
  if (rest.length) await autoQuestions(book, rest.map((u) => u.id), Object.fromEntries(rest.map((u) => [u.id, autoCount(book, u)])), st);
  await autoPut(st);
}
// 1 Jan 2027 (Philip: "did you find the root cause"): rewrites run side by side and each only sees the chapter as it was,
// so two can turn into the same question (the level fix made 3 pairs). After parallel rewrites, one Haiku call lists the
// rewritten ones that repeat another question in the chapter (or an earlier rewrite); those keep their old version.
async function rewriteRepeats(book, list) {
  const C = require('../lib/claude'), drop = new Set(), byU = {}; for (const r of list) (byU[r.u] = byU[r.u] || []).push(r);
  const bank = await ghJson(`library/${book.id}/questions.json`, {});
  await Promise.all(Object.entries(byU).map(async ([u, rs]) => { const ids = new Set(rs.map((r) => String(r.id))), others = (bank[u] || []).filter((q) => q && !ids.has(String(q.id))).slice(-220);
    const all = [...others, ...rs.map((r) => r.q)], line = (q) => gist(q);
    try { const out = await C.callTool({ system: C.VERIFY_SYSTEM, sectionBlock: C.sectionBlock(u, ''), toolName: 'mark_repeats', maxTokens: 1500, usage: newUse(), step: 'check',
        instruction: all.map((q, i) => `<question n="${i + 1}">${line(q)}</question>`).join('\n') + `\n\nQuestions ${others.length + 1} to ${all.length} were just rewritten. List each of THOSE that asks the same thing at the same level as an EARLIER question in this list (only the names, numbers, organism or story changed), with the earlier one. If none, give an empty list.` });
      for (const r of out.repeats || []) if (r && r.n > others.length && r.n <= all.length && r.same_as < r.n) drop.add(String(rs[r.n - others.length - 1].id)); } catch (e) {} }));
  return drop;
}
async function autoRestyle(book, st) {
  const R = st.restyle; if (!R) return; if (!Array.isArray(R.queue)) R.queue = [];
  // 24 per call, 6 at once: 48 at once ran into the AI's rate limit and every rewrite failed (30 Dec 2026)
  const take = R.queue.splice(0, 18); await autoPut(st); // 18: picture rewrites take longer (5-minute limit)
  // 30 Dec 2026: no new rewrite after 3 minutes (picture rewrites are slow and the server stops at 5); the rest go back
  const out = []; let k = 0; const T0 = Date.now();
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (k < take.length && Date.now() - T0 < 180e3) { const x = take[k++];
    try { const r = await qRewrite({ id: book.id, u: x.u, qid: x.id, reasons: ['match the book\'s own exercise questions', ...(/level 4/.test(x.why || '') ? ['too easy'] : [])], note: x.why, keepLive: true, noSave: true }); if (r && r.q && r.q.id) out.push({ x, q: r.q }); else R.failed = (R.failed || 0) + 1; }
    catch (e) { R.failed = (R.failed || 0) + 1; R.err = String(e.message || e).slice(0, 160); } } }));
  let ok = out; if (k < take.length) R.queue.unshift(...take.slice(k)); // not started in time: next call
  if (ok.length > 1) { const rep = await rewriteRepeats(book, ok.map(({ x, q }) => ({ u: x.u, id: x.id, q }))).catch(() => new Set()); if (rep.size) { ok = ok.filter(({ x }) => !rep.has(String(x.id))); R.failed = (R.failed || 0) + rep.size; R.err = 'a rewrite repeated another question'; } }
  { const TT = require('../lib/taptap'), C2 = require('../lib/claude'), u = newUse(); await Promise.all(ok.filter(({ q }) => TT.recallParts(q).length).map(({ q }) => TT.convert(C2, book, q, u, 'check').catch(() => 0))); } // 1 Jan 2027: rewrites get the same recall-to-taps step
  if (ok.length) { const now = await ghJson(`library/${book.id}/questions.json`, {});
    for (const { x, q } of ok) { const l = now[x.u] || [], i = l.findIndex((y) => String(y.id) === x.id); if (i >= 0) l[i] = { ...q, qc: 1, restyled: (Number(l[i].restyled) || (l[i].restyled ? 1 : 0)) + 1, chg: { at: Date.now(), by: 'Claude', what: `Rewritten by Buddy's quality pass${x.why ? `: ${String(x.why).slice(0, 140)}` : ''}` } }; } /* 1 Jan 2027: review trail */
    await saveBank(book.id, now, `Library: restyled ${ok.length} questions in ${book.id} to read like the book`); }
  R.done += k; R.kept = (R.kept || 0) + ok.length; if (k) st.log.push(`Restyled ${ok.length} of ${k}${R.failed ? ` (${R.failed} kept as they were${R.err ? `: ${R.err}` : ''})` : ''}`);
  if (R.queue.length) { await autoPut(st); await autoKick(st, { step: 'restyle' }); return; }
  st.restyle = null; if (st.quality) st.quality.restyling = 0; await autoPut(st);
  await autoQuality(book, st).catch(() => {}); // the score again, with the rewritten questions
  if (st.trial && !st.trial.done && !(st.restyle && st.restyle.queue && st.restyle.queue.length)) await autoKick(st, { step: 'trial' });
}
// 1 Jan 2027 (Philip: "if I have a question about this question, there's no way to ask"): Ask answers the admin's
// question about one question, using the textbook section behind it (Sonnet, a few hundred words at most). If it thinks
// the question should change, it also gives a one-line instruction that Fix it can use.
async function qAsk(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const unit = (book.units || []).find((u) => u.id === String(body.u)); if (!unit) throw err(404, 'No such chapter.');
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), q = (bank[unit.id] || []).find((y) => String(y.id) === String(body.qid));
  if (!q) throw err(404, 'That question is not in the book any more.');
  const ask = String(body.text || '').trim().slice(0, 600); if (!ask) throw err(400, 'Type your question.');
  const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 60000);
  const C = require('../lib/claude'), use = C.newUsage ? C.newUsage() : {};
  const qtxt = JSON.stringify({ stem: q.stem, options: q.options, correct_option: q.correct_option, parts: q.parts, explanation: q.explanation, level: q.level, textbook_passage: q.source_passage || q.source_quote }).slice(0, 8000);
  const out = await C.callText({ bare: true, step: 'mark', maxTokens: 700, usage: use, messages: {
    system: [{ type: 'text', text: `You help the owner of a tutoring app review practice questions written for ${book.level || 'school'} students from their textbook (${book.title}). Answer the owner's question about ONE question, plainly and briefly (under 130 words, short sentences, no jargon). Base facts on the textbook section below; say so when the textbook doesn't cover something. Be honest: if the question is fine, say so; if it has a real problem, say what. If you recommend changing it, end with one line starting "FIX:" followed by a short instruction for rewriting it (under 30 words). Otherwise no FIX line.\n\nTEXTBOOK SECTION (${unit.title}):\n${text}` }],
    list: [{ role: 'user', content: `THE QUESTION (as stored):\n${qtxt}\n\nTHE OWNER ASKS: ${ask}` }] } });
  const m = String(out).match(/\n?FIX:\s*(.+)\s*$/i);
  return { answer: String(out).replace(/\n?FIX:\s*.+\s*$/i, '').trim(), fix: m ? m[1].trim().slice(0, 300) : '', usd: use.usd || 0 };
}
// a note on a question, kept for going through later (empty note removes it)
async function qNote(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), q = (bank[String(body.u)] || []).find((y) => String(y.id) === String(body.qid));
  if (!q) throw err(404, 'That question is not in the book any more.');
  const note = String(body.note || '').trim().slice(0, 500);
  if (note) { q.anote = note; q.anoteAt = Date.now(); } else { delete q.anote; delete q.anoteAt; }
  await saveBank(book.id, bank, `Note on ${body.u}/${body.qid}`);
  return { ok: true, note };
}
async function qRewrite(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const unit = (book.units || []).find((u) => u.id === String(body.u)); if (!unit) throw err(404, 'No such chapter.');
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), list = bank[unit.id] || [], q = list.find((y) => String(y.id) === String(body.qid));
  if (!q) throw err(404, 'That question is not in the book any more.');
  const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000);
  const sk = approvedSkills(await ghJson(SK_FILE(book.id), {}), unit.id), skill = sk && sk.find((k) => k.id === q.skill);
  const sy = await ghJson(STYLE_FILE(book.id), {}).catch(() => ({})), style = approvedStyle(sy), PROF = await bookProfile(book.id, book).catch(() => null), layouts = layoutsFor(approvedLayouts(sy), PROF);
  // 30 Dec 2026: a rewrite can rebuild a question around one of the book's figures, so it gets them (described for redrawing)
  const FGS = (((await ghJson(`library/${book.id}/figures.json`, {}).catch(() => ({})))[unit.id]) || []).filter((f) => f && f.redraw && !f.table).slice(0, 14);
  const reasons = (Array.isArray(body.reasons) ? body.reasons : []).map(String).slice(0, 8), note = String(body.note || '').slice(0, 500);
  let level = Number(q.level) || 2; if (reasons.some((x) => /easy/i.test(x))) level = Math.min(4, level + 1); if (reasons.some((x) => /hard/i.test(x))) level = Math.max(1, level - 1);
  const T = require('./generate'), type = body.fit ? fitLevelType({ type: q.type, level }, book.kind === 'language').type : (q.layout && q.layout !== 'order' ? q.layout : '') || (q.rubric ? 'essay' : ['mcq', 'short', 'structured', 'graph'].includes(q.type) ? q.type : 'mcq'); // 1 Jan 2027: fit = rewrite into the kind its level allows
  const CC = require('../lib/copycheck'), own = CC.ownWords(book.id), bk = own ? CC.bookRuns(text) : null, use = newUse(), add = (u) => { for (const k of USE_KEYS) use[k] += u[k] || 0; };
  let last = [];
  for (let t = 0; t < 2; t++) {
    const u = newUse(), u2 = newUse();
    try {
      const r = await T.run({ title: unit.title, text, kind: book.kind, bookLevel: book.level || '', lang: book.lang || 'en', ownWords: own, style, layouts, profile: PROF || undefined,
        bookFigures: FGS.length ? FGS.map((f) => ({ number: f.number, what: f.what, kind: f.kind, redraw: f.redraw, labels: f.labels })) : undefined,
        items: [{ type, level, ...(q.format && !body.fit ? { format: q.format } : {}), ...(skill ? { skill: { id: skill.id, name: skill.name, detail: skill.detail } } : {}) }],
        avoid: list.filter((y) => y !== q).map(gist).slice(-200), rewrite: { old: qFull(q), reasons, note: [note, ...last].filter(Boolean).join(' Also fix: ') } }, u);
      const nq0 = (r.questions || [])[0], nq = nq0 ? cfix(unorder(toTable(nq0, layouts))) : nq0;
      if (!nq || nq.figure || !okQ(nq)) { last = ['the question came back incomplete']; continue; }
      if (bk && CC.copied(CC.qText(nq), bk)) { last = ['it repeated the book word for word']; continue; }
      if (ignoresTable(nq, layouts)) { last = ['it listed the terms instead of using the book\'s table']; continue; }
      const v = (await require('./verify').run({ title: unit.title, text, questions: [nq], bookLevel: book.level || '', kind: book.kind, existing: list.filter((y) => y !== q).map(gist).slice(-200) }, u2)).results[0] || {};
      if (!v.passed) { last = (v.problems || ['the checker found a problem']).map(String).slice(0, 3); continue; }
      if (body.fit && !levelTypeOK({ ...nq, level: v.level || level }, book.kind === 'language')) { last = [`a level ${v.level || level} question must be ${(v.level || level) <= 1 ? 'tap choices' : 'multiple choice or a short answer, not a long structured question'}`]; continue; }
      const fresh = { ...nq, ...(v.level || reasons.some((x) => /easy/i.test(x)) ? { level: reasons.some((x) => /easy/i.test(x)) ? Math.max(level, Number(v.level) || 0) : v.level } : {}), id: q.id, ...(body.keepLive ? { restyled: true, ...(q.src ? { src: q.src } : {}) } : { pending: true, afix: [...reasons, note].filter(Boolean).join('; ').slice(0, 200) }), /* 1 Jan 2027: the admin's reason, for the writer's mistakes list */ ...(skill ? { skill: skill.id } : q.skill ? { skill: q.skill } : {}), rewritten: (q.rewritten || 0) + 1 };
      // the bank may have changed while Buddy worked: replace this one question in the latest copy
      const now = await ghJson(`library/${book.id}/questions.json`, {}), l2 = now[unit.id] || [], i = l2.findIndex((y) => String(y.id) === String(q.id));
      if (body.noSave) return { q: fresh, use };
      if (i < 0) throw err(409, 'That question was deleted meanwhile.');
      l2[i] = fresh; await saveBank(book.id, now, `Library: rewrote a question in ${book.id} (${reasons.join(', ') || 'Fix it'})`);
      return { q: fresh, use };
    } catch (e) { if (e.status === 409) throw e; last = [String(e.message).slice(0, 160)]; } finally { add(u); add(u2); }
  }
  return { failed: true, problems: last, use };
}
// "Fix it" → the admin's own edit of one question
async function qEdit(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const bank = await ghJson(`library/${body.id}/questions.json`, {}), l = bank[String(body.u)] || [], i = l.findIndex((y) => String(y.id) === String(body.qid));
  if (i < 0) throw err(404, 'That question is not in the book any more.');
  const e = body.q || {}, S = (x, n) => String(x == null ? '' : x).slice(0, n);
  const q = { ...l[i], stem: S(e.stem, 4000), explanation: S(e.explanation, 3000) };
  if (q.type === 'mcq' || q.type === 'graph') { q.options = (Array.isArray(e.options) ? e.options : []).slice(0, 4).map((o) => S(o, 600)); q.correct_option = 'ABCD'.includes(e.correct_option) ? e.correct_option : q.correct_option; }
  else if (Array.isArray(e.parts) && !q.layout) q.parts = (q.parts || []).map((p, k) => ({ ...p, prompt: S((e.parts[k] || {}).prompt ?? p.prompt, 2000), mark_scheme: String((e.parts[k] || {}).answer ?? (p.mark_scheme || []).join('\n')).split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12) }));
  if (!okQ(q) || !q.stem.trim()) throw err(400, 'Something is missing: a multiple-choice question needs 4 options and one right answer; each part needs a question and an answer.');
  q.edited = Date.now(); l[i] = q;
  await saveBank(body.id, bank, `Library: edited a question in ${body.id}`);
  return { q };
}
// The book's own style, read once from the whole book (its SHAPE, never its words) and checked by the admin
async function jobStyle(job, book) {
  const save = (st) => pilot.writeFile(jobPath(job, 'style'), { id: 'style', title: 'Style of this book', t: Date.now(), ...st }, `Job ${job}: style ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    await save({ state: 'writing', n: 1 });
    const texts = await Promise.all((book.units || []).slice(0, 30).map((u) => ghFile(`library/${book.id}/${u.id}.txt`).then((t) => `## ${u.title}\n${t}`).catch(() => '')));
    const all = texts.join('\n\n').slice(0, 90000);
    if (all.length < 300) return save({ state: 'failed', errs: ['no book text'], use });
    const C = require('../lib/claude'), CC = require('../lib/copycheck');
    let out = null, e1 = '';
    for (let t = 0; t < 2 && !out; t++) {
      const u = newUse();
      try {
        out = await C.callTool({ system: SKILL_SYSTEM, sectionBlock: C.sectionBlock(book.title, all), toolName: 'save_style', maxTokens: 2500, usage: u, step: 'check', force: true,
          instruction: 'First list the LAYOUTS this book uses to show information (1-5): term sheets or tables of terms, scenario or comparison tables, yes/no decision paths, worked calculations set out in a fixed way. Give each a name, when the book uses it, and a filled-in example with NEW numbers and names that copies the layout exactly (same columns or rows in the same order). Then describe its STYLE in 4-8 short rules a question writer can follow. Cover how its examples and scenarios are set out (layout, the order information is given in, tables or lists of terms), the kinds of situations it uses, how it works out answers (the steps and how they are written), its units and number formats, and its tone. ' +
            'Describe the SHAPE only: never quote its sentences or reuse its exact examples, names or numbers. ' + (CC.ownWords(book.id) ? CC.RULE : '') });
      } catch (e) { e1 = String(e.message).slice(0, 200); } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; }
    }
    const rules = ((out && out.rules) || []).map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 10), layouts = cleanLayouts(out && out.layouts);
    if (rules.length < 2) return save({ state: 'failed', errs: [e1 || 'no style came back'], use });
    return save({ state: 'done', rules, layouts, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergeStyle(job, meta, chs) {
  const c = chs.find((x) => x.rules && x.rules.length); if (!c) return 0;
  const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify({ layouts: c.layouts || [], rules: c.rules, ...(meta.autopilot ? {} : { pending: true }), at: Date.now() }, null, 1)).toString('base64'), encoding: 'base64' } });
  await commitWith({ files: [{ path: STYLE_FILE(meta.id), sha: b.sha }], message: `Library: style of ${meta.id} to check (job ${job})`, change: (cat) => cat });
  return c.rules.length;
}
async function styleStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const job = newJobId();
  return runUnits({ job, what: 'style', id: book.id, title: `${book.title} · style`, t0: Date.now(), ...(body.autopilot === true ? { autopilot: true } : {}), units: [{ id: 'style', title: 'Style of this book' }] }, [{ id: 'style' }], () => jobStyle(job, book), 1);
}
// ---- 19 Dec 2026 (Philip): "New numbers each time". An approved question that is worked out from numbers gets 3-4
// versions with new numbers (same situation, same layout), each checked by the checker; a child who meets the question
// again gets one of them, so they can't just remember the answer. Versions are made ahead of time, never while a child waits.
const VAR_N = 4;
const canVary = (q) => !!q && !q.layout && !q.figure && !q.diagram && ['mcq', 'short', 'structured'].includes(q.type) && /\d/.test(String(q.stem || ''));
async function makeVariants(book, unit, text, q, use, sy) {
  const C = require('../lib/claude'), CC = require('../lib/copycheck'), add = (u) => { for (const k of USE_KEYS) use[k] += u[k] || 0; };
  const layouts = approvedLayouts(sy), bk = CC.ownWords(book.id) ? CC.bookRuns(text) : null;
  const u = newUse(); let out;
  try {
    out = await C.callTool({ system: 'You write practice questions for a textbook chapter and make new versions of approved questions.', sectionBlock: C.sectionBlock(unit.title, text), toolName: 'save_variants', maxTokens: Math.min(24000, 3500 * VAR_N + 2000), usage: u, step: 'write', force: true,
      instruction: `This question was approved by the book's author:\n<question>\n${qFull(q)}\n</question>\n` +
        `If its answer is worked out from the numbers, amounts, dates or names in it, write ${VAR_N} versions with NEW values. Each version must:\n` +
        '- keep exactly the same situation and the same KIND of outcome (if the original ends with shares delivered, every version does; if a barrier is hit in the original, it is hit in every version);\n' +
        '- use realistic values that fit how the product works (e.g. a strike below the initial price, an airbag level below the strike), and different names;\n' +
        '- keep the same type, layout (same table columns and rows) and length, with the answer and explanation worked out again for the new values;\n' +
        '- for multiple choice, keep the same kinds of wrong options (the same mistakes), with the right answer in any position.\n' +
        `If the answer does not depend on such values (a question about an idea or a definition), set can_vary to false and give no versions.` +
        (layouts ? `\nThe book's layouts:\n${layouts.map((x) => `### ${x.name}\n${x.example}`).join('\n\n')}` : ''),
    });
  } catch (e) { add(u); return { error: String(e.message).slice(0, 160) }; }
  add(u);
  if (!out || out.can_vary === false) return { vary: false, variants: [] };
  let vs = (Array.isArray(out.variants) ? out.variants : []).slice(0, VAR_N).map((v) => toTable({ ...v, type: q.type, level: q.level }, layouts))
    .filter((v) => okQ(v) && !(bk && CC.copied(CC.qText(v), bk)));
  if (!vs.length) return { vary: true, variants: [] };
  const u2 = newUse();
  try { const r = await require('./verify').run({ title: unit.title, text, questions: vs, bookLevel: book.level || '' }, u2); vs = vs.filter((v, i) => r.results[i] && r.results[i].passed); }
  catch (e) { vs = []; } finally { add(u2); }
  const keep = ['stem', 'options', 'correct_option', 'explanation', 'parts', 'answer'];
  return { vary: true, variants: vs.map((v) => Object.fromEntries(keep.filter((k) => v[k] !== undefined).map((k) => [k, v[k]]))) };
}
async function jobVariants(job, book, unit, ids) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse(), made = {}, errs = [], t0 = Date.now();
  try {
    const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000), sy = await ghJson(STYLE_FILE(book.id), {}).catch(() => ({}));
    const bank = await ghJson(`library/${book.id}/questions.json`, {}), qs = (bank[unit.id] || []).filter((q) => ids.includes(String(q.id)));
    await save({ state: 'writing', n: qs.length });
    const queue = qs.slice();
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length && Date.now() - t0 < 200e3) { // leave time to save before the server's 5-minute limit
        const q = queue.shift(), r = await makeVariants(book, unit, text, q, use, sy);
        if (r.error) errs.push(r.error); else made[q.id] = r;
      }
    }));
    return save({ state: 'done', made, n: qs.length, errs, use });
  } catch (e) { return save({ state: 'failed', made, errs: [...errs, String(e.message).slice(0, 200)], use }); }
}
async function jobMergeVariants(job, meta, chs) {
  const bank = await ghJson(`library/${meta.id}/questions.json`, {});
  let added = 0;
  for (const c of chs) for (const q of bank[c.id] || []) { const r = (c.made || {})[q.id]; if (!r) continue;
    if (r.vary === false) { q.vary = false; delete q.variants; } else if (r.variants.length) { q.vary = true; q.variants = r.variants; added++; } }
  if (added || chs.some((c) => Object.keys(c.made || {}).length)) {
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(bank)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: `library/${meta.id}/questions.json`, sha: b.sha }], message: `Library: new-number versions for ${added} questions in ${meta.id} (job ${job})`, change: (cat) => cat.map((x) => (x.id === meta.id ? { ...x, rev: (x.rev || 1) + 1 } : x)) });
  }
  return added;
}
// which approved questions still need versions (at most `max` per run, so a run fits in the server's time limit)
function needVariants(bank, units, only, max = 24) {
  const out = [];
  for (const u of units) for (const q of bank[u.id] || []) { if (out.length >= max) return out;
    if (!q.pending && q.vary !== false && !(q.variants || []).length && canVary(q) && (!only || only.has(String(q.id)))) out.push({ u: u.id, id: String(q.id) }); }
  return out;
}
async function variantsStart(book, list) {
  if (!list.length || !pilot.pilotOn()) return null;
  const by = {}; list.forEach((x) => (by[x.u] = by[x.u] || []).push(x.id));
  const units = (book.units || []).filter((u) => by[u.id]), job = newJobId();
  return runUnits({ job, what: 'variants', id: book.id, title: `${book.title} · new-number versions`, t0: Date.now(), units: units.map((u) => ({ id: u.id, title: u.title })) }, units, (u) => jobVariants(job, book, u, by[u.id]));
}
// 28 Dec 2026 (Philip): Buddy looks at pictures of a chapter's pages (mostly its exercises) when a book is added, and notes
// which drawings its questions use: the ones the app can draw (so new questions use them, in about the same share) and the
// ones it can't yet (a list of what to build next). Only these notes are kept, in our own words; the pictures are not.
const DRAWABLE = `svg: ANY other picture, which Buddy draws itself: a microscope view of cells, a specimen, an experiment set-up (only use cant for something no drawing can stand in for)
atom: electron diagram of an atom (shells with crosses or dots; symbol or "11p 12n" in the nucleus)
particles: boxes of particles (atoms, molecules; element, compound, mixture)
cell: an animal, plant or bacterial cell with parts labelled (letters or names)
magnify: a cell drawn with a measured line and its magnification, for actual-size calculations
coord: a graph on axes (straight lines, curves, travel / motion graphs, rate curves)
venn: Venn diagram (2 or 3 sets); tree: probability tree; boxplot: box-and-whisker plot
flow: food chain, food web, life cycle or other cycle / process with arrows
circuit: circuit diagram (cells, bulbs, switches, resistors, meters, diodes…, series and parallel)
forces: free-body diagram (box or ball on the ground, a slope, or hanging); moments: beam on a pivot with loads
ray: ray diagram (convex or concave lens, plane mirror, glass block); wave: transverse or longitudinal wave
magnet: magnetic field patterns (bar magnet, two magnets, solenoid, wire); energy: energy profile (exo / endo)
bonding: dot-and-cross diagrams (ionic; simple covalent molecules); periodic: part of the periodic table
figure: labelled drawings: heart, breathing system (lungs), digestive system, eye, ear, urinary system, flower, leaf section, flowering plant, microscope, heating a test tube, gas collection over water, filtration, distillation, titration, chromatography, electrolysis, shadow
table: a table of data or a table to complete
shape: flat geometric figures with labels, angles, grids
bar / line / pie / band: bar graph, line graph, pie chart, 100% band graph
model: Singapore bar model; numberline: number line; fraction: fraction bars; dnl: double number line
clock: analogue clock; measure: ruler, measuring jug, thermometer or weighing scale reading
column / longdiv: a sum in vertical form or a long division; placevalue: place value chart
solid: cuboid, prism or cylinder; circle: circle with radius, sectors; dotgrid: figure on a dot grid`;
// 28 Dec 2026 (Philip: "once I upload a textbook you can always see all the diagrams… absorb all that before you
// generate any questions"): when a book is added, Buddy looks at every page of each chapter and marks where its figures
// are (diagrams, photos, micrographs, graphs, tables, apparatus). The browser cuts them out and they're published with the
// book, so questions can show the book's own figures. Admin books are PrepBuddy's own (decision 18 Dec, confirmed 28 Dec).
async function figFind(body) {
  const C = require('../lib/claude'), usage = newUse();
  const imgs = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length < 1500000).slice(0, 6);
  if (!imgs.length) return { figures: [] };
  const out = await C.callTool({
    system: `These are pictures of consecutive pages from one chapter ("${String(body.title || '').slice(0, 120)}") of a ${String(body.level || '').slice(0, 40)} ${String(body.subject || '').slice(0, 60)} textbook. Find every figure a question could use: diagrams (labelled or with letters), photos, photomicrographs and electron micrographs, graphs, charts, tables of data, apparatus, maps. Skip decoration (icons, page banners, cartoons that carry no information, logos, QR codes) and plain text boxes. For a table, timeline or chart made of words and numbers, also rewrite its printed content as a clean Markdown table in "table", ignoring anything a student wrote or highlighted on the page. Give each figure's box tightly around the whole figure with all its labels and letters, but without its caption line or the text around it. One entry per separate figure; parts (a) and (b) shown side by side as one figure stay one entry.`,
    sectionBlock: 'Chapter pages (pictures attached in order).', instruction: 'List the figures.', toolName: 'save_figures', maxTokens: 4000, usage, step: 'write',
    images: imgs.map((d, i) => ({ data: d.replace(/^data:image\/\w+;base64,/, ''), label: `Page picture ${i + 1}:` })), force: true });
  const n01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
  const figures = (Array.isArray(out.figures) ? out.figures : []).filter((f) => f && Array.isArray(f.box) && f.box.length === 4 && Number(f.page) >= 1 && Number(f.page) <= imgs.length).map((f) => {
    const [l, t, r, b] = f.box.map(n01); return { page: Math.round(f.page), box: [Math.min(l, r), Math.min(t, b), Math.max(l, r), Math.max(t, b)], what: String(f.what || '').slice(0, 120), kind: String(f.kind || 'other').slice(0, 20), exercise: !!f.exercise, table: /\|.*\|/.test(String(f.table || '')) ? String(f.table).slice(0, 4000) : '' }; })
    .filter((f) => (f.box[2] - f.box[0]) > 0.08 && (f.box[3] - f.box[1]) > 0.05).slice(0, 12);
  return { figures, usage };
}
async function drawLook(body) {
  const C = require('../lib/claude'), usage = newUse();
  const imgs = (Array.isArray(body.images) ? body.images : []).filter((x) => typeof x === 'string' && x.length < 1500000).slice(0, 6);
  if (!imgs.length && !body.pdf) return { uses: [], cant: [] };
  const out = await C.callTool({
    system: `These are pictures of pages from one chapter ("${String(body.title || '').slice(0, 120)}") of a ${String(body.level || '').slice(0, 40)} ${String(body.subject || '').slice(0, 60)} textbook, mostly its exercises and worked examples. List the kinds of DRAWING the chapter's questions and examples use (diagrams, graphs, tables, apparatus), ignoring photos, decoration and page furniture. For each, if it is one the app can draw, put it in "uses" with that kind; otherwise put it in "cant". Describe each in your own words, generally (never copy the book's wording or numbers). The app can draw:
${DRAWABLE}`,
    sectionBlock: `CHAPTER PAGES (text read from the same pages, may be rough)
${String(body.text || '').slice(0, 12000)}`,
    instruction: body.pdf ? `The PDF is the book; this chapter is PDF pages ${Number(body.from) || 1} to ${Number(body.to) || 1}. Look at those pages only, mostly its exercises and worked examples. List the drawings.` : 'List the drawings.', toolName: 'save_drawings', maxTokens: 2000, usage, step: 'write',
    ...(body.pdf ? { documents: [body.pdf] } : {}), images: imgs.map((d, i) => ({ data: d.replace(/^data:image\/\w+;base64,/, ''), label: `Page picture ${i + 1}:` })), force: true });
  const n01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
  const uses = (Array.isArray(out.uses) ? out.uses : []).filter((u) => u && u.kind && u.what).slice(0, 8).map((u) => ({ kind: String(u.kind).slice(0, 20), what: String(u.what).slice(0, 200), share: n01(u.share) }));
  const cant = (Array.isArray(out.cant) ? out.cant : []).filter((u) => u && u.what).slice(0, 8).map((u) => ({ what: String(u.what).slice(0, 120), share: n01(u.share) }));
  return { uses, cant, usage };
}
async function jobStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const cat = await ghJson(CATALOG, []);
  const book = cat.find((x) => x.id === body.id);
  if (!book) throw err(404, 'That book is not in the library.');
  const only = Array.isArray(body.units) && body.units.length ? new Set(body.units.map(String)) : null;
  const units = (book.units || []).filter((u) => !only || only.has(u.id)).slice(0, 12);
  if (!units.length) throw err(400, 'No chapters chosen.');
  const mix = { level: ['easier', 'balanced', 'harder', 'ladder', 'easy', 'medium'].includes(body.mix && body.mix.level) ? body.mix.level : 'balanced', type: body.mix && body.mix.type === 'mcq' ? 'mcq' : 'all', ...(body.mix && body.mix.formats ? { formats: true } : {}), ...(body.mix && Array.isArray(body.mix.fmts) && body.mix.fmts.length ? { fmts: body.mix.fmts.map(String).slice(0, 40) } : {}) };
  const job = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const meta = { job, id: book.id, title: book.title, t0: Date.now(), per: Number(body.per) || 0, mix, pending: body.pending !== false, auto: body.auto === true, ...(body.autopilot === true ? { autopilot: true } : {}), replace: !!body.replace, units: units.map((u) => ({ id: u.id, title: u.title })) };
  await pilot.writeFile(jobPath(job, 'job'), meta, `Job ${job}: ${book.id}`);
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), sk = await ghJson(SK_FILE(book.id), {}), sy = await ghJson(STYLE_FILE(book.id), {}).catch(() => ({})), style = approvedStyle(sy), layouts = approvedLayouts(sy);
  // 30 Dec 2026 (Philip): the quality check's writing advice goes to the writer first
  const stQ = await autoGet(book.id).catch(() => null), adv = (stQ && stQ.quality && stQ.quality.advice) || [], styleQ = adv.length ? [...adv.map((a) => `From the quality check: ${a}`), ...(style || [])] : style;
  const dr = await ghJson(`library/${book.id}/drawings.json`, {}).catch(() => ({})); // 28 Dec 2026: drawings the book's exercises use
  const fg = await ghJson(`library/${book.id}/figures.json`, {}).catch(() => ({})); // 28 Dec 2026: the book's own figures, cut out when it was added
  const scf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({})); // 29 Dec 2026: the chapters' sections
  const rfs = ((await ghJson(REFS_FILE(book.id), {}).catch(() => ({}))).items || []); // 29 Dec 2026: the book's own questions
  const cnt = (u) => (body.counts && Number(body.counts[u.id]) > 0 ? Math.min(48, Math.round(Number(body.counts[u.id]))) : 0); // 28 Dec 2026: questions wanted for this chapter
  const work = require('../lib/bookcost').none(() => Promise.all(units.map((u) => jobChapter(job, book, u, body.replace ? [] : (bank[u.id] || []), (cnt(u) ? Math.max(1, Math.min(12, Math.ceil(cnt(u) / roundSize(book, u)))) : Math.max(1, Math.min(4, Math.round((Number(body.per) || 0) / roundSize(book, u)) || 1))), mix, thinSkills(wSkills(approvedSkills(sk, u.id), scf[u.id], rfs.filter((r) => r.u === u.id)), bank, u.id), styleQ, layouts, body.replace ? null : trimFull(fullSet(bank, u.id), thinSkills(wSkills(approvedSkills(sk, u.id), scf[u.id], rfs.filter((r) => r.u === u.id)), bank, u.id), bank[u.id]), (dr && dr[u.id]) || null, cnt(u), (fg && fg[u.id]) || [], (scf && scf[u.id] && scf[u.id].list) || null, rfs.filter((r) => r.u === u.id)))))
    .then(() => jobStatus(job)).catch(() => {}); // merge as soon as everything is done
  if (!later(work, () => jobStatus(job, true))) await work; // without waitUntil (local), finish before replying
  return { job };
}



// ---- 29 Dec 2026 (Philip chose A): the book's own practice questions. Exercise sections at the back ("practice pages",
// not chapters) and the exercise parts inside chapters (end-of-chapter questions, a Quick check in the middle) are read,
// each question is linked to the chapter and part it tests, and kept in library/<id>/refs.json. New questions on a part
// are then written with the book's own questions on it as examples of style and difficulty.
const REFS_FILE = (id) => `library/${id}/refs.json`;
async function refsStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({}));
  const srcs = [...(book.practice || []).map((p) => ({ id: p.id, title: p.title, kind: 'practice' })),
    ...(book.units || []).filter((u) => sf[u.id] && (sf[u.id].list || []).some((x) => x.k === 'exercise')).map((u) => ({ id: u.id, title: `${u.title} · exercises`, kind: 'chapter' }))];
  if (!srcs.length) throw err(400, 'This book has no practice pages or exercises.');
  const job = newJobId();
  return runUnits({ job, what: 'refs', id: book.id, title: `${book.title} · the book’s own questions`, t0: Date.now(), ...(body.autopilot === true ? { autopilot: true } : {}), units: srcs.map((x) => ({ id: x.id, title: x.title })) }, srcs,
    (x) => jobRefs(job, book, x, sf), 4);
}
async function jobRefs(job, book, src, sf) {
  const save = (st) => pilot.writeFile(jobPath(job, src.id), { id: src.id, title: src.title, t: Date.now(), ...st }, `Job ${job}: ${src.id} ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    await save({ state: 'writing', n: 1 });
    let text = '';
    if (src.kind === 'practice') text = await ghFile(`library/${book.id}/${src.id}.txt`).catch(() => '');
    else { const t = await ghFile(`library/${book.id}/${src.id}.txt`).catch(() => ''); text = (sf[src.id].list || []).filter((x) => x.k === 'exercise').map((x) => `## ${x.t}\n${t.slice(x.s, x.e)}`).join('\n\n'); }
    if (text.trim().length < 80) return save({ state: 'done', items: [], use });
    const chs = (book.units || []).map((u, i) => `${i + 1}. ${u.title}${sf[u.id] && sf[u.id].list ? `\n   parts: ${sf[u.id].list.filter((x) => x.k === 'teach').map((x) => x.t).join(' | ')}` : ''}`).join('\n');
    const here = src.kind === 'chapter' ? (book.units || []).findIndex((u) => u.id === src.id) + 1 : 0;
    const C = require('../lib/claude');
    const out = await C.callTool({ system: 'You sort a textbook\'s practice questions by the part of the book they test.', sectionBlock: C.sectionBlock(src.title, text.slice(0, 60000)), toolName: 'save_book_questions', maxTokens: 12000, usage: use, step: 'check', force: true,
      instruction: `<chapters>\n${chs}\n</chapters>\n\nThe text above is the book's own practice questions${here ? ` from inside chapter ${here}` : ''}. List every question (each lettered sub-part of a long question can be one entry, or keep them together if they share a stem), and say which chapter and which part of it each one tests. ${here ? `They usually test chapter ${here}.` : 'A question that names a section (e.g. "Section 2.3") tests that section.'} Leave out answers, instructions and headings.` });
    const T = (n) => (book.units || [])[Number(n) - 1];
    const items = ((out && out.questions) || []).filter((q) => q && String(q.question || '').trim().length > 8 && T(q.chapter)).slice(0, 120).map((q) => {
      const u = T(q.chapter), L = (sf[u.id] && sf[u.id].list) || [], sec = L.find((x) => x.t === q.part) ? q.part : '';
      return { q: String(q.question).replace(/\s+/g, ' ').trim().slice(0, 900), type: q.type, marks: Number(q.marks) || 0, u: u.id, ...(sec ? { sec } : {}), ...(q.picture_options ? { pics: true } : {}), src: src.title }; });
    return save({ state: 'done', items, n: items.length, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message || e).slice(0, 200)], use }); }
}
async function jobMergeRefs(job, meta, chs) {
  const items = chs.flatMap((c) => (c.state === 'done' && Array.isArray(c.items) ? c.items : []));
  const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify({ at: Date.now(), items }, null, 1)).toString('base64'), encoding: 'base64' } });
  await commitWith({ files: [{ path: REFS_FILE(meta.id), sha: b.sha }], message: `Library: ${items.length} of the book's own questions for ${meta.id} (job ${job})`, change: (cat) => cat });
  return items.length;
}
// ---- 29 Dec 2026 (Philip chose A: "I upload the book and everything else is taken care of"): the autopilot. After
// publishing, Buddy makes the chapter plans and reads the style, approves them itself (a part Buddy suggests isn't tested
// becomes "not taught" and is listed for the admin), writes the questions (clear ones go live, unsure ones wait) and the
// lessons (approved), checks coverage and fills the gaps (up to 2 more rounds), then opens the book to families. Only what
// Buddy wasn't sure about is left, in a "Needs you" list. Each step's job tells the next one through a fresh request.
const AUTO_FILE = (id, f = '') => `jobs/autopilot/${pilot.safe(id)}${f ? `-${f}` : ''}.json`;
let CUR_HOST = '';
async function autoGet(id) { return (await pilot.readFile(AUTO_FILE(id))).data; }
// 30 Dec 2026 (Philip: "I don't know if it's working"): every step in the log gets its time
async function autoPut(st) { st.touched = Date.now(); { const c = require('../lib/bookcost').take(st.id); if (c) st.cost = Math.round(((st.cost || 0) + c) * 10000) / 10000; } if (Array.isArray(st.log)) st.log = st.log.map((x) => (typeof x === 'string' ? { t: st.touched, m: x } : x)).slice(-80); await pilot.writeFile(AUTO_FILE(st.id), st, `Autopilot ${st.id}: ${st.stage}`); }
// jobs of the autopilot still running (not merged)
async function autoBusy(st) { const out = []; for (const j of st.jobs || []) { const m = (await pilot.readFile(jobPath(j, 'job')).catch(() => ({}))).data; if (m && !m.merged) out.push(j); } return out; }
async function autoKick(st, extra) {
  if (!st.host) return;
  // 31 Dec 2026: a hand-over that doesn't get through is tried once more (a dropped one used to stall the book)
  for (let a = 0; a < 2; a++) {
    try { const c = new AbortController(); const t = setTimeout(() => c.abort(), 25000);
      const r = await fetch(`https://${st.host}/api/admin`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-password': process.env.ADMIN_PASSWORD || '' }, body: JSON.stringify({ action: 'auto_next', id: st.id, ...extra }), signal: c.signal });
      clearTimeout(t); if (r.ok) return; } catch (e) {}
    await new Promise((res) => setTimeout(res, 3000));
  }
}
const autoCount = (book, u) => { const pages = Math.max(1, (Number(u.endPage) || 0) - (Number(u.startPage) || 0) + 1); return Math.min(48, Math.max(1, Math.min(4, Math.round(pages / 8))) * roundSize(book, u)); };
async function autoQuestions(book, ids, counts, st, level = 'balanced') {
  for (let i = 0; i < ids.length; i += 12) { const part = ids.slice(i, i + 12);
    const r = await jobStart({ id: book.id, units: part, pending: true, auto: true, autopilot: true, mix: { level, type: 'all' }, counts: Object.fromEntries(part.map((x) => [x, counts[x]])) }); st.jobs = [...(st.jobs || []), r.job].slice(-20); }
  st.qRuns = (st.qRuns || 0) + Math.ceil(ids.length / 12);
}
const covered = (k, t) => k.sec === t || (Array.isArray(k.also) && k.also.includes(t));
// 30 Dec 2026 (Philip: questions balanced like the book): each key idea's share of the chapter = the length of the
// teaching parts it covers (a part shared by several key ideas is split between them), with a small floor
function skillWeights(ks, L, refs) {
  const w = {}; for (const k of ks) w[k.id] = 0;
  for (const x of (L || []).filter((y) => y.k === 'teach')) { const c = ks.filter((k) => covered(k, x.t)); for (const k of c) w[k.id] += Math.max(0, (x.e - x.s)) / c.length; }
  let t = Object.values(w).reduce((a, b) => a + b, 0);
  if (!t) { for (const k of ks) w[k.id] = 1 / (ks.length || 1); return w; }
  // 30 Dec 2026 (Philip): the book's own exercises show what matters: half of each share comes from how often they test it
  const R = (refs || []).filter((r) => r && r.sec), rw = {}; for (const k of ks) rw[k.id] = 0;
  for (const r of R) { const c = ks.filter((k) => covered(k, r.sec)); for (const k of c) rw[k.id] += 1 / c.length; }
  const rt = Object.values(rw).reduce((a, b) => a + b, 0);
  if (rt >= 5) { for (const k of ks) w[k.id] = 0.5 * (w[k.id] / t) + 0.5 * (rw[k.id] / rt); t = 1; }
  for (const k of ks) w[k.id] = Math.max(0.3 / ks.length, w[k.id] / t);
  t = Object.values(w).reduce((a, b) => a + b, 0); for (const k of ks) w[k.id] /= t; return w;
}
// a key idea Buddy said it had no new questions for while it had under 3 (bank._full)
function thinSkills(ks, bank, uid) { const F = ((bank && bank._full) || {})[uid] || {}; return (ks || []).map((k) => (F[k.id] != null && F[k.id] < 3 ? { ...k, thin: true } : k)).map((k, i, a) => ({ ...k, aim: Math.max(3, Math.round(k.w ? Math.max(TOPUP_PER * a.length, CH_AIM) * k.w : CH_AIM / a.length)) })); } // 31 Dec 2026: every key idea gets its aim (without one the writer could say "nothing new" at 12)
// 30 Dec 2026 (Philip: "I thought we fixed this"): a key idea is never 'full' before it has its share of the book's questions
function trimFull(full, ks, list) { if (!full) return full; const c = (id) => (list || []).filter((q) => !q.pending && String(q.skill) === String(id)).length;
  for (const k of ks || []) if (k.aim && full.has(String(k.id)) && c(k.id) < k.aim) full.delete(String(k.id)); return full; }
function wSkills(ks, sec, refs) { if (!ks || !sec || !Array.isArray(sec.list)) return ks; const w = skillWeights(ks, sec.list, refs); return ks.map((k) => ({ ...k, w: w[k.id] })); }
// 30 Dec 2026: the formats the book's own questions use (true/false, "(1) and (2) only", putting steps in order, labelling)
function refFormats(refs, book) {
  const R = refs || [], has = (re) => R.some((r) => re.test(String(r.q || ''))), out = [];
  if (has(/\(1\)[^]*\(2\)/) && R.some((r) => r.type === 'mcq' && /\(1\)/.test(r.q))) out.push({ type: 'mcq', format: 'Three numbered statements (1), (2), (3) about the section; the four options are combinations such as "(1) and (2) only", "(1) and (3) only", "(2) and (3) only", "(1), (2) and (3)" (the book\'s own exam style)' });
  if (has(/true or false/i)) out.push({ type: 'short', format: 'State whether one statement about the section is true or false, and correct it if it is false (the book\'s own style)' });
  if (has(/arrange|correct sequence|correct order/i)) out.push({ type: 'mcq', format: 'Four or five steps of a procedure from the section; the four options are different orders, one correct (the book\'s own style)' });
  if (book && book.kind === 'science' && has(/\blabel/i)) out.push({ type: 'structured', format: 'Name structures labelled on a drawing (give it in "diagram") and state their functions, as the book does' });
  return out;
}
// 29 Dec 2026 (Philip: "everything on autopilot except when Buddy is not sure"): Buddy reads one part's pages and text and
// says whether it is taught and what its key idea is (or which key ideas already teach it).
const TXTC = {};
async function ideaFor(book, u, x, L, ks) {
  const k = `${book.id}/${u.id}`; if (!(k in TXTC)) TXTC[k] = await ghFile(`library/${book.id}/${u.id}.txt`).catch(() => '');
  const t = TXTC[k], len = (L[L.length - 1] || {}).e || 1, imgs = [];
  if (book.pagePics && u.startPage && u.endPage) { const n = u.endPage - u.startPage + 1, a = u.startPage + Math.min(n - 1, Math.floor((x.s / len) * n)), b = Math.max(a, u.startPage + Math.min(n - 1, Math.ceil((x.e / len) * n) - 1));
    for (let p = a; p <= Math.min(b, a + 2); p++) { try { imgs.push({ data: `data:image/jpeg;base64,${await ghBin(`library/${book.id}/pages/p${p}.jpg`)}`, label: `Page ${p}` }); } catch (e) {} } }
  const C = require('../lib/claude');
  const r = await C.callTool({ system: 'You plan what a textbook chapter teaches.', sectionBlock: C.sectionBlock(`${book.title} · ${u.title} · part “${x.t}” (its text from a scan; may be garbled${imgs.length ? ': the page pictures are right' : ''})`, t.slice(x.s, x.e).slice(0, 20000)),
    toolName: 'save_idea', images: imgs, maxTokens: 1500, usage: newUse(), step: 'check', force: true,
    instruction: `<key_ideas>\n${ks.map((q, i) => `${i + 1}. ${q.name}: ${q.detail || ''}`).join('\n') || '(none)'}\n</key_ideas>\n\nThis part of the chapter (${imgs.length ? 'see the page pictures' : 'its text above'}) has no key idea yet. First decide if it is taught (taught: yes / no / unsure; say unsure only if you really cannot tell). Everything in the book is testable: a page that repeats or introduces other parts (opening story, timeline, concept map, key terms, summary) is taught, and covered_by lists the key ideas it repeats. Then write ONE key idea for it: what a student must be able to do, as it could be tested. If existing key ideas already teach all of it, list their numbers in covered_by (still write a key idea).` });
  return { taught: ['yes', 'no', 'unsure'].includes(r && r.taught) ? r.taught : 'unsure', name: String((r && r.name) || '').slice(0, 60), detail: String((r && r.detail) || '').slice(0, 260), level: [1, 2, 3, 4].includes(r && r.level) ? r.level : 2,
    why: ((w) => (w.length > 240 ? `${w.slice(0, 236).replace(/\s+\S*$/, '')}…` : w))(String((r && r.why) || '')), covered: ((r && r.covered_by) || []).filter((n) => ks[n - 1]).map((n) => ks[n - 1].id), pages: imgs.length };
}
// decides the parts in `todo` [{u, x, hint}] itself; only what Buddy isn't sure about comes back as needs. Changes sk/sf in place.
async function autoResolve(book, sk, sf, todo) {
  const needs = [], decided = [], rid = (e) => `${Math.random().toString(36).slice(2, 6)}${(e.skills || []).length + 1}`;
  const res = new Array(todo.length); let n = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (n < Math.min(todo.length, 16)) { const i = n++, w = todo[i], e = sk[w.u.id] || {};
    res[i] = await ideaFor(book, w.u, w.x, sf[w.u.id].list, e.skills || []).catch(() => null); } }));
  todo.forEach((w, i) => { const r = res[i], e = sk[w.u.id], base = { u: w.u.id, t: w.u.title, part: w.x.t };
    if (!r || r.taught === 'unsure' || !e) { if (w.hint) { w.x.k = 'other'; needs.push({ kind: 'nottaught', ...base, why: w.hint, unsure: true }); } else needs.push({ kind: 'gap', ...base, why: (r && r.why) || '', unsure: true }); return; }
    if (r.taught === 'no') { w.x.k = 'other'; decided.push({ ...base, what: 'not taught', why: r.why || w.hint || '' }); return; }
    w.x.k = 'teach';
    const cov = (e.skills || []).filter((k) => r.covered.includes(k.id));
    if (cov.length) { for (const k of cov) if (!covered(k, w.x.t)) k.also = [...(k.also || []), w.x.t]; decided.push({ ...base, what: 'linked', name: cov.map((k) => k.name).join(', '), why: r.why }); }
    else if (r.name) { (e.skills = e.skills || []).push({ id: rid(e), name: r.name, detail: r.detail, level: r.level, sec: w.x.t }); decided.push({ ...base, what: 'added', name: r.name, why: r.why }); }
    else needs.push({ kind: 'gap', ...base, why: r.why, unsure: true }); });
  return { needs, decided };
}
async function autoApprovePlans(book, st) {
  const sk = await ghJson(SK_FILE(book.id), {}), sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({})), needs = [], todo = [];
  const rid = (e) => `${Math.random().toString(36).slice(2, 6)}${(e.skills || []).length + 1}`;
  for (const u of book.units || []) {
    const e = sk[u.id]; if (!e || !(e.skills || []).length) { needs.push({ kind: 'noplan', u: u.id, t: u.title }); continue; }
    delete e.pending; const L = sf[u.id] && Array.isArray(sf[u.id].list) ? sf[u.id].list : null;
    for (const g of e.goals || []) { if (g.skip || e.skills.some((k) => (k.goal || []).includes(g.q))) continue;
      if (g.name) e.skills.push({ id: rid(e), name: g.name, detail: g.detail || g.q, level: g.level || 2, ...(g.sec ? { sec: g.sec } : {}), goal: [g.q] });
      else needs.push({ kind: 'goal', u: u.id, t: u.title, q: g.q }); }
    for (const g of e.secSuggest || []) { const x = L && L.find((y) => y.t === g.sec);
      if (g.not_tested) { if (x && x.k === 'teach') todo.push({ u, x, hint: g.not_tested }); }
      else if (g.name && !e.skills.some((k) => k.name === g.name || (g.sec && covered(k, g.sec)))) e.skills.push({ id: rid(e), name: g.name, detail: g.detail || '', level: g.level || 2, ...(g.sec ? { sec: g.sec } : {}) }); }
    delete e.secSuggest;
    if (L) { for (const x of L) if (x.k === 'teach' && !e.skills.some((k) => covered(k, x.t)) && !todo.some((w) => w.x === x)) todo.push({ u, x });
      sf[u.id].checked = sf[u.id].checked || Date.now(); sf[u.id].auto = true; }
    e.at = Date.now();
  }
  const rs = await autoResolve(book, sk, sf, todo); needs.push(...rs.needs); st.decided = rs.decided;
  const b1 = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sk, null, 1)).toString('base64'), encoding: 'base64' } });
  const b2 = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sf)).toString('base64'), encoding: 'base64' } });
  await commitWith({ files: [{ path: SK_FILE(book.id), sha: b1.sha }, { path: SEC_FILE(book.id), sha: b2.sha }], message: `Library: autopilot approved the chapter plans of ${book.id}`, change: (cat) => cat });
  st.needs = needs;
}
// chapters still short of 3 approved questions per key idea and per teaching part, with how many are missing
async function autoShort(book, per = 3) {
  const S = require('../lib/sections'), bank = await ghJson(`library/${book.id}/questions.json`, {}), sk = await ghJson(SK_FILE(book.id), {}), sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({}));
  let raw = 0; const out = {}, RF = ((await ghJson(REFS_FILE(book.id), {}).catch(() => ({}))).items || []);
  for (const u of book.units || []) {
    // 30 Dec 2026: questions Buddy held back that weren't re-checked yet still count (most go live after the re-check), so
    // Buddy doesn't write replacements for them; and a chapter with 180 questions is full (safety ceiling)
    const qs = (bank[u.id] || []).filter((q) => !q.pending || (!q.rc && !q.byAdmin)), ks = (sk[u.id] || {}).skills || [], L = sf[u.id] && Array.isArray(sf[u.id].list) ? sf[u.id].list : [];
    if (qs.length >= 180) continue;
    // 30 Dec 2026: above 3, each key idea's aim follows its share of the book (per x key ideas in all)
    const W = per > 3 ? skillWeights(ks, L, RF.filter((r) => r.u === u.id)) : null, aim = (k) => (W ? Math.max(3, Math.round(Math.max(per * ks.length, CH_AIM) * W[k.id])) : per);
    let miss = ks.reduce((a, k) => a + Math.max(0, aim(k) - qs.filter((q) => String(q.skill) === String(k.id)).length), 0);
    if (L.length) { const T = S.norm(await ghFile(`library/${book.id}/${u.id}.txt`).catch(() => '')); if (T) { const c = L.map(() => 0);
      for (const q of qs) { const p = S.locate(T, q.source_quote || q.source); if (p < 0) continue; const i = L.findIndex((x) => p >= x.s && p < x.e); if (i >= 0) c[i]++; }
      // a part whose key idea already has 3+ questions is covered (its questions may quote a sub-part)
      const kOk = (t) => ks.some((k) => covered(k, t) && qs.filter((q) => String(q.skill) === String(k.id)).length >= 3);
      miss += L.reduce((a, x, i) => a + (x.k === 'teach' && x.e - x.s > 400 && !kOk(x.t) ? Math.max(0, 3 - c[i]) : 0), 0); } }
    if (!ks.length && qs.length < 12) miss += 12 - qs.length;
    if (miss > 0) { out[u.id] = Math.min(48, Math.max(6, miss + 2)); raw += miss; }
  }
  Object.defineProperty(out, 'raw', { value: raw, enumerable: false }); // 31 Dec 2026: the real shortfall (each chapter's is capped at 48)
  return out;
}
async function autoFix(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const st = await autoGet(book.id).catch(() => null); if (!st || st.fixedAt) return { ok: true, idle: true };
  st.fixedAt = Date.now(); await autoPut(st);
  const sk = await ghJson(SK_FILE(book.id), {}), sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({})), todo = [];
  for (const u of book.units || []) { const e = sk[u.id], L = sf[u.id] && sf[u.id].list; if (!e || !L) continue;
    for (const x of L) { const nt = (st.needs || []).find((n) => n.kind === 'nottaught' && n.u === u.id && n.part === x.t);
      if (nt && x.k !== 'teach') todo.push({ u, x, hint: nt.why || 'unsure' });
      else if (x.k === 'teach' && !(e.skills || []).some((k) => covered(k, x.t))) todo.push({ u, x }); } }
  if (!todo.length) return { ok: true, decided: 0 };
  const before = Object.fromEntries((book.units || []).map((u) => [u.id, ((sk[u.id] || {}).skills || []).length]));
  const rs = await autoResolve(book, sk, sf, todo);
  const b1 = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sk, null, 1)).toString('base64'), encoding: 'base64' } });
  const b2 = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sf)).toString('base64'), encoding: 'base64' } });
  await commitWith({ files: [{ path: SK_FILE(book.id), sha: b1.sha }, { path: SEC_FILE(book.id), sha: b2.sha }], message: `Library: autopilot decided ${todo.length} part(s) of ${book.id}`, change: (cat) => cat });
  st.needs = [...(st.needs || []).filter((n) => n.kind !== 'gap' && n.kind !== 'nottaught'), ...rs.needs]; st.decided = [...(st.decided || []), ...rs.decided];
  // new key ideas need their questions
  const grew = (book.units || []).filter((u) => ((sk[u.id] || {}).skills || []).length > before[u.id]).map((u) => u.id);
  if (grew.length) { try { await autoQuestions(book, grew, Object.fromEntries(grew.map((id) => [id, Math.min(18, 3 * (((sk[id] || {}).skills || []).length - before[id]) + 3)])), st); } catch (e) {} }
  st.log.push(`Decided ${rs.decided.length} part(s), ${rs.needs.length} left for the admin`); await autoPut(st);
  return { ok: true, decided: rs.decided.length, left: rs.needs.length };
}
// ---------- 30 Dec 2026 (Philip: "once I click upload, things should just work in the background") ----------
// The phone sends the PDF in pieces (kept as git blobs in the private repo) and can leave at once. The server reads it,
// finds the chapters, fills in the details, publishes the book (hidden from families) and starts the autopilot.
const ING = (uid) => `jobs/ingest/${uid}.json`;
const ingOk = (x) => /^[a-z0-9]{8,24}$/.test(String(x || ''));
const ingGet = async (uid) => (await pilot.readFile(ING(uid))).data;
const ingPut = (st) => { st.touched = Date.now(); return pilot.writeFile(ING(st.uid), st, `Upload ${st.uid}: ${st.stage}`); };
async function ingKick(st) {
  if (!st.host) return;
  try { const c = new AbortController(); const t = setTimeout(() => c.abort(), 25000);
    await fetch(`https://${st.host}/api/admin`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-password': process.env.ADMIN_PASSWORD || '' }, body: JSON.stringify({ action: 'ingest_run', uid: st.uid }), signal: c.signal });
    clearTimeout(t); } catch (e) {}
}
// 30 Dec 2026: "Cross-topic exercise 1 (Chapters 1 to 4)" was taken for a chapter
const ING_PRACT = /^\s*(?:\d+(?:\.\d+)*\s*)?(?:(?:cross[- ]?topic|integrated|mixed|further|extra|additional|supplementary|unit|topic)\s+(?:exercises?|questions|practice|tests?|revision)|exercises?|practice(?:\s+(?:questions|tests?|papers?))?|revision(?:\s+(?:exercises?|questions))?|self[- ]?tests?|test yourself|quick checks?|check ?points?|review questions|chapter (?:review|tests?|exercises?)|end[- ]of[- ]chapter|questions?|練習|習題|評估|試題|溫習|温習)(?![a-z])/i; // the same test as the upload page's PRACT
// 30 Dec 2026 (Philip's upload: "exports is not defined in ES module scope"): Vercel bundles our ES modules as CommonJS,
// so each one pdf.js needs is checked, and if it was converted, the original is read from the repo; all are put in /tmp
async function esmCopy(rel, name) {
  const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), dir = '/tmp/pb-esm', out = `${dir}/${name}`;
  if (fs.existsSync(out)) return pathToFileURL(out).href;
  const local = path.join(__dirname, '..', rel); let src = fs.existsSync(local) ? fs.readFileSync(local, 'utf8') : '';
  const esm = (t) => /(^|[;\n}])\s*export\s*(\{|default|async|function|const|let|class|\*)/.test(t) && !/__esModule/.test(t);
  if (!esm(src)) src = await ghFile(rel);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(out, name === 'book.mjs' ? src.replace(/(['"])\.\.\/vendor\/pdf\.min\.mjs\1/g, "'./pdf.min.mjs'") : src);
  return pathToFileURL(out).href;
}
async function ingPdf() { // pdf.js in Node: two small stand-ins it needs at load time (rendering is never used here)
  globalThis.DOMMatrix ||= class DOMMatrix { constructor() { Object.assign(this, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }); } multiplySelf() { return this; } preMultiplySelf() { return this; } translate() { return this; } scale() { return this; } invertSelf() { return this; } };
  globalThis.Path2D ||= class Path2D { addPath() {} };
  const pdfUrl = await esmCopy('vendor/pdf.min.mjs', 'pdf.min.mjs'), workerUrl = await esmCopy('vendor/pdf.worker.min.mjs', 'pdf.worker.min.mjs');
  const P = await import(pdfUrl); P.GlobalWorkerOptions.workerSrc = workerUrl;
  return import(await esmCopy('js/book.js', 'book.mjs'));
}
const ingLang = (sample) => { const kana = (sample.match(/[\u3040-\u30ff]/g) || []).length, cjk = (sample.match(/[㐀-鿿]/g) || []).length, words = (sample.match(/[A-Za-z]{2,}/g) || []).length;
  return kana >= 2 && kana > (kana + cjk) * 0.1 ? 'ja' : cjk > words ? 'zh-HK' : (sample.match(/\b(le|la|les|des|est|une|dans|pour)\b/gi) || []).length > (sample.match(/\b(the|and|is|of|to|in)\b/gi) || []).length ? 'fr' : 'en'; };
// 30 Dec 2026 (Philip: "if we're drawing pictures it needs to match the book's pictures"): Buddy describes every figure
// of each chapter from the PDF (layout, parts, labels, magnification), so its own drawings follow the book's figures
async function ingFigures(pdf, units, info, pics) {
  const out = {}, C = require('../lib/claude');
  await Promise.all(units.slice(0, 6).map(async (u, i) => { if (!u.startPage || !u.endPage) return;
    // a book added from the phone has page pictures instead of its PDF: up to 30 of the chapter's pages are looked at
    const runs = pics ? [] : [null]; if (pics) for (let p = u.startPage; p <= u.endPage && p < u.startPage + 60; p += 10) runs.push([p, Math.min(u.endPage, p + 9)]);
    const got = [];
    await Promise.all(runs.map(async (rg) => { let images = [];
      if (rg) { for (let p = rg[0]; p <= rg[1]; p++) { try { images.push({ data: await ghBin(`library/${pics}/pages/p${p}.jpg`), label: `PDF page ${p}:` }); } catch (e) {} } if (!images.length) return; }
    try { const r = await C.callTool({ ...(rg ? { images } : {}), system: `You describe the figures of a ${info.level || ''} ${info.subject || ''} textbook so a drawing artist can redraw them faithfully (never copying the photo itself).`, sectionBlock: `Chapter "${u.title}", PDF pages ${u.startPage}-${u.endPage}.`,
        toolName: 'save_book_figures', ...(pics ? {} : { documents: [pdf] }), maxTokens: 8000, usage: newUse(), step: 'write', force: true,
        instruction: `Look only at PDF pages ${rg ? rg[0] : u.startPage} to ${rg ? rg[1] : u.endPage}. List every figure on them: photomicrographs, photos, diagrams, apparatus set-ups, graphs, tables. For each, give everything needed to redraw it faithfully as a clean line drawing, and its labels and what each points to. Skip logos, icons and decorations.` });
      const L = ((r && r.figures) || []).filter((f) => f && f.what && Number(f.page) >= u.startPage && Number(f.page) <= u.endPage).slice(0, 40).map((f) => ({ page: Number(f.page), number: String(f.number || '').slice(0, 20), what: String(f.what).slice(0, 160), kind: String(f.kind || 'other').slice(0, 20),
        redraw: String(f.redraw || '').slice(0, 800), labels: (f.labels || []).slice(0, 12).map((x) => String(x).slice(0, 120)), exercise: !!f.exercise, ...(/\|.*\|/.test(String(f.table || '')) ? { table: String(f.table).slice(0, 3000) } : {}) }));
      got.push(...L); } catch (e) {} }));
    got.sort((a, b) => a.page - b.page); if (got.length) out[`u${i}`] = got.slice(0, 60); }));
  return out;
}
async function ingDrawings(st, units, d, info) {
  const out = {}; if (!st.shas || st.shas.length > 12 || (d.pageCount || 0) > 100) return out;
  let pdf = null; try { pdf = (await Promise.all(st.shas.map((s) => pilot.blobGet(s)))).join(''); } catch (e) { return out; } if (pdf.length > 30e6) return out;
  await Promise.all(units.slice(0, 6).map(async (u, i) => { if (!u.startPage || !u.endPage) return;
    try { const r = await drawLook({ pdf, from: u.startPage, to: u.endPage, title: u.title, subject: info.subject || '', level: info.level || '', text: d.pageTexts.slice(u.startPage - 1, u.endPage).filter((t) => EX_RE.test(t)).join('\n\n').slice(0, 12000) || String(u.text || '').slice(-12000) });
      if ((r.uses || []).length || (r.cant || []).length) out[`u${i}`] = { uses: r.uses || [], cant: r.cant || [], at: Date.now() }; } catch (e) {} }));
  return out;
}
const EX_RE = /exercise|practice|questions|self-test|exam|check ?point|test yourself|revision|練習|習題|評估|試題/i;
async function ingStep(uid) {
  const st = await ingGet(uid); if (!st || st.stage === 'done' || st.stage === 'failed') return;
  try {
    if (st.stage === 'read') {
      const b64 = (await Promise.all(st.shas.map((s) => pilot.blobGet(s)))).join(''), data = new Uint8Array(Buffer.from(b64, 'base64'));
      const { readBook } = await ingPdf(), book = await readBook(data);
      // headings read off the pages themselves (scans garble the text layer): Claude reads the PDF; small books only
      let heads = [];
      if (book.pageCount <= 100 && b64.length < 30e6) {
        try { const C = require('../lib/claude');
          const r = await C.callTool({ system: 'You read the headings printed on textbook pages.', sectionBlock: C.sectionBlock(`${st.fileName}: the pages' text layer (may be garbled; use it only to check spelling)`, book.pageTexts.map((t, i) => `[page ${i + 1}]\n${t}`).join('\n\n').slice(0, 60000)),
            toolName: 'save_headings', documents: [b64], maxTokens: 8000, usage: newUse(), step: 'check', force: true,
            instruction: `The PDF is a textbook. List every heading printed in it, in page order: the chapter title, numbered sections (e.g. 2.1, 2.2) and the chapter's exercises, practicals, summaries and key learning boxes (level section), and smaller headings inside a section (level sub). "page" is the PDF page number (1 = first page of the PDF). Copy the number and the words exactly as printed. Leave out running headers and footers, page numbers, and figure or table captions.` });
          const str = (x, n) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, n);
          heads = ((r && r.headings) || []).filter((h) => h && Number(h.page) >= 1 && Number(h.page) <= book.pageCount && str(h.title, 140))
            .map((h) => ({ p: Number(h.page), number: str(h.number, 30), title: str(h.title, 140), level: ['chapter', 'section', 'sub'].includes(h.level) ? h.level : 'sub' })).sort((a, b) => a.p - b.p).slice(0, 300);
        } catch (e) { st.log = [...(st.log || []), `headings: ${e.message}`]; }
      }
      const low = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      for (const h of heads) { if (h.level === 'sub' && !h.number) continue;
        const clean = `${h.number ? `${h.number} ` : ''}${h.title}`, lines = (book.pageTexts[h.p - 1] || '').split('\n'), want = low(h.title);
        if (!want || lines.some((l) => low(l) === low(clean))) continue;
        const j = lines.findIndex((l) => low(l).includes(want)); if (j >= 0 && low(lines[j]).length < want.length + 40) lines[j] = clean; else lines.unshift(clean);
        book.pageTexts[h.p - 1] = lines.join('\n'); }
      const keep = { title: book.title, pageCount: book.pageCount, method: book.method, outline: book.outline, pageTexts: book.pageTexts,
        units: book.units.map((u) => ({ title: u.title, startPage: u.startPage, endPage: u.endPage, text: heads.length && u.startPage && u.endPage ? book.pageTexts.slice(u.startPage - 1, u.endPage).join('\n\n') : u.text })),
        hOut: heads.filter((h) => h.level !== 'sub').map((h) => `p${h.p}: ${h.number ? `${h.number} ` : ''}${h.title}${h.level === 'chapter' ? ' (chapter title)' : ' (section inside a chapter)'}`).join('\n') };
      st.data = await pilot.blobPut(Buffer.from(JSON.stringify(keep)).toString('base64'));
      st.pages = book.pageCount; st.stage = 'split'; await ingPut(st); await ingKick(st); return;
    }
    if (st.stage === 'split') {
      const d = JSON.parse(Buffer.from(await pilot.blobGet(st.data), 'base64').toString('utf8')), { unitsFromStarts } = await ingPdf();
      let units = d.units;
      try { const r = await require('./chapters').core({ title: st.fileName, text: d.hOut ? `HEADINGS READ FROM THE PAGES (reliable: the text below can be garbled by scanning; use these for the titles, numbers and start pages)\n${d.hOut}\n\n${d.outline}` : d.outline, pageCount: d.pageCount }, newUse());
        const t = unitsFromStarts(d.pageTexts, r.chapters || []), chars = (us) => us.reduce((a, u) => a + u.text.length, 0);
        if (t.length >= 1 && t.length <= 150 && chars(t) >= 0.6 * chars(units)) units = t; } catch (e) { st.log = [...(st.log || []), `chapters: ${e.message}`]; }
      let practice = []; if (units.length > 1) { const pr = units.filter((u) => ING_PRACT.test(u.title)); if (pr.length && pr.length < units.length) { practice = pr; units = units.filter((u) => !pr.includes(u)); } }
      let info = {}; try { info = await require('../lib/fns/bookinfo').core({ fileName: st.fileName, pdfTitle: d.title, text: d.pageTexts.slice(0, 8).join('\n\n').slice(0, 12000) }, newUse()); } catch (e) { st.log = [...(st.log || []), `details: ${e.message}`]; }
      const cat = await ghJson(CATALOG, []), title = info.title || (d.title && d.title.length > 3 && !/^untitled|microsoft word/i.test(d.title) ? d.title : st.fileName.replace(/\.pdf$/i, '').replace(/[_]+/g, ' '));
      const rnd = (n, abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') => Array.from({ length: n }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
      const letters = String(info.subject || '').normalize('NFKD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3); let code;
      do code = `${letters.length >= 2 ? letters : 'BK'}-${rnd(4)}`; while (cat.some((b) => b.code === code));
      const id = `${title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'book'}-${rnd(4, 'abcdefghjkmnpqrstuvwxyz23456789')}`.replace(/^-/, '');
      const own = st.licence !== 'Licensed from the publisher';
      // 30 Dec 2026 (Philip: "why can't you just draw the pictures?"): which drawings the chapter's exercises use, read off the PDF,
      // so new questions use the app's own drawings (cells, microscope, organs…) in about the same share
      const drawings = await ingDrawings(st, units, d, info);
      let figures = {}; if ((d.pageCount || 0) <= 100 && st.shas.length <= 12) { try { const pdf = (await Promise.all(st.shas.map((s) => pilot.blobGet(s)))).join(''); if (pdf.length < 30e6) figures = await ingFigures(pdf, units, info); } catch (e) {} }
      const files = [];
      const put = async (path, content) => files.push({ path, sha: (await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(content).toString('base64'), encoding: 'base64' } })).sha });
      for (let i = 0; i < units.length; i++) await put(`library/${id}/u${i}.txt`, units[i].text);
      for (let i = 0; i < practice.length; i++) await put(`library/${id}/p${i}.txt`, practice[i].text);
      await put(`library/${id}/questions.json`, '{}');
      if (Object.keys(drawings).length) await put(`library/${id}/drawings.json`, JSON.stringify(drawings));
      if (Object.keys(figures).length) await put(`library/${id}/figures.json`, JSON.stringify(figures));
      const entry = { id, code, title, subject: info.subject || '', level: st.level ? (st.level === 'S4–S6' && (st.country || info.country || 'hk') === 'hk' ? 'S4–S6 (HKDSE)' : st.level) : info.level || '', country: st.country || info.country || 'hk', kind: info.kind || 'science', publisher: info.publisher || '',
        licence: own ? 'My own material' : 'Licensed from the publisher', credit: own ? '' : info.credit || '', lang: ingLang(units.slice(0, 3).map((u) => u.text).join(' ').slice(0, 20000)),
        pageCount: d.pageCount, addedAt: new Date().toISOString().slice(0, 10), questionCount: 0, upload: st.uid,
        units: units.map((u, i) => ({ id: `u${i}`, title: String(u.title).trim(), chapter: null, startPage: u.startPage, endPage: u.endPage })),
        ...(practice.length ? { practice: practice.map((u, i) => ({ id: `p${i}`, title: String(u.title).trim(), startPage: u.startPage, endPage: u.endPage })) } : {}) };
      await commitWith({ files, message: `Library: publish "${String(title).slice(0, 60)}" (${code}) from an upload`, change: (c) => [...c.filter((x) => x.id !== id), entry] });
      st.bookId = id; st.title = title; st.stage = 'setup'; await ingPut(st);
      await autoStart({ id }); try { await styleStart({ id, autopilot: true }); } catch (e) {}
      st.stage = 'done'; st.doneAt = Date.now(); await ingPut(st); return;
    }
  } catch (e) { st.stage = 'failed'; st.err = String(e.message || e).slice(0, 300); await ingPut(st).catch(() => {}); }
}
async function autoStart(body) {
  if (!pilot.pilotOn()) throw err(500, 'PILOT_REPO is not set in Vercel (job progress is kept there).');
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const st = { id: book.id, host: CUR_HOST, t0: Date.now(), stage: 'plans', round: 0, needs: [], log: [`Started ${new Date().toISOString()}`] };
  await autoPut(st);
  const r = await planStart({ id: book.id, autopilot: true });
  st.jobs = [r.job]; await autoPut(st);
  return { ok: true, job: r.job };
}
// 29 Dec 2026 (Philip: yes to 6 per key idea): once the book is set up, Buddy keeps writing in the background until each key
// idea has 6 approved questions (3 are enough to open it). Rounds go on while they help, up to 4.
const TOPUP_PER = 12, CH_AIM = 170, TOP_V = '170d'; // 31 Dec 2026 (Philip: "why did it stop at 90"): the aim was 12 per key idea, so a chapter with 6 key ideas stopped near 90; now each chapter aims for ~170 however many key ideas it has
 // 31 Dec 2026: ~170 a chapter (45 easy, 55 medium, 70 exam-style) so even a struggling child doesn't meet repeats; // 30 Dec 2026 (Philip): ~150 questions a chapter, enough for practice, 3 chapter tests and 2 mocks without repeats
async function autoTopStep(book, st) {
  const t = st.topup || (st.topup = { round: 0, t0: Date.now() }); if (t.done) return;
  // 30 Dec 2026 (Philip: "I don't want it to keep on looping"): writing more for short key ideas is tried at most twice per
  // book (counted again only when its chapters change); after that Buddy stops, whatever is still short
  const nU = (book.units || []).length; if (st.topUnits !== nU || st.topAim !== TOP_V) { st.topUnits = nU; st.topAim = TOP_V; st.topTries = 0; } // a new aim gets its own 2 tries
  if (!t.counted) { if ((st.topTries || 0) >= 2) { t.done = Date.now(); t.left = 0; st.log.push('More practice: tried twice already, so Buddy stops here'); await autoPut(st); return; }
    st.topTries = (st.topTries || 0) + 1; t.counted = 1; }
  if ((await autoBusy(st)).length || (t.round && t.evalRound === t.round)) { await autoPut(st); return; }
  t.evalRound = t.round;
  const short = await autoShort(book, TOPUP_PER), ids = Object.keys(short), miss = short.raw != null ? short.raw : ids.reduce((a, k) => a + short[k], 0); // 31 Dec 2026: capped counts never went down, so a round that helped looked useless and the fill-up stopped
  const helps = t.lastMiss == null || miss < t.lastMiss; t.lastMiss = miss;
  if (ids.length && t.round < 4 && helps) { t.round++; st.log.push(`More practice, round ${t.round}: ${ids.length} chapter(s)`); await autoPut(st); await autoQuestions(book, ids, short, st); }
  else { t.done = Date.now(); t.left = ids.length ? miss : 0; st.log.push('More practice done'); await autoPut(st); await autoQuality(book, st).catch(() => {}); } // checked again with the new questions
  await autoPut(st);
}
// 30 Dec 2026 (Philip: "the analysis should be part of the natural process"): Buddy checks every chapter's questions
// against the book like a teacher: wrong or off-book answers and trivia are removed, doubtful ones go to review; the
// scores (answers right, key ideas covered, balance like the book, the book's style) go on the book page.
const qLine = (q) => { const L = 'ABCD', c = typeof q.correct_option === 'string' ? L.indexOf(q.correct_option) : q.correct_option;
  // 30 Dec 2026: nothing cut short (the checker took cut text for broken questions) and drawings named (it can't see them)
  let s = `${q.type}, level ${q.level || 2}: ${String(q.stem || '').replace(/\s+/g, ' ').slice(0, 3000)}`;
  // 30 Dec 2026: the checker gets what the drawing shows (its numbers and words), not just its labels
  if (q.diagram) { let d = ''; try { d = require('../lib/diagram2').text(q.diagram).slice(0, 1500); } catch (e) {} s += ` ${d || `[the student sees a drawing here${q.diagram.kind ? ` (${q.diagram.kind})` : ''}]`}`; }
  if (Array.isArray(q.options) && q.options.length) s += ` || options: ${q.options.map((o, i) => `${i === c ? '*' : ''}${L[i] || i}. ${String(o)}`).join(' / ')}`;
  for (const p of q.parts || []) s += ` || (${p.label || ''}) ${String(p.prompt || '')} => ${(p.mark_scheme || [p.answer]).map(String).join('; ').slice(0, 800)}`;
  if (!(q.parts || []).length && q.type !== 'mcq') s += ` => ${(q.mark_scheme || [q.answer]).map(String).join('; ').slice(0, 800)}`;
  return s; };
// 30 Dec 2026 (Philip: "get it close to 100%, stop asking me"): questions Buddy itself sent to Review under the old,
// stricter rules are checked once more with the current rules: the ones that pass go live, wrong ones are removed, the
// rest stay in Review for the admin. Each question is re-checked once (rc).
// 30 Dec 2026 (Philip: "so many diagrams, not necessary"): a finished book's questions with a pointless drawing (the question
// names its labels) are rewritten once so the student identifies the labels, or the drawing goes
// 31 Dec 2026 (Philip: "a lot of those fill in the blank are single words that is better done via mcq"): a fill-in-the-blank
// question becomes tap-a-word: the blanks are numbered in the sentence and each gets 4 word choices, marked on the phone
// (no typing, no spelling slips, no AI marking). One cheap AI call per 30 questions picks the right word and 3 near-misses.
const BLANK_RE = /_{3,}/g;
const isBlankQ = (q) => q && !q.pending && (q.type === 'short' || q.type === 'structured') && !q.figure && !q.blanks && (q.parts || []).length === 1 && !q.parts[0].options
  && ((q.stem || '').match(BLANK_RE) || []).length >= 1 && ((q.stem || '').match(BLANK_RE) || []).length <= 4 && /\b(missing|blanks?|fill)\b/i.test(`${q.parts[0].prompt || ''} ${q.stem}`);
async function blankify(qs) {
  if (!qs.length) return 0;
  const C = require('../lib/claude'), lines = qs.map((q, i) => `#${i + 1}\nSentence: ${String(q.stem).replace(/^\s*fill in the blanks?\s*[:.]\s*/i, '')}\nMark scheme: ${(q.parts[0].mark_scheme || []).join(' | ')}`).join('\n\n');
  const txt = await C.callText({ step: 'check', maxTokens: 4000, messages: { system: [{ type: 'text', text: 'You turn fill-in-the-blank questions into tap-a-word questions for school students.' }], list: [{ role: 'user', content:
    `For each question below, give each blank (___), in order, the right word or short phrase (from the mark scheme) and 3 wrong choices: real subject words of the same kind that a student might confuse with it, each clearly wrong in that sentence, at most 4 words, about as long as the right one.\nReply with JSON only: [{"n":1,"blanks":[{"answer":"...","wrong":["...","...","..."]}]}]\n\n${lines}` }] } });
  let R; try { R = JSON.parse(String(txt).replace(/^[^[]*/, '').replace(/[^\]]*$/, '')); } catch (e) { return 0; }
  let n = 0;
  for (const r of Array.isArray(R) ? R : []) { const q = qs[Number(r.n) - 1], B = Array.isArray(r.blanks) ? r.blanks : [];
    if (!q || B.length !== (q.stem.match(BLANK_RE) || []).length) continue;
    const ok = B.every((b) => b && typeof b.answer === 'string' && b.answer.trim() && Array.isArray(b.wrong) && b.wrong.length === 3 && new Set([b.answer, ...b.wrong].map((x) => String(x).trim().toLowerCase())).size === 4);
    if (!ok) continue;
    let k = 0; q.stem = String(q.stem).replace(/^\s*fill in the blanks?\s*[:.]\s*/i, '').replace(BLANK_RE, () => `(${++k}) ______`);
    q.parts = B.map((b, i) => { const o = [b.answer, ...b.wrong].map((x) => String(x).trim()), sh = o.map((x, j) => [x, (j * 7 + i * 3 + String(q.id).length) % 11]).sort((a, c) => a[1] - c[1]).map((x) => x[0]);
      return { label: `(${i + 1})`, prompt: 'Tap the missing word', options: sh, answer: sh.indexOf(o[0]), marks: 1, mark_scheme: [o[0]] }; });
    q.type = 'short'; q.blanks = 1; n++; }
  return n;
}
async function autoDeco(book, st) {
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), SF = require('../lib/stylefit'), q = [];
  for (const u of book.units || []) for (const x of bank[u.id] || []) if (x && !x.pending && x.src !== 'book' && SF.feats(x).deco) q.push({ u: u.id, id: String(x.id), why: 'the drawing is pointless because the question names its labels: make the student identify the labelled parts from the drawing (never say what P, Q, R... are, in the question or the options), or drop the drawing if the question doesn\'t need it' });
  st.decoAt = Date.now(); if (!q.length) { await autoPut(st); return; }
  st.restyleRounds = 2; // a one-off: no further style rounds follow it
  st.restyle = { queue: q.slice(0, 60), done: 0, total: Math.min(60, q.length), t0: Date.now() }; st.log.push(`Fixing ${Math.min(60, q.length)} questions whose drawing wasn't needed`); await autoPut(st); await autoKick(st, { step: 'restyle' });
}
// 30 Dec 2026 (Philip: "easy, then medium"): a finished book whose key ideas lack plain easy and medium questions gets
// them added once (2 easy + 3 medium per key idea), nothing rewritten
async function autoLadder(book, st) {
  // 31 Dec 2026 (Philip: "enough for a good ramp-up, no repeats"): each chapter gets up to ~45 plain easy and ~55 plain medium
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), SF = require('../lib/stylefit'), easy = {}, med = {};
  for (const u of book.units || []) { const qs = (bank[u.id] || []).filter((q) => q && !q.pending).map((q) => ({ q, f: SF.feats(q) })), plain = (x) => x.f.words <= (x.f.mcq ? 40 : 45) && !x.f.person && !x.f.combo;
    const e = Math.max(0, 45 - qs.filter((x) => Number(x.q.level) <= 1 && plain(x)).length), m = Math.max(0, 55 - qs.filter((x) => Number(x.q.level) === 2 && plain(x)).length);
    if (e >= 3) easy[u.id] = Math.min(45, e); if (m >= 3) med[u.id] = Math.min(55, m); }
  st.ladderAt = st.ladder2At = Date.now(); const ne = Object.values(easy).reduce((a, b) => a + b, 0), nm = Object.values(med).reduce((a, b) => a + b, 0);
  if (!ne && !nm) { st.log.push('Easy and medium questions: every chapter already has enough'); await autoPut(st); return; }
  st.log.push(`Adding ${ne + nm} easy and medium questions (${ne} easy, ${nm} medium)`); await autoPut(st);
  if (ne) await autoQuestions(book, Object.keys(easy), easy, st, 'easy');
  if (nm) await autoQuestions(book, Object.keys(med), med, st, 'medium');
  await autoPut(st);
}
// 30 Dec 2026 (Philip's evaluation: 28 near-copies in Unit 2): near-duplicate questions (same type, stems sharing 75%+
// of their words) are removed, keeping the first (or the book's own); at most 30 a chapter per check
function dedupe(list) {
  const tok = (q) => new Set(String(q.stem || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []), out = [], gone = [], kept = [];
  for (const q of list) { if (!q || q.pending) { out.push(q); continue; } const t = tok(q);
    const dup = t.size >= 6 && gone.length < 30 && q.src !== 'book' && kept.some((k) => { if (k.q.type !== q.type) return false; let n = 0; for (const w of t) if (k.t.has(w)) n++; return n / (t.size + k.t.size - n) >= 0.75; });
    if (dup) gone.push(q); else { out.push(q); kept.push({ q, t }); } }
  return { out, gone };
}
async function reviewRecheck(book, st) {
  const C = require('../lib/claude'), bank0 = await ghJson(`library/${book.id}/questions.json`, {}), T0 = Date.now(), verdict = new Map(); let n = 0;
  st.log.push('Checking the questions waiting in Review again'); await autoPut(st);
  await Promise.all((book.units || []).slice(0, 12).map(async (u) => {
    const qs = (bank0[u.id] || []).filter((q) => q && q.pending && !q.rc && !q.byAdmin).slice(0, 80); if (!qs.length) return;
    const text = (await ghFile(`library/${book.id}/${u.id}.txt`).catch(() => '')).slice(0, 150000); if (text.length < 300) return;
    for (let at = 0; at < qs.length && Date.now() - T0 < 200e3; at += 40) { const G = qs.slice(at, at + 40);
      try { const r = await C.callTool({ system: C.VERIFY_SYSTEM, sectionBlock: C.sectionBlock(`${book.title} · ${u.title}`, text), toolName: 'save_quality', maxTokens: 8000, usage: newUse(), step: 'check', force: true,
          instruction: `<questions>\n${G.map((q, i) => `[${i + 1}] ${qLine(q)}`).join('\n')}\n</questions>\n\nThese practice questions (${book.level || 'secondary'} students; * marks the right MCQ option) were held back as doubtful. Check each against the chapter like an experienced exam setter. problems: each question whose answer is wrong or relies on a subject fact the chapter does not state (kind "wrong"), that is only trivia (kind "trivia"), or that a student could not answer because it is unclear or has two right answers (kind "doubtful"). New experiments, data, tables and graphs given IN the question are allowed, as in the real exam; what a drawing shows is given in square brackets. Only real problems: do NOT list a question that is fine or acceptable. Leave restyle empty; still give the other fields briefly.` });
        if (!r || !Array.isArray(r.problems)) continue;
        const bad = new Map(); for (const p of r.problems) { if (p.kind === 'doubtful' && /\b(fine|ok|acceptable|reasonable|plausible|arguably correct|key is correct|answer is correct)\b/i.test(String(p.why || ''))) continue; const q = G[Number(p.n) - 1]; if (q) bad.set(String(q.id), p); }
        for (const q of G) { verdict.set(String(q.id), bad.get(String(q.id)) || 'ok'); n++; }
      } catch (e) {} } }));
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), removed = new Set(Array.isArray(bank._removed) ? bank._removed : []); let up = 0, rm = 0, kept = 0;
  for (const u of book.units || []) { const l = bank[u.id] || [];
    for (let i = l.length - 1; i >= 0; i--) { const q = l[i], v = verdict.get(String(q.id)); if (!v || !q.pending) continue;
      if (v === 'ok') { delete q.pending; delete q.qnote; q.qc = 1; q.rc = 1; up++; }
      else if (v.kind === 'doubtful') { q.rc = 1; q.qnote = `Checked again: ${String(v.why || '').slice(0, 160)}`; kept++; }
      else { l.splice(i, 1); removed.add(String(q.id)); rm++; } } }
  if (up || rm || kept) { bank._removed = [...removed].slice(-2000); await saveBank(book.id, bank, `Library: Review checked again in ${book.id}: ${up} went live, ${rm} removed, ${kept} still for the admin`); }
  st.log.push(`Review checked again: ${up} went live, ${rm} removed, ${kept} still need you`); await autoPut(st);
  return up + rm;
}
const QV = 13; // 30 Dec 2026: v2 = full question text and drawings shown to the checker; v3 = it also lists questions to restyle
async function autoQuality(book, st) {
  st.qualityRun = Date.now(); st.log.push('Checking the questions against the book'); await autoPut(st);
  const C = require('../lib/claude'), bank0 = await ghJson(`library/${book.id}/questions.json`, {}), sk = await ghJson(SK_FILE(book.id), {}), sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({}));
  const found = [], meta = [], restyle = [], errs = [], dz = [], T0 = Date.now(); let checked = 0;
  const SF = require('../lib/stylefit'), PROF = await bookProfile(book.id, book).catch(() => null);
  // 30 Dec 2026 (Philip's Biology dropped 88% → 83%): a question that passed a check, or that the admin approved, stays
  // passed; only new or changed questions can be removed or sent to review. A book checked before this rule has
  // all its current questions counted as passed.
  const gf = !!(st.quality && st.quality.at) && !Object.values(bank0).some((l) => Array.isArray(l) && l.some((q) => q && q.qc));
  const passed = (q) => !!(q && (q.qc || q.ok || q.src === 'book' || gf)), seen = new Set();
  await Promise.all((book.units || []).slice(0, 12).map(async (u) => {
    const qs = (bank0[u.id] || []).filter((q) => !q.pending).sort((a, b) => String(a.skill ?? '').localeCompare(String(b.skill ?? '')) || (a.level || 0) - (b.level || 0)); if (qs.length < 5) return; // 1 Jan 2027: same key idea side by side, so repeats sit in the same group of 40
    const text = (await ghFile(`library/${book.id}/${u.id}.txt`).catch(() => '')).slice(0, 150000); if (text.length < 300) return;
    // 30 Dec 2026: the check runs on 40 questions per call, 4 calls at once: one call for the whole chapter ran past the
    // server's 5-minute limit once it had to list every question to restyle (the check kept failing)
    const groups = []; let n = 0;
    for (let i = 0; i < qs.length; i++) { const l = `[${(i % 40) + 1}] ${qLine(qs[i])}`; if (n + l.length > 170000) break; n += l.length;
      if (i % 40 === 0) groups.push({ at: i, lines: [] }); groups[groups.length - 1].lines.push(l); }
    let k = 0;
    // 2 at once (4 at once hit the AI's limit on how much it reads per minute); no new call after 3½ minutes
    await Promise.all([0, 1].map(async () => { while (k < groups.length && Date.now() - T0 < 210e3) { const G = groups[k++];
    try {
      const ask = () => C.callTool({ system: C.VERIFY_SYSTEM, sectionBlock: C.sectionBlock(`${book.title} · ${u.title}`, text), toolName: 'save_quality', maxTokens: 8000, usage: newUse(), step: 'check', force: true,
        instruction: `<questions>\n${G.lines.join('\n')}\n</questions>\n\nThese are some of the practice questions written for this chapter (${book.level || 'secondary'} students; * marks the right MCQ option). Check them against the chapter like an experienced teacher. problems: each question whose answer is wrong or relies on a fact, name, date or number the chapter does not state (kind "wrong"), that is only trivia such as arithmetic on years, or whose answer can simply be read off a table, text or drawing given in the question without knowing any biology or chemistry, or whose drawing is pointless because the question names what its labels are (kind "trivia"), or that is unclear or debatable (kind "doubtful"), or a written (not multiple-choice) question of level 3 or 4 with a part that can be answered without reading the question, a plain recall of a definition or function dressed up with a cell, person or situation the answer never uses (kind "disguised"), or a multiple-choice question with a wrong choice that is silly, off-topic or so obviously wrong that nobody who read the chapter would pick it (kind "choices"; say which choice), or a question that asks the same thing at the same level as an EARLIER question in this list, only with names, companies, numbers or the story changed (kind "repeat"; say which earlier number). Only real problems: do NOT list a question you find fine or acceptable, and never list one just because a drawing is mentioned (the student sees it; what it shows is given in square brackets). New experiments, data, tables and graphs given IN the question are allowed, as in the real exam: only the subject facts must come from the chapter. Give its number. Then score the style and, in restyle, list every question that keeps the style score down (each one that a teacher would rewrite to match the book's own exercises), say if the level suits ${book.level || 'these'} students, and list what the chapter teaches that the questions barely test.` });
      let r = null; const t1 = Date.now(); try { r = await ask(); } catch (e) { if (Date.now() - t1 > 110e3) throw e; r = await ask(); } if (!r || !Array.isArray(r.problems)) throw new Error('the check came back incomplete');
      const at = (x) => qs[G.at + Number(x) - 1];
      checked += G.lines.length; qs.slice(G.at, G.at + G.lines.length).forEach((q) => seen.add(String(q.id)));
      for (const p of ((r && r.restyle) || []).slice(0, 40)) { const q = at(p.n); if (q && (Number(q.restyled) || (q.restyled ? 1 : 0)) < 2 && q.src !== 'book') restyle.push({ u: u.id, id: String(q.id), why: String(p.why || '').slice(0, 160) }); }
      for (const p of (r && r.problems) || []) { if (p.kind === 'doubtful' && /\b(fine|ok|acceptable|reasonable|plausible|arguably correct|key is correct|answer is correct)\b/i.test(String(p.why || ''))) continue; /* 30 Dec 2026: the checker's own "acceptable" is not a problem */ const q = at(p.n); if (q && p.kind === 'disguised') { if ((Number(q.restyled) || 0) < 2 && q.src !== 'book') dz.push({ u: u.id, id: String(q.id), why: `${String(p.why || '').slice(0, 100)}: make every part use the question's own information (its data, the named cell, substance or situation) so it has to be applied; if a part can't, make the whole question one short plain recall question (1-2 marks)` }); continue; } /* 31 Dec 2026 (Philip: "easy ones disguised") */ if (q && p.kind === 'choices') { if ((Number(q.restyled) || 0) < 2 && q.src !== 'book') dz.push({ u: u.id, id: String(q.id), why: `${String(p.why || '').slice(0, 100)}: replace the weak wrong choice(s) with believable mistakes a student of this level makes about this topic, same style and length as the right answer; keep the right answer and stem` }); continue; } /* 1 Jan 2027 */ if (q && !passed(q)) found.push({ u: u.id, id: String(q.id), kind: p.kind, why: String(p.why || '').slice(0, 160) }); }
      meta.push({ u: u.id, n: G.lines.length, advice: ((r && r.advice) || []).slice(0, 4).map((x) => String(x).slice(0, 200)), style: Number(r && r.style) > 0 ? Math.min(100, Number(r.style)) : null, level: ((w) => (w.length > 220 ? `${w.slice(0, 216).replace(/\s+\S*$/, '')}…` : w))(String((r && r.level) || '').replace(/\s*\((e\.g\.|eg)[^)]*\)/g, '')), missing: ((r && r.missing) || []).slice(0, 3).map((x) => String(x).slice(0, 80)) });
    } catch (e) { errs.push(String(e.message || e).replace(/\s+/g, ' ').slice(0, 140)); } } }));
  }));
  // apply to the bank as it is NOW (jobs may have merged meanwhile)
  const bank = await ghJson(`library/${book.id}/questions.json`, {}), removed = new Set(Array.isArray(bank._removed) ? bank._removed : []); let rm = 0, rv = 0;
  for (const f of found) { const l = bank[f.u] || [], i = l.findIndex((y) => String(y.id) === f.id); if (i < 0) continue;
    if (f.kind === 'doubtful') { if (!l[i].pending) { l[i].pending = true; l[i].qnote = `Quality check: ${f.why}`; rv++; } }
    else { l.splice(i, 1); removed.add(f.id); rm++; } }
  let dd = 0; for (const u of book.units || []) { const r = dedupe(bank[u.id] || []); if (r.gone.length) { bank[u.id] = r.out; r.gone.forEach((q) => removed.add(String(q.id))); dd += r.gone.length; } } rm += dd;
  let relev = 0; for (const u of book.units || []) for (const q of bank[u.id] || []) { const nl = q && !q.pending ? SF.relevel(q) : null; if (nl) { q.level = nl; relev++; } const cf = q && SF.combofix(q); if (cf) { q.stem = cf.stem; q.options = cf.options; relev++; } if (q && !q.pending) relev += SF.choicefix(q); } // 31 Dec 2026: the step follows how it is written
  // 31 Dec 2026 (Philip: "a proper checking procedure"): plain-code checks on every question (lib/qcheck.js); what they can't fix goes back to Review with the reason
  { const QC = require('../lib/qcheck'); let qf = 0, qh = 0; for (const u of book.units || []) for (const q of bank[u.id] || []) { if (!q || q.pending) continue; const r = QC.check(q); if (r.fixed.length) { qf++; relev++; } if (r.flags.length) { q.pending = true; q.qnote = `Automatic check: ${r.flags.join('; ')}`; delete q.qc; delete q.ok; qh++; relev++; } }
    if (qf || qh) st.log.push(`Automatic checks: ${qf} fixed${qh ? `, ${qh} held back for you to look at` : ''}`); }
  let blk = 0; try { const B = (book.units || []).flatMap((u) => (bank[u.id] || []).filter((q) => isBlankQ(q) && (book.kind !== 'language' || (Number(q.level) || 2) <= 1))).slice(0, 60); /* 1 Jan 2027: in English, typing the word is the skill (spelling) from level 2 */ for (let i = 0; i < B.length; i += 30) blk += await blankify(B.slice(i, i + 30)); } catch (e) {} relev += blk; // 31 Dec 2026: tap-a-word
  if (blk) st.log.push(`${blk} fill-in-the-blank question${blk === 1 ? '' : 's'} turned into tap-a-word`);
  let marked = 0; for (const [k, l] of Object.entries(bank)) { if (k.startsWith('_') || !Array.isArray(l)) continue; for (const q of l) if (q && !q.pending && !q.qc && seen.has(String(q.id))) { q.qc = 1; marked++; } }
  if (rm || rv || marked || relev) { bank._removed = [...removed].slice(-2000); await saveBank(book.id, bank, `Library: quality check of ${book.id}: ${rm} removed, ${rv} to review, ${marked} passed`); }
  // scores (only chapters with key ideas count towards coverage and balance)
  const RFq = ((await ghJson(REFS_FILE(book.id), {}).catch(() => ({}))).items || []);
  let cov = [0, 0], bal = [], wrong = found.filter((f) => f.kind === 'wrong').length;
  for (const u of book.units || []) { const ks = (sk[u.id] || {}).skills || [], L = (sf[u.id] || {}).list || [], qs = (bank[u.id] || []).filter((q) => !q.pending); if (!ks.length || !qs.length) continue;
    const W = skillWeights(ks, L, RFq.filter((r) => r.u === u.id)), c = (k) => qs.filter((q) => String(q.skill) === String(k.id)).length, tagged = ks.reduce((a, k) => a + c(k), 0) || 1;
    cov[0] += ks.filter((k) => c(k) >= 3).length; cov[1] += ks.length;
    bal.push(1 - 0.5 * ks.reduce((a, k) => a + Math.abs(c(k) / tagged - W[k.id]), 0)); }
  const pct = (x) => Math.round(100 * x), sm = meta.filter((m) => m.style != null), sw = sm.reduce((a, m) => a + (m.n || 1), 0), sty = sm.length ? Math.round(sm.reduce((a, m) => a + m.style * (m.n || 1), 0) / sw) : null;
  // 30 Dec 2026 (Philip: "it seems like you're just doing patchwork"): style is MEASURED against the book's own exercises
  // (pictures, people, the (1)(2)(3) format, tables, length, command words, giveaway options); the AI's opinion is a fifth
  const allQ = (book.units || []).flatMap((u) => bank[u.id] || []), SM = SF.measure(allQ, PROF);
  const styleAll = SM ? (sty != null ? Math.round(0.8 * SM.score + 0.2 * sty) : SM.score) : sty;
  const sc = { acc: checked ? pct(1 - wrong / checked) : null, cov: cov[1] ? pct(cov[0] / cov[1]) : null, bal: bal.length ? pct(bal.reduce((a, b) => a + b, 0) / bal.length) : null, style: styleAll };
  if (checked === 0 && st.quality && st.quality.overall != null) { st.qualityRun = null; st.log.push(`The check didn't come back${errs.length ? ` (${errs[0]})` : ''}: the last score is kept. Buddy tries again on the next visit`); st.quality.v = 0; await autoPut(st); return st.quality; }
  const vals = Object.values(sc).filter((v) => v != null);
  st.quality = { v: QV, at: Date.now(), overall: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null, ...sc, checked, removed: rm, review: rv,
    level: (meta[0] || {}).level || '', missing: meta.flatMap((m) => m.missing).slice(0, 4), advice: meta.flatMap((m) => m.advice || []).slice(0, 4), notes: found.filter((f) => f.kind !== 'doubtful').slice(0, 6).map((f) => f.why), gaps: SM ? SM.gaps.slice(0, 4).map((g) => g.text) : [], styleFrom: PROF ? PROF.label || '' : '' };
  if (errs.length) st.log.push(`${errs.length} part(s) of the check failed (${errs[0]}); the rest counted`); st.qualityRun = null; if (dd) st.log.push(`Removed ${dd} near-duplicate question${dd === 1 ? '' : 's'}`); st.log.push(`Check done: ${st.quality.overall}% (${rm} removed, ${rv} to review, ${marked} passed)`);
  // 30 Dec 2026 (Philip: "ideally 95%"): below 95%, the questions that don't read like the book are rewritten (twice at most)
  // questions not linked to a key idea are sorted into one (at most once a day)
  { const sk2 = await ghJson(SK_FILE(book.id), {}).catch(() => ({})), untagged = (book.units || []).reduce((a, u) => { const ids = new Set(((sk2[u.id] || {}).skills || []).map((k) => String(k.id))); return a + (bank[u.id] || []).filter((q) => q && !q.pending && !ids.has(String(q.skill))).length; }, 0);
    if (untagged >= 5 && Date.now() - (st.tagAt || 0) > 24 * 3600e3) { st.tagAt = Date.now(); st.log.push(`Linking ${untagged} questions to their key ideas`); await autoPut(st); await tagStart(book, (book.units || []).map((u) => u.id)).catch(() => null); } }
  // the measured gaps decide what is rewritten (biggest gap first, each with what to change); the AI's list fills any room left
  const bad = new Set([...found.map((f) => f.id), ...dz.map((d) => d.id)]), rq = [...dz];
  for (const u of book.units || []) for (const x of SF.fixes(bank[u.id] || [], PROF, 72).list) if (!bad.has(x.id)) rq.push({ u: u.id, id: x.id, why: x.why });
  // 30 Dec 2026 (Philip: "why didn't we write them in the proper format in the first place"): the AI checker's own
  // list of questions it would rewrite is no longer used; only measured gaps are rewritten
  if (st.quality.overall != null && (st.forceStyle || dz.length || (st.quality.overall != null && st.quality.overall < 95 && SM && SM.score < 90)) && rq.length && (st.restyleRounds || 0) < 2 /* 30 Dec 2026 (Philip: "it's 95%, why is it continuing"): stop at 95% overall */ && !(st.restyle && st.restyle.queue && st.restyle.queue.length)) {
    st.forceStyle = null; st.restyleRounds = (st.restyleRounds || 0) + 1; st.restyle = { queue: rq, done: 0, total: rq.length, t0: Date.now() }; st.quality.restyling = rq.length; st.log.push(`Rewriting ${rq.length} questions to read like the book`); await autoPut(st); await autoKick(st, { step: 'restyle' }); }
  // questions Buddy held back that were never re-checked under the current rules: check them again (once each)
  else if (allQ.some((q) => q && q.pending && !q.rc && !q.byAdmin) && Date.now() - (st.recheckAt || 0) > 10 * 60e3) { /* each question is re-checked once (rc), so this can't loop */ st.recheckAt = Date.now(); await autoPut(st); await autoKick(st, { step: 'recheck' }); }
  // removed questions or key ideas short of 3: Buddy writes more straight away (at most twice in 6 hours)
  else if (st.stage === 'done' && (rm || (sc.cov != null && sc.cov < 90)) && !(st.topup && !st.topup.done)) {
    const R = (st.refills || []).filter((t) => Date.now() - t < 6 * 3600e3);
    if (R.length < 2) { st.refills = [...R, Date.now()]; st.topup = { round: 0, t0: Date.now() }; st.log.push('Writing more where questions were removed'); await autoPut(st); await autoKick(st, { step: 'topup' }); } }
  // 31 Dec 2026 (Philip's Chemistry stopped after fill-up round 1): a fill-up that found the check running waited for nobody; it goes on now
  else if (st.stage === 'done' && st.topup && !st.topup.done) { await autoPut(st); await autoKick(st, { step: 'topup' }); }
  await autoPut(st);
  return st.quality;
}
async function autoFinishIfDone(book, st) {
  const ls = await ghJson(`library/${book.id}/lessons.json`, {}), lessonsDone = (book.units || []).every((u) => ls[u.id] && ls[u.id].steps) || !!(await pilot.readFile(AUTO_FILE(book.id, 'lessons'))).data;
  if (!st.plansAt || !st.questionsAt || !lessonsDone || st.stage === 'done') return;
  st.stage = 'done'; st.doneAt = Date.now(); // 29 Dec 2026 (Philip): the admin signs off and opens it to families, not Buddy
  await autoQuality(book, st).catch(() => {}); // 30 Dec 2026: the quality check, then more practice where the book needs it (in a fresh call)
  st.topup = { round: 0, t0: Date.now() }; await autoPut(st); await autoKick(st, { step: 'topup' });
}
async function autoNext(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  if (book.trashed) return { ok: true, idle: true, trashed: true }; // 31 Dec 2026: a book in the Trash gets no more work
  const st = await autoGet(book.id); if (!st) return { ok: true, idle: true };
  if (body.step === 'restyle') { await autoRestyle(book, st); return { ok: true }; }
  if (body.step === 'quality') { st.qualityRun = null; await autoQuality(book, st); return { ok: true }; }
  if (body.step === 'ladder') { await autoLadder(book, st); return { ok: true }; }
  if (body.step === 'deco') { await autoDeco(book, st); return { ok: true }; }
  if (body.step === 'recheck') { const ch = await reviewRecheck(book, st); if (ch) { st.qualityRun = null; await autoQuality(book, st).catch(() => {}); } return { ok: true }; }
  if (body.step === 'trial') { await autoTrialDecide(book, st); return { ok: true }; }
  if (st.stage === 'done') { if (st.topup && !st.topup.done && (body.after === 'questions' || body.step === 'topup')) { await autoTopStep(book, st); return { ok: true }; } return { ok: true, idle: true }; }
  if (!st.host) st.host = CUR_HOST;
  if (body.job) { if ((st.handled || []).includes(body.job)) return { ok: true, seen: true }; st.handled = [...(st.handled || []), body.job].slice(-40); await autoPut(st); }
  const after = String(body.after || body.step || '');
  if (after === 'plan') {
    if (st.plansAt) return { ok: true, seen: true };
    // 1 Jan 2027 (Philip): a chapter whose key ideas didn't come back is planned once more (Unit 6 of English Leap 4A had none)
    { const sk0 = await ghJson(SK_FILE(book.id), {}).catch(() => ({})), miss = (book.units || []).filter((u) => !(sk0[u.id] && (sk0[u.id].skills || []).length));
      if (miss.length && !st.planRetry) { st.planRetry = Date.now(); st.log.push(`No key ideas came back for ${miss.map((u) => u.title).join(', ')}: planning ${miss.length === 1 ? 'it' : 'them'} again`); await autoPut(st);
        try { const r = await planStart({ id: book.id, units: miss.map((u) => u.id), autopilot: true }); st.jobs = [...(st.jobs || []), r.job]; await autoPut(st); return { ok: true }; } catch (e) { st.log.push(`Planning again failed: ${e.message}`); } } }
    await autoApprovePlans(book, st); st.plansAt = Date.now(); st.stage = 'refs'; st.log.push('Chapter plans ready');
    // 1 Jan 2027 (Philip: "a 2-minute check"): the admin sees the key ideas before any question is written
    st.paused = Date.now(); st.needs = [...(st.needs || []).filter((n) => n.kind !== 'plans'), { kind: 'plans' }]; st.log.push('Paused: check the key ideas, then carry on');
    await autoPut(st); return { ok: true, paused: true };
  }
  if (after === 'plans-ok') {
    st.paused = null; st.needs = (st.needs || []).filter((n) => n.kind !== 'plans'); st.log.push('Key ideas checked by the admin'); await autoPut(st);
    try { const r = await refsStart({ id: book.id, autopilot: true }); st.jobs = [...(st.jobs || []), r.job]; await autoPut(st); return { ok: true }; } catch (e) { st.log.push(`No book questions: ${e.message}`); }
    return autoNext({ id: book.id, after: 'refs' });
  }
  if (after === 'refs') {
    if (st.refsAt) return { ok: true, seen: true };
    st.refsAt = Date.now(); st.stage = 'questions'; await autoPut(st);
    // 30 Dec 2026 (Philip: "I don't want you to write all 20 and then find out something is wrong"): a book of 2+ chapters
    // writes one trial chapter first, checks it, learns from it, and only then writes the rest
    const U = book.units || [], first = U.find((u) => (u.endPage || 0) - (u.startPage || 0) >= 2) || U[0];
    if (U.length >= 2 && first) { st.trial = { u: first.id, t: first.title, t0: Date.now() }; st.log.push(`Trial chapter: ${first.title}`); await autoPut(st);
      await autoQuestions(book, [first.id], { [first.id]: autoCount(book, first) }, st); }
    else await autoQuestions(book, U.map((u) => u.id), Object.fromEntries(U.map((u) => [u.id, autoCount(book, u)])), st);
    await autoPut(st);
    await autoKick(st, { step: 'lessons' });
    return { ok: true };
  }
  if (after === 'lessons' && body.step === 'lessons') {
    try { const r = await lessonStart({ id: book.id, autopilot: true }); await pilot.writeFile(AUTO_FILE(book.id, 'lessonsjob'), { job: r.job, at: Date.now() }, `Autopilot ${book.id}: lessons job`); } catch (e) { await pilot.writeFile(AUTO_FILE(book.id, 'lessons'), { at: Date.now(), note: e.message }, `Autopilot ${book.id}: lessons`); }
    return { ok: true };
  }
  if (after === 'lessons') { await pilot.writeFile(AUTO_FILE(book.id, 'lessons'), { at: Date.now() }, `Autopilot ${book.id}: lessons done`); await autoFinishIfDone(book, st); await autoPut(st); return { ok: true }; }
  if (after === 'questions') {
    // 29 Dec 2026: idempotent: wait while any question job runs; each round is judged once
    if (st.questionsAt || (await autoBusy(st)).length || st.evalRound === (st.round || 0)) { await autoPut(st); return { ok: true, waiting: true }; }
    st.evalRound = st.round || 0;
    if (st.trial && !st.trial.done) {
      if (st.trial.checking || st.paused) { await autoPut(st); return { ok: true, waiting: true }; }
      const sh = await autoShort(book), need = sh[st.trial.u];
      const helps = !st.round || st.lastMiss == null || (need || 0) < st.lastMiss; st.lastMiss = need || 0;
      const tq = need ? ((await ghJson(`library/${book.id}/questions.json`, {}))[st.trial.u] || []).filter((q) => q && !q.pending).length : 0;
      if (need && st.round < 1 && helps && tq < 25) { /* 31 Dec 2026 (Philip: "make it faster"): the trial is judged on its first batch (about 35 questions); the fill-up later tops every chapter up together */ st.round++; st.log.push(`Trial chapter, round ${st.round}`); await autoPut(st); await autoQuestions(book, [st.trial.u], { [st.trial.u]: need }, st); await autoPut(st); return { ok: true }; }
      st.trial.checking = Date.now(); st.log.push('Trial chapter written: checking it'); await autoPut(st);
      await autoQuality(book, st).catch(() => {});
      if (st.restyle && st.restyle.queue && st.restyle.queue.length) { await autoPut(st); return { ok: true }; } // the restyle pass calls the decision when it ends
      await autoTrialDecide(book, st); return { ok: true };
    }
    // 29 Dec 2026 (Philip: "but why" should he tap Fill the gaps): keep filling while each round helps (up to 5); what is still short goes to Needs you
    const short = await autoShort(book), ids = Object.keys(short), miss = ids.reduce((a, k) => a + short[k], 0);
    const helps = !st.round || st.lastMiss == null || miss < st.lastMiss; st.lastMiss = miss;
    if (ids.length && st.round < 5 && helps) { st.round++; st.log.push(`Filling gaps, round ${st.round}: ${ids.length} chapter(s)`); await autoPut(st); await autoQuestions(book, ids, short, st); await autoPut(st); return { ok: true }; }
    st.questionsAt = Date.now(); st.stage = 'lessons'; st.short = ids; st.log.push('Questions done');
    for (const id of ids) { const u = (book.units || []).find((x) => x.id === id); st.needs = [...(st.needs || []).filter((n) => !(n.kind === 'short' && n.u === id)), { kind: 'short', u: id, t: u ? u.title : id, rounds: st.round }]; }
    await autoFinishIfDone(book, st); await autoPut(st); return { ok: true };
  }
  if (after === 'finish') { await autoFinishIfDone(book, st); await autoPut(st); return { ok: true }; }
  if (after === 'style') return { ok: true };
  return { ok: true };
}
async function autoStatus(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  let st = await autoGet(body.id).catch(() => null); if (!st) return { st: null };
  // 30 Dec 2026 (Philip: "yes" to the evaluation's fixes): once per finished book, one check with style fixes allowed
  if (st.stage === 'done' && !st.paused && !st.evalFixAt && !(st.restyle && st.restyle.queue && st.restyle.queue.length)) { st.evalFixAt = Date.now(); st.forceStyle = 1; st.restyleRounds = 0; st.qualityRun = null; st.log.push('Fixing what the full evaluation found'); await autoPut(st); await autoKick(st, { step: 'quality' }).catch(() => {}); }
  if (st.stage === 'done' && !st.paused && !st.decoAt && st.evalFixAt && !(st.restyle && st.restyle.queue && st.restyle.queue.length)) { st.decoAt = Date.now(); await autoPut(st); await autoKick(st, { step: 'deco' }).catch(() => {}); }
  else if (st.stage === 'done' && !st.paused && !st.ladder2At && st.evalFixAt && !(st.restyle && st.restyle.queue && st.restyle.queue.length)) { st.ladderAt = Date.now(); await autoPut(st); await autoKick(st, { step: 'ladder' }).catch(() => {}); }
  // "Wake Buddy up" (body.wake): every quiet-time test below counts as passed
  const quiet = (ms) => !!body.wake || Date.now() - (st.touched || st.t0) > ms;
  if (st.stage === 'done' && !st.paused) {
    if (st.restyle && st.restyle.queue && st.restyle.queue.length && quiet(300e3)) { st.log.push('Woke up: carrying on with the rewriting'); await autoPut(st); await autoNext({ id: body.id, step: 'restyle' }).catch(() => {}); st = (await autoGet(body.id).catch(() => null)) || st; }
    else if (st.qualityRun && quiet(420e3)) { st.log.push('Woke up: checking again'); await autoPut(st); await autoKick(st, { step: 'quality' }).catch(() => {}); st = (await autoGet(body.id).catch(() => null)) || st; } }
  // a job cut off by the time limit only finishes (and moves the autopilot on) when someone asks for it
  // 31 Dec 2026: a new fill-up aim (TOP_V) restarts a finished fill-up from here too, so it doesn't depend on the page's own script being up to date
  if (false && st.stage === 'done' && st.topup && st.topup.done && st.topAim !== TOP_V && !st.paused) { // 1 Jan 2027 (Philip): no automatic re-start; the Write more questions button does it const bk = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
    if (bk && Object.keys(await autoShort(bk, TOPUP_PER)).length) { st.rearmAt = Date.now(); st.topup = null; await autoTopStep(bk, st).catch((e) => console.error('rearm', e)); st = (await autoGet(body.id).catch(() => null)) || st; } }
  const topOn = st.stage === 'done' && st.topup && !st.topup.done;
  if (topOn) { for (const j of st.jobs || []) { const m = (await pilot.readFile(jobPath(j, 'job')).catch(() => ({}))).data; if (m && !m.merged) await jobStatus(j).catch(() => {}); }
    st = (await autoGet(body.id).catch(() => null)) || st;
    if (st.topup && !st.topup.done && quiet(90e3) && !(await autoBusy(st)).length) { await autoNext({ id: body.id, step: 'topup' }).catch(() => {}); st = (await autoGet(body.id).catch(() => null)) || st; } }
  if (st.stage !== 'done') { const lj = (await pilot.readFile(AUTO_FILE(body.id, 'lessonsjob')).catch(() => ({}))).data;
    for (const j of [...(st.jobs || []), ...(lj ? [lj.job] : [])]) { const m = (await pilot.readFile(jobPath(j, 'job')).catch(() => ({}))).data; if (m && !m.merged) await jobStatus(j).catch(() => {}); }
    st = (await autoGet(body.id).catch(() => null)) || st;
    // a step whose hand-over got lost (29 Dec 2026, Philip: "is it stuck"): nothing running and quiet for 90 s → move it on
    if (st && st.stage !== 'done' && quiet(90e3) && !(await autoBusy(st)).length) {
      const after = !st.plansAt ? 'plan' : !st.refsAt ? 'refs' : !st.questionsAt ? 'questions' : 'finish';
      // the trial chapter's check or restyle went quiet for 5 minutes: carry on from where it is
      if (st.trial && !st.trial.done && st.trial.checking && !st.paused && quiet(300e3)) { st.log.push('Woke up: carrying on with the trial chapter'); await autoPut(st); if (st.restyle) await autoNext({ id: body.id, step: 'restyle' }).catch(() => {}); else await autoNext({ id: body.id, step: 'trial' }).catch(() => {}); }
      else if (after !== 'plan' || (st.jobs || []).length) await autoNext({ id: body.id, after }).catch(() => {});
      if (st.plansAt && !lj && !(await pilot.readFile(AUTO_FILE(body.id, 'lessons')).catch(() => ({}))).data) await autoNext({ id: body.id, after: 'lessons', step: 'lessons' }).catch(() => {});
      st = (await autoGet(body.id).catch(() => null)) || st; } }
  const bank = await ghJson(`library/${body.id}/questions.json`, {}).catch(() => ({}));
  const waiting = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + (Array.isArray(l) ? l.filter((q) => q.pending).length : 0), 0);
  const ls = await ghJson(`library/${body.id}/lessons.json`, {}).catch(() => ({})), sy = await ghJson(STYLE_FILE(body.id), null).catch(() => null);
  return { st: { topAim: st.topAim || 0, stage: st.stage, t0: st.t0, plansAt: st.plansAt || null, questionsAt: st.questionsAt || null, doneAt: st.doneAt || null, opened: st.opened || null, round: st.round || 0, needs: st.needs || [], short: st.short || [], decided: st.decided || [], fixedAt: st.fixedAt || null, quality: st.quality || null, qualityRun: st.qualityRun || null, trial: st.trial || null, paused: st.paused || null, restyle: st.restyle && st.restyle.queue ? { left: st.restyle.queue.length, total: st.restyle.total } : null, cost: st.cost || 0, log: (st.log || []).slice(-30).map((x) => (typeof x === 'string' ? { m: x } : x)), touched: st.touched || null, topup: st.topup ? { round: st.topup.round, done: st.topup.done || null, left: st.topup.left || 0 } : null },
    waiting, lessons: Object.values(ls).filter((l) => l && l.steps).length, style: !!(sy && (sy.rules || []).length) };
}


// 29 Dec 2026 (Philip: "let's say the AI mistakenly puts an exercise as a chapter, then what?"): a published chapter becomes
// practice pages: it leaves the chapters (its questions, plan, map and lesson go), its text is kept as p<n>.txt, and the
// book's own questions are read again so its questions join the reference pile.
async function toPractice(body) {
  if (!safeId(body.id)) throw err(400, 'Bad book id.');
  const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
  const u = (book.units || []).find((x) => x.id === String(body.unit || '')); if (!u) throw err(404, 'No such chapter.');
  if ((book.units || []).length < 2) throw err(400, 'A book needs at least one chapter.');
  const used = new Set((book.practice || []).map((p) => p.id)); let n = 0; while (used.has(`p${n}`)) n++;
  const pid = `p${n}`, text = await ghFile(`library/${book.id}/${u.id}.txt`).catch(() => '');
  const files = [];
  const put = async (path, content) => { const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(content).toString('base64'), encoding: 'base64' } }); files.push({ path, sha: b.sha }); };
  await put(`library/${book.id}/${pid}.txt`, text);
  for (const f of ['questions.json', 'skills.json', 'sections.json', 'lessons.json']) {
    const j = await ghJson(`library/${book.id}/${f}`, null).catch(() => null);
    if (j && typeof j === 'object' && j[u.id] !== undefined) { const removed = Array.isArray(j[u.id]) ? j[u.id].length : 0; delete j[u.id]; if (f === 'questions.json') body.removedQ = removed; await put(`library/${book.id}/${f}`, JSON.stringify(j, null, 1)); }
  }
  await commitWith({ files, message: `Library: "${u.title}" of ${book.id} is practice pages now`,
    change: (cat) => cat.map((x) => (x.id === book.id ? { ...x, units: (x.units || []).filter((y) => y.id !== u.id), practice: [...(x.practice || []), { id: pid, title: u.title, startPage: u.startPage, endPage: u.endPage, from: u.id }], ...(typeof x.questionCount === 'number' ? { questionCount: Math.max(0, x.questionCount - (body.removedQ || 0)) } : {}) } : x)) });
  let job = null; try { job = (await refsStart({ id: book.id })).job; } catch (e) {}
  return { ok: true, removed: body.removedQ || 0, job };
}

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json');
  try {
    if (req.method !== 'POST') throw err(405, 'Use POST.');
    const pw = process.env.ADMIN_PASSWORD;
    if (!pw) throw err(500, 'ADMIN_PASSWORD is not set in Vercel.');
    if ((req.headers['x-admin-password'] || '') !== pw) { await new Promise((r) => setTimeout(r, 1200)); throw err(401, 'Wrong admin password.'); } // slows down guessing
    let body = req.body;
    if (!body || typeof body !== 'object') { const chunks = []; for await (const c of req) chunks.push(c); body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
    let out; require('../lib/bookcost').enter(typeof body.id === 'string' && /^[a-z0-9-]{3,80}$/.test(body.id) ? body.id : '');
    CUR_HOST = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const REFS = require('../lib/refs');
    if (body.action === 'ref_list') out = { refs: await REFS.list() };
    else if (body.action === 'ref_get') out = { ref: await REFS.get(body.id) };
    else if (body.action === 'draw_look') out = await drawLook(body);
    else if (body.action === 'fig_find') out = await figFind(body);
    else if (body.action === 'ref_read') { const r = await REFS.readPages(body.meta || {}, (Array.isArray(body.pages) ? body.pages : []).slice(0, 6)); out = r; }
    else if (body.action === 'ref_profile') out = await REFS.profile(body.meta || {}, Array.isArray(body.questions) ? body.questions : [], body.info || []);
    else if (body.action === 'ref_save') out = { entry: await REFS.save(body.ref) };
    else if (body.action === 'ref_remove') { await REFS.remove(body.id); out = { ok: true }; }
    else if (body.action === 'job_start') out = await jobStart(body);
    else if (body.action === 'lesson_start') out = await lessonStart(body);
    else if (body.action === 'skills_start') out = await skillsStart(body);
    else if (body.action === 'sections_start') out = await sectionsStart(body);
    else if (body.action === 'plan_start') out = await planStart(body);
    else if (body.action === 'auto_start') out = await autoStart(body);
    else if (body.action === 'refs_start') out = await refsStart(body);
    else if (body.action === 'to_practice') out = await toPractice(body);
    else if (body.action === 'auto_next') { const tries = Number(body.retry) || 0, host = CUR_HOST;
      // 31 Dec 2026 (Philip: "why does it always go to sleep"): a step that failed (for example a save that clashed with another one) used to end the chain silently; it is tried again (twice at most)
      const w = autoNext(body).catch(async (e) => { console.error('autopilot', e); if (tries < 2) { await new Promise((res) => setTimeout(res, 5000)); await autoKick({ host, id: body.id }, { step: body.step, after: body.after, retry: tries + 1 }); } });
      // a step cut off by the time limit starts again (twice at most; its progress so far is kept), then Buddy carries on with what is next
      if (!later(w, () => autoKick({ host: CUR_HOST, id: body.id }, tries < 2 ? { step: body.step, after: body.after, retry: tries + 1 } : { after: body.after }))) await w; out = { ok: true }; } // answer at once; the work goes on
    else if (body.action === 'auto_status') out = await autoStatus(body);
    // 31 Dec 2026: Buddy's own wake-up check, every few minutes from GitHub (.github/workflows/buddy-tick.yml): every book
    // still being set up gets the same nudge as an open book page, so nothing waits for someone to open it
    // 31 Dec 2026: the deep check (a test, report only: nothing in the book changes). A slice of one chapter's questions,
    // each answered blind and judged by the stronger model, with the exact cost of the calls (tokens x price list).
    else if (body.action === 'deep_check') { const C = await ghJson(CATALOG, []), book = C.find((b) => b.id === body.id); if (!book) throw err(404, 'No such book.');
      const unit = (book.units || []).find((u) => u.id === body.unit); if (!unit) throw err(404, 'No such chapter.');
      const Q = await ghJson(`library/${book.id}/questions.json`, {}), all = (Q[unit.id] || []).filter((q) => q && !q.pending && !q.figure && (body.only === 'unscored' ? !q.conf : body.only !== 'doubtful' || (q.conf && q.conf.m === 'haiku' && q.conf.s < 85)));
      const from = (body.only === 'unscored' || (body.only === 'doubtful' && body.save)) ? 0 : Math.max(0, Number(body.from) || 0), list = all.slice(from, from + Math.min(16, Number(body.n) || 8));
      const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000), use = newUse(), V = require('./verify').run;
      const results = await Promise.all(list.map(async (q) => { const u = newUse();
        try { const v = await V({ title: unit.title, text, question: q, bookLevel: book.level || '', deep: true, cheap: !!body.cheap }, u); for (const k of USE_KEYS) use[k] += u[k] || 0;
          return { id: q.id, level: q.level, passed: v.passed, problems: v.problems, notes: v.notes, actual: v.actual, raw: v.raw }; }
        catch (e) { for (const k of USE_KEYS) use[k] += u[k] || 0; return { id: q.id, error: String(e.message).slice(0, 200) }; } }));
      // 1 Jan 2027 (Philip: "give me the confidence level of each question"): with save, each result is kept on the question
      // as q.conf { s score 0-100, a answer right, c clear and complete, l level right, al level it really is, n notes, t when }
      // saved against the bank as it is now; another save landing at the same moment makes GitHub refuse it, so try again (3x)
      if (body.save) for (let tr = 0; tr < 3; tr++) { const bank = await ghJson(`library/${book.id}/questions.json`, {}); let n = 0;
        for (const r of results) { if (r.error || !r.raw) continue; const q = (bank[unit.id] || []).find((y) => String(y.id) === String(r.id)); if (!q) continue;
          if (body.cheap && q.conf && q.conf.m !== 'haiku') continue; // a quick (Haiku) score never replaces a stronger (Sonnet) one
          const s = Math.max(0, 100 - (r.raw.key ? 0 : 60) - (r.raw.clear ? 0 : 25) - (r.raw.level ? 0 : 10) - (r.passed || r.raw.key && r.raw.clear ? 0 : 10));
          q.conf = { s, m: body.cheap ? 'haiku' : 'sonnet', a: r.raw.key ? 1 : 0, c: r.raw.clear ? 1 : 0, l: r.raw.level ? 1 : 0, ...(r.actual ? { al: r.actual } : {}), ...(r.notes ? { n: String(r.notes).slice(0, 300) } : {}), t: new Date().toISOString().slice(0, 10) }; n++; }
        try { if (n) await saveBank(book.id, bank, `Confidence scores for ${n} questions (${book.id} ${unit.id})`); break; } catch (e) { if (!/422|fast forward|cannot be updated/i.test(String(e.message)) || tr === 2) throw e; await new Promise((ok) => setTimeout(ok, 1500 + 1500 * tr)); } }
      out = { ok: true, unit: unit.id, total: all.length, from, next: from + list.length < all.length ? from + list.length : null, results: results.map(({ raw, ...r }) => r), use }; }
    // 1 Jan 2027 (Philip: "some answers are not relevant or don't make sense" → silly or off-topic wrong choices): the
    // stronger model reads a chapter's multiple-choice questions in groups of 20 and names wrong choices that no student
    // would pick or that are about something else, with a better wrong choice for each. Report only.
    else if (body.action === 'options_check') { const C = await ghJson(CATALOG, []), book = C.find((b) => b.id === body.id); if (!book) throw err(404, 'No such book.');
      const unit = (book.units || []).find((u) => u.id === body.unit); if (!unit) throw err(404, 'No such chapter.');
      const Q = await ghJson(`library/${book.id}/questions.json`, {}), all = (Q[unit.id] || []).filter((q) => q && !q.pending && Array.isArray(q.options) && q.options.length >= 3 && 'ABCD'.includes(q.correct_option || '?'));
      const from = Math.max(0, Number(body.from) || 0), list = all.slice(from, from + 20), CL = require('../lib/claude'), use = CL.newUsage();
      const txt = list.map((q) => `ID ${q.id} (level ${q.level || 2})\n${String(q.stem || '').replace(/\n{2,}/g, '\n').slice(0, 700)}\n${q.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}\nRight answer: ${q.correct_option}`).join('\n\n');
      const reply = await CL.callText({ bare: true, step: 'mark', maxTokens: 2500, usage: use, messages: {
        system: [{ type: 'text', text: `You review multiple-choice questions for ${book.level || 'school'} students (${book.title}, chapter "${unit.title}"). For each question, look ONLY at the WRONG choices. Flag a wrong choice if a student who knows a little would never pick it (silly, obviously false, a joke, impossible numbers), or if it is about something unrelated to the question (off-topic), or if it doesn't answer the question asked (wrong kind of answer). Good wrong choices are believable mistakes on the same topic. Do NOT flag choices that are simply wrong in a believable way. Reply with JSON only: {"flags":[{"id":"…","choice":"B","why":"under 15 words","better":"a believable wrong choice on the same topic, same style and length"}]}. Usually most questions have no flags.` }],
        list: [{ role: 'user', content: txt }] } });
      let flags = []; try { flags = (JSON.parse(String(reply).replace(/^[^{]*/, '').replace(/[^}]*$/, '')).flags || []); } catch (e) { flags = []; }
      out = { ok: true, unit: unit.id, total: all.length, from, next: from + list.length < all.length ? from + list.length : null, flags: flags.filter((f) => f && list.some((q) => q.id === f.id)), use }; }
    // 1 Jan 2027: after Claude replaces wrong choices by hand, the explanations are rewritten to match (Sonnet, one per question)
    else if (body.action === 'parts_tap') { // 1 Jan 2027 (Philip: "a lot of our written questions can be MCQ, that saves marking"): State/Name parts become four tap choices
      const C = await ghJson(CATALOG, []), book = C.find((b) => b.id === body.id); if (!book) throw err(404, 'No such book.');
      const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 12)), CL = require('../lib/claude'), use = CL.newUsage(), got = {}, bank0 = await ghJson(`library/${book.id}/questions.json`, {});
      const RX = /^\s*(State|Name|Identify|Give|List)\b/;
      const todo = Object.entries(bank0).filter(([k, l]) => !k.startsWith('_') && Array.isArray(l)).flatMap(([, l]) => l.filter((q) => ids.has(String(q.id)) && Array.isArray(q.parts)));
      await Promise.all(todo.map(async (q) => { const ks = q.parts.map((p, k) => (RX.test(p.prompt || '') && !p.options ? k : -1)).filter((k) => k >= 0); if (!ks.length) return;
        const t = await CL.callText({ bare: true, step: 'mark', maxTokens: 1500, usage: use, messages: { system: [{ type: 'text', text: `You turn typed "State/Name" parts of a ${book.level || 'school'} ${book.subject || ''} question into four tap choices. For each part give: the right choice first, then three wrong choices. Rules: the right choice says what the mark scheme says, in a few words (if two or three points are asked for, the right choice lists them all, joined with "and"); wrong choices are believable mistakes a student of this level would make about THIS topic (never silly, never off-topic, never "all/none of the above"), the same style and about the same length as the right one, and each clearly wrong by the textbook; no choice over 14 words. Reword the prompt only as much as needed so it asks to choose (e.g. "State the function of X." -> "What is the function of X?"). Reply with JSON only: {"parts":[{"k":<part index>,"prompt":"...","right":"...","wrong":["...","...","..."]}]}` }],
          list: [{ role: 'user', content: `Question: ${q.stem}\n\n${q.parts.map((p, k) => `Part index ${k} ${p.label || ''}: ${p.prompt}\nMark scheme: ${(p.mark_scheme || []).join(' | ')}`).join('\n\n')}\n\nTurn ONLY these part indexes into choices: ${ks.join(', ')}` }] } });
        let j; try { j = JSON.parse(String(t).replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch { return; }
        const ok = (j.parts || []).filter((x) => ks.includes(x.k) && x.right && Array.isArray(x.wrong) && x.wrong.length === 3 && x.prompt);
        if (ok.length) got[q.id] = ok; }));
      let n = 0;
      for (let tr = 0; tr < 3; tr++) { const bank = await ghJson(`library/${book.id}/questions.json`, {}); n = 0;
        Object.entries(bank).forEach(([k, l]) => { if (!k.startsWith('_') && Array.isArray(l)) l.forEach((q) => { const g = got[q.id]; if (!g) return; const did = [];
          for (const x of g) { const p = q.parts[x.k]; if (!p || p.options) continue; const pos = Math.floor(Math.random() * 4), opts = x.wrong.map(String); opts.splice(pos, 0, String(x.right));
            did.push(`(${p.label || x.k}) "${String(p.prompt).slice(0, 60)}"`); p.prompt = String(x.prompt); p.options = opts; p.answer = pos; p.marks = 1; p.mark_scheme = [String(x.right)]; }
          if (did.length) { q.chg = { at: Date.now(), by: 'Claude', what: `Typed part${did.length > 1 ? 's' : ''} ${did.join(', ')} turned into four tap choices (saves AI marking; recall is better tested this way)` }; delete q.conf; n++; } }); });
        try { if (n) await saveBank(book.id, bank, `${n} questions: State/Name parts turned into tap choices (${book.id})`); break; } catch (e) { if (!/422|fast forward|cannot be updated/i.test(String(e.message)) || tr === 2) throw e; await new Promise((ok) => setTimeout(ok, 2000)); } }
      out = { ok: true, done: Object.keys(got), n, got, use }; }
    else if (body.action === 'level_fit') { // 1 Jan 2027 (Philip): rewrite questions whose type doesn't fit their level (the full write + check, Haiku)
      if (!safeId(body.id)) throw err(400, 'Bad book id.'); const bank0 = await ghJson(`library/${body.id}/questions.json`, {}), ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 8)), use = newUse(), got = [], fail = {};
      const todo = Object.entries(bank0).filter(([k, l]) => !k.startsWith('_') && Array.isArray(l)).flatMap(([k, l]) => l.filter((q) => ids.has(String(q.id))).map((q) => ({ u: k, q })));
      await Promise.all(todo.map(async ({ u, q }) => { try { const r = await qRewrite({ id: body.id, u, qid: q.id, reasons: [`make it the kind of question level ${q.level} allows`], note: `Level ${q.level} must be ${Number(q.level) <= 1 ? 'a tap choice (multiple choice)' : Number(q.level) === 2 ? 'multiple choice or a very short answer (one part, 1-2 marks)' : 'multiple choice or a short answer (1-2 parts, up to 4 marks), a longer application of the idea'}. Keep the same level. If the old question has several parts or situations, keep ONE idea from it (the part that best fits level ${q.level}) and drop the rest: never merge two parts or two situations into one question. Every mark-scheme point must say only what the chapter says.`, keepLive: true, noSave: true, fit: true });
          for (const k of USE_KEYS) use[k] += (r.use && r.use[k]) || 0; if (r && r.q) got.push({ u, id: String(q.id), q: r.q, was: `L${q.level} ${q.type}` }); else fail[q.id] = (r && r.problems) || ['failed']; } catch (e) { fail[q.id] = [String(e.message).slice(0, 120)]; } }));
      if (got.length > 1) { const rep = await rewriteRepeats({ id: body.id }, got.map((g) => ({ u: g.u, id: g.id, q: g.q }))).catch(() => new Set()); for (const id of rep) fail[id] = ['the rewrite repeated another question: kept as it was']; if (rep.size) got.splice(0, got.length, ...got.filter((g) => !rep.has(g.id))); }
      for (let tr = 0; tr < 3 && got.length; tr++) { const bank = await ghJson(`library/${body.id}/questions.json`, {}); let n = 0;
        for (const g of got) { const l = bank[g.u] || [], i = l.findIndex((y) => String(y.id) === g.id); if (i < 0) continue; const old = l[i];
          l[i] = { ...g.q, ...(old.skill != null && g.q.skill == null ? { skill: old.skill } : {}), chg: { at: Date.now(), by: 'Claude', what: `Rewritten to fit its level (was ${g.was}, now L${g.q.level} ${g.q.type})` } }; delete l[i].conf; delete l[i].pending; n++; }
        try { if (n) await saveBank(body.id, bank, `${n} questions rewritten to fit their level (${body.id})`); break; } catch (e) { if (!/422|fast forward|cannot be updated/i.test(String(e.message)) || tr === 2) throw e; await new Promise((ok) => setTimeout(ok, 2000)); } }
      out = { ok: true, done: got.map((g) => ({ id: g.id, was: g.was, now: `L${g.q.level} ${g.q.type}`, stem: String(g.q.stem || '').slice(0, 200), parts: (g.q.parts || []).map((p) => `${p.prompt} [${(p.options || []).join(' / ') || (p.mark_scheme || []).join(' | ')}]`).slice(0, 3), options: g.q.options, key: g.q.correct_option })), fail, use }; }
    else if (body.action === 'explain_fix') { const C = await ghJson(CATALOG, []), book = C.find((b) => b.id === body.id); if (!book) throw err(404, 'No such book.');
      const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 12)), CL = require('../lib/claude'), use = CL.newUsage(), bank0 = await ghJson(`library/${book.id}/questions.json`, {}), got = {};
      const todo = Object.entries(bank0).filter(([k, l]) => !k.startsWith('_') && Array.isArray(l)).flatMap(([k, l]) => l.filter((q) => ids.has(String(q.id))).map((q) => ({ u: k, q })));
      await Promise.all(todo.map(async ({ q }) => { if (!Array.isArray(q.options)) return;
        const t = await CL.callText({ bare: true, step: 'mark', maxTokens: 500, usage: use, messages: { system: [{ type: 'text', text: `Write the explanation shown to a ${book.level || 'school'} student after a multiple-choice question: first why the right answer is right (step by step, plain words), then one short clause for each wrong option saying what it gets wrong, naming options by their letter ("Option B is wrong because…"). Under 110 words. Plain text only, no heading.` }],
          list: [{ role: 'user', content: `${q.stem}\n${q.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}\nRight answer: ${q.correct_option}\n\nThe old explanation (its wrong-option part may be out of date): ${q.explanation || ''}` }] } });
        if (String(t).trim().length > 40) got[q.id] = String(t).trim(); }));
      for (let tr = 0; tr < 3; tr++) { const bank = await ghJson(`library/${book.id}/questions.json`, {}); let n = 0;
        Object.entries(bank).forEach(([k, l]) => { if (!k.startsWith('_') && Array.isArray(l)) l.forEach((q) => { if (got[q.id]) { q.explanation = got[q.id]; n++; } }); });
        try { if (n) await saveBank(book.id, bank, `Explanations rewritten for ${n} questions (${book.id})`); break; } catch (e) { if (!/422|fast forward|cannot be updated/i.test(String(e.message)) || tr === 2) throw e; await new Promise((ok) => setTimeout(ok, 2000)); } }
      out = { ok: true, done: Object.keys(got), use }; }
    else if (body.action === 'auto_tick') { const host = CUR_HOST; const w = (async () => { const C = await ghJson(CATALOG, []), done = [];
        for (const b of C) { if (b.trashed) continue; const st = await autoGet(b.id).catch(() => null); if (!st || st.paused) continue;
          const busy = st.stage !== 'done' || (st.restyle && st.restyle.queue && st.restyle.queue.length) || (st.topup && !st.topup.done) || (st.trial && !st.trial.done) || st.qualityRun;
          if (!busy || Date.now() - (st.touched || st.t0 || 0) < 4 * 60e3) continue; if (!st.host) { st.host = host; }
          await autoStatus({ id: b.id }).catch((e) => console.error('tick', b.id, e)); done.push(b.id); }
        return done; })(); if (!later(w)) await w; out = { ok: true }; }
    // 30 Dec 2026 (Philip: "when I go to the library I don't see it, I'm not sure if it's working"): which books Buddy is still working on
    else if (body.action === 'auto_summary') { const files = (await pilot.listDir('jobs/autopilot').catch(() => [])).filter((f) => /\.json$/.test(f.name) && !/-(lessons|lessonsjob)\.json$/.test(f.name)).slice(0, 120), now = Date.now(), books = {};
      await Promise.all(files.map(async (f) => { const st = (await pilot.readFile(`jobs/autopilot/${f.name}`).catch(() => ({}))).data; if (!st || !st.id || `${pilot.safe(st.id)}.json` !== f.name) return;
        const busy = !st.paused && (st.stage !== 'done' || (st.topup && !st.topup.done) || (st.restyle && st.restyle.queue && st.restyle.queue.length) || (st.qualityRun && now - st.qualityRun < 15 * 60e3));
        books[st.id] = { busy: !!busy, paused: !!st.paused, setup: st.stage !== 'done', touched: st.touched || null }; }));
      out = { books }; }
    else if (body.action === 'q_decide') out = await qDecide(body);
    else if (body.action === 'variants_start') { // versions for approved questions that don't have them yet
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
      const list = needVariants(await ghJson(`library/${book.id}/questions.json`, {}), book.units || [], null);
      if (!list.length) throw err(400, 'Every approved question that can change its numbers already has new-number versions.');
      out = { ...(await variantsStart(book, list)), n: list.length };
    }
    else if (body.action === 'q_variant_preview') { // one checked version, to look at before approving (not saved)
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
      const unit = (book.units || []).find((u) => u.id === String(body.u)); if (!unit) throw err(404, 'No such chapter.');
      const q = ((await ghJson(`library/${book.id}/questions.json`, {}))[unit.id] || []).find((y) => String(y.id) === String(body.qid)); if (!q) throw err(404, 'That question is not in the book any more.');
      const use = newUse(), r = await makeVariants(book, unit, (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 160000), q, use, await ghJson(STYLE_FILE(book.id), {}).catch(() => ({})));
      out = r.error ? { failed: true, problems: [r.error] } : r.vary === false ? { vary: false } : r.variants.length ? { variant: r.variants[0], n: r.variants.length } : { failed: true, problems: ['none of the new versions passed the check'] };
    }
    else if (body.action === 'q_rewrite') out = await qRewrite(body);
    else if (body.action === 'q_ask') out = await qAsk(body);
    else if (body.action === 'q_note') out = await qNote(body);
    else if (body.action === 'q_edit') out = await qEdit(body);
    else if (body.action === 'style_start') out = await styleStart(body);
    else if (body.action === 'style') { // the admin edited or approved the book's style
      if (!safeId(body.id) || !Array.isArray(body.rules)) throw err(400, 'Bad style.');
      const rules = body.rules.map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 12);
      const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify({ layouts: cleanLayouts(body.layouts), rules, at: Date.now(), ...(body.approve ? {} : { pending: true }) }, null, 1)).toString('base64'), encoding: 'base64' } });
      out = { ok: true, commit: await commitWith({ files: [{ path: STYLE_FILE(body.id), sha: b.sha }], message: `Library: style of ${body.id} ${body.approve ? 'approved' : 'saved'}`, change: (cat) => cat }) };
    }
    else if (body.action === 'skills') { // the admin approved or edited a book's skills: commit skills.json, then sort existing questions and write missing lessons
      if (!safeId(body.id) || typeof body.sha !== 'string') throw err(400, 'Bad skills file.');
      out = { ok: true, commit: await commitWith({ files: [{ path: SK_FILE(body.id), sha: body.sha }, ...(typeof body.secSha === 'string' && body.secSha ? [{ path: SEC_FILE(body.id), sha: body.secSha }] : [])], message: `Library: skills for ${body.id} (${String(body.note || 'updated').slice(0, 60)})`, change: (cat) => cat }), jobs: [] };
      const ids = (Array.isArray(body.approved) ? body.approved : []).map(String).slice(0, 40);
      if (ids.length) {
        const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
        if (book) {
          const t = await tagStart(book, ids).catch(() => null); if (t) out.jobs.push({ ...t, what: 'tag' });
          const ls = await ghJson(`library/${book.id}/lessons.json`, {}), need = ids.filter((u) => !(ls[u] && ls[u].steps));
          if (need.length) { const l = await lessonStart({ id: book.id, units: need }).catch(() => null); if (l) out.jobs.push({ ...l, what: 'lessons' }); }
        }
      }
    }
    else if (body.action === 'sections_save') { // 29 Dec 2026: the coverage page (parts checked against the book, a part marked taught)
      if (!safeId(body.id) || typeof body.secSha !== 'string' || !body.secSha) throw err(400, 'Bad sections file.');
      out = { ok: true, commit: await commitWith({ files: [{ path: SEC_FILE(body.id), sha: body.secSha }], message: `Library: chapter parts for ${body.id} (${String(body.note || 'coverage').slice(0, 80)})`, change: (cat) => cat }) };
    }
    else if (body.action === 'skills_tag') { // sort a book's questions into skills again
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id);
      if (!book) throw err(404, 'That book is not in the library.');
      const t = await tagStart(book, (Array.isArray(body.units) && body.units.length ? body.units : (book.units || []).map((u) => u.id)).map(String));
      if (!t) throw err(400, 'No chapter has both approved skills and questions to sort.');
      out = t;
    }
    else if (body.action === 'lessons') { // the admin approved, rewrote or removed lessons: commit library/<id>/lessons.json
      if (!safeId(body.id) || typeof body.sha !== 'string') throw err(400, 'Bad lessons file.');
      out = { ok: true, commit: await commitWith({ files: [{ path: `library/${body.id}/lessons.json`, sha: body.sha }], message: `Library: lessons for ${body.id} (${String(body.note || 'updated').slice(0, 60)})`, change: (cat) => cat }) };
    }
    else if (body.action === 'job_status') out = await jobStatus(String(body.job || ''));
    else if (body.action === 'check') { const ai = (await pilot.readFile('status/ai.json').catch(() => ({}))).data || {};
      out = { ok: true, github: !!process.env.GITHUB_TOKEN, repo: REPO(), creditOutAt: ai.creditOutAt && Date.now() - ai.creditOutAt < 6 * 3600e3 ? ai.creditOutAt : null }; }
    else if (body.action === 'blob') {
      if (typeof body.content !== 'string' || !body.content) throw err(400, 'No file content.');
      const b = await gh('/git/blobs', { method: 'POST', body: { content: body.content, encoding: 'base64' } });
      out = { sha: b.sha };
    } else if (body.action === 'publish') {
      const e = body.entry || {};
      if (!safeId(e.id) || !e.title || !Array.isArray(e.units) || !e.units.length) throw err(400, 'The book details are incomplete.');
      const files = (body.files || []).filter((f) => f && typeof f.sha === 'string' && String(f.path || '').startsWith(`library/${e.id}/`));
      const commit = await commitWith({
        files, message: `Library: publish "${String(e.title).slice(0, 60)}" (${e.code || e.id})`,
        change: (cat) => { const list = cat.filter((x) => x.id !== e.id); list.push(e); return list; },
      });
      out = { ok: true, commit };
    } else if (body.action === 'lib_read') { // 29 Dec 2026 (Philip: changes only showed after pulling down to refresh): the admin
      // pages read library files straight from GitHub, so a save or an approval shows at once, not after the 1-2 minute deploy
      const path = String(body.path || '');
      if (!/^library\/[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-.]+)?$/.test(path) || path.includes('..')) throw err(400, 'Bad path.');
      try { const text = await ghFile(path); out = text.length > 4000000 ? { big: true } : { text }; }
      catch (e) { if (/GitHub 404/.test(e.message)) out = { missing: true }; else throw e; }
    } else if (body.action === 'update') {
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const allowed = ['title', 'subject', 'level', 'publisher', 'licence', 'credit', 'kind', 'units', 'families', 'match', 'isbn'];
      const commit = await commitWith({
        message: `Library: update details of ${body.id}`,
        change: (cat) => cat.map((x) => { if (x.id !== body.id) return x; const y = { ...x }; for (const k of allowed) if (body.changes && k in body.changes) y[k] = k === 'families' ? famVal(body.changes[k]) : body.changes[k]; if (!y.families) delete y.families; return y; }),
      });
      out = { ok: true, commit };
    } else if (body.action === 'bank') {
      // a book's starter question bank: commit library/<id>/questions.json and record the count in the catalog
      if (!safeId(body.id) || typeof body.sha !== 'string') throw err(400, 'Bad question bank.');
      const n = Math.max(0, Math.round(Number(body.count) || 0));
      const commit = await commitWith({ files: [{ path: `library/${body.id}/questions.json`, sha: body.sha }], message: `Library: ${n} starter questions for ${body.id}`,
        change: (cat) => cat.map((x) => (x.id === body.id ? { ...x, questionCount: n, ...(body.bump ? { rev: (x.rev || 1) + 1 } : {}) } : x)) });
      out = { ok: true, commit };
    } else if (body.action === 'pilot') {
      const P = require('../lib/pilot');
      out = P.pilotOn() ? { on: true, ...(await P.overview()), spend: await require('../lib/spend').report(7).catch(() => null) } : { on: false };
    } else if (body.action === 'pilot_add') {
      const P = require('../lib/pilot');
      if (!P.pilotOn()) throw err(400, 'Set PILOT_REPO in Vercel first.');
      const name = String(body.name || '').trim().slice(0, 60); if (!name) throw err(400, 'Give the family a name.');
      let code = P.makeCode(name), custom = false;
      if (body.code) { // a code the admin chose: letters and digits only, and not already used
        code = String(body.code).trim().toUpperCase().replace(/[\s-]/g, '');
        if (!P.CUSTOM_RE.test(code)) throw err(400, 'A code is 4 to 20 letters or numbers, no spaces or symbols.');
        const cur = (await P.readFile('families.json')).data || [], gone = (await P.readFile('removed.json')).data || [];
        if (cur.some((f) => f.code === code) || gone.includes(code)) throw err(400, `${code} is already used. Try another.`);
        custom = true; }
      const fam = { code, ...(custom ? { custom: true } : {}), name, note: String(body.note || '').trim().slice(0, 300), created: Date.now(), ...(body.phone ? { phone: phoneOf(body.phone) } : {}) };
      await P.writeFile('families.json', (cur) => [...(cur || []), fam], `Pilot: add ${fam.code}`); P.forgetCustom();
      out = { ok: true, family: fam };
    } else if (body.action === 'pilot_links') {
      // A permanent link per child (device) to their latest weekly report: /r/<token>. Made once, then reused.
      const P = require('../lib/pilot');
      const fams = (await P.readFile('families.json')).data || [];
      const want = (Array.isArray(body.devices) ? body.devices : []).filter((d) => d && fams.some((f) => f.code === d.code)).slice(0, 60);
      const links = {}; let changed = false;
      for (const f of fams) for (const [dev, t] of Object.entries(f.links || {})) links[`${f.code}/${dev}`] = t;
      for (const d of want) {
        const key = `${d.code}/${P.safe(d.device)}`; if (links[key]) continue;
        const t = require('crypto').randomBytes(9).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 12).padEnd(12, 'x');
        await P.writeFile(`links/${t}.json`, { code: d.code, device: P.safe(d.device), at: Date.now() }, `Report link for ${d.code}`);
        links[key] = t; changed = true;
      }
      if (changed) await P.writeFile('families.json', (cur) => (cur || []).map((f) => { const own = Object.fromEntries(Object.entries(links).filter(([k]) => k.startsWith(f.code + '/')).map(([k, t]) => [k.slice(f.code.length + 1), t])); return Object.keys(own).length ? { ...f, links: own } : f; }), 'Pilot: report links');
      out = { ok: true, links };
    } else if (body.action === 'pilot_remove') {
      const P = require('../lib/pilot');
      if (!P.validCode(body.code) && !/^[A-Z]{1,6}\d{2}-[A-Z0-9]{6}$/.test(String(body.code || '')) && !P.CUSTOM_RE.test(String(body.code || ''))) throw err(400, 'Bad family code.');
      await P.removeFamily(body.code);
      out = { ok: true };
    } else if (body.action === 'pilot_note') {
      const P = require('../lib/pilot');
      await P.writeFile('families.json', (cur) => (cur || []).map((f) => (f.code === body.code ? { ...f, ...(body.note !== undefined ? { note: String(body.note || '').slice(0, 300) } : {}), ...(body.off !== undefined ? { off: !!body.off } : {}), ...(body.plan !== undefined ? { plan: ['free', 'plus', 'pro'].includes(body.plan) ? body.plan : null } : {}),
        ...(body.phone !== undefined ? { phone: phoneOf(body.phone) } : {}), ...(body.lang !== undefined ? { lang: body.lang === 'zh' ? 'zh' : 'en' } : {}),
        ...(body.sent !== undefined ? { sent: Date.now() } : {}) } : f)), `Pilot: update ${body.code}`);
      out = { ok: true };
    } else if (body.action === 'idea_suggest') { // 29 Dec 2026 (Philip: "why would you expect me to type all that"): Buddy writes the key idea for one part
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
      const u = (book.units || []).find((x) => x.id === String(body.unit || '')); if (!u) throw err(404, 'No such chapter.');
      const sf = await ghJson(SEC_FILE(book.id), {}), L = (sf[u.id] && sf[u.id].list) || [], x = L.find((y) => y.t === String(body.part || '')); if (!x) throw err(404, 'No such part.');
      const ks = ((await ghJson(SK_FILE(book.id), {}))[u.id] || {}).skills || [];
      out = await ideaFor(book, u, x, L, ks);
    } else if (body.action === 'ingest_chunk') { // 30 Dec 2026: one piece of an uploaded PDF (base64, under 3 MB)
      if (!ingOk(body.uid) || typeof body.b64 !== 'string' || !body.b64 || body.b64.length > 4.2e6) throw err(400, 'Bad piece.');
      out = { sha: await pilot.blobPut(body.b64) };
    } else if (body.action === 'ingest_start') {
      if (!ingOk(body.uid) || !Array.isArray(body.shas) || !body.shas.length || body.shas.length > 60 || !body.shas.every((x) => /^[0-9a-f]{40}$/.test(String(x)))) throw err(400, 'Bad upload.');
      const st = { uid: body.uid, host: CUR_HOST, fileName: String(body.fileName || 'book.pdf').slice(0, 160), licence: body.licence === 'Licensed from the publisher' ? body.licence : 'My own material', shas: body.shas, stage: 'read', t0: Date.now(), log: [],
        country: ['hk', 'sg'].includes(body.country) ? body.country : '', level: ['P1–P2', 'P3–P4', 'P5–P6', 'S1–S3', 'S4–S6'].includes(body.level) ? body.level : '' }; // 30 Dec 2026: the admin may say it up front
      await ingPut(st); await ingKick(st); out = { ok: true };
    } else if (body.action === 'ingest_run') { // the server calling itself: answers at once, works in the background
      if (!ingOk(body.uid)) throw err(400, 'Bad upload.');
      if (body.retry) { const st = await ingGet(body.uid); if (st && st.stage === 'failed') { st.stage = st.data ? 'split' : 'read'; st.err = null; await ingPut(st); } }
      const p = ingStep(body.uid).catch(() => {}); if (!later(p)) await p; out = { ok: true };
    } else if (body.action === 'ingest_list') {
      const L = (await pilot.listDir('jobs/ingest').catch(() => [])).filter((f) => /\.json$/.test(f.name)).slice(-30);
      const all = (await Promise.all(L.map((f) => ingGet(f.name.replace(/\.json$/, '')).catch(() => null)))).filter((x) => x && Date.now() - x.t0 < 2 * 86400e3 && !x.hidden);
      // a step that went quiet for 6 minutes (the server was stopped) starts again
      for (const x of all) if (!['done', 'failed'].includes(x.stage) && Date.now() - (x.touched || x.t0) > 6 * 60e3) { x.touched = Date.now(); await ingPut(x).catch(() => {}); await ingKick(x); }
      out = { list: all.sort((a, b) => b.t0 - a.t0).slice(0, 10).map((x) => ({ uid: x.uid, fileName: x.fileName, stage: x.stage, err: x.err || null, bookId: x.bookId || null, title: x.title || null, t0: x.t0, pages: x.pages || null })) };
    } else if (body.action === 'skills_try') { // 1 Jan 2027: write a book's key ideas again with the current rules; save only if asked (replaces them, pending for the admin)
      if (!safeId(body.id)) throw err(400, 'Bad book id.'); const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'No such book.');
      const sf = await ghJson(SEC_FILE(book.id), {}).catch(() => ({})), use = newUse(), res = {};
      await Promise.all((book.units || []).map(async (u) => { const r = await jobSkill('try', book, u, null, { returnOnly: true, parts: sf[u.id] && Array.isArray(sf[u.id].list) ? sf[u.id].list : undefined }).catch((e) => ({ err: e.message }));
        if (r && r.use) for (const k of USE_KEYS) use[k] += r.use[k] || 0; res[u.id] = r && r.skills ? r.skills : { failed: (r && (r.errs || r.err)) || 'nothing came back' }; }));
      if (body.save) { const sk = await ghJson(SK_FILE(book.id), {}).catch(() => ({})); for (const [k, v] of Object.entries(res)) if (Array.isArray(v)) sk[k] = { skills: v, pending: true, at: Date.now() };
        const b1 = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(sk, null, 1)).toString('base64'), encoding: 'base64' } });
        await commitWith({ files: [{ path: SK_FILE(book.id), sha: b1.sha }], message: `Library: key ideas of ${book.id} written again (to check)`, change: (c) => c }); }
      out = { ok: true, saved: !!body.save, units: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => `${x.name} — ${x.detail}${x.ex ? ` [e.g. ${x.ex.join(' / ')}]` : ''}`) : v])), use };
    } else if (body.action === 'reread_text') { // 1 Jan 2027: read an uploaded book's text again from its PDF (after the reader lost common words) and save each chapter's text
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book || !ingOk(book.upload)) throw err(404, 'No upload for that book.');
      const st = await ingGet(book.upload); if (!st || !Array.isArray(st.shas) || !st.shas.length) throw err(404, 'The upload is gone.');
      const b64 = (await Promise.all(st.shas.map((s) => pilot.blobGet(s)))).join(''), data = new Uint8Array(Buffer.from(b64, 'base64'));
      const { readBook } = await ingPdf(), rb = await readBook(data), files = [], sizes = [];
      for (let i = 0; i < (book.units || []).length; i++) { const u = book.units[i]; if (!u.startPage || !u.endPage) continue;
        const text = rb.pageTexts.slice(u.startPage - 1, u.endPage).join('\n\n'); if (text.length < 200) continue;
        const old = await ghFile(`library/${book.id}/u${i}.txt`).catch(() => ''); sizes.push({ u: `u${i}`, was: old.length, now: text.length });
        files.push({ path: `library/${book.id}/u${i}.txt`, sha: (await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(text).toString('base64'), encoding: 'base64' } })).sha }); }
      if (files.length && body.save) await commitWith({ files, message: `Library: chapter text of ${book.id} read again from the PDF (common words were lost before)`, change: (c) => c.map((x) => (x.id === book.id ? { ...x, rev: (x.rev || 1) + 1 } : x)) });
      out = { ok: true, saved: !!body.save, sizes, sample: rb.pageTexts[(book.units[0] && book.units[0].startPage || 1) - 1].slice(0, 300) };
    } else if (body.action === 'ingest_draw') { // a book uploaded before drawings were read from the PDF
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book || !ingOk(book.upload)) throw err(404, 'No upload for that book.');
      const have = (await ghJson(`library/${book.id}/drawings.json`, null).catch(() => null)) && (await ghJson(`library/${book.id}/figures.json`, null).catch(() => null)); if (have) { out = { ok: true, idle: true }; }
      else { const st = await ingGet(book.upload); if (!st || !st.data) throw err(404, 'The upload is gone.');
        const d = JSON.parse(Buffer.from(await pilot.blobGet(st.data), 'base64').toString('utf8'));
        const units = (book.units || []).map((u) => ({ title: u.title, startPage: u.startPage, endPage: u.endPage, text: d.pageTexts.slice((u.startPage || 1) - 1, u.endPage || 1).join('\n\n') }));
        const dr = await ingDrawings(st, units, d, book);
        if (!(await ghJson(`library/${book.id}/figures.json`, null).catch(() => null)) && st.shas.length <= 12) { try { const pdf = (await Promise.all(st.shas.map((s) => pilot.blobGet(s)))).join('');
          const fg = pdf.length < 30e6 ? await ingFigures(pdf, units, book) : {}; if (Object.keys(fg).length) { const b2 = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(fg)).toString('base64'), encoding: 'base64' } });
            await commitWith({ files: [{ path: `library/${book.id}/figures.json`, sha: b2.sha }], message: `Library: the figures of ${book.id} described for redrawing (read from the PDF)`, change: (c) => c }); } } catch (e) {} }
        if (Object.keys(dr).length) { const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(dr)).toString('base64'), encoding: 'base64' } });
          await commitWith({ files: [{ path: `library/${book.id}/drawings.json`, sha: b.sha }], message: `Library: drawings the exercises of ${book.id} use (read from the PDF)`, change: (c) => c }); }
        out = { ok: true, found: Object.keys(dr).length }; }
    } else if (body.action === 'figs_describe') { // 30 Dec 2026: a book added from the phone (it has page pictures): its figures described for redrawing
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book || !book.pagePics) throw err(404, 'No page pictures for that book.');
      const cur = await ghJson(`library/${book.id}/figures.json`, {}).catch(() => ({}));
      if (Object.values(cur).some((L) => Array.isArray(L) && L.some((f) => f && f.redraw))) out = { ok: true, idle: true };
      else { const p = (async () => { const fg = await ingFigures(null, book.units || [], book, book.id);
          if (Object.keys(fg).length) { const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(fg)).toString('base64'), encoding: 'base64' } });
            await commitWith({ files: [{ path: `library/${book.id}/figures.json`, sha: b.sha }], message: `Library: the figures of ${book.id} described for redrawing (from its page pictures)`, change: (c) => c }); } })().catch(() => {});
        if (!later(p)) await p; out = { ok: true, started: true }; }
    } else if (body.action === 'auto_continue') { // the admin carries on after the trial chapter paused the autopilot
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
      const st = await autoGet(book.id); if (st && (st.needs || []).some((n) => n.kind === 'plans')) { if (!st.host) st.host = CUR_HOST; out = await autoNext({ id: book.id, step: 'plans-ok' }); } else if (!st || !st.trial || st.trial.done) out = { ok: true, idle: true }; else { if (!st.host) st.host = CUR_HOST; await autoTrialGo(book, st); out = { ok: true }; }
    } else if (body.action === 'ingest_hide') { if (!ingOk(body.uid)) throw err(400, 'Bad upload.'); const st = await ingGet(body.uid); if (st) { st.hidden = true; await ingPut(st); } out = { ok: true };
    } else if (body.action === 'auto_fix') { out = await autoFix(body);
    } else if (body.action === 'auto_quality') { // a book set up before the quality check: check it now, then rebalance
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
      const st = await autoGet(book.id).catch(() => null);
      if (!st || st.stage !== 'done' || (st.quality && st.quality.v === QV) || (st.qualityRun && Date.now() - st.qualityRun < 15 * 60e3)) out = { ok: true, idle: true };
      else { if (!st.host) st.host = CUR_HOST; st.restyleRounds = 0;
        const p = autoQuality(book, st).then(async () => { const s2 = await autoGet(book.id); if (s2 && (!s2.topup || s2.topup.done)) { s2.topup = { round: 0, t0: Date.now() }; await autoPut(s2); await autoKick(s2, { step: 'topup' }); } }).catch(() => {});
        if (!later(p)) await p; out = { ok: true, started: true }; }
    } else if (body.action === 'auto_topup') { // a book finished before 6 per key idea was the aim
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const book = (await ghJson(CATALOG, [])).find((x) => x.id === body.id); if (!book) throw err(404, 'That book is not in the library.');
      const st = await autoGet(book.id).catch(() => null);
      // more practice that stopped while a key idea is still under its share starts again (at most every 3 h; 30 Dec 2026)
      if (body.force && st && st.stage === 'done' && st.topup && st.topup.done && Object.keys(await autoShort(book, TOPUP_PER)).length) { st.rearmAt = Date.now(); st.topup = null; }
      if (!st || st.stage !== 'done' || st.topup) out = { ok: true, idle: true }; else { await autoTopStep(book, st); out = { ok: true }; }
    } else if (body.action === 'pages_save') { // 29 Dec 2026: pictures of a book's pages, uploaded as blobs first
      if (!safeId(body.id) || !Array.isArray(body.files) || !body.files.length) throw err(400, 'No pages.');
      const files = body.files.filter((f) => f && typeof f.sha === 'string' && new RegExp(`^library/${body.id}/pages/p\\d+\\.jpg$`).test(String(f.path))).slice(0, 400);
      out = { ok: true, commit: await commitWith({ files, message: `Library: ${files.length} page pictures for ${body.id}`, change: (cat) => cat.map((x) => (x.id === body.id ? { ...x, pagePics: Number(body.n) || files.length } : x)) }) };
    } else if (body.action === 'trash') { // 29 Dec 2026 (Philip): Remove puts a book in the Trash (files kept); Restore takes it out
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      out = { ok: true, commit: await commitWith({ message: `Library: ${body.on ? 'move to Trash' : 'restore from Trash'} ${body.id}`, change: (cat) => cat.map((x) => { if (x.id !== body.id) return x; const { trashed, ...rest } = x; return body.on ? { ...rest, trashed: Date.now() } : rest; }) }) };
    } else if (body.action === 'removed_list') { // books deleted for good earlier, from the repository's history
      const cs = await gh(`/commits?sha=${BRANCH()}&path=${encodeURIComponent(CATALOG)}&per_page=100`);
      const cat = await ghJson(CATALOG, []);
      const seen = new Set(); out = { removed: [] };
      for (const c of cs || []) { const m = /^Library: remove ([a-z0-9-]+)/.exec((c.commit && c.commit.message) || ''); if (!m || seen.has(m[1]) || cat.some((x) => x.id === m[1])) continue; seen.add(m[1]);
        out.removed.push({ sha: c.sha, id: m[1], at: c.commit.author && c.commit.author.date }); }
      for (const r of out.removed.slice(0, 15)) { try { const p = (await gh(`/commits/${r.sha}`)).parents[0].sha; const old = JSON.parse(Buffer.from((await gh(`/contents/${CATALOG}?ref=${p}`)).content, 'base64').toString('utf8')); const e = old.find((x) => x.id === r.id); if (e) { r.title = e.title; r.level = e.level; } } catch (e) {} }
      out.removed = out.removed.slice(0, 15);
    } else if (body.action === 'restore_removed') { // bring back a book deleted for good: its files and catalog entry as they were just before
      const sha = String(body.sha || ''); if (!/^[0-9a-f]{7,40}$/.test(sha)) throw err(400, 'Bad id.');
      const c = await gh(`/commits/${sha}`), m = /^Library: remove ([a-z0-9-]+)/.exec(c.commit.message || ''); if (!m) throw err(400, 'That is not a removal.');
      const id = m[1], p = c.parents[0].sha;
      const old = JSON.parse(Buffer.from((await gh(`/contents/${CATALOG}?ref=${p}`)).content, 'base64').toString('utf8')), e = old.find((x) => x.id === id);
      if (!e) throw err(404, 'Couldn’t find the book in its history.');
      const tree = await gh(`/git/trees/${(await gh(`/git/commits/${p}`)).tree.sha}?recursive=1`);
      const files = (tree.tree || []).filter((t) => t.type === 'blob' && t.path.startsWith(`library/${id}/`)).map((t) => ({ path: t.path, sha: t.sha }));
      out = { ok: true, id, files: files.length, commit: await commitWith({ files, message: `Library: restore ${id}`, change: (cat) => (cat.some((x) => x.id === id) ? cat : [...cat, (({ trashed, ...r }) => r)(e)]) }) };
    } else if (body.action === 'remove') {
      if (!safeId(body.id)) throw err(400, 'Bad book id.');
      const commit = await commitWith({ message: `Library: remove ${body.id}`, deletePrefix: `library/${body.id}/`, change: (cat) => cat.filter((x) => x.id !== body.id) });
      out = { ok: true, commit };
    } else if (body.action === 'reports') {
      out = await listReports(100);
    } else if (body.action === 'resolve') {
      await resolveReport(body.path, body.sha, body.verdict);
      out = { ok: true };
    } else throw err(400, 'Unknown action.');
    res.statusCode = 200; res.end(JSON.stringify(out));
  } catch (e) {
    res.statusCode = e.status || 500; res.end(JSON.stringify({ error: e.message || 'Server error' }));
  }
};
