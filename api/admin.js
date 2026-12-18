// POST /api/admin   — the admin page publishes library books here. Files are saved to the GitHub repo
// in ONE commit, and Vercel then redeploys the site with the book in the library.
// Vercel environment variables: ADMIN_PASSWORD, GITHUB_TOKEN (fine-grained, Contents: read & write on this repo),
// optional GITHUB_REPO (default theultimateprojectsg/prepbuddy) and GITHUB_BRANCH (default main).
//
// actions:
//   { action: 'ref_list' | 'ref_get' | 'ref_read' | 'ref_profile' | 'ref_save' | 'ref_remove' }  the private reference shelf (lib/refs.js)
//   { action: 'check' }                                  -> { ok, github }
//   { action: 'job_start', id, units?, pending?, replace?, per? } -> { job }  per = questions per chapter (rounds of the book's usual set, up to 4)   writes + checks questions on the server (18 Dec 2026)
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
// This run's 8 question types: the chapter's own types and the variety list, least-used first; a type that already
// has 2 questions in the chapter is used only when nothing else is left.
// 18 Dec 2026: the admin's choice of difficulty (easier / balanced / harder) and type (all / multiple choice only)
const M = (type, level) => ({ type, level });
const PRESET = { easier: [M('mcq', 1), M('mcq', 1), M('mcq', 2), M('mcq', 2), M('mcq', 2), M('short', 2), M('mcq', 1), M('mcq', 2)],
  harder: [M('mcq', 3), M('short', 3), M('mcq', 4), M('short', 4), M('structured', 3), M('mcq', 3), M('short', 4), M('mcq', 4)] };
function shaped(own, mix) {
  const lv = mix && mix.level, mcq = mix && mix.type === 'mcq';
  if ((!lv || lv === 'balanced') && !mcq) return own;
  const fitL = (it) => (lv === 'easier' ? it.level <= 2 : lv === 'harder' ? it.level >= 3 : true);
  const asMcq = (it) => (it.type === 'mcq' ? it : { type: 'mcq', level: it.level }); // a written type's format doesn't fit an MCQ: dropped
  const base = (PRESET[lv] || own).map((it) => (mcq ? asMcq(it) : it));
  const ownFit = own.filter((it) => it.format && fitL(it) && (!mcq || it.type === 'mcq')); // the book's own styles that fit the choice
  return [...ownFit, ...base].slice(0, Math.max(own.length, 4));
}
const fitsMix = (mix) => (it) => (!mix || mix.type !== 'mcq' || it.type === 'mcq') && (!mix || mix.level !== 'easier' || it.level <= 2) && (!mix || mix.level !== 'harder' || it.level >= 3);
function pickItems(book, unit, have, rounds = 1, mix = null) {
  const own = shaped(Array.isArray(unit.mix) && unit.mix.length >= 4 ? unit.mix : starterItems(book), mix);
  const pool = [...own, ...(VARIETY[book.kind] || []).filter(fitsMix(mix))];
  const used = {}; for (const q of have) { const f = q.format || ''; used[f] = (used[f] || 0) + 1; }
  const n = (it) => (it.format ? used[it.format] || 0 : 0);
  const ranked = pool.map((it, i) => ({ it, i, c: n(it) })).sort((a, b) => (a.c >= 2) - (b.c >= 2) || a.c - b.c || a.i - b.i);
  const size = Math.min(8, Math.max(own.length, 4));
  // several rounds (18 Dec 2026: "how many per chapter"): each round takes the next types down the list, so rounds differ
  return Array.from({ length: Math.max(1, Math.min(4, rounds)) }, (_, r) => Array.from({ length: size }, (_, k) => ranked[(r * size + k) % ranked.length].it));
}
const roundSize = (book, unit) => Math.min(8, Math.max(Array.isArray(unit.mix) && unit.mix.length >= 4 ? unit.mix.length : starterItems(book).length, 4));
// 18 Dec 2026: the WHOLE chapter's history, one short line per question: the end of the stem (where the actual question
// usually is, after the set-up) and the parts asked, so Buddy and the checker can see every task already used.
const gist = (q) => { const st = String(q.stem || '').replace(/\s+/g, ' ').trim(), ps = (q.parts || []).map((p) => String(p.prompt || '').replace(/\s+/g, ' ').slice(0, 70)).filter(Boolean).slice(0, 3).join(' / ');
  return ((st.length > 120 ? '…' + st.slice(-120) : st) + (ps ? ` [${ps}]` : '')).slice(0, 260); };
// "Tasks already covered" for Buddy and the checker: the question types used so far, with how many of each.
function takenList(have) {
  const c = {}; for (const q of have) { const f = q.format || String(q.stem || '').slice(0, 100); c[f] = (c[f] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([f, k]) => `${f} (${k} already)`);
}
const newUse = () => ({ calls: 0, input: 0, output: 0, cache_write: 0, cache_read: 0, usd: 0 });
const USE_KEYS = ['calls', 'input', 'output', 'cache_write', 'cache_read', 'usd'];
// Vercel keeps the function running after the reply for work handed to waitUntil (up to maxDuration).
function later(p) {
  const ctx = globalThis[Symbol.for('@vercel/request-context')];
  const wu = ctx && ctx.get && ctx.get() && ctx.get().waitUntil;
  if (wu) { wu(p); return true; }
  return false;
}
async function ghFile(path) {
  const f = await gh(`/contents/${path}?ref=${BRANCH()}`);
  if (f.content) return Buffer.from(f.content, 'base64').toString('utf8');
  const b = await gh(`/git/blobs/${f.sha}`); return Buffer.from(b.content, 'base64').toString('utf8'); // files over 1 MB
}
async function ghJson(path, dflt) { try { return JSON.parse(await ghFile(path)); } catch (e) { if (/GitHub 404/.test(e.message)) return dflt; throw e; } }
const jobPath = (job, f) => `jobs/${pilot.safe(job)}/${f}.json`;

async function jobChapter(job, book, unit, have, rounds = 1, mix = null) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse(), why = {}, errs = [];
  const W = (p) => { const k = String((p || [])[0] || 'other').replace(/^checker chose.*/, 'checker got a different answer').replace(/^checker notes:.*/, 'other'); why[k] = (why[k] || 0) + 1; };
  const add = (u) => { if (u) for (const k of USE_KEYS) use[k] += u[k] || 0; };
  try {
    let text = await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '');
    text = text.slice(0, 80000);
    if (text.length < 300) return save({ state: 'done', kept: [], wrote: 0, why: { 'no chapter text': 1 }, use });
    const G = require('./generate').run, V = require('./verify').run;
    const sets = pickItems(book, unit, have, rounds, mix), taken = takenList(have);
    const CC = require('../lib/copycheck'), own = CC.ownWords(book.id), bk = own ? CC.bookRuns(text) : null; // 18 Dec 2026: no copying from our own books
    const base = { ownWords: own, title: unit.title, text, kind: book.kind, bookLevel: book.level || '', lang: book.lang || 'en', avoid: have.map(gist).slice(-200), taken };
    // a reply with no usable questions counts as a failure (so it is retried), and says why
    const write = async (its) => { const u = newUse(); try { const r = await G({ ...base, items: its }, u); const qs = r.questions || [];
      if (!qs.length) { const sh = r.short || {}; throw new Error(`Buddy wrote no usable questions (${sh.wrote || 0} written, reply ended: ${sh.stop || u.stop || 'unknown'})`); }
      if (r.short) errs.push(`asked for ${r.short.asked}, ${r.short.usable} usable (reply ended: ${r.short.stop || 'unknown'})`);
      return qs; } finally { add(u); } };
    const existing = have.map(gist).slice(-200);
    // one round: write (if all at once fails, two halves), then check the round in one batch
    const round = async (items) => {
      let got = null;
      try { got = await write(items); } catch (e) { errs.push(String(e.message).slice(0, 200)); }
      if (!got && items.length > 4) {
        const halves = await Promise.all([items.slice(0, 4), items.slice(4)].map((h) => write(h).catch((e) => { errs.push(String(e.message).slice(0, 200)); return null; })));
        if (halves.some(Boolean)) got = halves.flatMap((h) => h || []);
      } else if (!got) { try { got = await write(items); } catch (e) { errs.push(String(e.message).slice(0, 200)); } }
      if (!got) { W(['request failed']); return { qs: [], res: [] }; }
      const qs = got.filter((q) => { const ok = !q.figure && okQ(q); if (!ok) W(['badly formed']); else if (bk && CC.copied(CC.qText(q), bk)) { W(["copied the book's wording"]); return false; } return ok; });
      let res = null;
      if (qs.length) { const u = newUse(); try { res = (await V({ title: unit.title, text, questions: qs, bookLevel: book.level || '', existing }, u)).results; } catch (e) { errs.push(String(e.message).slice(0, 200)); } finally { add(u); } }
      return { qs, res: res || qs.map(() => ({ passed: false, problems: ['check failed'] })) };
    };
    const n = sets.reduce((a, x) => a + x.length, 0);
    await save({ state: 'writing', n });
    const outs = await Promise.all(sets.map(round)); // all rounds at the same time
    const qs = outs.flatMap((o) => o.qs);
    if (!qs.length && outs.every((o) => !o.qs.length) && errs.length) return save({ state: 'failed', kept: [], wrote: 0, why, errs, use });
    let kept = [];
    outs.forEach((o) => o.res.forEach((v, k) => { if (v && v.passed) kept.push({ ...o.qs[k], ...(v.level ? { level: v.level } : {}) }); else W(v && v.problems); }));
    // same-run check: rounds written side by side can't see each other, so compare this run's kept questions once
    if (sets.length > 1 && kept.length > 1) {
      const C = require('../lib/claude'), u = newUse();
      try {
        const full = (q) => [String(q.stem || '').replace(/\s+/g, ' ').slice(0, 500), ...(q.options || []).map((o, k) => `${'ABCD'[k]}. ${String(o).slice(0, 80)}`), ...(q.parts || []).map((p) => String(p.prompt || '').slice(0, 160))].join(' | ');
        const out = await C.callTool({ system: C.VERIFY_SYSTEM, sectionBlock: C.sectionBlock(unit.title, text), toolName: 'mark_repeats', maxTokens: 1500, usage: u, step: 'check',
          instruction: kept.map((q, i) => `<question n="${i + 1}">${full(q)}</question>`).join('\n') +
            '\n\nThese questions were written for the same chapter at the same time. List every question that tests the SAME task as an EARLIER question in this list (same idea or skill, only the names, products, numbers or wording changed), with the earlier one it repeats. Questions on different ideas, or that need clearly different reasoning, are not repeats. If there are none, give an empty list.' });
        const drop = new Set((out.repeats || []).filter((r) => r && r.n > r.same_as && r.n <= kept.length).map((r) => r.n - 1));
        if (drop.size) { drop.forEach(() => W(['same task as another new question'])); kept = kept.filter((_, i) => !drop.has(i)); }
      } catch (e) { errs.push('same-run check: ' + String(e.message).slice(0, 160)); } finally { add(u); }
    }
    return save({ state: 'done', kept, wrote: qs.length, why, errs, use });
  } catch (e) { return save({ state: 'failed', kept: [], wrote: 0, why: { 'request failed': 1 }, errs: [...errs, String(e.message).slice(0, 200)], use }); }
}

// 18 Dec 2026 (Philip): a chapter's lesson is written ONCE on the server and waits for the admin to read and approve it;
// every family then gets that same lesson (js/app.js getLesson uses only approved library lessons).
async function jobLesson(job, book, unit) {
  const save = (st) => pilot.writeFile(jobPath(job, unit.id), { id: unit.id, title: unit.title, t: Date.now(), ...st }, `Job ${job}: ${unit.id} ${st.state}`).catch(() => {});
  const use = newUse();
  try {
    const text = (await ghFile(`library/${book.id}/${unit.id}.txt`).catch(() => '')).slice(0, 80000);
    if (text.length < 300) return save({ state: 'failed', errs: ['no chapter text'], use });
    await save({ state: 'writing', n: 1 });
    const L = require('../lib/fns/learn').run;
    const lang = book.lang || 'en';
    let l = null, err = '';
    for (let t = 0; t < 2 && !l; t++) { const u = newUse(); try { l = await L({ title: unit.title, text, kind: book.kind || 'science', lang, bookLevel: book.level || '', book: book.id }, u); } catch (e) { err = String(e.message).slice(0, 200); } finally { for (const k of USE_KEYS) use[k] += u[k] || 0; } }
    if (!l || !Array.isArray(l.steps) || !l.steps.length) return save({ state: 'failed', errs: [err || 'no lesson came back'], use });
    delete l.usage;
    return save({ state: 'done', lesson: { ...l, v: book.kind === 'maths' ? 7 : 6, lang, at: Date.now(), from: 'library', checked: false, pending: true }, use });
  } catch (e) { return save({ state: 'failed', errs: [String(e.message).slice(0, 200)], use }); }
}
async function jobMergeLessons(job, meta, chs) {
  const all = await ghJson(`library/${meta.id}/lessons.json`, {});
  let added = 0;
  for (const c of chs) if (c.lesson && (!all[c.id] || (all[c.id].at || 0) < c.lesson.at)) { all[c.id] = c.lesson; added++; }
  if (added) {
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(all, null, 1)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: `library/${meta.id}/lessons.json`, sha: b.sha }], message: `Library: ${added} lesson${added === 1 ? '' : 's'} to review for ${meta.id} (job ${job})`, change: (cat) => cat });
  }
  return added;
}
// Adds every finished chapter's questions to the book's bank in one commit. Safe to run twice (ids are checked).
async function jobMerge(job, meta, chs) {
  const bank = await ghJson(`library/${meta.id}/questions.json`, {});
  if (meta.replace && !bank._replaced?.includes(job)) {
    const old = Object.entries(bank).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => l.map((q) => String(q.id)));
    for (const k of Object.keys(bank)) if (!k.startsWith('_')) delete bank[k];
    bank._removed = [...new Set([...(bank._removed || []), ...old])].slice(-2000);
    bank._replaced = [...(bank._replaced || []), job].slice(-20);
  }
  const have = new Set(Object.entries(bank).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => l.map((q) => String(q.id))));
  let added = 0;
  chs.forEach((c, ci) => (c.kept || []).forEach((q, k) => {
    const id = `j${String(job).slice(-5)}${ci}${k}`;
    if (have.has(id)) return;
    (bank[c.id] = bank[c.id] || []).push({ ...q, ...(meta.pending ? { pending: true } : {}), id }); added++;
  }));
  if (added || meta.replace) {
    const total = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + l.length, 0);
    const b = await gh('/git/blobs', { method: 'POST', body: { content: Buffer.from(JSON.stringify(bank)).toString('base64'), encoding: 'base64' } });
    await commitWith({ files: [{ path: `library/${meta.id}/questions.json`, sha: b.sha }], message: `Library: ${added} new questions for ${meta.id} (job ${job})`,
      change: (cat) => cat.map((x) => (x.id === meta.id ? { ...x, questionCount: total, rev: (x.rev || 1) + 1 } : x)) });
  }
  return added;
}

async function jobStatus(job) {
  const meta = (await pilot.readFile(jobPath(job, 'job'))).data;
  if (!meta) throw err(404, 'No such job.');
  const files = await pilot.listDir(`jobs/${pilot.safe(job)}`);
  const chs = (await Promise.all(meta.units.map((u) => (files.some((f) => f.name === `${u.id}.json`) ? pilot.readFile(jobPath(job, u.id)).then((r) => r.data) : null))))
    .map((c, i) => c || { id: meta.units[i].id, title: meta.units[i].title, state: 'waiting' });
  // a chapter not updated for 6 minutes was cut off (the server's time limit)
  for (const c of chs) if (!['done', 'failed'].includes(c.state) && Date.now() - (c.t || meta.t0) > 360000) { c.state = 'failed'; c.why = { 'ran out of time': 1 }; }
  const finished = chs.every((c) => c.state === 'done' || c.state === 'failed');
  if (finished && !meta.merged) {
    meta.added = meta.what === 'lessons' ? await jobMergeLessons(job, meta, chs) : await jobMerge(job, meta, chs); meta.merged = Date.now();
    await pilot.writeFile(jobPath(job, 'job'), meta, `Job ${job}: merged`);
  }
  const use = chs.reduce((a, c) => { for (const k of Object.keys(a)) a[k] += (c.use || {})[k] || 0; return a; }, newUse());
  return { job, what: meta.what || 'questions', id: meta.id, title: meta.title, t0: meta.t0, merged: meta.merged || null, added: meta.added || 0, pending: !!meta.pending, replace: !!meta.replace, use,
    chapters: chs.map((c) => ({ id: c.id, title: c.title, state: c.state, n: c.n || 0, wrote: c.wrote || 0, kept: (c.kept || []).length, steps: c.lesson ? c.lesson.steps.length : 0, why: c.why || {}, errs: c.errs || [] })) };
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
  const meta = { job, what: 'lessons', id: book.id, title: book.title, t0: Date.now(), units: units.map((u) => ({ id: u.id, title: u.title })) };
  await pilot.writeFile(jobPath(job, 'job'), meta, `Job ${job}: lessons for ${book.id}`);
  // 6 chapters at a time
  const queue = [...units], work = Promise.all(Array.from({ length: Math.min(6, units.length) }, async () => { while (queue.length) await jobLesson(job, book, queue.shift()); }))
    .then(() => jobStatus(job)).catch(() => {});
  if (!later(work)) await work;
  return { job };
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
  const mix = { level: ['easier', 'balanced', 'harder'].includes(body.mix && body.mix.level) ? body.mix.level : 'balanced', type: body.mix && body.mix.type === 'mcq' ? 'mcq' : 'all' };
  const job = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const meta = { job, id: book.id, title: book.title, t0: Date.now(), per: Number(body.per) || 0, mix, pending: body.pending !== false, replace: !!body.replace, units: units.map((u) => ({ id: u.id, title: u.title })) };
  await pilot.writeFile(jobPath(job, 'job'), meta, `Job ${job}: ${book.id}`);
  const bank = await ghJson(`library/${book.id}/questions.json`, {});
  const work = Promise.all(units.map((u) => jobChapter(job, book, u, body.replace ? [] : (bank[u.id] || []), Math.max(1, Math.min(4, Math.round((Number(body.per) || 0) / roundSize(book, u)) || 1)), mix)))
    .then(() => jobStatus(job)).catch(() => {}); // merge as soon as everything is done
  if (!later(work)) await work; // without waitUntil (local), finish before replying
  return { job };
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
    let out;
    const REFS = require('../lib/refs');
    if (body.action === 'ref_list') out = { refs: await REFS.list() };
    else if (body.action === 'ref_get') out = { ref: await REFS.get(body.id) };
    else if (body.action === 'ref_read') { const r = await REFS.readPages(body.meta || {}, (Array.isArray(body.pages) ? body.pages : []).slice(0, 6)); out = r; }
    else if (body.action === 'ref_profile') out = await REFS.profile(body.meta || {}, Array.isArray(body.questions) ? body.questions : [], body.info || []);
    else if (body.action === 'ref_save') out = { entry: await REFS.save(body.ref) };
    else if (body.action === 'ref_remove') { await REFS.remove(body.id); out = { ok: true }; }
    else if (body.action === 'job_start') out = await jobStart(body);
    else if (body.action === 'lesson_start') out = await lessonStart(body);
    else if (body.action === 'lessons') { // the admin approved, rewrote or removed lessons: commit library/<id>/lessons.json
      if (!safeId(body.id) || typeof body.sha !== 'string') throw err(400, 'Bad lessons file.');
      out = { ok: true, commit: await commitWith({ files: [{ path: `library/${body.id}/lessons.json`, sha: body.sha }], message: `Library: lessons for ${body.id} (${String(body.note || 'updated').slice(0, 60)})`, change: (cat) => cat }) };
    }
    else if (body.action === 'job_status') out = await jobStatus(String(body.job || ''));
    else if (body.action === 'check') out = { ok: true, github: !!process.env.GITHUB_TOKEN, repo: REPO() };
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
