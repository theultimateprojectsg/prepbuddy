// 7 Dec 2026: the reference shelf. Past papers, assessment books, mock and practice papers that PrepBuddy owns, read once
// by the admin so Buddy can learn how schools test each subject (format, topics, wording). Everything is kept in the
// PRIVATE pilot repo (PILOT_REPO), never in the public code repo and never shown to students. Only what was read is kept,
// not the PDF.
const { callTool, newUsage, httpError } = require('./claude');

const repo = () => process.env.PILOT_REPO;
async function gh(path, opts = {}) {
  if (!repo()) throw httpError(500, 'PILOT_REPO (the private repo) is not set in Vercel, so references have nowhere private to go.');
  const token = process.env.GITHUB_TOKEN; if (!token) throw httpError(500, 'GITHUB_TOKEN is not set in Vercel.');
  const r = await fetch(`https://api.github.com/repos/${repo()}${path}`, { method: opts.method || 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'prepbuddy-refs' },
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const text = await r.text(); let data = {}; try { data = JSON.parse(text); } catch (e) {}
  if (!r.ok) { const e = httpError(502, `GitHub ${r.status}: ${(data && data.message) || text.slice(0, 200)}`); e.gh = r.status; throw e; }
  return data;
}
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
async function read(path) {
  try { const f = await gh(`/contents/${path}`); const raw = f.content ? Buffer.from(f.content, 'base64').toString('utf8') : Buffer.from((await gh(`/git/blobs/${f.sha}`)).content, 'base64').toString('utf8'); return { sha: f.sha, data: JSON.parse(raw) }; }
  catch (e) { if (e.gh === 404) return { sha: null, data: null }; throw e; }
}
async function write(path, data, message) {
  for (let t = 0; t < 2; t++) { const cur = await read(path);
    try { await gh(`/contents/${path}`, { method: 'PUT', body: { message, content: enc(typeof data === 'function' ? data(cur.data) : data), ...(cur.sha ? { sha: cur.sha } : {}) } }); return; }
    catch (e) { if (e.gh !== 409 && e.gh !== 422) throw e; } }
}
const safeId = (s) => /^[a-z0-9-]{4,60}$/.test(String(s || ''));
const INDEX = 'refs/index.json';

async function list() { return (await read(INDEX)).data || []; }
async function get(id) { if (!safeId(id)) throw httpError(400, 'Bad id.'); return (await read(`refs/${id}.json`)).data; }
async function save(ref) {
  if (!ref || !safeId(ref.id)) throw httpError(400, 'Bad reference.');
  await write(`refs/${ref.id}.json`, ref, `Reference: ${String(ref.title || ref.id).slice(0, 60)}`);
  const entry = { id: ref.id, title: ref.title, level: ref.level, subject: ref.subject, kind: ref.kind, country: ref.country, questions: (ref.questions || []).length, pages: ref.pages, at: Date.now() };
  await write(INDEX, (cur) => [...(cur || []).filter((x) => x.id !== ref.id), entry], `Reference index: ${ref.id}`);
  return entry;
}
async function remove(id) {
  if (!safeId(id)) throw httpError(400, 'Bad id.');
  const cur = await read(`refs/${id}.json`);
  if (cur.sha) await gh(`/contents/refs/${id}.json`, { method: 'DELETE', body: { message: `Remove reference ${id}`, sha: cur.sha } });
  await write(INDEX, (x) => (x || []).filter((y) => y.id !== id), `Reference index: remove ${id}`);
}

const KIND = { exam: 'school exam paper', mock: 'prelim / mock exam paper', assess: 'assessment book', practice: 'practice paper or workbook' };
const about = (m) => `${KIND[m.kind] || 'paper'} for ${m.level || 'primary'} ${m.subject || ''}${m.country ? ` (${m.country === 'SG' ? 'Singapore' : m.country === 'HK' ? 'Hong Kong' : m.country})` : ''}`;

// Read a few pages (text and/or page pictures) into questions.
async function readPages(meta, pages) {
  const usage = newUsage();
  const images = pages.filter((p) => p.img).map((p) => ({ data: String(p.img).replace(/^data:image\/\w+;base64,/, ''), label: `Page ${p.n}:` }));
  const text = pages.map((p) => `--- Page ${p.n} ---\n${p.text || (p.img ? '(see the picture of this page)' : '')}`).join('\n\n').slice(0, 60000);
  const out = await callTool({
    system: `These are pages from a ${about(meta)}, used ONLY as a private reference so a tutor can learn how this level is tested. List every question on these pages, exactly as printed. Keep numbering and sections as printed. If a page is an answer key, list its answers. Skip covers and blank pages. Topic names should be short syllabus topics.`,
    sectionBlock: `PAGES\n${text}`, instruction: 'Read these pages.', toolName: 'save_ref_page', maxTokens: 12000, usage, step: 'write', images, force: true });
  return { page_kind: out.page_kind || 'other', paper_info: String(out.paper_info || ''), questions: (Array.isArray(out.questions) ? out.questions : []).slice(0, 80), answers: Array.isArray(out.answers) ? out.answers.slice(0, 200) : [], usage };
}
// Turn all the questions into a profile: the paper's format, topic weights, style notes.
async function profile(meta, questions, info) {
  const usage = newUsage();
  const lines = questions.slice(0, 400).map((q) => `${q.section ? q.section + ' · ' : ''}Q${q.number} [${q.type}${q.marks ? `, ${q.marks}m` : ''}, ${q.skill || ''} d${q.difficulty || ''}] ${q.topic}: ${String(q.text || '').replace(/\s+/g, ' ').slice(0, 220)}`).join('\n');
  const out = await callTool({
    system: `This is everything read from a ${about(meta)}. Describe it so question writers can match it: the exam format (if it is a paper), which topics carry the most marks, the difficulty mix, the command words used, and how questions are worded and laid out. Be concrete; quote short typical phrasings.`,
    sectionBlock: `PAPER INSTRUCTIONS\n${(info || []).join('\n').slice(0, 4000)}\n\nQUESTIONS\n${lines}`, instruction: 'Write the profile.', toolName: 'save_ref_profile', maxTokens: 4000, usage, step: 'write', force: true });
  return { ...out, usage };
}
module.exports = { list, get, save, remove, readPages, profile };
