// PrepBuddy admin: add textbooks to the shared library, edit their details, or remove them.
// Publishing saves the files to the GitHub repo in one commit (via /api/admin); Vercel then updates the site.

import { diagramSVG } from './diagram.js';
import { fit, LEVEL_B } from './progress.js';
import { decodeReport } from './report.js';
const $ = (id) => document.getElementById(id);
const app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PW_KEY = 'prepbuddy.admin';
let pw = sessionStorage.getItem(PW_KEY) || '';

async function adminApi(body) {
  const r = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-password': pw }, body: JSON.stringify(body) });
  let d = {}; try { d = await r.json(); } catch (e) {}
  if (!r.ok) { const e = new Error(d.error || `Server error ${r.status}`); e.status = r.status; throw e; }
  if (body.action === 'update' && body.id && body.changes) LOCAL.upd[body.id] = { t: Date.now(), c: { ...((LOCAL.upd[body.id] || {}).c || {}), ...body.changes } };
  if (body.action === 'remove' && body.id) LOCAL.gone[body.id] = Date.now();
  return d;
}
async function aiApi(path, body) {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-password': pw }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Server error ${r.status}`);
  return d;
}
// 19 Dec 2026 (Philip): a saved change shows straight away. The site's catalog only updates after the 1–2 minute
// redeploy, so changes saved from this page are laid over it until the live copy catches up (or 15 minutes pass).
const LOCAL = { upd: {}, gone: {} };
// 29 Dec 2026 (Philip: "I always need to pull down to refresh"): library files are read fresh from GitHub through the admin
// API, so what was just saved or approved shows at once; the site's own copy (updated 1-2 minutes after each change) is the
// fallback. Answers look like fetch() answers, so the pages didn't change.
async function libFetch(url, opts) {
  const path = String(url).split('?')[0];
  if (/\.txt$/.test(path)) return fetch(url, opts); // chapter text only changes when a book is added
  try { const d = await adminApi({ action: 'lib_read', path });
    if (!d.big) return { ok: !d.missing, status: d.missing ? 404 : 200, json: async () => JSON.parse(d.text), text: async () => d.text }; }
  catch (e) {}
  return fetch(url, opts);
}
async function catalog(withTrash) {
  const r = await libFetch(`library/catalog.json?t=${Date.now()}`, { cache: 'no-store' });
  const cat = r.ok ? await r.json() : [], now = Date.now();
  for (const [id, x] of Object.entries(LOCAL.upd)) { const b = cat.find((y) => y.id === id);
    if (!b || now - x.t > 15 * 60e3 || Object.entries(x.c).every(([k, v]) => JSON.stringify(b[k]) === JSON.stringify(v))) delete LOCAL.upd[id]; else Object.assign(b, x.c); }
  for (const [id, t] of Object.entries(LOCAL.gone)) if (now - t > 15 * 60e3 || !cat.some((y) => y.id === id)) delete LOCAL.gone[id];
  return cat.filter((b) => !LOCAL.gone[b.id] && (withTrash || !b.trashed)); // 29 Dec 2026: books in the Trash only show on the Trash page
}
const b64 = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const rand = (n, set = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') => Array.from({ length: n }, () => set[Math.floor(Math.random() * set.length)]).join('');

/* ---------- sign in ---------- */
function renderLogin(msg) {
  const tb = document.getElementById('admTabs'); if (tb) tb.remove(); closeSheet();
  app.innerHTML = `<header><h1 style="display:flex;align-items:center;gap:10px"><img src="/icons/logo.svg" width="32" height="32" alt="">PrepBuddy admin</h1></header>
  <form class="card" id="login">
    <h2>Sign in</h2>
    <label>Admin password<input type="password" id="pw" autocomplete="current-password" required></label>
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <button class="btn">Sign in</button>
    <p class="hint">The password is the ADMIN_PASSWORD you set in Vercel.</p>
  </form>`;
  $('pw').focus();
  $('login').onsubmit = async (e) => {
    e.preventDefault(); pw = $('pw').value;
    try {
      const r = aiCheck(await adminApi({ action: 'check' }));
      sessionStorage.setItem(PW_KEY, pw);
      if (!r.github) return renderLogin('Signed in, but GITHUB_TOKEN is not set in Vercel yet, so books can’t be published.');
      home();
    } catch (err) { pw = ''; renderLogin(err.status === 401 ? 'That password is not right.' : err.message); }
  };
}

/* ---------- the library ---------- */
// Admin sections, each with its own address (admin.html#families etc.), so Back and bookmarks work.
const NAV = [['overview', 'Overview'], ['families', 'Families'], ['updates', 'Weekly updates'], ['numbers', 'Numbers'], ['feedback', 'Feedback'], ['library', 'Library'], ['refs', 'References'], ['reports', 'Reports']];
const route = () => { const h = (location.hash || '').slice(1); if (h.startsWith('book/')) return 'library'; return h === 'pilot' ? 'overview' : NAV.some(([k]) => k === h) ? h : 'overview'; };
// 2 Jan 2027 (Philip: "when I load the questions in the admin side it's still the old version"): the admin page keeps what
// it loaded. When you come back to the tab (and every minute while it's open) it checks whether the book's questions or the
// app have changed; on a book page it reloads itself, and anywhere you might be mid-task it offers a one-tap refresh.
const FRESH = { v: null, busy: false };
async function freshVer() {
  const h = (location.hash || '').slice(1), id = h.startsWith('book/') ? decodeURIComponent(h.slice(5)) : '';
  let rev = '';
  if (id) { try { const r = await adminApi({ action: 'lib_read', path: 'library/catalog.json' }); const c = JSON.parse(r.text || '[]'); const b = c.find((x) => x.id === id); rev = b ? String(b.rev || '') : ''; } catch (e) { return null; } }
  let code = ''; try { const r = await fetch(`js/app.js?t=${Date.now()}`, { method: 'HEAD', cache: 'no-store' }); code = r.headers.get('etag') || r.headers.get('last-modified') || ''; } catch (e) {}
  return `${id}|${rev}|${code}`;
}
async function freshCheck() {
  if (FRESH.busy || document.hidden) return; FRESH.busy = true;
  try { const v = await freshVer(); if (!v) return;
    if (FRESH.v == null || FRESH.v.split('|')[0] !== v.split('|')[0]) { FRESH.v = v; return; } // first look, or another book
    if (v === FRESH.v) return;
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && String(document.activeElement.value || '').trim();
    const onBookPage = (location.hash || '').startsWith('#book/') && !!document.querySelector('.adm-hero');
    if (onBookPage && !typing) { location.reload(); return; }
    if (!document.getElementById('freshbar')) { const d = document.createElement('div'); d.id = 'freshbar';
      d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;z-index:9999;background:#1F2A55;color:#fff;border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;justify-content:space-between;box-shadow:0 6px 20px rgba(0,0,0,.25);font-size:15px';
      d.innerHTML = '<span>This book has changed. Load the latest version?</span><button style="background:#FFD23F;color:#1F2A55;border:0;border-radius:10px;padding:8px 14px;font-weight:800">Refresh</button>';
      d.querySelector('button').onclick = () => location.reload(); document.body.appendChild(d); }
  } finally { FRESH.busy = false; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) freshCheck(); });
setInterval(freshCheck, 60000); window.addEventListener('hashchange', () => { FRESH.v = null; setTimeout(freshCheck, 1500); }); setTimeout(freshCheck, 3000);
function home() { const h = (location.hash || '').slice(1); if (h.startsWith('fam/')) return renderFamily(decodeURIComponent(h.slice(4)));
  // 30 Dec 2026 (Philip: pulling down on a book threw him back to the library): a book page has its own address
  if (h.startsWith('job/')) return renderJob(decodeURIComponent(h.slice(4))); // 31 Dec 2026: a writing run's report by its address
  if (h.startsWith('book/')) { const id = decodeURIComponent(h.slice(5)); return catalog(true).then((c) => { const b = (c || []).find((x) => x.id === id); return b ? renderBook(b) : renderLibrary(); }).catch(() => renderLibrary()); } const r = route(); if (r === 'refs') return renderRefs(); if (r === 'library') return renderLibrary(); if (r === 'reports') return renderReports(); return renderPilot(null, r); }
const setHash = (h) => { if (location.hash !== h) { try { history.pushState(null, '', h); } catch (e) {} } };
window.addEventListener('popstate', () => { if (pw) home(); });
let navBadge = {};
// 18 Dec 2026 (Philip): on a phone the admin has a bottom tab bar (Home, Families, Library, Reports, More) instead of the
// sideways-scrolling top menu; More opens a sheet with the other sections and Sign out.
// 19 Dec 2026 (Philip): on a phone, a short drop-down (up to 14 choices) is shown as tappable chips instead; the
// real <select> stays (hidden) underneath, so every page's own code keeps working unchanged.
function chipSelects(root) {
  if (!window.matchMedia || !matchMedia('(max-width:720px)').matches) return;
  root.querySelectorAll('select:not([data-chipped]):not([multiple])').forEach((sel) => {
    const opts = [...sel.options].filter((o) => !o.hidden); if (!opts.length || opts.length > 14) return;
    sel.dataset.chipped = '1';
    const box = document.createElement('div'); box.className = 'chipsel';
    const draw = () => { box.innerHTML = opts.map((o) => `<button type="button" class="${o.value === sel.value ? 'on' : ''}" ${o.disabled ? 'disabled' : ''} data-v="${esc(o.value)}">${esc(o.textContent)}</button>`).join(''); };
    draw(); sel.style.display = 'none'; sel.after(box);
    box.onclick = (e) => { const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true })); draw(); };
    sel.addEventListener('change', draw);
  });
}
new MutationObserver(() => chipSelects(document.body)).observe(document.body, { childList: true, subtree: true });
function navTo(k) { closeSheet(); setHash('#' + k); if (k === 'refs') renderRefs(); else if (k === 'library') renderLibrary(); else if (k === 'reports') renderReports(); else renderPilot(null, k); }
const TABS = [['overview', '🏠', 'Home'], ['families', '👪', 'Families'], ['library', '📚', 'Library'], ['reports', '🚩', 'Reports'], ['more', '☰', 'More']];
const MORE = [['updates', '📰', 'Weekly updates'], ['numbers', '📈', 'Numbers'], ['feedback', '💬', 'Feedback'], ['refs', '📄', 'References']];
let tabOn = 'overview';
function tabsBar(active) {
  if (active) tabOn = MORE.some(([k]) => k === active) ? 'more' : active;
  let bar = document.getElementById('admTabs');
  if (!bar) { bar = document.createElement('nav'); bar.id = 'admTabs'; bar.className = 'adm-tabs'; bar.setAttribute('aria-label', 'Admin sections'); document.body.appendChild(bar); }
  const moreDot = MORE.some(([k]) => navBadge[k]);
  bar.innerHTML = TABS.map(([k, ic, l]) => `<button class="${k === tabOn ? 'on' : ''}" data-tab="${k}"><span aria-hidden="true">${ic}</span>${l}${k === 'more' ? (moreDot ? '<i class="dot"></i>' : '') : k !== 'families' && navBadge[k] ? `<i>${navBadge[k]}</i>` : ''}</button>`).join('');
  bar.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => (b.dataset.tab === 'more' ? openSheet() : navTo(b.dataset.tab))));
}
// 20 Dec 2026 (Philip): All the numbers, one section at a time: each card folds to its title; tap to open
function foldCards() {
  app.querySelectorAll('.adm-body > .card, .adm-body > .pl-grid > .card').forEach((c, i) => { const h = c.querySelector(':scope > h2'); if (!h || c.dataset.fold) return; c.dataset.fold = '1';
    const body = document.createElement('div'); body.className = 'fold-b'; [...c.childNodes].filter((n) => n !== h).forEach((n) => body.appendChild(n)); c.appendChild(body);
    const b = document.createElement('button'); b.className = 'fold-h'; b.innerHTML = `<span>${h.innerHTML}</span><i aria-hidden="true">›</i>`; h.replaceWith(b);
    const set = (on) => { body.hidden = !on; c.classList.toggle('fold-on', on); b.setAttribute('aria-expanded', on); }; set(i === 0); b.onclick = () => set(body.hidden); });
}
function closeSheet() { const x = document.getElementById('admSheet'); if (x) x.remove(); }
function openSheet() {
  closeSheet();
  const w = document.createElement('div'); w.id = 'admSheet';
  w.innerHTML = `<div class="adm-dim"></div><div class="adm-sheet" role="dialog" aria-label="More"><div class="adm-grab"></div>
    ${MORE.map(([k, ic, l]) => `<button class="adm-srow" data-go="${k}"><span aria-hidden="true">${ic}</span>${l}${navBadge[k] ? `<i>${navBadge[k]}</i>` : ''}<b>›</b></button>`).join('')}
    <button class="adm-srow red" data-go="out"><span aria-hidden="true">↩️</span>Sign out</button></div>`;
  document.body.appendChild(w);
  w.querySelector('.adm-dim').onclick = closeSheet;
  w.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { if (b.dataset.go === 'out') { closeSheet(); sessionStorage.removeItem(PW_KEY); pw = ''; PILOT = null; renderLogin(); } else navTo(b.dataset.go); }));
}
// The top bar every section shares: brand, the sections, sign out.
// 30 Dec 2026 (Philip: the AI account ran out of credit and everything failed quietly): a red banner on every admin page
let aiOut = null;
function aiBanner() { const B = app.querySelector('.adm-body'); if (!B) return; let el = document.getElementById('aibanner');
  if (!aiOut) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'aibanner'; B.prepend(el); }
  el.className = 'ai-banner'; el.innerHTML = `<b>AI credit has run out</b><span>Since ${new Date(aiOut).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Buddy and the children’s tutor can’t work until you top up in the Anthropic billing settings. This goes away by itself once it works again.</span>`; }
const aiCheck = (r) => { aiOut = (r && r.creditOutAt) || null; aiBanner(); return r; };
setInterval(() => { if (pw && !document.hidden) adminApi({ action: 'check' }).then(aiCheck).catch(() => {}); }, 120000);
function shell(active, body) {
  app.innerHTML = `<div class="adm-top"><a class="adm-brand" href="#overview" data-nav="overview"><img src="/icons/logo.svg" width="28" height="28" alt="">PrepBuddy <span>admin</span></a>
    <nav class="adm-nav" aria-label="Admin sections">${NAV.map(([k, l]) => `<a href="#${k}" data-nav="${k}" class="${k === active ? 'on' : ''}" ${k === active ? 'aria-current="page"' : ''}>${l}${navBadge[k] ? `<i>${navBadge[k]}</i>` : ''}</a>`).join('')}</nav>
    <button class="link adm-out" id="out">Sign out</button></div>
  <div class="adm-body">${body}</div>`;
  app.querySelectorAll('[data-nav]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); navTo(a.dataset.nav); }));
  tabsBar(active); aiBanner();
  $('out').onclick = () => { sessionStorage.removeItem(PW_KEY); pw = ''; PILOT = null; renderLogin(); };
  const cur = app.querySelector('.adm-nav .on'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  window.scrollTo(0, 0);
}
// Who can find a library book: hidden, every family, or only the families you tick.
async function whoDialog(book) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(20,28,60,.45);display:flex;align-items:center;justify-content:center;padding:16px';
  box.innerHTML = '<div class="card" style="max-width:560px;width:100%;max-height:88vh;overflow:auto;margin:0"><p class="hint">Loading families…</p></div>';
  document.body.appendChild(box);
  if (!PILOT) { try { PILOT = await adminApi({ action: 'pilot' }); PILOT.at = Date.now(); } catch (e) { box.remove(); return alert(e.message); } }
  const fams = (PILOT.families || []).slice().sort((a, b) => String(a.name || a.code).localeCompare(String(b.name || b.code)));
  const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const picked = new Set(Array.isArray(book.families) ? book.families.map(norm) : []);
  let mode = book.families === true ? 'all' : Array.isArray(book.families) ? 'some' : 'none';
  const draw = () => {
    box.firstChild.innerHTML = `<h2 style="margin-top:0">Who can find “${esc(book.title)}”?</h2>
      <div style="display:flex;flex-direction:column;gap:8px;margin:12px 0">${[['none', 'Hidden', 'No family can find it in the library.'], ['all', 'All families', 'Every family can find and add it.'], ['some', 'Only selected families', 'Only the families you tick below.']].map(([k, t, d]) => `<label style="display:flex;flex-direction:row;text-align:left;gap:10px;align-items:flex-start;justify-content:flex-start;margin:0;font-weight:400;padding:10px 12px;border:1px solid ${mode === k ? '#26357A' : '#DCE2EE'};border-radius:10px;cursor:pointer;background:${mode === k ? '#EEF1FB' : '#fff'}"><input type="radio" name="who" value="${k}" ${mode === k ? 'checked' : ''} style="margin-top:3px;width:auto;flex:none"><span><b>${t}</b><br><span class="hint" style="margin:0">${d}</span></span></label>`).join('')}</div>
      ${mode === 'some' ? (fams.length ? `<div style="display:flex;justify-content:space-between;align-items:center;margin:4px 0 6px"><b>Families (${picked.size} ticked)</b><span style="display:flex;gap:6px"><button class="link" id="w-all">Tick all</button><button class="link" id="w-none">Untick all</button></span></div>
        <div style="border:1px solid #DCE2EE;border-radius:10px;max-height:300px;overflow:auto;padding:4px">${fams.map((f) => `<label style="display:flex;flex-direction:row;text-align:left;justify-content:flex-start;margin:0;font-weight:400;gap:10px;align-items:center;padding:8px;cursor:pointer"><input style="width:auto;flex:none" type="checkbox" data-code="${esc(norm(f.code))}" ${picked.has(norm(f.code)) ? 'checked' : ''}><span><b>${esc(f.name || f.code)}</b> <span class="hint" style="margin:0">${esc(f.code)}${f.note ? ' · ' + esc(String(f.note).slice(0, 60)) : ''}</span></span></label>`).join('')}</div>`
        : '<p class="hint">No pilot families yet. Add families in the Families section first.</p>') : ''}
      ${mode !== 'none' ? `<p class="hint">Only do this if PrepBuddy has the right to share it with these families (an open licence, your own material, or the publisher’s permission). Licence on file: ${esc(book.licence || 'not set')}.</p>` : ''}
      <p class="hint">Families who already added the book keep their copy.</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px"><button class="btn ghost" id="w-cancel">Cancel</button><button class="btn" id="w-save">Save</button></div>`;
    box.querySelectorAll('input[name=who]').forEach((r) => (r.onchange = () => { mode = r.value; draw(); }));
    box.querySelectorAll('[data-code]').forEach((c) => (c.onchange = () => { c.checked ? picked.add(c.dataset.code) : picked.delete(c.dataset.code); draw(); }));
    const all = box.querySelector('#w-all'); if (all) all.onclick = () => { fams.forEach((f) => picked.add(norm(f.code))); draw(); };
    const none = box.querySelector('#w-none'); if (none) none.onclick = () => { picked.clear(); draw(); };
    box.querySelector('#w-cancel').onclick = () => box.remove();
    box.querySelector('#w-save').onclick = async (e) => {
      if (mode === 'some' && !picked.size) return alert('Tick at least one family, or choose Hidden.');
      const val = mode === 'all' ? true : mode === 'some' ? [...picked] : false;
      e.target.disabled = true; e.target.textContent = 'Saving…';
      try {
        await adminApi({ action: 'update', id: book.id, changes: { families: val } }); box.remove();
        renderBook(book, mode === 'all' ? `Every family can now find “${book.title}” (in about 1–2 minutes).` : mode === 'some' ? `${picked.size} famil${picked.size === 1 ? 'y' : 'ies'} can now find “${book.title}” (in about 1–2 minutes).` : `“${book.title}” is hidden from families (anyone who already added it keeps their copy).`);
      } catch (err) { alert(err.message); e.target.disabled = false; e.target.textContent = 'Save'; }
    };
  };
  draw();
  box.onclick = (e) => { if (e.target === box) box.remove(); };
}
async function renderLibrary(note) {
  setHash('#library');
  const cat = await catalog();
  // 18 Dec 2026 (Philip): one tidy card per book (tap to open its page); orange chips only when something waits for you
  const AB = (b) => (String(b.subject || b.title).match(/[A-Za-z]/g) || ['B']).slice(0, 3).join('').toUpperCase();
  const COL = ['#2F6BDE', '#1E7A50', '#8A4FD1', '#C2701A', '#55607E', '#B3261E', '#0E7C86'];
  const col = (b) => COL[[...String(b.subject || b.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COL.length];
  const fam = (b) => (b.starter ? '<span class="c g">All families</span>' : b.families === true ? '<span class="c g">All families</span>' : Array.isArray(b.families) ? `<span class="c">${b.families.length} famil${b.families.length === 1 ? 'y' : 'ies'}</span>` : '<span class="c">Hidden</span>');
  // 1 Jan 2027 (Philip): books in groups by school stage
  const grp = (b) => (/^\s*P\s*\d|primary/i.test(b.level || '') ? 'p' : /^\s*S\s*\d|secondary|DSE|IGCSE|GCSE|O.?level|A.?level/i.test(b.level || '') ? 's' : 'a');
  const LG = [['s', 'Secondary'], ['p', 'Primary'], ['a', 'Adult and other']];
  shell('library', `<header class="adm-hd"><h1>Library</h1><button class="btn" id="add">＋ Add a book</button></header>
  ${note ? `<div class="ok">${esc(note)}</div>` : ''}
  <div id="jobs"></div><div id="ingests"></div>
  ${LG.filter((g) => cat.some((b) => grp(b) === g[0])).map((g) => `<div class="adm-sec">${g[1]}</div><div class="adm-books">${cat.filter((b) => grp(b) === g[0]).map((b) => `<button class="adm-bk" data-open="${esc(b.id)}"><span class="cov" style="background:${col(b)}">${esc(AB(b))}</span>
    <span class="tx"><b>${esc(b.title)}</b><span class="m">${esc([b.level, `${(b.units || []).length} chapter${(b.units || []).length === 1 ? '' : 's'}`, b.starter ? 'starter' : ''].filter(Boolean).join(' · '))}</span>
    <span class="chips"><span class="c">${b.questionCount || 0} questions</span>${fam(b)}<span class="wait" data-wait="${esc(b.id)}"></span></span></span><span class="chev">›</span></button>`).join('')}</div>`).join('') || '<p class="muted">No books yet.</p>'}
  <button class="adm-bk adm-row1" id="supply"><span class="cov" style="background:#EEF1F6;color:#3A4566">📦</span><span class="tx"><b>Question supply</b><span class="m" id="supm">Which books are running low</span></span><span class="chev">›</span></button>
  <button class="adm-bk adm-row1" id="trash"><span class="cov" style="background:#EEF1F6;color:#3A4566">🗑️</span><span class="tx"><b>Trash</b><span class="m">Books you removed: restore or delete for good</span></span><span class="chev">›</span></button>
  <p class="hint">Changes go live in about 1–2 minutes. Families only find PrepBuddy’s starter books plus books set to “All families”, or to a list that includes theirs.</p>`);
  $('add').onclick = () => renderUpload();
  jobsCard(); ingestCards(cat); libBusy();
  $('supply').onclick = () => renderSupply(cat);
  $('trash').onclick = () => renderTrash();
  supplyRows(cat).then((rows) => { const low = rows.filter((r) => r.pct >= 0.5 || (r.days !== null && r.days <= 14) || r.review).length; if ($('supm') && low) { $('supm').textContent = `${low} need${low === 1 ? 's' : ''} attention`; $('supm').style.color = '#A1520A'; } }).catch(() => {});
  app.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => renderBook(cat.find((x) => x.id === b.dataset.open))));
  let total = 0;
  await Promise.all(cat.map(async (b) => { const st = await bookStatus(b, true); total += st.waiting; const el = app.querySelector(`[data-wait="${CSS.escape(b.id)}"]`); if (el) el.outerHTML = waitChips(st); }));
  navBadge.library = total; tabsBar();
}
// 30 Dec 2026: books being read on the server after an upload (see renderUpload)
// 30 Dec 2026 (Philip: "I don't see it, I'm not sure if it's working"): books Buddy is still setting up or improving get a
// label and go to the top of the list; it looks again every 30 seconds while the library is open
async function libBusy() {
  const r = await adminApi({ action: 'auto_summary' }).catch(() => null), list = app.querySelector('.adm-books'); if (!r || !list || location.hash !== '#library') return;
  const all = app.querySelectorAll('.adm-books');
  let any = false;
  for (const [id, x] of Object.entries(r.books || {})) { const btn = app.querySelector(`.adm-books [data-open="${CSS.escape(id)}"]`); if (!btn) continue;
    btn.querySelectorAll('.c.bz').forEach((e) => e.remove());
    const t = x.paused ? 'Paused: needs you' : x.busy ? (x.setup ? 'Buddy is setting this up' : 'Buddy is improving the questions') : '';
    if (t) { const c = document.createElement('span'); c.className = `c bz${x.paused ? ' pz' : ''}`; c.textContent = t; btn.querySelector('.chips').prepend(c); btn.parentNode.prepend(btn); }
    if (x.busy) any = true; }
  if (any && !list.dataset.t) { list.dataset.t = '1'; setTimeout(() => { if (app.querySelector('.adm-books') === list && all.length) { list.dataset.t = ''; libBusy(); } }, 30000); }
}
async function ingestCards(cat) {
  const r = await adminApi({ action: 'ingest_list' }).catch(() => null), box = $('ingests'); if (!r || !box) return;
  const S = { read: 'Reading the pages…', split: 'Finding the chapters and details…', setup: 'Publishing…' };
  const L = (r.list || []).filter((x) => x.stage !== 'done' || !cat.some((b) => b.id === x.bookId));
  box.innerHTML = L.map((x) => `<div class="card" style="padding:12px 14px">${x.stage === 'failed'
    ? `<b>Couldn’t read “${esc(x.fileName)}”</b><p class="hint" style="margin:4px 0 8px">${esc(x.err || '')}</p><div class="pl-row"><button class="btn small" data-ingre="${esc(x.uid)}">Try again</button><button class="btn ghost small" data-inghide="${esc(x.uid)}">Dismiss</button></div>`
    : x.stage === 'done' ? `<b>${esc(x.title || x.fileName)}</b><p class="hint" style="margin:4px 0 0">Published. It shows here in a minute or two; Buddy is already setting it up.</p>`
    : `<span class="st-pill">Buddy is working</span><b style="display:block;margin-top:6px">${esc(x.fileName)}</b><p class="hint" style="margin:2px 0 0">${S[x.stage] || 'Working…'}${x.pages ? ` · ${x.pages} pages` : ''} Nothing to do.</p>`}</div>`).join('');
  box.querySelectorAll('[data-ingre]').forEach((b) => (b.onclick = async () => { b.disabled = true; await adminApi({ action: 'ingest_run', uid: b.dataset.ingre, retry: true }).catch(() => {}); setTimeout(() => ingestCards(cat), 1500); }));
  box.querySelectorAll('[data-inghide]').forEach((b) => (b.onclick = async () => { b.closest('.card').remove(); await adminApi({ action: 'ingest_hide', uid: b.dataset.inghide }).catch(() => {}); }));
  if (L.some((x) => !['done', 'failed'].includes(x.stage)) && !box.dataset.t) { box.dataset.t = '1'; setTimeout(() => { if ($('ingests') === box) { box.dataset.t = ''; ingestCards(cat); } }, 20000); }
}
// What waits for the admin on a book: questions to review, skills to check, lessons to read.
const BSTAT = {};
async function bookStatus(b, fresh, live) {
  if (BSTAT[b.id] && !fresh) return BSTAT[b.id];
  const get = (f) => (live ? libFetch : fetch)(`library/${b.id}/${f}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})); // the list of books reads the site's copy; one book's page reads fresh
  const [q, sk, ls, sy] = await Promise.all([get('questions.json'), get('skills.json'), get('lessons.json'), get('style.json')]);
  const qs = Object.entries(q || {}).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => (Array.isArray(l) ? l : []));
  const us = b.units || [], has = (m, u) => m[u.id] && ((m[u.id].skills || m[u.id].steps || []).length);
  const okSk = us.filter((u) => has(sk, u) && !sk[u.id].pending);
  const st = { pending: qs.filter((x) => x.pending).length, approved: qs.filter((x) => !x.pending).length, units: us.length,
    skReview: us.filter((u) => has(sk, u) && sk[u.id].pending).length, skOk: okSk.length, skN: okSk.reduce((a, u) => a + sk[u.id].skills.length, 0),
    skEmpty: okSk.reduce((a, u) => a + sk[u.id].skills.filter((k) => !qs.some((x) => !x.pending && x.skill === k.id)).length, 0),
    lsReview: us.filter((u) => has(ls, u) && ls[u.id].pending).length, lsOk: us.filter((u) => has(ls, u) && !ls[u.id].pending).length };
  st.style = !(sy && ((sy.rules || []).length || (sy.layouts || []).length)) ? 'none' : sy.pending ? 'review' : 'ok'; st.styleN = ((sy && sy.rules) || []).length + ((sy && sy.layouts) || []).length;
  st.waiting = st.pending + st.skReview + st.lsReview + (st.style === 'review' ? 1 : 0);
  return (BSTAT[b.id] = st);
}
const waitChips = (st) => `${st.style === 'review' ? '<span class="c w">Style to check</span>' : ''}${st.pending ? `<span class="c w">${st.pending} to review</span>` : ''}${st.skReview ? '<span class="c w">Skills to check</span>' : ''}${st.lsReview ? `<span class="c w">${st.lsReview} lesson${st.lsReview === 1 ? '' : 's'} to read</span>` : ''}`;
// A book's own page: the main action, four tiles, then its settings.
async function renderBook(book, note) {
  if (!book) return renderLibrary();
  setHash('#book/' + encodeURIComponent(book.id));
  const cat = await catalog(), b = cat.find((x) => x.id === book.id) || book;
  const tile = (attr, ic, label, sub, badge) => `<button class="adm-tile" ${attr}>${badge ? `<i>${esc(badge)}</i>` : ''}<span aria-hidden="true">${ic}</span><b>${label}</b><small data-sub="${label}">${sub}</small></button>`;
  const who = b.starter ? 'All families (starter)' : b.families === true ? 'All families' : Array.isArray(b.families) ? `${b.families.length} famil${b.families.length === 1 ? 'y' : 'ies'}` : 'Hidden';
  // 29 Dec 2026 (Philip chose A: "an instruction manual, step one, step two"): the book's six steps after publishing,
  // ticked when done, the first one not done highlighted with its button, and what Buddy is still working on.
  let cov = null, working = [], ap = null, apLoaded = false;
  // 29 Dec 2026 (Philip chose A): while the autopilot runs, its progress; afterwards "Needs you" (only what Buddy wasn't sure about)
  const NEED = { nottaught: (n) => n.unsure ? `“${n.part}” (${n.t}): Buddy isn’t sure it’s taught${n.why ? `: ${n.why}` : ''}. For now it’s left out.` : `“${n.part}” (${n.t}): Buddy marked it not taught${n.why ? `: ${n.why}` : ''}.`,
    gap: (n) => n.unsure ? `“${n.part}” (${n.t}): Buddy couldn’t work out its key idea${n.why ? `: ${n.why}` : ''}.` : `“${n.part}” (${n.t}) has no key idea.`, goal: (n) => `${n.t}: the book’s Key learning “${n.q}” isn’t covered.`, noplan: (n) => `${n.t} has no chapter plan.`, short: (n) => `${n.t}: after ${n.rounds || 'several'} tries Buddy still couldn’t write enough clear questions for some key ideas.` };
  const NK = `prepbuddy.needok.${b.id}`, nOk = () => { try { return JSON.parse(localStorage.getItem(NK) || '[]'); } catch (e) { return []; } };
  const nKey = (n) => `${n.kind}|${n.u}|${n.part || n.q || ''}`;
  const live = (n) => { const r = cov && cov[n.u]; if (nOk().includes(nKey(n))) return false; if (!r || r.none) return true;
    if (n.kind === 'gap') return r.noIdea.some((x) => x.t === n.part); if (n.kind === 'short') return !r.c[3]; if (n.kind === 'goal') return !!(r.openG || []).some((g) => g.q === n.q);
    if (n.kind === 'nottaught') return r.S.some((x) => x.t === n.part && x.k !== 'teach'); return true; };
  const needsCard = () => { if (!ap || !ap.st) return ''; const N = (ap.st.needs || []).filter((n) => NEED[n.kind] && live(n));
    const items = [...N.map((n) => `<div class="cv-row">${'<i class="cv-d" style="background:#F2B94B"></i>'}<div style="flex:1;min-width:0">${esc(NEED[n.kind](n))}<div class="pl-row">${n.kind === 'nottaught' ? `<button class="btn ghost small" data-apok="${esc(nKey(n))}">Agree</button>` : ''}${n.kind === 'short' ? '<button class="btn ghost small" data-apcov="1">See what’s missing</button>' : `<button class="btn ghost small" data-applan="${esc(n.u)}">${n.kind === 'nottaught' ? 'It’s taught: fix it' : 'Fix it'}</button>`}</div></div></div>`),
      ...(ap.waiting ? [`<div class="cv-row"><i class="cv-d" style="background:#F2B94B"></i><div style="flex:1">${ap.waiting} question${ap.waiting === 1 ? '' : 's'} Buddy wasn’t sure about.<div class="pl-row"><button class="btn ghost small" data-review="${esc(b.id)}">Review them</button></div></div></div>`] : [])];
    const D = ap.st.decided || [], fixing = ap.st.stage === 'done' && !ap.st.fixedAt && (ap.st.needs || []).some((n) => (n.kind === 'gap' || n.kind === 'nottaught') && live(n));
    const dec = D.length ? `<div class="card"><h2 style="font-size:17px;margin:0 0 4px">Buddy decided (${D.length})</h2><p class="hint" style="margin:0 0 4px">Nothing to do. To change one, open its chapter plan.</p>${D.map((d) => `<div class="cv-row"><i class="cv-d" style="background:#2E9E6A"></i><div style="flex:1;min-width:0"><b>${esc(d.part)}</b>: ${d.what === 'not taught' ? 'not taught, left out' : d.what === 'linked' ? `already taught by “${esc(d.name)}”` : `added the key idea “${esc(d.name)}”`}${d.why ? `<div class="hint" style="margin:2px 0 0">${esc(d.why)}</div>` : ''}</div></div>`).join('')}</div>` : '';
    const fx = fixing ? '<div class="card"><p class="hint" style="margin:0">Buddy is reading the parts it wasn’t sure about. About a minute…</p></div>' : '';
    const tp = ap.st.topup, more = tp && !tp.done ? '<div class="card"><p class="hint" style="margin:0"><b>More practice:</b> Buddy is writing more questions in the background, aiming for 6 per key idea. Nothing to do; you can open the book now.</p></div>' : '';
    const Q = ap.st.quality, qRun = ap.st.qualityRun && Date.now() - ap.st.qualityRun < 15 * 60e3;
    const qc = Q ? `<div class="card"><h2 style="font-size:17px;margin:0 0 2px">Quality check: ${Q.overall != null ? `${Q.overall}% match with the book` : 'done'}</h2>
      <p class="hint" style="margin:0 0 6px">Answers right ${Q.acc ?? '–'}% · key ideas covered ${Q.cov ?? '–'}% · balance like the book ${Q.bal ?? '–'}% · book’s style ${Q.style ?? '–'}%</p>
      ${Q.removed || Q.review ? `<p class="hint" style="margin:0 0 6px">Buddy removed ${Q.removed} question${Q.removed === 1 ? '' : 's'}${Q.review ? ` and sent ${Q.review} to Review` : ''}.</p>` : ''}
      ${Q.level ? `<p class="hint" style="margin:0">${esc(Q.level)}</p>` : ''}${qRun ? '<p class="hint" style="margin:6px 0 0">Checking again…</p>' : ap.st.topup && !ap.st.topup.done ? '<p class="hint" style="margin:6px 0 0">Checked before the extra practice; Buddy checks again when it’s done.</p>' : ''}</div>`
      : qRun ? '<div class="card"><p class="hint" style="margin:0"><b>Quality check:</b> Buddy is checking every question against the book. A few minutes…</p></div>' : '';
    return qc + fx + more + (items.length && !fixing ? `<div class="card"><h2 style="font-size:17px;margin:0 0 4px">Needs you (${items.length})</h2><p class="hint" style="margin:0 0 4px">Only what Buddy isn’t sure about. Everything else it did itself.</p>${items.join('')}</div>` : '') + dec; };
  // 30 Dec 2026 (Philip chose A: "there should be a status at the top"): one card says what stage the book is at and whose turn it is
  let showAll = false, showQ = false, compact = null;
  const statusCard = (st) => { const a = ap.st, Q = a.quality, signed = b.starter || b.families === true || (Array.isArray(b.families) && b.families.length);
    const qRun = a.qualityRun && Date.now() - a.qualityRun < 15 * 60e3, fixing = a.stage === 'done' && !a.fixedAt && (a.needs || []).some((n) => (n.kind === 'gap' || n.kind === 'nottaught') && live(n));
    if (a.paused && (a.needs || []).some((x) => x.kind === 'plans')) // 1 Jan 2027 (Philip: "a 2-minute check" before any question is written)
      return `<div class="card" style="border:2px solid #F2B84B"><span class="st-pill">Paused · needs you</span><h2 style="font-size:19px;margin:8px 0 0">Check the key ideas</h2>
        <p class="hint" style="margin:6px 0 0">Buddy has listed what each chapter teaches. Every question will be aimed at these, so take 2 minutes: remove anything that can't be tested in the app (listening, speaking) and add anything missing.</p>
        <button class="btn ghost" id="apkeys" style="width:100%;margin-top:12px">Open the key ideas</button><button class="btn" id="apcont" style="width:100%;margin-top:8px">Looks right, carry on</button></div>`;
    if (a.paused) { const n = (a.needs || []).find((x) => x.kind === 'trial') || {};
      return `<div class="card" style="border:2px solid #F2B84B"><span class="st-pill">Paused · needs you</span><h2 style="font-size:19px;margin:8px 0 0">The trial chapter scored ${n.score ?? '–'}%</h2>
        <p class="hint" style="margin:6px 0 0">Buddy wrote “${esc(n.t || a.trial && a.trial.t || '')}” first and stopped before the other chapters, so the same problems aren’t repeated in all of them.${(n.why || []).length ? ` What it found: ${(n.why || []).map((w) => esc(w)).join('; ')}.` : ''}</p>
        <button class="btn" id="apcont" style="width:100%;margin-top:12px">Carry on with the other chapters</button><button class="btn ghost small" data-live1="${esc(b.id)}" style="width:100%;margin-top:8px">Try its questions first</button></div>`; }
    const S = !a.plansAt ? [1, 'Reading the book and planning the chapters', 'About 30 minutes left.']
      : a.trial && !a.trial.done && a.stage !== 'done' ? [2, a.restyle && a.restyle.left ? `Trial chapter: rewriting ${a.restyle.total} questions to read like the book` : a.trial.checking ? `Trial chapter: checking “${a.trial.t}”` : `Trial chapter: writing “${a.trial.t}” first`, 'The other chapters follow once it checks out. About 15 minutes.']
      : a.stage !== 'done' ? [2, a.questionsAt ? 'Writing the lessons' : a.round ? `Writing questions (filling gaps, round ${a.round})` : 'Writing the questions', 'About 20 minutes left.']
      : fixing ? [2, 'Reading the parts it wasn’t sure about', 'About a minute left.']
      : a.topup && !a.topup.done ? [2, 'Writing more practice questions', 'About 20 minutes left.']
      : a.restyle && a.restyle.left ? [3, `Rewriting ${a.restyle.total} questions to read like the book`, 'About 10 minutes left.']
      : qRun ? [3, 'Checking every question against the book', 'A few minutes left.']
      // 31 Dec 2026 (Philip: "it said step 5, then jumped back to writing"): between two of Buddy's steps nothing runs for a
      // moment; a step in the last 3 minutes means more is coming, so it isn't "your turn" yet
      : Date.now() - Math.max(a.touched || 0, ...(a.log || []).map((x) => (x && x.t) || 0)) < 3 * 60e3 ? [3, 'Finishing up: checking and filling gaps', 'A few minutes left.'] : [4, null, null];
    const bars = `<div class="st-bars">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < S[0] ? 'd' : i === S[0] ? 'n' : ''}"></i>`).join('')}</div><div class="st-lab"><span>Read</span><span>Plan</span><span>Write</span><span>Check</span><span>You</span></div>`;
    // 30 Dec 2026 (Philip: "I don't know if it's working or stuck"): Buddy's steps with their times
    const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), L = (a.log || []).filter((x) => x && x.m);
    const last = Math.max(a.touched || 0, ...L.map((x) => x.t || 0)), mins = last ? Math.floor((Date.now() - last) / 60e3) : null;
    const ago = mins == null ? '' : mins < 1 ? 'just now' : `${mins} min ago`;
    // 30 Dec 2026 (Philip: "I don't understand these steps"): each step with one plain sentence on what it means
    const STEP_WHY = [[/^Started/, 'Buddy began setting up this book.'],
      [/^Chapter plans approved/, 'Each chapter was split into its key ideas, with how many questions each one needs.'],
      [/^Decided /, 'Buddy settled the parts of the book it wasn’t sure about by itself.'],
      [/^Trial chapter: (?!writing)/, 'Buddy writes this one chapter first and checks it, before spending time on the rest.'],
      [/^Trial chapter, round/, 'Another batch for the trial chapter, for key ideas that still have too few questions.'],
      [/^Trial chapter written/, 'The trial chapter is written; now its questions are checked against the book.'],
      [/^Trial chapter passed/, 'The trial chapter scored well, so the other chapters are written the same way.'],
      [/^Trial chapter scored/, 'The trial chapter scored too low, so Buddy stopped. It needs you.'],
      [/^Automatic checks/, 'Plain checks on every question: graph answers against the graph, labels against the drawing, missing pictures, missing answers. Anything they can’t fix waits in To review.'],
  [/new questions? (written|kept)/, 'Questions added to the book. Each one was checked against the textbook first; “dropped” says why the others were thrown away.'],
      [/^Filling gaps/, 'More questions for key ideas that are still short.'],
      [/^Questions done/, 'Every chapter has its questions; next come the lessons.'],
      [/^Checking the questions/, 'Every question is checked against the textbook: right answers, coverage, balance and exam style.'],
      [/^(Check done|Quality check:)/, 'The score is ready. Wrong questions were removed; doubtful ones went to Review for you.'],
      [/^Fixing \d+ questions whose drawing/, 'Questions that named their drawing’s labels are rewritten so the child reads the drawing (or the drawing goes).'],
      [/^Adding \d+ easy and medium/, 'Short, plain questions so a child can start each key idea easily before the exam-style ones.'],
      [/^Easy and medium questions: every key idea/, 'Nothing to add: each key idea already starts with easy questions.'],
      [/^Fixing what the full evaluation found/, 'A one-off round: harder questions, fewer near-copies, every question linked to its key idea.'],
      [/^Removed \d+ near-duplicate/, 'Questions that were almost the same as another one were removed, so children don’t meet repeats.'],
      [/^Linking \d+ questions/, 'Questions not yet linked to a key idea are sorted into one, so coverage and balance count them.'],
      [/^Checking the questions waiting in Review/, 'Questions held back under the old, stricter rules are checked again with the current ones.'],
      [/^Review checked again/, 'The ones that passed are live now; only the ones still in doubt wait for you in Review.'],
      [/^Rewriting \d+ questions/, 'These questions don’t look enough like the exam, so they’re rewritten (for example with a diagram, or asking directly).'],
      [/^Restyled/, 'A batch of rewrites. “Kept as they were” means the rewrite failed its own check, so the original stayed.'],
      [/^More practice, round/, 'Extra questions so every key idea gets enough practice.'],
      [/^More practice: tried twice/, 'Buddy has tried twice to fill the short key ideas; it stops to save credit. Adding chapters starts it again.'],
      [/^More practice done/, 'Every key idea has enough practice now (or there was nothing new left to ask).'],
      [/^Writing more where/, 'Some questions were removed, so Buddy writes replacements.'],
      [/^Woke up/, 'Buddy had gone quiet, so it carried on from where it stopped.'],
      [/didn.t come back/, 'This check failed. The last score stays, and Buddy tries again later.'],
      [/part\(s\) of the check failed/, 'Part of the check failed; the score counts the rest.']];
    const why = (m) => (STEP_WHY.find(([re]) => re.test(m)) || [])[1] || '';
    const row = (x) => { const m = /^Started \d{4}-/.test(x.m) ? 'Started' : x.m, w = why(m); return `<li><span>${x.t ? hm(x.t) : ''}</span><div>${esc(m)}${w ? `<small>${esc(w)}</small>` : ''}</div></li>`; };
    const steps = (n, open) => { const R = L.slice().reverse(); if (!R.length) return '';
      return `<ul class="st-tl">${R.slice(0, n).map(row).join('')}</ul>${R.length > n ? `<details class="st-more"${open ? ' open' : ''}><summary>Show all steps</summary><ul class="st-tl">${R.slice(n).map(row).join('')}</ul></details>` : ''}`; };
    // 31 Dec 2026 (Philip: the real cost per book): measured from the AI's usage on this book's jobs, counted from 31 Dec 2026
    const costP = a.cost ? `<p class="hint" style="margin:6px 0 0"><b>Setup cost so far: US$${a.cost < 10 ? a.cost.toFixed(2) : a.cost.toFixed(1)}</b> · counted since 31 Dec</p>` : '';
    const score = costP + (Q && Q.overall != null ? `<p class="hint" style="margin:6px 0 0">Quality: answers right ${Q.acc ?? '–'}% · topics covered ${Q.cov ?? '–'}% · balance ${Q.bal ?? '–'}% · book’s style ${Q.style ?? '–'}%</p>${(Q.gaps || []).length ? `<p class="hint" style="margin:6px 0 0"><b>Style compared with the book${Q.styleFrom ? ` (${esc(Q.styleFrom)})` : ''}:</b></p><ul class="st-gaps">${Q.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}` : '');
    if (S[0] < 4) { const stuck = mins != null && mins >= 10;
      return `<div class="card"><span class="st-pill">Step ${S[0] + 1} of 5 · Buddy is working</span><h2 style="font-size:19px;margin:8px 0 0">${S[1]}</h2>${bars}
      ${stuck ? `<p class="st-act warn">No step for ${mins} min · last ${hm(last)}</p><button class="btn" id="apwake" style="width:100%;margin:4px 0 8px">Wake Buddy up</button>` : last ? `<p class="st-act">Active · last step ${ago} (${hm(last)})</p>` : ''}
      ${stuck ? '' : `<p class="hint" style="margin:6px 0 0">${S[2]} Nothing for you to do. You can leave this page.${signed ? ' The book is already open to families.' : ''}</p>`}${costP}${steps(5)}</div>`; }
    // 1 Jan 2027 (Philip: "this screen can be done better"): a finished, open book shows two small labels under its title and
    // a "Quality and cost" row; the full card only when that row is tapped
    if (signed && !showQ) { compact = { m: Q && Q.overall != null ? `${Q.overall}% match with the book` : '', sub: [Q && Q.acc != null && `Answers right ${Q.acc}%`, Q && Q.style != null && `style ${Q.style}%`, a.cost && `cost US$${a.cost < 10 ? a.cost.toFixed(2) : a.cost.toFixed(1)}`].filter(Boolean).join(' · ') || 'Details', last: L.length ? hm(last) : '' }; return ''; }
    if (signed) return `<div class="card"><span class="st-pill ok">Done · open to families</span><h2 style="font-size:19px;margin:8px 0 0">${Q && Q.overall != null ? `${Q.overall}% match with the book` : 'This book is live'}</h2>${score}${L.length ? `<details class="st-more"><summary>Buddy’s steps · last ${hm(last)}</summary>${steps(30)}</details>` : ''}</div>`;
    const nN = (a.needs || []).filter((n) => NEED[n.kind] && live(n)).length, T = [];
    if (ap.waiting) T.push([`Review ${ap.waiting} question${ap.waiting === 1 ? '' : 's'} Buddy wasn’t sure about`, `data-review="${esc(b.id)}"`, `Review ${ap.waiting} question${ap.waiting === 1 ? '' : 's'}`]);
    if (nN) T.push([`Check ${nN} thing${nN === 1 ? '' : 's'} Buddy wasn’t sure about`, 'id="stneeds"', `See ${nN === 1 ? 'it' : 'them'}`]);
    T.push(['Try a few questions on the child’s screen', `data-live1="${esc(b.id)}"`, 'Try the questions'], ['Open it to families', 'id="apopen"', 'Open it to families']);
    return `<div class="card" style="border:2px solid #1E7A50"><span class="st-pill ok">Step 5 of 5 · Your turn</span><h2 style="font-size:19px;margin:8px 0 0">Ready for you${Q && Q.overall != null ? `: ${Q.overall}% match with the book` : ''}</h2>${bars}${score}
      <ol class="st-todo">${T.map((t) => `<li>${t[0]}</li>`).join('')}</ol>
      <button class="btn" ${T[0][1]} style="width:100%;margin-top:6px;${T[0][1] === 'id="apopen"' ? 'background:#1E7A50' : ''}">${T[0][2]}</button>
      ${T[0][1] !== 'id="apopen"' ? '<button class="btn ghost small" id="apopen" style="width:100%;margin-top:8px">Open it to families now</button>' : ''}${L.length ? `<details class="st-more"><summary>Buddy’s steps · last ${hm(last)}</summary>${steps(30)}</details>` : ''}</div>`; };
  const apCard = () => { const a = ap.st, row = (ok, now, t, sub) => `<div class="bk-st" style="cursor:default;padding:9px 0"><span class="bk-n ${ok ? 'dn' : now ? 'nw' : ''}">${ok ? '✓' : now ? '…' : ''}</span><div style="flex:1"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
    const qNow = !!a.plansAt && !a.questionsAt;
    return `<div class="card"><h2 style="font-size:17px;margin:0">Buddy is setting this book up</h2><p class="hint" style="margin:2px 0 8px">Started ${new Date(a.t0).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Nothing to do: come back in about half an hour.</p>
      ${row(true, false, 'Chapters and headings read')}
      ${row(!!a.plansAt, !a.plansAt, 'Chapter plans made and checked')}
      ${row(ap.style, !ap.style, 'Book style read')}
      ${row(!!a.questionsAt, qNow, 'Questions', qNow ? (a.round ? `filling the gaps, round ${a.round}` : 'writing') : '')}
      ${row(ap.lessons >= (b.units || []).length, !!a.plansAt && ap.lessons < (b.units || []).length, 'Lessons', `${ap.lessons} of ${(b.units || []).length}`)}
      ${row(false, false, 'Ready for your sign-off')}</div>`; };
  const steps = (st) => { if (ap && ap.st && ap.st.stage !== 'done') return apCard() + needsCard();
    if (!st) return '<div class="card"><p class="hint" style="margin:0">Checking the steps…</p></div>';
    const U = st.units, open = b.starter || b.families === true || (Array.isArray(b.families) && b.families.length);
    const short = cov ? (b.units || []).filter((u) => { const r = cov[u.id]; return r && !r.none && !r.c[3]; }) : null, covDone = cov ? (b.units || []).filter((u) => cov[u.id] && cov[u.id].done).length : null;
    const L = [
      { t: 'Chapter plans', d: st.skOk === U && !st.skReview, sub: `${st.skOk} of ${U} chapter${U === 1 ? '' : 's'} approved${st.skReview ? ` · ${st.skReview} to check` : ''}`, why: 'Check each chapter’s parts and key ideas against the book, then approve it. Buddy then writes its lesson.', btn: ['data-skills', 'Open the chapter plans'] },
      { t: 'Book style', d: st.style === 'ok', sub: st.style === 'ok' ? `Approved: ${st.styleN} rules` : st.style === 'review' ? 'Read by Buddy, to check' : 'Not read yet', why: 'How this book writes its questions and answers. New questions follow it.', btn: ['data-bstyle', st.style === 'none' ? 'Read the style' : 'Check the style'] },
      { t: 'Write the questions', d: !!short && !short.length && st.approved > 0, sub: `${st.approved} approved${short && short.length ? ` · ${short.length} chapter${short.length === 1 ? '' : 's'} short` : ''}`, why: 'Buddy writes what each chapter is missing. Clear ones go live; the rest wait for you.', btn: ['data-stgap', short && short.length && st.approved ? `Fill the gaps in ${short.length === U ? 'all chapters' : `${short.length} chapter${short.length === 1 ? '' : 's'}`}` : 'Write questions'] },
      { t: 'Review', d: !st.pending && !st.lsReview && st.lsOk === U, sub: [st.pending && `${st.pending} question${st.pending === 1 ? '' : 's'} waiting`, st.lsReview && `${st.lsReview} lesson${st.lsReview === 1 ? '' : 's'} to read`, st.lsOk < U && !st.lsReview && `${U - st.lsOk} lesson${U - st.lsOk === 1 ? '' : 's'} not written yet`].filter(Boolean).join(' · ') || 'Nothing waiting', why: 'Questions Buddy wasn’t sure about, and the chapter lessons.', btn: st.pending ? ['data-review', 'Review the questions'] : ['data-lessons', 'Read the lessons'] },
      { t: 'Coverage', d: covDone === U, sub: cov ? `${covDone} of ${U} chapter${U === 1 ? '' : 's'} fully covered` : 'Checking…', why: 'Every part of the book has key ideas and enough questions.', btn: ['data-cover', 'Open Coverage'] },
      { t: 'Open it to families', d: !!open, sub: open ? who : 'Hidden from families', why: 'Choose who can find it.', btn: b.starter ? null : ['data-fam', 'Choose who can find it'] },
    ];
    const now = L.findIndex((x) => !x.d);
    const signed = b.starter || b.families === true || (Array.isArray(b.families) && b.families.length);
    // 29 Dec 2026 (Philip: "keep one final sign-off"): Buddy sets the book up, but only the admin opens it to families
    const signCard = false && ap && ap.st && ap.st.stage === 'done' && !signed ? ` // 30 Dec 2026: replaced by the status card at the top
      <div class="card" style="border:2px solid #1E7A50"><h2 style="font-size:17px;margin:0">Ready for your sign-off</h2>
      <p class="hint" style="margin:4px 0 8px">Buddy set this book up: ${(b.units || []).length} chapter${(b.units || []).length === 1 ? '' : 's'}, ${st.approved} questions live, ${ap.lessons} lesson${ap.lessons === 1 ? '' : 's'}${cov ? `, ${(b.units || []).filter((u) => cov[u.id] && cov[u.id].done).length} of ${(b.units || []).length} chapters fully covered` : ''}. Families can’t see it until you open it.</p>
      <p class="hint" style="margin:0 0 4px"><b>Before you open it:</b> clear “Needs you” below, glance at the chapter plans, and try a few questions on the child’s screen.</p>
      <div class="pl-row"><button class="btn ghost small" data-skills="${esc(b.id)}">Chapter plans</button><button class="btn ghost small" data-live1="${esc(b.id)}">Try the questions</button><button class="btn ghost small" data-lessons="${esc(b.id)}">Lessons</button></div>
      <button class="btn" id="apopen" style="width:100%;margin-top:12px;background:#1E7A50">Open it to families</button></div>` : '';
    return (ap && ap.st && ap.st.stage === 'done' ? `${signed ? '<div class="ok">✓ Buddy set this book up and you opened it to families.</div>' : ''}${signCard}${needsCard()}` : '') + `<div class="card bk-steps">${now < 0 ? '<p style="margin:0 0 6px"><b style="color:#1E7A50">✓ This book is ready.</b></p>' : `<p class="hint" style="margin:0 0 6px">Step ${now + 1} of ${L.length}. Tap any step to go to it.</p>`}
      ${working.length ? `<div class="bk-work"><b>Buddy is working:</b> ${working.map((w) => esc(w)).join(' · ')}. Wait for it before that step.</div>` : ''}
      ${apLoaded && (!ap || !ap.st) && now >= 0 ? `<div class="bk-work" style="background:#EEF2FB;color:#1C2551"><b>Let Buddy do the rest:</b> it approves the plans, writes the questions and lessons and fills the gaps; you check it and open it to families at the end. <button class="btn small" id="apgo" style="margin-top:6px">Set it up for me</button></div>` : ''}
      ${L.map((x, i) => `<div class="bk-st ${i === now ? 'now' : ''}" ${x.btn ? `${x.btn[0]}="${esc(b.id)}"` : ''} role="button" tabindex="0"><span class="bk-n ${x.d ? 'dn' : i === now ? 'nw' : ''}">${x.d ? '✓' : i + 1}</span><div style="flex:1;min-width:0"><b>${x.t}</b><small>${esc(x.sub)}</small>${i === now ? `<small style="margin-top:4px">${x.why}</small>${x.btn ? `<span class="btn" style="margin-top:8px;display:inline-block">${x.btn[1]}</span>` : ''}` : ''}</div>${i === now ? '' : '<b class="bk-go">›</b>'}</div>`).join('')}
    </div>`; };
  // 1 Jan 2027 (Philip: "once I click in, things are hard to find"): a finished book's page is one menu; Questions comes first
  const mrow = (attr, ic, t, sub, warn) => `<button class="adm-srow" ${attr}><span aria-hidden="true">${ic}</span><span style="flex:1;width:auto;text-align:left;font-size:inherit"><b>${t}</b><br><small style="color:${warn ? '#A1520A' : '#5A6380'}">${sub}</small></span><b>›</b></button>`;
  const bookMenu = (st) => `<div class="adm-list">
      ${mrow(`data-review="${esc(b.id)}"`, '❓', 'Questions', st ? `${st.approved} · pick by level or type, fix or delete${st.pending ? ` · <b>${st.pending} to review</b>` : ''}` : '…', st && st.pending)}
      ${mrow('id="bmtry"', '📱', 'Try it as a child', 'See the questions on the child’s screen')}
      ${mrow(`data-lessons="${esc(b.id)}"`, '📖', 'Lessons', !st ? '…' : `${st.lsOk} of ${st.units} approved${st.lsReview ? ' · <b>to read</b>' : ''}`, st && st.lsReview)}
      ${b.starter ? '' : mrow(`data-fam="${esc(b.id)}"`, '👀', 'Who can find it', esc(who))}
    </div>
    <div class="adm-list">${compact ? mrow('id="bmq"', '📊', 'Quality and cost', `${esc(compact.sub)}${compact.last ? ` · Buddy’s steps (last ${compact.last})` : ''}`) : ''}${compact ? mrow('id="bmwrite"', '✍️', 'Write more questions', 'Buddy adds practice where a key idea is short. Costs AI credit.') : ''}${mrow('id="bmore"', '⚙️', 'Settings', 'Chapter plans, coverage, style, drawings, chapters, title, Trash')}</div>`;
  const draw = (st) => {
    compact = null; const sc = ap && ap.st ? statusCard(st) : '';
    shell('library', `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Book</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}
    <div class="card adm-hero"><h2>${esc(b.title)}</h2><p class="hint" style="margin:4px 0 0">${esc([b.subject, b.level, `${(b.units || []).length} chapter${(b.units || []).length === 1 ? '' : 's'}`, `code ${b.code}`].filter(Boolean).join(' · '))}</p>${compact ? `<div class="chips" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px"><span class="c g">Open to families</span>${compact.m ? `<span class="c">${esc(compact.m)}</span>` : ''}</div>` : ''}</div>
    ${sc}${ap && ap.st && !showAll ? bookMenu(st) : `${steps(st)}
    <div class="adm-tiles">
      ${tile(`data-review="${esc(b.id)}"`, '❓', 'Questions', st ? `${st.approved} approved` : '…', st && st.pending ? `${st.pending} to review` : '')}
      ${tile(`data-skills="${esc(b.id)}"`, '🎯', 'Chapter plan', !st ? '…' : st.skOk ? `${st.skN} key ideas${st.skEmpty ? ` · ${st.skEmpty} with no questions` : ''}` : st.skReview ? 'Written, not checked' : 'Not written yet', st && st.skReview ? 'To check' : '')}
      ${tile(`data-cover="${esc(b.id)}"`, '✅', 'Coverage', 'Is every part covered?')}
      ${tile(`data-lessons="${esc(b.id)}"`, '📖', 'Lessons', !st ? '…' : `${st.lsOk} of ${st.units} approved`, st && st.lsReview ? 'To read' : '')}
    </div>
    <div class="adm-lab">Settings</div>
    <div class="adm-list">
      ${b.starter ? `<div class="adm-srow"><span aria-hidden="true">👀</span>Who can find it<em>${who}</em></div>` : `<button class="adm-srow" data-fam="${esc(b.id)}"><span aria-hidden="true">👀</span>Who can find it<em>${esc(who)}</em><b>›</b></button>`}
      <button class="adm-srow" id="bstyle"><span aria-hidden="true">🎨</span>Style of this book<em>${!st ? '…' : st.style === 'ok' ? `${st.styleN} rules` : st.style === 'review' ? '<b style="color:#A1520A;font-weight:600">To check</b>' : 'Not read yet'}</em><b>›</b></button>
      <button class="adm-srow" id="bdraw"><span aria-hidden="true">📐</span>Drawings in this book<b>›</b></button>
      <button class="adm-srow" id="bchaps"><span aria-hidden="true">📑</span>Chapters and practice pages<em>${(b.units || []).length}${(b.practice || []).length ? ` + ${(b.practice || []).length}` : ''}</em><b>›</b></button>
      <button class="adm-srow" data-isbn="${esc(b.id)}"><span aria-hidden="true">🏷️</span>ISBN codes<em>${esc(Array.isArray(b.isbn) && b.isbn.length ? b.isbn.join(', ') : 'none')}</em><b>›</b></button>
      <button class="adm-srow" data-edit="${esc(b.id)}"><span aria-hidden="true">✏️</span>Title, level, subject<b>›</b></button>
    </div>
    <div class="adm-list"><button class="adm-srow red" data-remove="${esc(b.id)}"><span aria-hidden="true">🗑️</span>Move to Trash</button></div>`}`);
    $('back').onclick = () => renderLibrary();
    if ($('bmore')) $('bmore').onclick = () => { showAll = true; draw(st); };
    if ($('bmq')) $('bmq').onclick = () => { showQ = true; draw(st); };
    if ($('bmwrite')) $('bmwrite').onclick = async (e) => { if (!confirm(`Ask Buddy to write more questions for “${b.title}” where a key idea is short? This costs AI credit; the new ones wait for your review.`)) return;
      const el = e.currentTarget; el.disabled = true; const r = await adminApi({ action: 'auto_topup', id: b.id, force: true }).catch((x) => ({ error: x.message }));
      el.querySelector('small').textContent = r && r.error ? `Couldn’t start: ${r.error}` : r && r.idle ? 'Nothing to add: every key idea has its share.' : 'Started: new questions will appear for review.'; };
    if ($('bmtry')) $('bmtry').onclick = () => renderReview(b, { all: true });
    if ($('apkeys')) $('apkeys').onclick = () => renderSkills(b);
    if ($('apcont')) $('apcont').onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Starting…'; try { const wasPlans = (ap.st.needs || []).some((n) => n.kind === 'plans'); await adminApi({ action: 'auto_continue', id: b.id }); ap.st.paused = null; ap.st.needs = (ap.st.needs || []).filter((n) => n.kind !== 'plans'); if (ap.st.trial && !wasPlans) ap.st.trial.done = Date.now(); draw(st); } catch (er) { alert(er.message); e.target.disabled = false; e.target.textContent = 'Carry on with the other chapters'; } };
    if ($('apwake')) $('apwake').onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Waking Buddy…'; const a2 = await adminApi({ action: 'auto_status', id: b.id, wake: 1 }).catch(() => null); if (a2 && a2.st) ap = a2; ap.st.touched = Date.now(); draw(st); };
    if ($('stneeds')) $('stneeds').onclick = () => { showAll = true; draw(st); const h = [...app.querySelectorAll('h2')].find((x) => /^Needs you/.test(x.textContent)); if (h) h.scrollIntoView({ block: 'start' }); };
    wireBookActs(cat, (n) => renderBook(b, n));
    if ($('bstyle')) $('bstyle').onclick = () => renderStyle(b);
    if ($('bdraw')) $('bdraw').onclick = () => renderDrawings(b);
    if ($('bchaps')) $('bchaps').onclick = () => renderBookChapters(b);
    app.querySelectorAll('[data-bstyle]').forEach((x) => (x.onclick = () => renderStyle(b)));
    app.querySelectorAll('[data-applan]').forEach((x) => (x.onclick = () => renderSkills(b, null, x.dataset.applan)));
    app.querySelectorAll('[data-apcov]').forEach((x) => (x.onclick = () => renderCoverage(b)));
    if ($('apopen')) $('apopen').onclick = async (e) => { if (!confirm(`Open “${b.title}” to all families?`)) return; e.target.disabled = true; e.target.textContent = 'Opening…';
      try { await adminApi({ action: 'update', id: b.id, changes: { families: true } }); b.families = true; redraw(st); } catch (er) { alert(er.message); e.target.disabled = false; e.target.textContent = 'Open it to families'; } };
    app.querySelectorAll('[data-live1]').forEach((x) => (x.onclick = () => renderReview(b, { all: true, live: true })));
    app.querySelectorAll('[data-apok]').forEach((x) => (x.onclick = () => { try { localStorage.setItem(NK, JSON.stringify([...nOk(), x.dataset.apok])); } catch (e) {} redraw(st); }));
    if ($('apgo')) $('apgo').onclick = async (e) => { if (!confirm('Buddy will approve the chapter plans, write the questions and lessons and fill the gaps by itself. You open the book to families at the end. Start?')) return;
      e.target.disabled = true; e.target.textContent = 'Starting…';
      try { const { job } = await adminApi({ action: 'auto_start', id: b.id }); saveJobs([...myJobs(), { job, id: b.id, title: `${b.title} · setting up`, t: Date.now() }]);
        if (!st || st.style === 'none') adminApi({ action: 'style_start', id: b.id, autopilot: true }).catch(() => {});
        ap = { st: { stage: 'plans', t0: Date.now(), needs: [] }, waiting: 0, lessons: 0, style: !!st && st.style !== 'none' }; redraw(st); }
      catch (er) { alert(er.message); e.target.disabled = false; e.target.textContent = 'Set it up for me'; } };
    app.querySelectorAll('[data-stgap]').forEach((x) => (x.onclick = () => { const ids = cov ? (b.units || []).filter((u) => cov[u.id] && !cov[u.id].none && !cov[u.id].c[3]).map((u) => u.id) : [];
      startJob(b, ids.length && st && st.approved ? { units: ids } : {}).catch((er) => { if (!er.cancelled) alert(`Couldn’t start: ${er.message}`); }); }));
  };
  draw(BSTAT[b.id] || null);
  const redraw = (st2) => { if (app.querySelector('.adm-hero')) { const y = window.scrollY; draw(st2); window.scrollTo(0, y); } };
  const st = await bookStatus(b, true, true); redraw(st);
  const jobs = myJobs().filter((j) => j.id === b.id && Date.now() - j.t < 6 * 3600e3);
  const [cd, js, apx] = await Promise.all([coverData(b).catch(() => null), Promise.all(jobs.map((j) => adminApi({ action: 'job_status', job: j.job }).catch(() => null))), adminApi({ action: 'auto_status', id: b.id }).catch(() => null)]);
  ap = apx && apx.st ? apx : null; apLoaded = true;
  if (cd) { cov = {}; for (const u of cd.units) cov[u.id] = cd.check(u); }
  // 30 Dec 2026: a book uploaded in the background before drawings were read from its PDF gets them now, once
  try { if (b.pagePics && !b.upload && !localStorage.getItem(`pb.fdesc2.${b.id}`)) { localStorage.setItem(`pb.fdesc2.${b.id}`, '1'); adminApi({ action: 'figs_describe', id: b.id }).catch(() => {}); } } catch (e) {}
  try { if (b.upload && !localStorage.getItem(`pb.idraw2.${b.id}`)) { localStorage.setItem(`pb.idraw2.${b.id}`, '1'); adminApi({ action: 'ingest_draw', id: b.id }).catch(() => {}); } } catch (e) {}
  // 29 Dec 2026: a book set up before Buddy decided parts itself: it does so now, once; then more practice (6 per key idea)
  if (ap && ap.st.stage === 'done' && !ap.st.topup /* 1 Jan 2027 (Philip): a finished book no longer tops itself up when opened; "Write more questions" does it */ && (ap.st.fixedAt || !(ap.st.needs || []).some((n) => n.kind === 'gap' || n.kind === 'nottaught'))) adminApi({ action: 'auto_topup', id: b.id }).catch(() => null);
  if (ap && ap.st.stage === 'done' && (!ap.st.quality || !ap.st.quality.v) /* 30 Dec 2026: a new checker version no longer re-checks every book on opening (it re-ran work and cost credit) */ && !(ap.st.qualityRun && Date.now() - ap.st.qualityRun < 15 * 60e3) && (ap.st.fixedAt || !(ap.st.needs || []).some((n) => n.kind === 'gap' || n.kind === 'nottaught'))) { ap.st.qualityRun = Date.now(); adminApi({ action: 'auto_quality', id: b.id }).catch(() => null); } // 30 Dec 2026
  if (ap && ap.st.stage === 'done' && !ap.st.fixedAt && (ap.st.needs || []).some((n) => n.kind === 'gap' || n.kind === 'nottaught'))
    adminApi({ action: 'auto_fix', id: b.id }).catch(() => null).then((r) => (ap.st.topup ? r : adminApi({ action: 'auto_topup', id: b.id }).catch(() => null))).then(async () => { const a2 = await adminApi({ action: 'auto_status', id: b.id }).catch(() => null); if (a2 && a2.st) { a2.st.fixedAt = a2.st.fixedAt || Date.now(); ap = a2; } const c2 = await coverData(b).catch(() => null); if (c2) { cov = {}; for (const u of c2.units) cov[u.id] = c2.check(u); } redraw(BSTAT[b.id] || st); });
  working = js.filter((x) => x && !x.merged).map((x) => String(x.title || 'a run').replace(/^.*?·\s*/, ''));
  redraw(st);
  // 30 Dec 2026: the status card updates itself every 20 seconds while this book is open (no pulling down)
  const here = location.hash, tick = setInterval(async () => { if (location.hash !== here || !app.querySelector('.adm-hero')) return clearInterval(tick);
    if (document.hidden) return; const a2 = await adminApi({ action: 'auto_status', id: b.id }).catch(() => null); if (a2 && a2.st && location.hash === here) { ap = a2; redraw(st); } }, 20000);
}
// 28 Dec 2026 (Philip): the drawings Buddy saw on each chapter's pages when the book was added: the ones it uses in new
// questions, and the ones the app can't draw yet (what to build next).
const DRAW_NAME = { atom: 'Electron diagrams', particles: 'Particle boxes', cell: 'Cell drawings', magnify: 'Magnification drawings', coord: 'Graphs on axes', flow: 'Chains, webs and cycles', venn: 'Venn diagrams', tree: 'Probability trees', circuit: 'Circuit diagrams', forces: 'Forces diagrams', ray: 'Ray diagrams', wave: 'Waves', energy: 'Energy profiles', boxplot: 'Box plots', magnet: 'Magnetic fields', bonding: 'Dot-and-cross diagrams', periodic: 'Periodic table', figure: 'Labelled drawings', moments: 'Beams and pivots', table: 'Tables', shape: 'Shapes and figures', bar: 'Bar graphs', line: 'Line graphs', pie: 'Pie charts', band: 'Band graphs', model: 'Bar models', numberline: 'Number lines', fraction: 'Fraction bars', clock: 'Clocks', measure: 'Measuring scales', dnl: 'Double number lines', column: 'Vertical sums', longdiv: 'Long division', solid: 'Solids', circle: 'Circles', placevalue: 'Place value charts', dotgrid: 'Dot grids' };
async function renderDrawings(b) {
  setHash('#library');
  shell('library', `<header class="adm-hd"><button class="adm-back" id="dback" aria-label="Back">‹</button><h1>Drawings</h1></header><div class="card"><p class="hint">Loading…</p></div>`);
  $('dback').onclick = () => renderBook(b);
  const dr = await libFetch(`library/${b.id}/drawings.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
  const fg = await libFetch(`library/${b.id}/figures.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({})); // 28 Dec 2026: the figures cut from the book
  const pc = (x) => `${Math.max(1, Math.round(100 * (Number(x) || 0)))}%`;
  const figRow = (u) => { const L = (fg[u.id] || []).filter((f) => f.table), P = (fg[u.id] || []).filter((f) => !f.table);
    const tbl = (md) => { const rows = String(md).split('\n').filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s\-:|]+\|\s*$/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      return `<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12.5px;margin:4px 0 10px">${rows.map((r, k) => `<tr>${r.map((c) => `<${k ? 'td' : 'th'} style="border:1px solid #DCE2EE;padding:4px 6px;text-align:left;vertical-align:top">${esc(c)}</${k ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`; };
    return (L.length ? `<p class="hint" style="margin:10px 0 6px"><b>Tables Buddy rewrote from the book (${L.length})</b></p>${L.map((f) => `<p style="margin:0 0 2px;font-size:13px"><b>${esc(f.what)}</b></p>${tbl(f.table)}`).join('')}` : '') +
      (P.length ? `<p class="hint" style="margin:10px 0 4px"><b>Pictures in the book (not shown in questions)</b></p>${P.map((f) => `<p style="margin:0 0 4px;font-size:13px">⬜ ${esc(f.what)} <span class="hint">· p.${f.page}</span></p>`).join('')}` : ''); };
  const rows = (b.units || []).map((u, i) => { const e = dr[u.id] || (fg[u.id] ? { uses: [], cant: [] } : null); if (!e) return '';
    return `<div class="card"><h2 style="font-size:16px">${i + 1}. ${esc(u.title)}</h2>
      ${(e.uses || []).length ? `<p class="hint" style="margin:6px 0 4px"><b>Buddy uses</b></p>${e.uses.map((x) => `<p style="margin:0 0 6px">✅ <b>${esc(DRAW_NAME[x.kind] || x.kind)}</b> · about ${pc(x.share)} of questions<br><span class="hint">${esc(x.what)}</span></p>`).join('')}` : ''}
      ${(e.cant || []).length ? `<p class="hint" style="margin:10px 0 4px"><b>Can’t draw yet</b></p>${e.cant.map((x) => `<p style="margin:0 0 6px">⬜ ${esc(x.what)} <span class="hint">· about ${pc(x.share)} of questions</span></p>`).join('')}` : ''}${figRow(u)}</div>`; }).join('');
  const cant = {}; Object.values(dr).forEach((e) => (e.cant || []).forEach((x) => { const k = x.what.toLowerCase(); cant[k] = cant[k] || { what: x.what, n: 0 }; cant[k].n++; }));
  const top = Object.values(cant).sort((a, c) => c.n - a.n).slice(0, 6);
  shell('library', `<header class="adm-hd"><button class="adm-back" id="dback" aria-label="Back">‹</button><h1>Drawings</h1></header>
    <div class="card"><h2>${esc(b.title)}</h2><p class="hint" style="margin:4px 0 0">${rows ? 'What Buddy saw on each chapter’s pages when the book was added: the kinds of drawing its questions use (new questions use the same kinds, in about the same share), and the tables Buddy rewrote cleanly from the book for questions to use.' : 'No notes yet. Buddy looks at the drawings when a book is added (from 28 Dec 2026); books added before then have none.'}</p>
    ${top.length ? `<p class="hint" style="margin:10px 0 4px"><b>Worth building next</b></p>${top.map((x) => `<p style="margin:0 0 4px">⬜ ${esc(x.what)}${x.n > 1 ? ` <span class="hint">· ${x.n} chapters</span>` : ''}</p>`).join('')}` : ''}</div>${rows}`);
  $('dback').onclick = () => renderBook(b);
}
// 29 Dec 2026 (Philip: "not very clear that it is ISBN code, and the way you import it is not very good"): a page for the
// book's ISBNs, one row each, with what they're for; any code is still allowed (18 Dec), a real ISBN is marked as one.
function isbnCheck(raw) { let d = String(raw || '').toUpperCase().replace(/[^0-9X]/g, '');
  if (d.length === 10) { let sum = 0; for (let i = 0; i < 10; i++) sum += (10 - i) * (d[i] === 'X' ? 10 : +d[i]); return !(sum % 11); }
  if (d.length !== 13 || /X/.test(d)) return false; let t = 0; for (let i = 0; i < 12; i++) t += (i % 2 ? 3 : 1) * +d[i]; return (10 - (t % 10)) % 10 === +d[12]; }
function renderIsbn(book, back) {
  setHash('#library');
  let list = [...(Array.isArray(book.isbn) ? book.isbn : book.isbn ? [book.isbn] : [])].map(String), dirty = false;
  const draw = (msg) => {
    shell('library', `<header class="adm-hd"><button class="adm-back" id="iback" aria-label="Back">‹</button><h1>ISBN codes</h1></header>
    ${msg ? `<div class="ok">${esc(msg)}</div>` : ''}
    <div class="card"><h2 style="font-size:17px">${esc(book.title)}</h2>
      <p class="hint" style="margin:6px 0 10px">A family adds this book by typing or scanning the ISBN on the back of their textbook. Add every ISBN this book should match: each volume, edition and workbook. Any other code (a test code) works too.</p>
      ${list.length ? list.map((c, i) => `<div class="cv-row" style="align-items:center"><div style="flex:1;min-width:0"><b style="font-variant-numeric:tabular-nums">${esc(c)}</b><div class="hint" style="margin:2px 0 0">${isbnCheck(c) ? '✓ A valid ISBN' : 'Not an ISBN: matched exactly as typed'}</div></div><button class="btn ghost small" data-idel="${i}" aria-label="Remove ${esc(c)}">Remove</button></div>`).join('') : '<p class="hint" style="margin:0 0 6px"><b>No codes yet</b>: families can’t find this book by ISBN.</p>'}
      <div style="display:flex;gap:8px;margin-top:12px"><input id="inew" inputmode="text" autocomplete="off" placeholder="e.g. 978-988-123-456-7" style="flex:1;min-width:0;font-size:16px;padding:10px 12px;border:1.5px solid #CBD2E6;border-radius:10px"><button class="btn" id="iadd">Add</button></div>
      <p class="hint" style="margin:6px 0 0">Spaces and dashes don’t matter. Paste several at once, separated with commas.</p>
      ${dirty ? '<button class="btn" id="isave" style="width:100%;margin-top:14px;background:#1E7A50">Save the codes</button>' : ''}
    </div>`);
    $('iback').onclick = () => { if (dirty && !confirm('Leave without saving the codes?')) return; back(); };
    const add = () => { const v = $('inew').value; const nw = v.split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean); if (!nw.length) return $('inew').focus();
      list = [...new Set([...list, ...nw])].slice(0, 50); dirty = true; draw(); };
    $('iadd').onclick = add; $('inew').onkeydown = (e) => { if (e.key === 'Enter') add(); };
    app.querySelectorAll('[data-idel]').forEach((x) => (x.onclick = () => { list.splice(Number(x.dataset.idel), 1); dirty = true; draw(); }));
    if ($('isave')) $('isave').onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Saving…';
      try { await adminApi({ action: 'update', id: book.id, changes: { isbn: list } }); book.isbn = list; dirty = false; draw(`Saved. Families can find it by ${list.length === 1 ? 'this code' : `these ${list.length} codes`} in about 1–2 minutes.`); }
      catch (er) { alert(er.message); e.target.disabled = false; e.target.textContent = 'Save the codes'; } };
  };
  draw();
}
// 29 Dec 2026 (Philip): a published book's chapters; one Buddy took for a chapter but which is really exercises can be
// turned into practice pages (the book's own questions, not a chapter)
function renderBookChapters(b, note) {
  setHash('#library');
  shell('library', `<header class="adm-hd"><button class="adm-back" id="cback" aria-label="Back">‹</button><h1>Chapters</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}
    <div class="card"><h2 style="font-size:17px">${esc(b.title)}</h2>
      <p class="hint" style="margin:4px 0 6px">If a “chapter” is really the book’s exercises or practice questions, turn it into practice pages: families stop seeing it as a chapter, the questions written for it are removed, and its own questions become examples for the chapters they test.</p>
      ${(b.units || []).map((u, i) => `<div class="cv-row" style="align-items:center"><div style="flex:1;min-width:0"><b>${i + 1}. ${esc(u.title)}</b>${u.startPage ? `<div class="hint" style="margin:2px 0 0">pp. ${u.startPage}–${u.endPage}</div>` : ''}</div><button class="btn ghost small" data-cren="${esc(u.id)}">Rename</button>${(b.units || []).length > 1 ? `<button class="btn ghost small" data-topr="${esc(u.id)}">Practice pages</button>` : ''}</div>`).join('')}
      ${(b.practice || []).length ? `<h3 style="margin:14px 0 4px;font-size:15px">Practice pages</h3>${b.practice.map((p) => `<div class="cv-row"><div>📝 <b>${esc(p.title)}</b>${p.startPage ? `<div class="hint" style="margin:2px 0 0">pp. ${p.startPage}–${p.endPage}</div>` : ''}</div></div>`).join('')}` : ''}
    </div>`);
  $('cback').onclick = () => renderBook(b);
  app.querySelectorAll('[data-cren]').forEach((x) => (x.onclick = async () => { const u = b.units.find((y) => y.id === x.dataset.cren); if (!u) return;
    const t = prompt('Chapter name, as printed in the book (e.g. “2 Cells and molecules of life”):', u.title); if (!t || !t.trim() || t.trim() === u.title) return;
    const units = b.units.map((y) => (y.id === u.id ? { ...y, title: t.trim().slice(0, 120) } : y));
    try { await adminApi({ action: 'update', id: b.id, changes: { units } }); b.units = units; renderBookChapters(b, `Renamed to “${t.trim()}”.`); } catch (er) { alert(er.message); } }));
  app.querySelectorAll('[data-topr]').forEach((x) => (x.onclick = async () => { const u = b.units.find((y) => y.id === x.dataset.topr); if (!u) return;
    if (!confirm(`Turn “${u.title}” into practice pages? It stops being a chapter, and the questions and lesson written for it are removed.`)) return;
    x.disabled = true; x.textContent = 'Moving…';
    try { const r = await adminApi({ action: 'to_practice', id: b.id, unit: u.id });
      b.units = b.units.filter((y) => y.id !== u.id); b.practice = [...(b.practice || []), { id: 'p', title: u.title, startPage: u.startPage, endPage: u.endPage }];
      LOCAL.upd[b.id] = { t: Date.now(), c: { ...((LOCAL.upd[b.id] || {}).c || {}), units: b.units, practice: b.practice } };
      if (r.job) saveJobs([...myJobs(), { job: r.job, id: b.id, title: `${b.title} · the book’s own questions`, t: Date.now() }]);
      renderBookChapters(b, `“${u.title}” is practice pages now${r.removed ? `; its ${r.removed} questions were removed` : ''}. Buddy is reading its questions and linking them to the chapters they test.`); }
    catch (er) { alert(er.message); x.disabled = false; x.textContent = 'Practice pages'; } }));
}
// 29 Dec 2026 (Philip: "put it in the trash, and delete it from the trash if I really want to; and a way to restore ones
// deleted before"): the Trash. Removed books keep their files; "Delete for good" deletes them, and even those can be brought
// back from the repository's history under "Deleted earlier".
async function renderTrash(note) {
  setHash('#library');
  shell('library', `<header class="adm-hd"><button class="adm-back" id="tback" aria-label="Back">‹</button><h1>Trash</h1></header><div class="card"><p class="hint">Loading…</p></div>`);
  $('tback').onclick = () => renderLibrary();
  const [cat, gone] = await Promise.all([catalog(true), adminApi({ action: 'removed_list' }).catch(() => ({ removed: [] }))]);
  const T = cat.filter((b) => b.trashed), R = gone.removed || [];
  const when = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
  shell('library', `<header class="adm-hd"><button class="adm-back" id="tback" aria-label="Back">‹</button><h1>Trash</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}
    <div class="card"><h2 style="font-size:17px">In the Trash</h2><p class="hint" style="margin:2px 0 6px">Families can’t find these. Everything is kept until you delete it for good.</p>
      ${T.length ? T.map((b) => `<div class="cv-row" style="align-items:center"><div style="flex:1;min-width:0"><b>${esc(b.title)}</b><div class="hint" style="margin:2px 0 0">${esc([b.level, `${(b.units || []).length} chapters`, `${b.questionCount || 0} questions`, `moved ${when(b.trashed)}`].filter(Boolean).join(' · '))}</div>
        <div class="pl-row"><button class="btn small" data-trest="${esc(b.id)}" style="background:#1E7A50">Restore</button><button class="btn ghost small" data-tdel="${esc(b.id)}" style="color:#B3261E">Delete for good</button></div></div></div>`).join('') : '<p class="hint" style="margin:0">The Trash is empty.</p>'}
    </div>
    ${R.length ? `<div class="card"><h2 style="font-size:17px">Deleted earlier</h2><p class="hint" style="margin:2px 0 6px">Books deleted for good can still be brought back, as they were when deleted.</p>
      ${R.map((r) => `<div class="cv-row" style="align-items:center"><div style="flex:1;min-width:0"><b>${esc(r.title || r.id)}</b><div class="hint" style="margin:2px 0 0">${esc([r.level, `deleted ${when(r.at)}`].filter(Boolean).join(' · '))}</div></div><button class="btn ghost small" data-trold="${esc(r.sha)}">Restore</button></div>`).join('')}</div>` : ''}`);
  $('tback').onclick = () => renderLibrary();
  app.querySelectorAll('[data-trest]').forEach((x) => (x.onclick = async () => { const b = T.find((y) => y.id === x.dataset.trest); x.disabled = true; x.textContent = 'Restoring…';
    try { await adminApi({ action: 'trash', id: b.id, on: false }); LOCAL.upd[b.id] = { t: Date.now(), c: { ...((LOCAL.upd[b.id] || {}).c || {}), trashed: undefined } }; delete LOCAL.upd[b.id]; renderTrash(`Restored “${b.title}”. Families can find it again in about 1–2 minutes (if it was open to them).`); }
    catch (er) { alert(er.message); x.disabled = false; x.textContent = 'Restore'; } }));
  app.querySelectorAll('[data-tdel]').forEach((x) => (x.onclick = async () => { const b = T.find((y) => y.id === x.dataset.tdel);
    if (!confirm(`Delete “${b.title}” for good? Its chapters, questions and lessons are deleted. (It can still be brought back from “Deleted earlier”.)`)) return;
    x.disabled = true; x.textContent = 'Deleting…';
    try { await adminApi({ action: 'remove', id: b.id }); renderTrash(`Deleted “${b.title}” for good.`); } catch (er) { alert(er.message); x.disabled = false; x.textContent = 'Delete for good'; } }));
  app.querySelectorAll('[data-trold]').forEach((x) => (x.onclick = async () => { x.disabled = true; x.textContent = 'Restoring…';
    try { const r = await adminApi({ action: 'restore_removed', sha: x.dataset.trold }); delete LOCAL.gone[r.id]; renderTrash(`Restored it with ${r.files} files. It’s back in the library as it was.`); }
    catch (er) { alert(er.message); x.disabled = false; x.textContent = 'Restore'; } }));
}
// pictures of the pages for a book published before they were kept: choose its PDF again
function addPagePictures(book, done) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/pdf';
  inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return;
    const box = document.createElement('div'); box.className = 'ok'; box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:84px;z-index:50'; document.body.appendChild(box);
    try { const pics = await pagePictures(f, book.pageCount, (n, N) => { box.textContent = `Making pictures of the pages: ${n} of ${N}…`; });
      const files = []; let k = 0;
      await Promise.all([0, 1, 2, 3].map(async () => { while (k < pics.length) { const p = pics[k++]; const { sha } = await adminApi({ action: 'blob', content: p.b64 }); files.push({ path: `library/${book.id}/pages/p${p.n}.jpg`, sha }); box.textContent = `Uploading the pages: ${files.length} of ${pics.length}…`; } }));
      await adminApi({ action: 'pages_save', id: book.id, files, n: pics.length });
      book.pagePics = pics.length; LOCAL.upd[book.id] = { t: Date.now(), c: { ...((LOCAL.upd[book.id] || {}).c || {}), pagePics: pics.length } };
      box.textContent = `Saved ${pics.length} page pictures. They show in about 1–2 minutes.`; setTimeout(() => box.remove(), 5000); done && done(); }
    catch (er) { box.remove(); alert(`Couldn’t save the pages: ${er.message}`); } };
  inp.click();
}
// The book page's buttons (the same actions the old Library list had).
function wireBookActs(cat, again) {
  const app2 = app;
  app2.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => renderDetails(cat.find((x) => x.id === b.dataset.edit), cat)));
  app2.querySelectorAll('[data-review]').forEach((b) => (b.onclick = () => renderBank(cat.find((x) => x.id === b.dataset.review))));
  app2.querySelectorAll('[data-cover]').forEach((b) => (b.onclick = () => renderCoverage(cat.find((x) => x.id === b.dataset.cover))));
  app2.querySelectorAll('[data-lessons]').forEach((b) => (b.onclick = () => renderLessons(cat.find((x) => x.id === b.dataset.lessons))));
  app2.querySelectorAll('[data-skills]').forEach((b) => (b.onclick = () => renderSkills(cat.find((x) => x.id === b.dataset.skills))));
  app2.querySelectorAll('[data-starter]').forEach((b) => (b.onclick = async () => {
    const book = cat.find((x) => x.id === b.dataset.starter);
    try { await startJob(book); } catch (e) { if (!e.cancelled) { again(); alert(`Couldn’t start writing questions: ${e.message}`); } }
  }));
  // Families only see books switched on here (and PrepBuddy's starter books). Only for books you have the right to share.
  app2.querySelectorAll('[data-fam]').forEach((b) => (b.onclick = () => whoDialog(cat.find((x) => x.id === b.dataset.fam))));
  // 16 Dec 2026: the ISBNs that find this book (families add books by ISBN only)
  app2.querySelectorAll('[data-isbn]').forEach((b) => (b.onclick = () => { const book = cat.find((x) => x.id === b.dataset.isbn); if (book) renderIsbn(book, () => again()); }));
  app2.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = async () => {
    const book = cat.find((x) => x.id === b.dataset.remove);
    if (!confirm(`Move “${book.title}” to the Trash? Families can’t find it there. You can restore it from the Trash any time.`)) return;
    b.disabled = true; b.textContent = 'Moving…';
    try { await adminApi({ action: 'trash', id: book.id, on: true }); LOCAL.upd[book.id] = { t: Date.now(), c: { ...((LOCAL.upd[book.id] || {}).c || {}), trashed: Date.now() } }; renderLibrary(`Moved “${book.title}” to the Trash.`); }
    catch (err) { alert(err.message); b.disabled = false; b.textContent = 'Move to Trash'; }
  }));
}


/* ---------- pilot families ----------
   Codes for the families testing PrepBuddy, and what each family's devices report: how often they practise,
   what they use, what goes wrong, and what they tell us. Data lives in the private pilot repo (PILOT_REPO). */
const FEATURE_NAMES = {
  practice: 'Practice sets', level_check: 'Level check', chapter_test: 'Chapter tests', mock_paper: 'Mock papers', worksheet: 'Printed worksheets', parent_report: 'Parent report',
  'ai:learn:lesson': 'Learn mode lessons', 'ai:learn': 'Learn mode: Buddy chat', 'ai:explain': 'Buddy on questions', 'ai:coach': 'Study coach / Ask Buddy', 'ai:mark': 'Written answers marked',
  'ai:homework:read': 'Homework help: photos read', 'ai:homework:chat': 'Homework help: chat', 'ai:homework:list': '默書: list from photo', 'ai:writing:mark': 'Writing marked', 'ai:writing:prompt': 'Writing: task written',
  'ai:writing:read': 'Writing: handwriting read', 'ai:speaking:mark': 'Speaking answers marked', 'ai:speaking:task': 'Speaking: topics', 'ai:notes': 'Revision notes', 'ai:report': 'Parent report link',
};
const fname = (k) => FEATURE_NAMES[k] || (k.startsWith('upsell:') ? `Hit plan limit: ${(typeof UPSELL_NAMES !== 'undefined' && UPSELL_NAMES[k.slice(7)]) || k.slice(7)}` : k.startsWith('screen:') ? `Screen: ${k.slice(7)}` : k);
const ago = (t) => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); if (m < 2) return 'just now'; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`; const d = Math.round(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`; };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// one family = every device that used its code
function mergeFamily(snaps) {
  const days = {}, fx = {}, books = new Map(); let last = 0, first = null, errs = [], counts = {}, names = new Set(), plans = new Set(), devices = [];
  const hours = Array(24).fill(0), wdays = Array(7).fill(0), modes = {}, usage = { usd: 0, calls: 0, by: {} }, why = {}, langs = new Set();
  let sess = [], streak = 0, best = 0, stars = null, pin = false, goal = null, consent = null, toured = null, learner = null, learnerAt = 0; const grades = new Set();
  for (const s of snaps) {
    devices.push({ device: s.device, name: s.name, ua: s.ua, synced: s.synced, last: s.last, inst: s.inst, keep: s.keep, ios: s.ios });
    if (s.name) names.add(s.name); if (s.plan) plans.add(s.plan); if (s.lang) langs.add(s.lang);
    last = Math.max(last, s.last || 0); if (s.first) first = first ? Math.min(first, s.first) : s.first;
    for (const d of s.days || []) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.d))) continue; const x = days[d.d] || (days[d.d] = { q: 0, g: 0, m: 0, min: 0 }); x.q += +d.q || 0; x.g += +d.g || 0; x.m += +d.m || 0; x.min += +d.min || 0; }
    for (const [k, v] of Object.entries(s.fx || {})) { const x = fx[k] || (fx[k] = { n: 0, last: 0 }); x.n += v.n; x.last = Math.max(x.last, v.last || 0); }
    for (const b of s.books || []) { const o = books.get(b.title); books.set(b.title, o ? { ...b, q: (o.q || 0) + (b.q || 0), pct: Math.max(o.pct || 0, b.pct || 0) } : b); }
    errs = errs.concat((s.errs || []).map((e) => ({ ...e, device: s.device })));
    for (const [k, v] of Object.entries(s.counts || {})) if (typeof v === 'number') counts[k] = (counts[k] || 0) + v;
    (s.hours || []).forEach((n, i) => (hours[i] += n || 0)); (s.wdays || []).forEach((n, i) => (wdays[i] += n || 0));
    for (const [k, v] of Object.entries(s.modes || {})) { const x = modes[k] || (modes[k] = { q: 0, g: 0, m: 0 }); x.q += v.q; x.g += v.g; x.m += v.m; }
    if (s.usage) { usage.usd += s.usage.usd || 0; usage.calls += s.usage.calls || 0; for (const [k, v] of Object.entries(s.usage.by || {})) { const x = usage.by[k] || (usage.by[k] = { n: 0, usd: 0 }); x.n += v.n || 0; x.usd += v.usd || 0; } }
    sess = sess.concat(s.sess || []);
    streak = Math.max(streak, s.streak || 0); best = Math.max(best, s.best || 0);
    if (s.stars) { stars = stars || { on: false, bal: 0, total: 0, redeemed: 0, rewards: 0, rushedQ: 0, capDays: 0, badges: 0 }; for (const k of ['bal', 'total', 'redeemed', 'rushedQ', 'capDays', 'badges']) stars[k] += s.stars[k] || 0; stars.rewards = Math.max(stars.rewards, s.stars.rewards || 0); stars.on = stars.on || !!s.stars.on; for (const [k, v] of Object.entries(s.stars.why || {})) why[k] = (why[k] || 0) + v; }
    if (s.parent && s.parent.pin) pin = true;
    if (s.consent && (!consent || s.consent.at < consent.at)) consent = s.consent; if (s.toured) toured = Math.max(toured || 0, s.toured);
    if (s.goal) goal = s.goal;
    if (s.learner && typeof s.learner === 'object' && (s.synced || s.at || 0) >= learnerAt) { learner = s.learner; learnerAt = s.synced || s.at || 0; }
    if (s.learner && s.learner.grade) grades.add(String(s.learner.grade)); // siblings: each child syncs as its own device
  }
  sess.sort((a, b) => a.t - b.t);
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  if (last < t0.getTime() - 864e5) streak = 0; // the streak broke since their last sync
  const sum = (n, from = 0) => { let q = 0, g = 0, m = 0, min = 0, act = 0; for (let i = from; i < from + n; i++) { const x = days[dayKey(t0.getTime() - i * 864e5)]; if (x) { q += x.q; g += x.g; m += x.m; min += x.min; act++; } } return { q, acc: m ? Math.round(100 * g / m) : null, min, act }; };
  const all = Object.values(days), actDays = all.length;
  const tot = all.reduce((o, x) => ({ q: o.q + x.q, g: o.g + x.g, m: o.m + x.m, min: o.min + x.min }), { q: 0, g: 0, m: 0, min: 0 });
  // came back in week 2: any activity 7–13 days after the first day (null while it's too early to tell)
  const f0 = first ? new Date(first).setHours(0, 0, 0, 0) : null;
  const wk2 = f0 === null ? null : (Date.now() - f0 < 7 * 864e5 ? null : Object.keys(days).some((k) => { const t = new Date(k + 'T00:00:00').getTime(); return t >= f0 + 7 * 864e5 && t < f0 + 14 * 864e5; }));
  if (stars) stars.why = why;
  return { days, fx, books: [...books.values()], last, first, errs: errs.sort((a, b) => b.t - a.t).slice(0, 12), counts, names: [...names], plans: [...plans], devices, w: sum(7), w2: sum(14), pw: sum(7, 7),
    hours, wdays, modes, usage, sess, streak, best, stars, pin, goal, consent, toured, learner, grades: [...grades].sort(), langs: [...langs], actDays, tot: { ...tot, acc: tot.m ? Math.round(100 * tot.g / tot.m) : null }, wk2,
    parentUse: (fx.parent_dashboard ? fx.parent_dashboard.n : 0) + (fx.parent_report ? fx.parent_report.n : 0) + (fx['ai:report'] ? fx['ai:report'].n : 0) };
}
const MODE_NAMES = { practice: 'Practice', '': 'Practice', spaced: 'Daily reviews', drill: 'Weak-spot drills', mistakes: 'Mistake book redo', dse: 'Chapter tests & DSE papers', mock: 'Mini mock tests', placement: 'Level check', units: 'Practice', unit: 'Practice', book: 'Practice' };
const money = (x) => (x >= 10 ? '$' + x.toFixed(0) : '$' + (x || 0).toFixed(2));
const pctOf = (a, b) => (b ? Math.round(100 * a / b) : 0);
// small horizontal bar list: [[label, value, note]]
const barList = (rows, fmt = (v) => v) => { const mx = Math.max(1, ...rows.map((r) => r[1])); return rows.length ? `<div class="pl-feats">${rows.map(([l, v, n]) => `<div><span>${esc(l)}</span><i style="width:${Math.max(2, Math.round(100 * v / mx))}%"></i><b>${fmt(v)}${n ? ` <small>${esc(n)}</small>` : ''}</b></div>`).join('')}</div>` : '<p class="muted" style="margin:0">Nothing yet.</p>'; };
// vertical mini bars: values with labels underneath
const colBars = (vals, labels, title = (i, v) => `${labels[i]}: ${v}`) => { const mx = Math.max(1, ...vals); return `<div class="pl-cols">${vals.map((v, i) => `<span title="${esc(title(i, v))}"><i style="height:${v ? Math.max(3, Math.round(70 * v / mx)) : 1}px" class="${v ? '' : 'none'}"></i><small>${esc(labels[i])}</small></span>`).join('')}</div>`; };

function pilotOverview(rows, fams) {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const T = t0.getTime(), D = 864e5;
  const started = rows.filter((r) => r.a.devices.length), withQ = rows.filter((r) => r.a.tot.q > 0);
  // funnel
  const elig = rows.filter((r) => r.a.wk2 !== null);
  const funnel = [
    ['Invited (family code made)', fams.length],
    ['Opened the app', started.length],
    ['Added a textbook', rows.filter((r) => r.a.books.length).length],
    ['Answered a question', withQ.length],
    ['Answered 50+ questions', rows.filter((r) => r.a.tot.q >= 50).length],
    ['Practised on 3+ different days', rows.filter((r) => r.a.actDays >= 3).length],
    ['Practised on 7+ different days', rows.filter((r) => r.a.actDays >= 7).length],
    ['Parent looked at the dashboard or report', rows.filter((r) => r.a.parentUse > 0).length],
  ];
  const wk2n = elig.filter((r) => r.a.wk2).length;
  // weekly trend, last 8 weeks (7-day blocks ending today)
  const weeks = Array.from({ length: 8 }, (_, w) => {
    let q = 0, g = 0, m = 0, min = 0; const act = new Set();
    rows.forEach((r, i) => { for (let d = 0; d < 7; d++) { const x = r.a.days[dayKey(T - (w * 7 + d) * D)]; if (x) { q += x.q; g += x.g; m += x.m; min += x.min; act.add(i); } } });
    const from = new Date(T - (w * 7 + 6) * D);
    return { label: w === 0 ? 'This week' : from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), q, min, act: act.size, acc: m ? Math.round(100 * g / m) : null };
  }).reverse();
  const firstWeek = weeks.findIndex((w) => w.q > 0); const wks = firstWeek < 0 ? weeks.slice(-1) : weeks.slice(firstWeek);
  // heatmap: families x last 28 days
  const hdays = Array.from({ length: 28 }, (_, i) => T - (27 - i) * D);
  const heat = rows.filter((r) => r.a.devices.length).map((r) => `<div class="hm-row"><span title="${esc(r.f.name)}">${esc(r.f.name)}</span>${hdays.map((t) => { const x = r.a.days[dayKey(t)]; const lv = !x ? 0 : x.min >= 30 ? 4 : x.min >= 15 ? 3 : x.min >= 5 ? 2 : 1; return `<i class="l${lv}" title="${dayKey(t)}: ${x ? `${x.min} min, ${x.q} questions` : 'nothing'}"></i>`; }).join('')}</div>`).join('');
  // study times
  const hours = Array(24).fill(0), wd = Array(7).fill(0);
  rows.forEach((r) => { r.a.hours.forEach((n, i) => (hours[i] += n)); r.a.wdays.forEach((n, i) => (wd[i] += n)); });
  // engagement per active day
  const actDays = rows.reduce((x, r) => x + r.a.actDays, 0), totMin = rows.reduce((x, r) => x + r.a.tot.min, 0), totQ = rows.reduce((x, r) => x + r.a.tot.q, 0);
  const totG = rows.reduce((x, r) => x + r.a.tot.g, 0), totM = rows.reduce((x, r) => x + r.a.tot.m, 0);
  // sessions
  const sess = rows.flatMap((r) => r.a.sess);
  const done = sess.filter((x) => !x.e);
  const avg = (xs, f) => (xs.length ? xs.reduce((a, x) => a + f(x), 0) / xs.length : 0);
  // modes
  const modes = {}; rows.forEach((r) => Object.entries(r.a.modes).forEach(([k, v]) => { const n = MODE_NAMES[k] || k; const x = modes[n] || (modes[n] = { q: 0, g: 0, m: 0, fam: 0 }); x.q += v.q; x.g += v.g; x.m += v.m; x.fam++; }));
  // subjects
  const subj = {}; rows.forEach((r) => r.a.books.forEach((b) => { const k = b.subject || 'Other'; const x = subj[k] || (subj[k] = { fam: new Set(), books: 0, q: 0, mast: [], acc: [] }); x.fam.add(r.f.code); x.books++; x.q += b.q || 0; if (b.pct !== null && b.pct !== undefined) x.mast.push(b.pct); if (b.acc !== null && b.acc !== undefined) x.acc.push(b.acc); }));
  const levels = {}; rows.forEach((r) => r.a.books.forEach((b) => { const k = b.level || 'Not set'; levels[k] = (levels[k] || 0) + 1; }));
  // stars
  const st = rows.map((r) => r.a.stars).filter(Boolean);
  const why = {}; st.forEach((x) => Object.entries(x.why || {}).forEach(([k, v]) => (why[k] = (why[k] || 0) + v)));
  const WHY = { set: 'Finished sets', score: 'Scored 80%+', fix: 'Fixed mistakes', reviews: 'Daily reviews', test: 'Chapter tests', goal: 'Weekly goals', badge: 'Badges', writing: 'Writing', speaking: 'Speaking', dictation: 'Dictation', 'dictation-perfect': 'Perfect dictation', lesson: 'Lessons', listening: 'Listening', 'level check': 'Level checks' };
  const rushedSets = sess.filter((x) => x.r).length;
  // AI cost
  const usd = rows.reduce((x, r) => x + r.a.usage.usd, 0), calls = rows.reduce((x, r) => x + r.a.usage.calls, 0);
  const byPath = {}; rows.forEach((r) => Object.entries(r.a.usage.by).forEach(([k, v]) => { const x = byPath[k] || (byPath[k] = { n: 0, usd: 0 }); x.n += v.n; x.usd += v.usd; }));
  const costWeek = rows.filter((r) => r.a.first && r.a.usage.usd).map((r) => r.a.usage.usd / Math.max(1, (Date.now() - r.a.first) / (7 * D)));
  // upgrade signals
  const ups = {}; rows.forEach((r) => Object.entries(r.a.fx).forEach(([k, v]) => { if (!k.startsWith('upsell:')) return; const x = ups[k.slice(7)] || (ups[k.slice(7)] = { fam: 0, n: 0 }); x.fam++; x.n += v.n; }));
  const plansSet = {}; rows.forEach((r) => { const p = r.f.plan || 'pro (default)'; plansSet[p] = (plansSet[p] || 0) + 1; });
  const dev = {}; rows.forEach((r) => r.a.devices.forEach((d) => (dev[d.ua || 'unknown'] = (dev[d.ua || 'unknown'] || 0) + 1)));
  const atRisk = rows.flatMap((r) => r.a.devices.filter((d) => d.ios && !d.inst).map(() => r.f.name));
  const lang = {}; rows.forEach((r) => r.a.langs.forEach((l) => (lang[l === 'zh' ? 'Chinese' : 'English'] = (lang[l === 'zh' ? 'Chinese' : 'English'] || 0) + 1)));
  const wkNow = weeks[weeks.length - 1], wkPrev = weeks[weeks.length - 2];
  const delta = (a, b) => (!b ? '' : a === b ? '<small class="same">same as last week</small>' : `<small class="${a > b ? 'up' : 'down'}">${a > b ? '▲' : '▼'} ${Math.abs(pctOf(a - b, b))}% vs last week</small>`);
  const card = (h, body, sub) => `<div class="card"><h2>${h}</h2>${sub ? `<p class="hint" style="margin:-4px 0 4px">${sub}</p>` : ''}${body}</div>`;
  const kv = (list) => `<div class="pl-kv">${list.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
  // 20 Dec 2026 (Philip): Home shows the 4 numbers that matter week to week; the rest fold away under "More numbers"
  return `
  <div class="pl-tiles">
    <div><b>${wkNow.act}<small class="of"> of ${started.length}</small></b><span>families active this week</span>${delta(wkNow.act, wkPrev.act)}</div>
    <div><b>${wkNow.q}</b><span>questions this week</span>${delta(wkNow.q, wkPrev.q)}</div>
    <div><b>${wkNow.min}</b><span>minutes this week</span>${delta(wkNow.min, wkPrev.min)}</div>
    <div><b>${rows.filter((r) => r.a.last && Date.now() - r.a.last > 4 * D).length}</b><span>gone quiet (4+ days)</span></div>
  </div>
  <details class="pl-moretiles"><summary>More numbers</summary><div class="pl-tiles">
    <div><b>${fams.length}</b><span>families invited</span></div>
    <div><b>${started.length}</b><span>opened the app</span></div>
    <div><b>${elig.length ? pctOf(wk2n, elig.length) + '%' : '–'}</b><span>came back in week 2${elig.length ? ` (${wk2n}/${elig.length})` : ''}</span></div>
    <div><b>${actDays ? Math.round(totMin / actDays) : '–'}</b><span>minutes per active day</span></div>
    ${(() => { const PK = progKids(rows), R = PK.filter((k) => k.p.s.some((x) => x.status !== 'building')), U = R.filter((k) => k.p.s.some((x) => x.status === 'rising')); return `<div><b>${R.length ? `${U.length}/${R.length}` : '–'}</b><span>getting stronger</span><small>${R.length ? 'children, in 1+ subject' : `accuracy ${totM ? pctOf(totG, totM) + '%' : '–'}`}</small></div>`; })()}
    <div><b>${money(usd)}</b><span>AI cost so far</span></div>
    <div><b>${costWeek.length ? money(avg(costWeek, (x) => x)) : '–'}</b><span>AI cost per family per week</span></div>
    <div><b>${rows.reduce((x, r) => x + r.a.errs.length, 0)}</b><span>errors seen</span></div>
  </div></details>
  <h2 class="pl-sec">Is it working?</h2>
  ${progCard(rows, card, kv)}
  <div class="pl-grid">${marksCard(rows, card, kv)}${card('Weekly updates to parents', (() => { const due = rows.filter((r) => r.f.phone && !(r.f.sent > Date.now() - 6 * D)), sent = rows.filter((r) => r.f.sent > Date.now() - 6 * D), noPh = rows.filter((r) => r.f.name !== '(not on the list)' && !r.f.phone);
    return kv1([['Sent in the last 6 days', `${sent.length} of ${rows.length}`], ['Due now', due.length ? `${due.length} <small>${due.map((r) => esc(r.f.name.replace(/\s*\(.*\)$/, ''))).join(', ')}</small>` : 'None'], ['No WhatsApp number yet', noPh.length ? `${noPh.length} <small>${noPh.map((r) => esc(r.f.name.replace(/\s*\(.*\)$/, ''))).join(', ')}</small>` : 'None']]) + '<p style="margin:10px 0 0"><a class="btn small" href="#updates" data-nav="updates">Open Weekly updates</a></p>'; })(), 'Parents hear how their child is doing every week, without opening the child’s device.')}</div>
  <h2 class="pl-sec">How it’s being used</h2>
  <div class="pl-grid">
    ${card('Getting started funnel', barList(funnel.map(([l, v]) => [l, v, `${pctOf(v, fams.length)}%`])), 'How far each family has got. The biggest drop is where to help.')}
    ${card('Week by week', `<div class="pl-tablewrap"><table class="pl-table pl-mini"><thead><tr><th>Week starting</th><th>Active families</th><th>Questions</th><th>Minutes</th><th>Accuracy</th></tr></thead><tbody>${wks.map((w) => `<tr><td>${w.label}</td><td>${w.act}</td><td>${w.q}</td><td>${w.min}</td><td>${w.acc === null ? '–' : w.acc + '%'}</td></tr>`).join('')}</tbody></table></div>`, 'Is usage holding up, and is accuracy going up?')}
  </div>
  ${card('Who practised when (last 4 weeks)', heat ? `<div class="hm">${heat}<div class="hm-row hm-key"><span></span>${hdays.map((t, i) => `<small>${i % 7 === 6 ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''}</small>`).join('')}</div></div><p class="hint" style="margin:6px 0 0">Darker = more minutes (1–4, 5–14, 15–29, 30+). Hover a square for details.</p>` : '<p class="muted" style="margin:0">No activity yet.</p>')}
  <div class="pl-grid">
    ${card('Time of day', colBars(hours, hours.map((_, i) => (i % 3 === 0 ? String(i) : '')), (i, v) => `${i}:00–${i + 1}:00: ${v} questions`), 'Questions answered by hour (the device’s clock).')}
    ${card('Day of the week', colBars([1, 2, 3, 4, 5, 6, 0].map((i) => wd[i]), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']), 'Questions answered by weekday.')}
  </div>
  <div class="pl-grid">
    ${card('Practice sessions', kv([
      ['Sets finished', done.length], ['Sets left early', `${sess.length - done.length} (${pctOf(sess.length - done.length, sess.length)}%)`],
      ['Average set', `${avg(done, (x) => x.n).toFixed(1)} questions · ${avg(done, (x) => x.min).toFixed(1)} min`], ['Average score', done.length ? Math.round(avg(done, (x) => x.p)) + '%' : '–'],
      ['Rushed sets (no stars)', `${rushedSets} (${pctOf(rushedSets, sess.length)}%)`], ['Chapter tests passed', `${done.filter((x) => x.ts && x.p >= 80).length} of ${done.filter((x) => x.ts).length}`],
      ['Questions per active day', actDays ? Math.round(totQ / actDays) : '–'], ['Longest streak', `${Math.max(0, ...rows.map((r) => r.a.best))} days`]]))}
    ${card('How they practise', barList(Object.entries(modes).sort((a, b) => b[1].q - a[1].q).map(([k, v]) => [k, v.q, `${v.m ? pctOf(v.g, v.m) + '% right' : ''} · ${v.fam} fam`])), 'Questions answered in each mode.')}
  </div>
  <div class="pl-grid">
    ${card('What’s being used', barList(Object.entries(rows.reduce((o, r) => { Object.entries(r.a.fx).forEach(([k, v]) => { if (k.startsWith('screen:') || k.startsWith('upsell:')) return; const x = o[k] || (o[k] = { fam: 0, n: 0 }); x.fam++; x.n += v.n; }); return o; }, {})).sort((a, b) => b[1].fam - a[1].fam || b[1].n - a[1].n).map(([k, v]) => [fname(k), v.fam, `famil${v.fam === 1 ? 'y' : 'ies'} · ${v.n}×`])) + (() => { const used = new Set(rows.flatMap((r) => Object.keys(r.a.fx))); const un = Object.keys(FEATURE_NAMES).filter((k) => !used.has(k)); return un.length && withQ.length ? `<p class="hint" style="margin:8px 0 0"><b>Not used by anyone yet:</b> ${un.map(fname).join(' · ')}</p>` : ''; })())}
    ${card('Other work done', kv([
      ['Lessons finished', rows.reduce((x, r) => x + (r.a.counts.learned || 0), 0)], ['Mistakes fixed', rows.reduce((x, r) => x + (r.a.counts.fixed || 0), 0)], ['Mistakes still open', rows.reduce((x, r) => x + (r.a.counts.mistakes || 0), 0)],
      ['Essays marked', rows.reduce((x, r) => x + (r.a.counts.writing || 0), 0)], ['Speaking answers', rows.reduce((x, r) => x + (r.a.counts.speaking || 0), 0)], ['Dictations', rows.reduce((x, r) => x + (r.a.counts.dictation || 0), 0)],
      ['Homework sessions', rows.reduce((x, r) => x + (r.a.counts.homework || 0), 0)], ['School tests planned', rows.reduce((x, r) => x + (r.a.counts.schoolTests || 0), 0)], ['Level checks', rows.reduce((x, r) => x + (r.a.counts.placement || 0), 0)],
      ['Weekly goal set', `${rows.filter((r) => r.a.goal).length} families`]]))}
  </div>
  <div class="pl-grid">
    ${card('Subjects', Object.keys(subj).length ? `<div class="pl-tablewrap"><table class="pl-table pl-mini"><thead><tr><th>Subject</th><th>Families</th><th>Books</th><th>Questions</th><th>Accuracy</th><th>Mastery</th></tr></thead><tbody>${Object.entries(subj).sort((a, b) => b[1].q - a[1].q).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.fam.size}</td><td>${v.books}</td><td>${v.q}</td><td>${v.acc.length ? Math.round(avg(v.acc, (x) => x)) + '%' : '–'}</td><td>${v.mast.length ? Math.round(avg(v.mast, (x) => x)) + '%' : '–'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">No books yet.</p>')}
    ${card('Year levels (books)', barList(Object.entries(levels).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, `book${v === 1 ? '' : 's'}`])))}
  </div>
  <h2 class="pl-sec">Costs and plans</h2>
  <div class="pl-grid">
    ${card('AI cost', kv([['Total so far', money(usd)], ['AI requests', calls], ['Per family so far', started.length ? money(usd / started.length) : '–'], ['Per family per week', costWeek.length ? money(avg(costWeek, (x) => x)) : '–'], ['Most expensive family', rows.length ? (() => { const r = rows.slice().sort((a, b) => b.a.usage.usd - a.a.usage.usd)[0]; return r.a.usage.usd ? `${esc(r.f.name)} · ${money(r.a.usage.usd)}` : '–'; })() : '–']]) + `<h3 class="pl-h3">By feature</h3>` + barList(Object.entries(byPath).sort((a, b) => b[1].usd - a[1].usd).map(([k, v]) => [k, v.usd, `${v.n} requests`]), money), 'From each device’s own record of AI use (US$). Use this to check plan prices cover the cost.')}
    ${spendCard(rows, card, kv)}
  </div>
  <div class="pl-grid">
    ${card('Upgrade signals', `${kv(Object.entries(plansSet).map(([k, v]) => [`Families on ${esc(k)}`, v]))}<h3 class="pl-h3">Plan limits hit</h3>${barList(Object.entries(ups).sort((a, b) => b[1].fam - a[1].fam).map(([k, v]) => [k, v.fam, `famil${v.fam === 1 ? 'y' : 'ies'} · ${v.n}×`]))}`, 'Put some families on Free or Plus (in the table below) to see which locked features they reach for.')}
    ${card('Stars and rewards', kv([
      ['Families with stars on', st.filter((x) => x.on).length], ['Stars earned', st.reduce((x, y) => x + y.total, 0)], ['Rewards redeemed', st.reduce((x, y) => x + y.redeemed, 0)],
      ['Families with rewards set up', st.filter((x) => x.rewards).length], ['Parent PIN set', `${rows.filter((r) => r.a.pin).length} families`], ['Days someone hit the 10-star cap', st.reduce((x, y) => x + y.capDays, 0)],
      ['Questions in rushed sets', st.reduce((x, y) => x + y.rushedQ, 0)], ['Badges won', st.reduce((x, y) => x + y.badges, 0)]]) + `<h3 class="pl-h3">Where stars come from</h3>` + barList(Object.entries(why).sort((a, b) => b[1] - a[1]).map(([k, v]) => [WHY[k] || k, v])), 'Rushed sets and cap hits show children chasing stars rather than learning.')}
  </div>
  <div class="pl-grid">
    ${card('Devices and language', (atRisk.length ? `<div class="err" style="margin:0 0 8px">${atRisk.length} iPhone/iPad device${atRisk.length > 1 ? 's' : ''} not on the Home Screen, so Safari may wipe their progress after a week away: ${esc([...new Set(atRisk)].join(', '))}</div>` : '') + kv([...Object.entries(dev).map(([k, v]) => [`On a ${esc(k)}`, `${v} device${v === 1 ? '' : 's'}`]), ...Object.entries(lang).map(([k, v]) => [`Using ${k}`, `${v} famil${v === 1 ? 'y' : 'ies'}`])]))}
  </div>`;
}


/* ---------- what the numbers mean ----------
   Plain-language reading of the pilot: each family gets a status, and the pilot gets a handful of findings
   (good / okay / watch) with what to do next, plus a ready-to-paste paragraph of evidence for funding applications.
   Thresholds are rules of thumb for a small pilot, stated on the page so they can be challenged. */
const UPSELL_NAMES = {q: 'More practice questions', written: 'More written questions', lesson: 'More lessons', buddy: 'More Buddy messages', books: 'More textbooks', test: 'Chapter tests', sched: 'School test planner', homework: 'Homework help', coach: 'Study coach', stars: 'Stars and rewards', report: 'Full parent report', writing: 'Writing marking', speaking: 'Speaking marking', mock: 'Mock papers', voice: 'Voice Buddy', parent: 'Parent dashboard', forecast: 'Exam forecast', hard: 'Hard questions', master: 'Master questions'};
const USD_HKD = 7.8, PLUS_HKD = 188, PRO_HKD = 298; // cheapest paid plan (Primary Plus) and dearest (Secondary Pro): see pricing.md
function famStatus(a, f) {
  const D = 864e5, now = Date.now();
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  if (!a.devices.length || !a.tot.q) return { k: 'none', label: 'Not started', tone: 'grey', why: a.devices.length ? 'Opened the app but hasn’t answered a question.' : 'Hasn’t opened the app yet.', act: 'Send a friendly reminder, or offer a 5-minute call to set it up together.' };
  const since = (now - (a.last || 0)) / D;
  const firstAgo = a.first ? (now - a.first) / D : 99;
  if (a.w.act >= 4 || a.w.min >= 90) return { k: 'power', label: 'Power user', tone: 'green', why: `Practised on ${a.w.act} days this week (${a.w.min} min).`, act: 'Ask for a short testimonial or a quote you can use, and what they’d pay for.' };
  if (a.w.act >= 2) return { k: 'regular', label: 'Regular', tone: 'green', why: `Practised on ${a.w.act} days this week (${a.w.min} min).`, act: 'Keep going. Ask the parent what would make it a daily habit.' };
  if (firstAgo < 7) return { k: 'new', label: 'Just started', tone: 'blue', why: `First used ${Math.max(1, Math.round(firstAgo))} day${Math.round(firstAgo) === 1 ? '' : 's'} ago.`, act: 'Check in after their first week: what did they like, what was confusing?' };
  if (since > 7 && a.actDays <= 2) return { k: 'tried', label: 'Tried it, stopped', tone: 'red', why: `Used it on ${a.actDays} day${a.actDays === 1 ? '' : 's'}, nothing for ${Math.round(since)} days.`, act: 'Ask what got in the way. This is the most useful feedback you can get.' };
  if (since > 7) return { k: 'drift', label: 'Drifting away', tone: 'red', why: `Was active on ${a.actDays} days, but nothing for ${Math.round(since)} days.`, act: 'Nudge the parent: a school test coming up is a good reason to come back.' };
  return { k: 'light', label: 'Occasional', tone: 'amber', why: `Only ${a.w.act} day${a.w.act === 1 ? '' : 's'} this week (${a.w.min} min).`, act: 'Suggest a fixed time each day (e.g. 15 min after dinner) and setting a weekly goal.' };
}
// accuracy early vs late: first half of a family's active days against the second half (4+ active days)
function accTrend(a) {
  const ds = Object.keys(a.days).sort().map((k) => a.days[k]).filter((x) => x.m);
  if (ds.length < 4) return null;
  const h = Math.floor(ds.length / 2), sum = (xs) => xs.reduce((o, x) => [o[0] + x.g, o[1] + x.m], [0, 0]);
  const [g1, m1] = sum(ds.slice(0, h)), [g2, m2] = sum(ds.slice(-h));
  return { from: Math.round(100 * g1 / m1), to: Math.round(100 * g2 / m2), g1, m1, g2, m2 };
}
function pilotInsights(rows, fams) {
  const D = 864e5;
  const st = rows.map((r) => ({ r, s: famStatus(r.a, r.f) }));
  const by = (k) => st.filter((x) => x.s.k === k);
  const started = rows.filter((r) => r.a.tot.q > 0), invited = fams.length;
  const activeNow = st.filter((x) => ['power', 'regular'].includes(x.s.k));
  const elig = rows.filter((r) => r.a.wk2 !== null), back = elig.filter((r) => r.a.wk2);
  // minutes per week for families who've practised in the last 14 days
  const recent = rows.filter((r) => r.a.w2.act > 0);
  const minWk = recent.length ? Math.round(recent.reduce((x, r) => x + r.a.w2.min, 0) / recent.length / 2) : 0;
  const daysWk = recent.length ? recent.reduce((x, r) => x + r.a.w2.act, 0) / recent.length / 2 : 0;
  // learning
  const tr = rows.map((r) => accTrend(r.a)).filter(Boolean);
  const agg = tr.reduce((o, t) => [o[0] + t.g1, o[1] + t.m1, o[2] + t.g2, o[3] + t.m2], [0, 0, 0, 0]);
  const accFrom = agg[1] ? Math.round(100 * agg[0] / agg[1]) : null, accTo = agg[3] ? Math.round(100 * agg[2] / agg[3]) : null;
  const improved = tr.filter((t) => t.to - t.from >= 5).length;
  const fixed = rows.reduce((x, r) => x + (r.a.counts.fixed || 0), 0), open = rows.reduce((x, r) => x + (r.a.counts.mistakes || 0), 0);
  const mastery = rows.flatMap((r) => r.a.books.filter((b) => b.pct !== null && b.pct !== undefined && (b.q || 0) > 0).map((b) => b.pct));
  // parents
  const parents = started.filter((r) => r.a.parentUse > 0 || r.a.pin).length;
  // features: share of started families using each
  const fx = {}; started.forEach((r) => Object.entries(r.a.fx).forEach(([k, v]) => { if (k.startsWith('screen:') || k.startsWith('upsell:') || !v.n) return; (fx[k] = fx[k] || { fam: 0, n: 0 }); fx[k].fam++; fx[k].n += v.n; }));
  const topF = Object.entries(fx).sort((a, b) => b[1].fam - a[1].fam || b[1].n - a[1].n);
  const loved = topF.filter(([, v]) => v.n / Math.max(1, v.fam) >= 3).slice(0, 3).map(([k]) => esc(fname(k)));
  const unused = Object.keys(FEATURE_NAMES).filter((k) => !fx[k]).map(fname);
  // when
  const hours = Array(24).fill(0); rows.forEach((r) => r.a.hours.forEach((n, i) => (hours[i] += n)));
  const totH = hours.reduce((a, b) => a + b, 0);
  const peak = totH ? hours.indexOf(Math.max(...hours)) : null;
  const evening = totH ? Math.round(100 * hours.slice(18, 23).reduce((a, b) => a + b, 0) / totH) : 0;
  const late = totH ? Math.round(100 * (hours.slice(23).reduce((a, b) => a + b, 0) + hours.slice(0, 5).reduce((a, b) => a + b, 0)) / totH) : 0;
  // money: AI cost per active family per month, in HKD
  const costs = rows.filter((r) => r.a.usage.usd > 0 && r.a.first).map((r) => (r.a.usage.usd * USD_HKD) / Math.max(1, (Date.now() - r.a.first) / (30 * D)));
  const costMo = costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null, costMax = costs.length ? Math.max(...costs) : null;
  // upgrades
  const ups = {}; rows.forEach((r) => Object.entries(r.a.fx).forEach(([k, v]) => { if (k.startsWith('upsell:') && v.n) ups[k.slice(7)] = (ups[k.slice(7)] || 0) + 1; }));
  const onLow = rows.filter((r) => r.f.plan === 'free' || r.f.plan === 'plus').length;
  // stars
  const sess = rows.flatMap((r) => r.a.sess), rushed = sess.filter((x) => x.r).length;
  const errs = rows.reduce((x, r) => x + r.a.errs.length, 0);
  const pilotStart = Math.min(...rows.map((r) => r.a.first || Infinity), ...fams.map((f) => f.created || Infinity));
  const days = isFinite(pilotStart) ? Math.max(1, Math.round((Date.now() - pilotStart) / D)) : 0;
  const pct = (a, b) => (b ? Math.round(100 * a / b) : 0);
  const tone = (v, good, ok) => (v === null ? 'grey' : v >= good ? 'green' : v >= ok ? 'amber' : 'red');
  const F = [];
  const noConsent = rows.filter((r) => r.a.devices.length && !r.a.consent);
  if (!started.length) {
    F.push(['grey', 'Waiting for the first family', 'Nothing to read yet. Findings appear here once families start practising.', 'Make sure every family has their code and has added PrepBuddy to their Home Screen.']);
  } else {
    const act = pct(started.length, invited);
    F.push([tone(act, 80, 50), `${started.length} of ${invited} families have started (${act}%)`, act >= 80 ? 'Getting families going isn’t the problem.' : 'A big share of invited families haven’t answered a single question. That usually means setup friction (finding the code, adding a book), not lack of interest.', act >= 80 ? 'Focus on keeping them.' : `Message the ${invited - started.length} who haven’t started and offer to set it up with them.`]);
    const reg = pct(activeNow.length, started.length);
    F.push([tone(reg, 60, 35), `${activeNow.length} of ${started.length} are using it regularly this week`, `“Regularly” means 2+ days in the last 7. ${reg >= 60 ? 'That’s a strong sign it’s becoming a habit.' : reg >= 35 ? 'Some families have a habit, others dip in and out.' : 'Most families aren’t coming back often yet.'}`, reg >= 60 ? 'Ask regular families why it works for them, and use their words in your pitch.' : 'Look at the “Drifting” and “Occasional” families below and ask what got in the way.']);
    if (elig.length) { const w2 = pct(back.length, elig.length); F.push([tone(w2, 60, 40), `${w2}% came back in their second week (${back.length} of ${elig.length})`, `Week-2 return is the earliest sign of whether a learning app sticks. ${w2 >= 60 ? 'Above 60% is very good for a new app.' : w2 >= 40 ? 'Between 40 and 60% is typical; there’s room to improve.' : 'Under 40% means most families try it once and leave.'}`, w2 >= 60 ? 'Keep measuring as more families pass day 7.' : 'Add a reason to return: reminders, the weekly goal, a school test countdown.']); }
    if (recent.length) F.push([tone(minWk, 60, 30), `Active families practise about ${minWk} min a week (${daysWk.toFixed(1)} days)`, `For comparison, one tuition lesson is 60–90 minutes a week. ${minWk >= 60 ? 'PrepBuddy is getting as much time as a weekly tutor.' : minWk >= 30 ? 'Real use, but less than a weekly lesson.' : 'Usage is light so far.'}`, minWk >= 60 ? 'Use this in your pitch: same time as a weekly tutor, at a fraction of the price.' : 'Suggest 15 minutes a day; a weekly goal and stars help.']);
    // Learning outcome: the "getting stronger" levels (allow for harder questions) when there's enough data; raw accuracy otherwise.
    const PK = progKids(rows), pReady = PK.filter((k) => k.p.s.some((x) => x.status !== 'building')), pUp = pReady.filter((k) => k.p.s.some((x) => x.status === 'rising'));
    const pFlat = pUp.filter((k) => { const t = pctTrend(k.sn); return t && t[1] <= t[0] + 0.03; }).length, pDown = pReady.filter((k) => k.p.s.some((x) => x.status === 'dipping') && !k.p.s.some((x) => x.status === 'rising'));
    if (pReady.length) F.push([pUp.length >= pReady.length / 2 ? 'green' : pUp.length ? 'amber' : 'grey', `${pUp.length} of ${pReady.length} children are getting stronger in at least one subject`,
      `Level allows for questions getting harder, from first tries only.${pUp.length ? ` ${pFlat} of the ${pUp.length} got stronger even though their % of marks stayed flat or fell: the harder-questions effect.` : ''}${pDown.length ? ` ${pDown.length} ha${pDown.length === 1 ? 's' : 've'} a subject slipping and none getting stronger: ${pDown.map((k) => esc(k.fam.replace(/\s*\(.*\)$/, ''))).join(', ')}.` : ''} Details: Numbers → Getting stronger.`,
      pUp.length ? 'This is your learning-outcome evidence. Check it lines up with school marks before quoting it publicly.' : 'Look at what the steady and slipping children are practising (next steps are in their weekly update).']);
    else if (tr.length) F.push([accTo - accFrom >= 5 ? 'green' : accTo - accFrom >= -3 ? 'amber' : 'red', `Accuracy went from ${accFrom}% to ${accTo}% (${tr.length} famil${tr.length === 1 ? 'y' : 'ies'} with 4+ active days)`, `Compares each student’s first active days with their latest. ${improved} of ${tr.length} improved by 5 points or more. Questions get harder as students improve, so a steady score can still mean progress; mastery is the better long-term measure${mastery.length ? ` (average mastery so far: ${Math.round(mastery.reduce((a, b) => a + b, 0) / mastery.length)}%)` : ''}.`, accTo - accFrom >= -3 ? 'This is your learning-outcome evidence. Collect more weeks before quoting it publicly.' : 'Scores dropped: check whether questions got harder too quickly for these students. Don’t quote this yet.']);
    else F.push(['grey', 'Too early to measure learning gains', 'Needs students with at least 4 active days to compare their early and recent accuracy.', 'Check again after the first week or two.']);
    if (fixed + open) F.push([tone(pct(fixed, fixed + open), 40, 20), `${fixed} mistakes fixed, ${open} still open (${pct(fixed, fixed + open)}% fixed)`, 'Students coming back to get wrong answers right is the core learning loop.', pct(fixed, fixed + open) >= 40 ? 'Good. Mention the mistake book in your pitch.' : 'Students aren’t revisiting mistakes much. Make the Mistake book more visible in Today’s plan.']);
    F.push([tone(pct(parents, started.length), 50, 25), `Parents involved in ${parents} of ${started.length} families`, 'Counts families where a parent set the PIN or opened the dashboard or weekly report. Parents are your buyers; their engagement predicts who will pay.', pct(parents, started.length) >= 50 ? 'Ask these parents what they’d pay and which plan they’d choose.' : 'Show parents the dashboard on day one; it’s your strongest selling point.']);
    if (topF.length) F.push(['blue', `Most used: ${topF.slice(0, 3).map(([k]) => esc(fname(k))).join(', ')}`, `${loved.length ? `Used again and again: ${loved.join(', ')}. ` : ''}${unused.length ? `Nobody has tried: ${unused.slice(0, 5).join(', ')}${unused.length > 5 ? ` and ${unused.length - 5} more` : ''}.` : 'Every feature has been tried.'}`, 'Features nobody touches either need to be easier to find or can wait.']);
    if (peak !== null) F.push(['blue', `Peak study time is ${peak}:00–${peak + 1}:00`, `${evening}% of questions are answered between 6 and 11pm${late >= 10 ? `, and ${late}% late at night (11pm–5am)` : ''}. This is after school and homework time, when a tutor isn’t available.`, late >= 10 ? 'Late-night use may worry parents; consider a bedtime reminder.' : 'Send reminders around 7pm.']);
    { const M = marksStats(rows), due = rows.filter((r) => r.f.phone && !(r.f.sent > Date.now() - 6 * D)), noPhone = rows.filter((r) => r.f.name !== '(not on the list)' && !r.f.phone);
      if (started.length) F.push([M.withBase >= started.length * 0.7 ? 'green' : 'amber', `School marks before PrepBuddy: ${M.withBase} of ${M.kids || started.length} children`, `${M.pairs ? `${M.pairs} also have later results: average change ${M.avg > 0 ? '+' : ''}${M.avg.toFixed(1)} points (${M.up} improved, ${M.down} lower).` : 'No later results yet: first-term exams (Dec–Jan) give the first.'}`, M.withBase >= started.length * 0.7 ? 'After each exam, remind parents to add the new marks (Parent dashboard → School results).' : 'Ask the remaining parents to tap “Add marks” on Today this week, while last term’s results are easy to find.']);
      F.push([due.length ? 'amber' : 'green', due.length ? `${due.length} weekly update${due.length > 1 ? 's' : ''} to send` : 'Weekly updates are up to date', `${due.length ? `Not sent in 6+ days: ${due.map((r) => esc(r.f.name.replace(/\s*\(.*\)$/, ''))).join(', ')}. ` : ''}${noPhone.length ? `${noPhone.length} famil${noPhone.length > 1 ? 'ies have' : 'y has'} no WhatsApp number yet.` : ''}`, 'Weekly updates → Open in WhatsApp, every Sunday evening.']); }
    if (costMo !== null) { const m = Math.round(100 * (1 - costMo / PLUS_HKD)); F.push([costMo <= PLUS_HKD * 0.3 ? 'green' : costMo <= PLUS_HKD * 0.6 ? 'amber' : 'red', `AI costs about HK$${costMo.toFixed(costMo < 10 ? 1 : 0)} per family a month`, `Against the cheapest plan (Primary Plus, HK$${PLUS_HKD}), that leaves about ${m}% gross margin (Secondary Pro at HK$${PRO_HKD}: ${Math.round(100 * (1 - costMo / PRO_HKD))}%). The heaviest family costs HK$${costMax.toFixed(0)}/month. Early use includes one-off costs (writing questions for a new book), so this should fall.`, costMo <= PLUS_HKD * 0.3 ? 'Healthy unit economics: quote this in the business-model section.' : 'Watch the heaviest families and consider tighter fair-use limits.']); }
    if (onLow) F.push([Object.keys(ups).length ? 'blue' : 'grey', Object.keys(ups).length ? `Families on Free/Plus reached for: ${Object.entries(ups).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(UPSELL_NAMES[k] || k)} (${v} famil${v === 1 ? 'y' : 'ies'})`).join(', ')}` : 'No upgrade signals yet', 'Taps on locked features show what people would pay for.', 'Make the most-tapped feature the headline of the paid plan.']);
    else F.push(['grey', 'No upgrade data yet', 'Every family is on Pro, so nobody ever hits a locked feature.', 'Put 2–3 families on Free and 2–3 on Plus from the table.']);
    if (sess.length >= 10) F.push([tone(100 - pct(rushed, sess.length), 90, 80), `${pct(rushed, sess.length)}% of sets were rushed`, 'Rushed = answering multiple choice in under 4 seconds a question, usually to farm stars.', pct(rushed, sess.length) > 10 ? 'Talk to those families about stars; consider turning stars off for them.' : 'Students are taking the questions seriously.']);
    if (noConsent.length) F.push(['amber', `${noConsent.length} famil${noConsent.length === 1 ? 'y hasn’t' : 'ies haven’t'} agreed to the privacy note yet`, `Families who opened an older version get the consent screen next time they open the app. Until a parent agrees, nothing new is sent. ${noConsent.map((r) => esc(r.f.name)).join(', ')}.`, 'If they’re active, ask a parent to open the app and tap “Agree and continue”.']);
    if (errs) F.push(['red', `${errs} app error${errs === 1 ? '' : 's'} recorded`, 'Errors can stop a family using a feature. Check “Problems” in the family cards.', 'Send the error text to Claude to fix.']);
  }
  // CCMF-ready paragraph
  const ccmf = started.length ? `In a ${days}-day closed pilot, ${invited} Hong Kong families were invited to use PrepBuddy; ${started.length} started (${pct(started.length, invited)}%) and together answered ${rows.reduce((x, r) => x + r.a.tot.q, 0).toLocaleString('en-GB')} questions over ${Math.round(rows.reduce((x, r) => x + r.a.tot.min, 0) / 60)} hours of study. ${elig.length ? `${pct(back.length, elig.length)}% of families came back in their second week. ` : ''}${recent.length ? `Active students practised about ${minWk} minutes a week, mostly between 6 and 11pm when no tutor is available. ` : ''}${(() => { const PK = progKids(rows), R = PK.filter((k) => k.p.s.some((x) => x.status !== 'building')), U = R.filter((k) => k.p.s.some((x) => x.status === 'rising'));
    return R.length ? `${U.length} of ${R.length} students with three or more weeks of practice measurably got stronger in at least one subject, on a level measure that allows for questions getting harder as they improve. ` : tr.length && accTo > accFrom ? `Among students with four or more active days, accuracy rose from ${accFrom}% to ${accTo}%, even as questions adapted to their level. ` : ''; })()}${(() => { const M = marksStats(rows); return M.pairs >= 3 ? `Parents reported school marks before and after: across ${M.pairs} students, an average change of ${M.avg > 0 ? '+' : ''}${M.avg.toFixed(1)} points. ` : ''; })()}${fixed ? `Students went back and fixed ${fixed.toLocaleString('en-GB')} mistakes. ` : ''}${parents ? `Parents in ${parents} of ${started.length} families followed progress through the parent dashboard or weekly report. ` : ''}${costMo !== null ? `The AI cost is about HK$${costMo.toFixed(0)} per family per month, against a planned price of HK$${PLUS_HKD}–${PRO_HKD}.` : ''}` : '';
  const seg = [['power', 'Power users'], ['regular', 'Regular'], ['new', 'Just started'], ['light', 'Occasional'], ['drift', 'Drifting away'], ['tried', 'Tried it, stopped'], ['none', 'Not started']];
  const icon = { green: '●', amber: '●', red: '●', blue: '●', grey: '○' };
  return `<div class="card pl-ins"><h2>What it means</h2>
    <div class="ins-segs">${seg.map(([k, l]) => { const xs = by(k); return `<div class="ins-seg ${xs.length ? '' : 'zero'}"><b>${xs.length}</b><span>${l}</span><small>${xs.map((x) => esc(x.r.f.name.replace(/\s*\(.*\)$/, ''))).join(', ') || '–'}</small></div>`; }).join('')}</div>
    <div class="ins-chips">${seg.filter(([k]) => by(k).length).map(([k, l]) => `<span class="ins-chip ${k}"><b>${by(k).length}</b> ${l}</span>`).join('')}</div>
    ${(() => { // 20 Dec 2026 (Philip): on a phone, the 3 most urgent points in short (red, then amber); the rest fold away
      const ord = { red: 0, amber: 1, blue: 2, green: 3, grey: 4 }, FS = F.slice().sort((x, y) => ord[x[0]] - ord[y[0]]), one = ([t, h, why, act]) => `<div class="ins ${t}"><i>${icon[t]}</i><div><b>${h}</b><p class="ins-why">${why}</p><p class="ins-act">→ ${act}</p></div></div>`;
      return `<div class="ins-list">${FS.slice(0, 3).map(one).join('')}</div>${FS.length > 3 ? `<details class="ins-more"><summary>${FS.length - 3} more point${FS.length - 3 === 1 ? '' : 's'}</summary><div class="ins-list">${FS.slice(3).map(one).join('')}</div></details>` : ''}`; })()}
    ${ccmf ? `<details class="ins-ccmf"><summary>Evidence paragraph for your CCMF application</summary><p id="ccmftext">${esc(ccmf)}</p><button class="btn ghost small" id="ccmfcopy">Copy</button><p class="hint" style="margin:6px 0 0">Updates as the pilot runs. Numbers from a small pilot are early signals, so present them as such.</p></details>` : ''}
    <details class="ins-rules"><summary>How families are grouped</summary><p class="hint">Power user: 4+ days or 90+ minutes in the last 7 days. Regular: 2–3 days in the last 7. Just started: first used under 7 days ago. Occasional: 1 day in the last 7. Drifting away: nothing for 7+ days after 3+ active days. Tried it, stopped: 1–2 active days, then nothing for 7+ days. Green / amber / red use rules of thumb for a small pilot (e.g. week-2 return above 60% is good).</p></details>
  </div>`;
}

function pilotCSV(rows) {
  const cols = ['Family', 'Code', 'Plan', 'Child', 'Grade', 'Started', 'Last active', 'Active days', 'Came back week 2', 'Questions', 'Accuracy %', 'Minutes', 'Questions 7d', 'Minutes 7d', 'Streak', 'Best streak', 'Sets', 'Rushed sets', 'Books', 'Subjects', 'Lessons', 'Essays', 'Speaking', 'Dictations', 'Mistakes open', 'Mistakes fixed', 'Stars earned', 'Rewards redeemed', 'Consent', 'Tour', 'Parent PIN', 'Parent views', 'AI requests', 'AI cost USD', 'Errors', 'Devices', 'Notes'];
  const d = (t) => (t ? dayKey(t) : ''); // local date, not UTC
  const lines = rows.map(({ f, a }) => [f.name, f.code, f.plan || 'pro', a.names.join(' / '), (a.grades || []).join(' / '), d(a.first), d(a.last), a.actDays, a.wk2 === null ? '' : a.wk2 ? 'yes' : 'no', a.tot.q, a.tot.acc ?? '', a.tot.min, a.w.q, a.w.min, a.streak, a.best,
    a.sess.filter((x) => !x.e).length, a.sess.filter((x) => x.r).length, a.books.length, [...new Set(a.books.map((b) => b.subject))].join(' / '), a.counts.learned || 0, a.counts.writing || 0, a.counts.speaking || 0, a.counts.dictation || 0,
    a.counts.mistakes || 0, a.counts.fixed || 0, a.stars ? a.stars.total : '', a.stars ? a.stars.redeemed : '', a.consent ? d(a.consent.at) : 'no', a.toured ? 'yes' : 'no', a.pin ? 'yes' : 'no', a.parentUse, a.usage.calls, a.usage.usd.toFixed(3), a.errs.length, a.devices.map((x) => x.ua).join(' / '), f.note || '']);
  const q = (v) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x) && typeof v !== 'number') x = "'" + x; return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }; // a leading = + - @ would run as a formula in Excel
  return [cols, ...lines].map((r) => r.map(q).join(',')).join('\n');
}
let PILOT = null; // the pilot data, loaded once and reused across sections until Refresh
// 18 Dec 2026 (Philip): Home starts with everything waiting for the admin, each row going straight there.
async function needsYou() {
  const el = $('needs'); if (!el) return;
  const cat = await catalog().catch(() => []);
  const sts = await Promise.all(cat.map((b) => bookStatus(b).catch(() => null)));
  const rows = [];
  cat.forEach((b, i) => { const st = sts[i]; if (!st) return; const t = b.title.length > 28 ? b.title.slice(0, 27) + '…' : b.title;
    if (st.pending) rows.push(['❓', `${st.pending} question${st.pending === 1 ? '' : 's'} to review`, t, () => renderBank(b)]);
    if (st.skReview) rows.push(['🎯', 'Skills to check', t, () => renderSkills(b)]);
    if (st.style === 'review') rows.push(['🎨', 'Book style to check', t, () => renderStyle(b)]);
    if (st.lsReview) rows.push(['📖', `${st.lsReview} lesson${st.lsReview === 1 ? '' : 's'} to read`, t, () => renderLessons(b)]); });
  if (navBadge.feedback) rows.push(['💬', `${navBadge.feedback} feedback and book requests`, '', () => navTo('feedback')]);
  if (navBadge.updates) rows.push(['📰', `${navBadge.updates} weekly update${navBadge.updates === 1 ? '' : 's'} due`, '', () => navTo('updates')]);
  navBadge.library = sts.reduce((a, st) => a + ((st && st.waiting) || 0), 0); tabsBar();
  if (!$('needs')) return;
  $('needs').innerHTML = `<div class="adm-lab" style="margin:0 4px 8px">Needs you</div>${rows.length ? `<div class="adm-list">${rows.map(([ic, l, sub], k) => `<button class="adm-srow" data-need="${k}"><span aria-hidden="true">${ic}</span>${esc(l)}${sub ? `<em>${esc(sub)}</em>` : ''}<b>›</b></button>`).join('')}</div>` : '<div class="adm-list"><div class="adm-srow"><span aria-hidden="true">✅</span>Nothing waiting for you</div></div>'}`;
  $('needs').querySelectorAll('[data-need]').forEach((b) => (b.onclick = () => rows[Number(b.dataset.need)][3]()));
}
async function renderPilot(note, tab = route()) {
  if (!['overview', 'families', 'updates', 'numbers', 'feedback'].includes(tab)) tab = 'overview';
  setHash('#' + tab);
  const TITLE = { overview: 'Home', families: 'Families', updates: 'Weekly updates to parents', numbers: 'All the numbers', feedback: 'Feedback' }[tab];
  if (!PILOT || note === 'reload') {
    shell(tab, `<header><h1>${TITLE}</h1></header><div class="card" id="pl-load"><p class="muted" style="margin:0">Loading the pilot…</p></div>`);
    try { PILOT = await adminApi({ action: 'pilot' }); PILOT.at = Date.now(); } catch (e) { $('pl-load').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    // each child's permanent report link (made once per device), used on the family details and in weekly updates
    if (PILOT.on) { try { const devices = []; Object.entries(PILOT.activity || {}).forEach(([code, snaps]) => (snaps || []).forEach((sn) => { if (sn && sn.device && (sn.rep || sn.prog)) devices.push({ code, device: sn.device }); })); LINKS = (await adminApi({ action: 'pilot_links', devices })).links || {}; } catch (e) { LINKS = null; } }
    if (note === 'reload') note = null;
  }
  const P = PILOT;
  if (!P.on) {
    shell(tab, `<header><h1>Pilot</h1></header><div class="card"></div>`);
    app.querySelector('.adm-body .card').innerHTML = `<h2>Set up the pilot</h2><ol class="hint" style="font-size:14px;margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
      <li>On GitHub, create a new <b>private</b> repository, e.g. <code>prepbuddy-pilot</code>, with a README so it isn’t empty. Children’s activity is kept there, never in the public code repo.</li>
      <li>Edit the GitHub token used by Vercel (<code>GITHUB_TOKEN</code>) so it can also read and write that repo’s contents.</li>
      <li>In Vercel → Settings → Environment Variables, add <code>PILOT_REPO</code> = <code>your-account/prepbuddy-pilot</code>, then redeploy.</li>
      <li>Come back here and add your first family.</li></ol>`;
    return;
  }
  const fams = (P.families || []).slice();
  const known = new Set(fams.map((f) => f.code));
  Object.keys(P.activity || {}).forEach((c) => { if (!known.has(c)) fams.push({ code: c, name: '(not on the list)', created: 0 }); });
  const rows = fams.map((f) => ({ f, a: mergeFamily(P.activity[f.code] || []) })).sort((x, y) => (y.a.last || 0) - (x.a.last || 0));
  const fb = P.feedback || [];
  const famName = (code) => (fams.find((f) => f.code === code) || {}).name || code;
  // 16 Dec 2026 (Alicia): a request whose ISBN is now on a library book is done, so it leaves the list
  let linked = new Set(); try { linked = new Set((await catalog()).flatMap((b) => (Array.isArray(b.isbn) ? b.isbn : b.isbn ? [b.isbn] : []).map((x) => String(x).toUpperCase().replace(/[^A-Z0-9]/g, '')))); } catch (e) {}
  const BR = (P.bookReqs || []).filter((x) => !linked.has(x.isbn));
  navBadge = { feedback: (fb.length + BR.length) || 0, families: fams.length || 0, updates: fams.filter((f) => f.phone && !(f.sent > Date.now() - 6 * 864e5)).length || 0 };
  // 19 Dec 2026 (Philip): one compact header on a phone: the title, when it was updated, and a round ↻ button; the CSV lives on All the numbers
  const upd = new Date(P.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const acts = tab === 'numbers' ? `<div class="pl-acts"><button class="btn ghost small" id="csv">⬇️ Download all stats (CSV)</button></div>` : '';
  const head = `<header class="adm-hd"><h1>${TITLE}</h1><small class="pl-upd">Updated ${upd}</small><button class="adm-back" id="reload" aria-label="Refresh" style="font-size:20px">↻</button></header>${note ? `<div class="ok">${note}</div>` : ''}${acts}`;
  let body = '';
  if (tab === 'overview') {
    const ov = pilotOverview(rows, fams).split('\u0001');
    body = `<div id="needs"></div>${ov[0]}${pilotInsights(rows, fams)}`;
  } else if (tab === 'families') {
    body = `<div class="pl-famtop"><button class="btn" id="addopen">＋ Add a family</button></div>
  <div class="card pl-add" id="addcard" ${fams.length ? 'hidden' : ''}><h2>Add a family</h2>
    <form id="addf" class="grid2"><label>Family name<input id="fname" required placeholder="e.g. Chan family (Ka Yan, S5)"></label><label>Family code <small class="muted">what they type to sign in · edit it if you like</small><input id="fcode" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="20" pattern="[A-Za-z0-9]{4,20}" title="4 to 20 letters or numbers" placeholder="fills in from the name · blank = random"></label><label>Parent’s WhatsApp (optional)<input id="fphone" inputmode="tel" placeholder="e.g. 9123 4567"></label><label>Notes (only you see these)<input id="fnote" placeholder="e.g. DSE Biology, joined via school"></label>
    <button class="btn" style="grid-column:1/-1" id="addgo">Make a family code</button></form><div id="newcode"></div></div>
  <div class="card"><h2>Families</h2>
    ${rows.length ? `<div class="pl-tablewrap"><table class="pl-table pl-fams"><thead><tr><th>Family</th><th>Last active</th><th>Days active<br><small>last 14</small></th><th>Questions<br><small>7 days</small></th><th>Minutes<br><small>7 days</small></th><th>Score<br><small>7 days</small></th><th>Stronger<br><small>subjects</small></th><th>Streak</th><th>AI cost</th><th>Books</th><th>Problems</th><th>Plan</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr class="pl-row ${r.a.last ? (Date.now() - r.a.last > 4 * 864e5 ? 'cold' : '') : 'never'}" data-fam="${i}"><td class="c-name"><b>${esc(r.f.name)}</b> ${(() => { const x = famStatus(r.a, r.f); return `<span class="stag ${x.tone}" title="${esc(x.why)}">${x.label}</span>`; })()}<small>${esc(r.f.code)}${r.a.names.length ? ' · ' + esc(r.a.names.join(', ')) : ''}${r.a.devices.length ? ` · ${r.a.devices.length} device${r.a.devices.length > 1 ? 's' : ''}` : ''}</small><small class="pl-wk7">${r.a.tot.q ? `${r.a.w.act} day${r.a.w.act === 1 ? '' : 's'} · ${r.a.w.q} questions · ${r.a.w.min} min this week` : ''}</small></td>
      <td class="c-last" data-l="Last active">${r.a.last ? ago(r.a.last) : '<span class="tag">not started</span>'}</td><td data-l="Days active (14)">${r.a.w2.act}</td><td data-l="Questions (7d)">${r.a.w.q}</td><td data-l="Minutes (7d)">${r.a.w.min}</td><td data-l="Score (7d)">${r.a.w.acc === null ? '–' : r.a.w.acc + '%'}</td><td data-l="Stronger">${(() => { const ss = (PILOT.activity[r.f.code] || []).flatMap((sn) => (sn.prog && sn.prog.s) || []); const n = (st) => ss.filter((x) => x.status === st).length; return ss.length ? `<span class="gs-mini">${n('rising') ? `<span class="up">▲${n('rising')}</span>` : ''}${n('steady') ? `<span>=${n('steady')}</span>` : ''}${n('dipping') ? `<span class="down">▼${n('dipping')}</span>` : ''}${n('building') ? `<span class="muted">·${n('building')}</span>` : ''}</span>` : '–'; })()}</td><td data-l="Streak">${r.a.streak ? r.a.streak + ' d' : '–'}</td><td data-l="AI cost">${r.a.usage.usd ? money(r.a.usage.usd) : '–'}</td><td data-l="Books">${r.a.books.length}</td><td data-l="Problems">${r.a.errs.length ? `<span class="tag red">${r.a.errs.length}</span>` : '–'}</td><td class="c-plan" data-l="Plan"><select class="pl-plan" data-code="${esc(r.f.code)}" aria-label="Plan for ${esc(r.f.name)}">${planOpts(r.f.plan)}</select></td></tr>
`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">No families yet. Add one below.</p>'}
    <p class="hint" style="margin:0">Devices send a summary when the app opens, after each practice set and every 10 minutes while it’s open. Families idle for 4+ days are greyed.</p></div>
`;
  } else if (tab === 'updates') {
    body = updatesHTML(rows);
  } else if (tab === 'numbers') {
    body = pilotOverview(rows, fams).split('\u0001')[1];
  } else {
    // 16 Dec 2026: ISBNs families asked for that aren't in the library yet (most families first)
    const brHTML = `<div class="card"><h2>Book requests (${BR.length})</h2><p class="hint" style="margin:0 0 10px">Books families asked for. Link the ISBN to a library book (Library tab → ISBN button) and they're told it's ready. It then leaves this list.</p>
    ${BR.length ? BR.map((x) => `<div class="br-card"><div class="br-top"><b>${esc(x.isbn)}</b><small>${ago(x.last)}</small></div><a class="btn ghost small br-look" href="https://isbnsearch.org/isbn/${esc(x.isbn)}" target="_blank" rel="noopener">🔎 Look it up</a>
      <div class="br-who">${(x.who || x.codes.map((c) => ({ code: c, grade: '' }))).map((w) => `<span>${esc(famName(w.code))}${w.grade ? ` · ${esc(w.grade)}` : ''}</span>`).join('')}</div></div>`).join('') : '<p class="muted" style="margin:0">No requests waiting.</p>'}</div>`;
    body = brHTML + `<div class="card"><h2>Feedback (${fb.length})</h2>
    ${fb.length ? fb.map((x) => `<div class="pl-fb"><div><b>${esc(famName(x.code))}</b>${x.name ? ` · ${esc(x.name)}` : ''} <small>${ago(x.at)}</small></div><p>${esc(x.text)}</p></div>`).join('') : '<p class="muted" style="margin:0">No feedback yet. Families send it from Settings in the app.</p>'}</div>`;
  }
  shell(tab, head + body);
  if (tab === 'overview') needsYou();
  if (tab === 'numbers') foldCards();
  if (tab === 'updates') { bindUpdates(rows); UPD_OPEN = null; }
  { const ao = $('addopen'); if (ao) ao.onclick = () => { const c = $('addcard'); c.hidden = !c.hidden; if (!c.hidden) $('fname').focus(); }; }
  $('reload').onclick = () => renderPilot('reload', tab);
  { const c = $('ccmfcopy'); if (c) c.onclick = () => { navigator.clipboard.writeText($('ccmftext').textContent); c.textContent = 'Copied'; }; }
  if ($('csv')) $('csv').onclick = () => { const blob = new Blob([pilotCSV(rows)], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `prepbuddy-pilot-${dayKey(Date.now())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  app.querySelectorAll('.pl-plan').forEach((sel) => { sel.onclick = (e) => e.stopPropagation(); sel.onchange = async () => {
    sel.disabled = true;
    try { await adminApi({ action: 'pilot_note', code: sel.dataset.code, plan: sel.value || null }); const f = fams.find((x) => x.code === sel.dataset.code); if (f) f.plan = sel.value || null; sel.insertAdjacentHTML('afterend', '<small class="pl-saved">Saved. Applies next time they open the app.</small>'); }
    catch (err) { alert('Couldn’t change the plan: ' + err.message); }
    sel.disabled = false;
  }; });
  app.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    if (!confirm(`Remove ${b.dataset.name}?\n\nTheir code (${b.dataset.remove}) stops working, and their activity and feedback are deleted from the pilot. Progress on their own device isn't touched. This can't be undone.`)) return;
    b.disabled = true; b.textContent = 'Removing…';
    try { await adminApi({ action: 'pilot_remove', code: b.dataset.remove }); (PILOT = null, renderPilot(`Removed ${esc(b.dataset.name)}. Their code no longer works.`, 'families')); }
    catch (err) { b.disabled = false; b.textContent = 'Remove this family'; alert('Couldn’t remove: ' + err.message); }
  }));
  app.querySelectorAll('[data-close]').forEach((x) => (x.onclick = () => { const tr = app.querySelector(`[data-fam="${x.dataset.close}"]`); if (tr) { tr.click(); tr.scrollIntoView({ block: 'nearest' }); } }));
  app.querySelectorAll('[data-fam]').forEach((tr) => (tr.onclick = () => renderFamily(rows[Number(tr.dataset.fam)].f.code)));
  // the family code fills in from the name (e.g. "Chan family (Ka Yan, S5)" → CHANFAMILY) until it's edited by hand
  { const fn = $('fname'), fc = $('fcode'); if (fn && fc) {
    fc.oninput = () => { fc.dataset.own = fc.value.trim() ? '1' : ''; fc.value = fc.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    fn.oninput = () => { if (fc.dataset.own) return; const base = fn.value.split('(')[0].normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); fc.value = base.length >= 4 ? base : ''; }; } }
  { const af = $('addf'); if (af) af.onsubmit = async (e) => {
    e.preventDefault(); const btn = $('addgo'); btn.disabled = true;
    try {
      const r = await adminApi({ action: 'pilot_add', name: $('fname').value, note: $('fnote').value, phone: $('fphone') ? $('fphone').value : '', code: $('fcode') ? $('fcode').value.trim() : '' });
      const msg = `Hi! Thanks for trying PrepBuddy. Open ${location.origin} on your child’s phone or computer and enter this family code: ${r.family.code}\nAny feedback is welcome: there’s a box for it in Settings.`;
      $('newcode').innerHTML = `<div class="ok">Code for ${esc(r.family.name)}: <b style="font-size:18px;letter-spacing:.05em">${esc(r.family.code)}</b></div>
        <label>Message to send them<textarea id="invite" rows="3">${esc(msg)}</textarea></label><div class="acts"><button class="link" id="copyinv">Copy message</button><button class="link" id="refresh">Done: refresh the list</button></div>`;
      $('copyinv').onclick = () => { navigator.clipboard.writeText($('invite').value); $('copyinv').textContent = 'Copied'; };
      $('refresh').onclick = () => renderPilot('reload', 'families');
      $('fname').value = ''; $('fnote').value = ''; if ($('fcode')) { $('fcode').value = ''; $('fcode').dataset.own = ''; }
    } catch (err) { $('newcode').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    btn.disabled = false;
  }; }
}
/* ---------- weekly updates to parents ----------
   One ready-made message per family (each child's week, their subject levels, one thing to do, and a permanent
   link to the child's latest report), in the parent's language. "Open in WhatsApp" opens it addressed to the
   parent; you press send. Until accounts, this is how parents hear from PrepBuddy without opening the child's device. */
const SUBJ_ZH = { math: '數學', chi: '中文', eng: '英文', gs: '常識', phy: '物理', chem: '化學', bio: '生物', econ: '經濟', hist: '歷史', geog: '地理', csd: '公民', sci: '科學', hum: '人文', ict: 'ICT', bafs: 'BAFS' };
let LINKS = null; // { 'CODE/device': token }
function kidsOf(code) { return (PILOT.activity[code] || []).filter((sn) => sn && (sn.rep || sn.prog || sn.total)).sort((a, b) => (b.synced || 0) - (a.synced || 0)); }
function weeklyMsg(f, lang) {
  const zh = lang === 'zh', T = (en, c) => (zh ? c : en), kids = kidsOf(f.code);
  const fam = String(f.name || '').split('(')[0].trim();
  const blocks = kids.map((sn) => {
    let r = null; try { r = sn.rep ? decodeReport(sn.rep) : null; } catch (e) {}
    const who = (sn.name || (r && r.n) || '').trim() || T('Your child', '孩子');
    const grade = sn.learner && sn.learner.grade ? ` (${sn.learner.grade})` : '';
    const lines = [];
    if (r) {
      const min = (r.days || []).reduce((a, b) => a + b, 0);
      lines.push(r.q ? T(`• Practised ${r.dp} of 7 days, ${min} min, ${r.q} questions${r.a != null ? `, ${r.a}% of marks` : ''}`, `• 7 日中練習了 ${r.dp} 日，共 ${min} 分鐘、${r.q} 題${r.a != null ? `，得分率 ${r.a}%` : ''}`)
        : T('• No practice this week. 15 minutes at the same time each day helps most.', '• 本週未有練習。每天固定時間練習 15 分鐘最有效。'));
    }
    const subs = (sn.prog && sn.prog.s ? sn.prog.s : []).filter((x) => x.level != null).slice(0, 4);
    const name = (k) => (zh ? SUBJ_ZH[k] : SUBJ_NAME[k]) || (k.startsWith('s:') ? k.slice(2) : T('a book', '課本'));
    const up = subs.filter((x) => x.status === 'rising');
    const nextOf = (x) => (x.next && x.next[zh ? 'zh' : 'en'] ? T(`\n   → ${x.next.en}`, `\n   → ${x.next.zh}`) : '');
    subs.forEach((x) => {
      const lv = x.level.toFixed(1);
      lines.push(x.status === 'rising' ? T(`• ${name(x.key)}: getting stronger, level ${x.start != null ? x.start.toFixed(1) + ' → ' : ''}${lv} ▲`, `• ${name(x.key)}：進步中，程度 ${x.start != null ? x.start.toFixed(1) + ' → ' : ''}${lv} ▲`)
        : x.status === 'dipping' ? T(`• ${name(x.key)}: level ${lv}, slipping a little`, `• ${name(x.key)}：程度 ${lv}，略有退步`) + nextOf(x)
        : x.status === 'steady' ? T(`• ${name(x.key)}: holding steady at level ${lv}`, `• ${name(x.key)}：保持穩定，程度 ${lv}`) + nextOf(x)
        : T(`• ${name(x.key)}: starting level ${lv} (trend in ~${Math.max(1, x.wkLeft || 1)} week${Math.max(1, x.wkLeft || 1) > 1 ? 's' : ''})`, `• ${name(x.key)}：初步程度 ${lv}（約 ${Math.max(1, x.wkLeft || 1)} 星期後顯示走勢）`));
    });
    if (up.length) lines.push(T('  (Level = how hard the questions they get 2 in 3 right are, so it rises even when % stays the same.)', '  （程度＝孩子能答對約三分之二的題目難度，所以即使得分率不變，程度也會上升。）'));
    if (r && r.q && r.next && (r.u === 'zh') === zh) lines.push(T(`• Next: ${r.next}`, `• 下一步：${r.next}`)); // written in the app's language
    // no school marks from before PrepBuddy yet, a week after starting: a gentle reminder to the parent (not the child)
    if (!(sn.marks || []).some((m) => m.kind === 'before') && sn.first && Date.now() - sn.first > 7 * 864e5)
      lines.push(T(`• Could you add ${who === 'Your child' ? 'your child' : who}’s school marks from before PrepBuddy? Settings → Parent dashboard → School results (1 minute). It lets us both see if practice is helping.`, `• 可否填寫${who}使用 PrepBuddy 前的學校成績？設定 → 家長主頁 → 學校成績（約 1 分鐘），讓我們一起看看練習有沒有幫助。`));
    const t = LINKS && LINKS[`${f.code}/${sn.device}`];
    if (t) lines.push(T(`Full report: ${location.origin}/r/${t}`, `完整報告：${location.origin}/r/${t}`));
    return `*${who}${grade}*\n${lines.join('\n')}`;
  });
  if (!blocks.length) return T(`Hi ${fam}! Just checking in from PrepBuddy: we haven’t seen practice on the app yet. Anything we can help with to get started?`, `${fam}你好！PrepBuddy 想跟進一下：我們暫時未見孩子在 app 練習。開始使用時有甚麼需要幫忙嗎？`);
  return T(`Hi ${fam}! Your PrepBuddy weekly update:\n\n${blocks.join('\n\n')}\n\nAny questions or feedback, just reply here. Thank you!`, `${fam}你好！以下是 PrepBuddy 每週更新：\n\n${blocks.join('\n\n')}\n\n有任何問題或意見，直接回覆便可。謝謝！`);
}
function updatesHTML(rows) {
  // 20 Dec 2026 (Philip): a short list, families due first; tap one to see its message
  const dueOf = (f) => !(f.sent > Date.now() - 6 * 864e5);
  const list = rows.filter((r) => r.f.name !== '(not on the list)').sort((x, y) => (dueOf(y.f) ? 1 : 0) - (dueOf(x.f) ? 1 : 0) || String(x.f.name).localeCompare(String(y.f.name)));
  const nDue = list.filter((r) => dueOf(r.f)).length;
  return `<p class="hint wu-intro">${nDue ? `<b>${nDue} due.</b> ` : ''}Tap a family, check the message, then Open in WhatsApp and press send there.</p>
  ${list.map((r) => { const f = r.f, lang = f.lang || ([...(r.a.langs || [])][0] === 'zh' ? 'zh' : 'en'), due = !(f.sent > Date.now() - 6 * 864e5);
    return `<div class="card wu ${due ? 'due' : ''}" data-code="${esc(f.code)}"><button class="wu-head" aria-expanded="false"><b>${esc(f.name)}</b><span class="wu-sent">${f.sent ? `Sent ${ago(f.sent)}` : 'Not sent yet'}</span>${due ? '<span class="wu-due">Due</span>' : ''}<i aria-hidden="true">›</i></button><div class="wu-body" hidden>
      <div class="wu-row"><label>WhatsApp <input class="wu-phone" inputmode="tel" value="${esc(f.phone || '')}" placeholder="e.g. 9123 4567"></label>
        <span class="wu-lang"><button class="btn ghost small ${lang === 'en' ? 'on' : ''}" data-lang="en">English</button><button class="btn ghost small ${lang === 'zh' ? 'on' : ''}" data-lang="zh">中文</button></span></div>
      <textarea class="wu-msg" rows="10">${esc(weeklyMsg(f, lang))}</textarea>
      <div class="wu-acts"><a class="btn small wu-wa" target="_blank" rel="noopener">Open in WhatsApp</a><button class="btn ghost small wu-copy">Copy</button><button class="btn ghost small wu-mark">Mark as sent</button><span class="hint wu-note"></span></div></div></div>`; }).join('') || '<div class="card"><p class="muted" style="margin:0">No families yet.</p></div>'}`;
}
function bindUpdates(rows) {
  const fams = rows.map((r) => r.f);
  const waLink = (card) => { const ph = String(card.querySelector('.wu-phone').value).replace(/[^0-9]/g, ''), full = ph.length === 8 ? '852' + ph : ph; const a = card.querySelector('.wu-wa');
    a.href = `https://wa.me/${full}?text=${encodeURIComponent(card.querySelector('.wu-msg').value)}`; a.classList.toggle('disabled', !full); a.title = full ? '' : 'Add the parent’s WhatsApp number first'; };
  const save = async (code, patch, card, msg) => { try { await adminApi({ action: 'pilot_note', code, ...patch }); const f = fams.find((x) => x.code === code); if (f) Object.assign(f, patch.phone !== undefined ? { phone: patch.phone } : {}, patch.lang ? { lang: patch.lang } : {}, patch.sent ? { sent: Date.now() } : {}); if (msg) card.querySelector('.wu-note').textContent = msg; } catch (e) { card.querySelector('.wu-note').textContent = 'Couldn’t save: ' + e.message; } };
  app.querySelectorAll('.wu').forEach((card) => {
    const code = card.dataset.code, f = fams.find((x) => x.code === code);
    const hd = card.querySelector('.wu-head'), body = card.querySelector('.wu-body'), open = (on) => { body.hidden = !on; hd.setAttribute('aria-expanded', on); card.classList.toggle('open', on); };
    hd.onclick = () => open(body.hidden);
    if (UPD_OPEN === code) { open(true); setTimeout(() => card.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80); }
    waLink(card);
    card.querySelector('.wu-msg').oninput = () => waLink(card);
    card.querySelector('.wu-phone').oninput = () => waLink(card);
    card.querySelector('.wu-phone').onchange = (e) => save(code, { phone: e.target.value }, card, 'Number saved.');
    card.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => { card.querySelectorAll('[data-lang]').forEach((x) => x.classList.toggle('on', x === b)); card.querySelector('.wu-msg').value = weeklyMsg(f, b.dataset.lang); waLink(card); save(code, { lang: b.dataset.lang }, card); }));
    const sent = () => { save(code, { sent: 1 }, card, 'Marked as sent.'); card.classList.remove('due'); card.querySelector('.wu-sent').textContent = 'Sent just now'; const d = card.querySelector('.wu-due'); if (d) d.remove(); };
    card.querySelector('.wu-wa').addEventListener('click', (e) => { if (e.currentTarget.classList.contains('disabled')) { e.preventDefault(); card.querySelector('.wu-phone').focus(); return; } sent(); });
    card.querySelector('.wu-mark').onclick = sent;
    card.querySelector('.wu-copy').onclick = async () => { try { await navigator.clipboard.writeText(card.querySelector('.wu-msg').value); card.querySelector('.wu-note').textContent = 'Copied.'; } catch (e) {} };
  });
  // make (or fetch) the report links, then refresh the messages with them
  if (!LINKS) {
    const devices = []; rows.forEach((r) => kidsOf(r.f.code).forEach((sn) => { if (sn.device) devices.push({ code: r.f.code, device: sn.device }); }));
    adminApi({ action: 'pilot_links', devices }).then((x) => { LINKS = x.links || {}; app.querySelectorAll('.wu').forEach((card) => { const f = fams.find((y) => y.code === card.dataset.code), on = card.querySelector('[data-lang].on'); card.querySelector('.wu-msg').value = weeklyMsg(f, on ? on.dataset.lang : 'en'); waLink(card); }); })
      .catch((e) => { const c = app.querySelector('.adm-body .card'); if (c) c.insertAdjacentHTML('beforeend', `<p class="err" style="margin:8px 0 0">Couldn’t make report links: ${esc(e.message)}</p>`); });
  }
}

// Getting stronger (js/progress.js): each child's level per subject (1-4: the difficulty they get about 2 in 3
// marks on, first attempts only) and its trend, which allows for questions getting harder. One child per device snapshot.
const SUBJ_NAME = { math: 'Maths', chi: 'Chinese', eng: 'English', gs: 'General Studies', phy: 'Physics', chem: 'Chemistry', bio: 'Biology', econ: 'Economics', hist: 'History', geog: 'Geography', csd: 'Citizenship', sci: 'Science', hum: 'Humanities', ict: 'ICT', bafs: 'BAFS' };
const subjLabel = (k) => SUBJ_NAME[k] || (k.startsWith('s:') ? k.slice(2) : k.startsWith('b:') ? 'Book' : k);
function progKids(rows) {
  const kids = [];
  for (const r of rows) for (const sn of (PILOT.activity[r.f.code] || [])) if (sn.prog && sn.prog.v === 2) kids.push({ fam: r.f.name, grade: sn.learner && sn.learner.grade, p: sn.prog, sn });
  return kids;
}
// % of marks in a child's first 14 active days vs their last 14 (from the daily totals), to show "level up while % flat".
function pctTrend(sn) {
  const ds = (sn.days || []).filter((d) => d.m > 0); if (ds.length < 6) return null;
  const a = ds.slice(0, Math.min(5, Math.floor(ds.length / 2))), b = ds.slice(-Math.min(5, Math.floor(ds.length / 2)));
  const pc = (xs) => xs.reduce((s, d) => s + d.g, 0) / Math.max(1, xs.reduce((s, d) => s + d.m, 0));
  return [pc(a), pc(b)];
}
// Pooled check of the level difficulties: fit every child-subject's ability and the four level difficulties
// together (joint maximum likelihood, level 1 fixed), from first attempts only. Compare with LEVEL_B.
function calibrate(kids) {
  const groups = []; kids.forEach((k) => (k.p.cal || []).forEach((g) => groups.push(g.c)));
  const total = groups.reduce((a, c) => a + Object.values(c).reduce((x, v) => x + v[1], 0), 0);
  const lvSeen = new Set(); groups.forEach((c) => Object.keys(c).forEach((k) => lvSeen.add(k[0])));
  if (groups.length < 4 || total < 300 || lvSeen.size < 3) return { ok: false, groups: groups.length, total };
  let b = { ...LEVEL_B };
  const GU = { c: 0.25, w: 0, u: 0.15 }, sig = (x) => 1 / (1 + Math.exp(-x));
  for (let it = 0; it < 30; it++) {
    const th = groups.map((c) => fit([c], b).th);
    for (const L of [2, 3, 4]) {
      if (!lvSeen.has(String(L))) continue;
      let gr = 0, inf = 0;
      groups.forEach((c, i) => Object.entries(c).forEach(([k, [so, sw]]) => { if (k[0] !== String(L)) return; const g = GU[k[1]] ?? 0, s = sig(th[i] - b[L]), p = Math.min(0.999, Math.max(0.001, g + (1 - g) * s)), dp = (1 - g) * s * (1 - s); gr -= (so - sw * p) * dp / (p * (1 - p)); inf += sw * dp * dp / (p * (1 - p)); }));
      if (inf > 0) b[L] += Math.max(-1, Math.min(1, gr / inf));
    }
  }
  return { ok: true, groups: groups.length, total, gaps: [b[2] - b[1], b[3] - b[2], b[4] - b[3]].map((x) => Math.round(x * 100) / 100) };
}
// Spearman rank correlation.
function spearman(xs, ys) {
  const rank = (a) => { const o = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = Array(a.length); o.forEach(([, i], k) => { r[i] = k + 1; }); return r; };
  const rx = rank(xs), ry = rank(ys), n = xs.length, mx = (n + 1) / 2;
  const cov = rx.reduce((a, v, i) => a + (v - mx) * (ry[i] - mx), 0), vx = rx.reduce((a, v) => a + (v - mx) ** 2, 0), vy = ry.reduce((a, v) => a + (v - mx) ** 2, 0);
  return vx && vy ? cov / Math.sqrt(vx * vy) : null;
}
const kv1 = (list) => `<div class="pl-kv one">${list.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
function progCard(rows, card, kv) {
  const kids = progKids(rows);
  const subs = kids.flatMap((k) => k.p.s.map((x) => ({ ...x, k })));
  const ready = subs.filter((x) => x.status !== 'building');
  const cnt = (st) => ready.filter((x) => x.status === st).length;
  const kidsUp = kids.filter((k) => k.p.s.some((x) => x.status === 'rising')).length, kidsReady = kids.filter((k) => k.p.s.some((x) => x.status !== 'building')).length;
  const flatUp = kids.filter((k) => k.p.s.some((x) => x.status === 'rising')).filter((k) => { const t = pctTrend(k.sn); return t && t[1] <= t[0] + 0.03; }).length;
  const med = (xs) => { const a = xs.slice().sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const sg = (x) => (x == null ? '–' : (x > 0 ? '+' : '') + x.toFixed(1)), pc = (a) => (a && a[1] ? `${Math.round(100 * a[0] / a[1])}%` : '–');
  const fx = kids.reduce((a, k) => [a[0] + k.p.fixed[0], a[1] + k.p.fixed[1]], [0, 0]), kp = kids.reduce((a, k) => [a[0] + k.p.kept[0], a[1] + k.p.kept[1]], [0, 0]);
  const cal = calibrate(kids);
  // validation: in-app level vs the latest school marks for the same subject
  const pairs = [];
  kids.forEach((k) => { const ms = (k.sn.marks || []).slice().sort((a, b) => String(a.when).localeCompare(String(b.when))); const last = ms[ms.length - 1]; if (!last) return;
    k.p.s.forEach((x) => { if (x.level != null && x.n >= 30 && typeof last.s[x.key] === 'number') pairs.push([x.level, last.s[x.key], k.fam, x.key]); }); });
  const rho = pairs.length >= 5 ? spearman(pairs.map((p) => p[0]), pairs.map((p) => p[1])) : null;
  const chip = (x) => `<span class="gsa ${x.status}">${esc(subjLabel(x.key))} ${x.level == null ? '–' : x.level.toFixed(1)}${x.status === 'rising' ? ` ▲${sg(x.change)}` : x.status === 'dipping' ? ` ▼${sg(x.change)}` : x.status === 'steady' ? ' =' : ' · early'}</span>`;
  const tile = (v, l, sub) => `<div><b>${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const tiles = `<div class="pl-tiles gs-tiles">${tile(`${kidsUp}<small style="font-size:15px;font-weight:600"> of ${kidsReady}</small>`, 'children getting stronger in at least one subject', `${kids.length - kidsReady} still building a picture`)}
    ${tile(kidsUp ? `${flatUp}<small style="font-size:15px;font-weight:600"> of ${kidsUp}</small>` : '–', 'of those, with % of marks flat or lower', 'the harder-questions effect')}
    ${tile(ready.length ? `${cnt('rising')} · ${cnt('steady')} · ${cnt('dipping')}` : '–', 'subjects ▲ stronger · = steady · ▼ slipping')}
    ${tile(sg(med(ready.map((x) => x.change))), 'typical change, in levels', 'median across subjects')}
    ${tile(fx[1] ? pc(fx) : '–', 'mistakes fixed on a retry', fx[1] ? `${fx[1]} retries` : '')}
    ${tile(kp[1] ? pc(kp) : '–', 'remembered a week or more later', '')}</div>`;
  const table = kids.length ? `<div class="pl-tablewrap"><table class="pl-table pl-mini gs-table"><thead><tr><th>Child</th><th>Subjects: level now and change since they started</th><th>Fixed</th><th>Remembered</th></tr></thead><tbody>
    ${kids.slice().sort((a, b) => (b.p.s.filter((x) => x.status === 'rising').length - a.p.s.filter((x) => x.status === 'rising').length)).map((k) => `<tr class="pl-row"><td class="gs-c1"><b>${esc(k.fam.replace(/\s*\(.*\)$/, ''))}</b>${k.grade ? ` <small class="gs-in">${esc(k.grade)}</small>` : ''}${k.sn.name ? ` <small class="gs-in">· ${esc(k.sn.name)}</small>` : ''}</td><td class="gs-c2">${k.p.s.length ? k.p.s.slice(0, 6).map(chip).join(' ') : '<small class="muted">no answers yet</small>'}</td><td data-l="Mistakes fixed">${k.p.fixed[1] ? pc(k.p.fixed) : '–'}</td><td data-l="Remembered later">${k.p.kept[1] ? pc(k.p.kept) : '–'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No data yet.</p>';
  const checks = kv1([
    ['Level difficulties (pooled fit)', cal.ok ? `gaps ${cal.gaps.join(' · ')} <small>assumed 1.5 each · ${cal.total} marks</small>` : `<small>waiting for data: needs 4+ child-subjects and 300+ first-try marks (now ${cal.groups}, ${Math.round(cal.total)})</small>`],
    ['In-app level vs school marks', rho != null ? `Spearman ${rho.toFixed(2)} <small>(${pairs.length} child-subjects)</small>` : `<small>waiting for data: needs 5+ child-subjects with 30+ answers and school marks (now ${pairs.length})</small>`]]);
  return `<div class="card"><h2>Getting stronger</h2><p class="hint" style="margin:-4px 0 10px">Each child’s level per subject (1–4), allowing for questions getting harder. The headline learning-outcome measure.</p>
    ${tiles}<h3 class="pl-h3">By child</h3>${table}<h3 class="pl-h3">Checks</h3>${checks}
    <details class="gs-how"><summary>How it’s worked out</summary><p class="hint">Level (1–4) = the difficulty a child gets about 2 in 3 marks on, from first tries only (redos excluded), allowing for guessing on multiple choice and for help asked from Buddy. A subject is “stronger” or “slipping” only once it has 3+ weeks and 30+ first tries and the change is at least 0.25 levels and clearly bigger than its uncertainty (in simulations: about 2–5% false alarms for children who aren’t changing); before that it shows an early level. Pooled fit: if a gap differs from 1.5 by more than about 0.5, update LEVEL_B in js/progress.js. A positive correlation with school marks is the evidence the level means something outside the app.</p></details></div>`;
}

function marksStats(rows) {
  const kids = [];
  for (const r of rows) for (const sn of (PILOT.activity[r.f.code] || [])) {
    const ms = (sn.marks || []).slice().sort((a, b) => String(a.when).localeCompare(String(b.when)));
    const base = ms.find((m) => m.kind === 'before'), later = ms.filter((m) => m.kind === 'later'), last = later[later.length - 1];
    kids.push({ base, last });
  }
  const per = kids.filter((k) => k.base && k.last).map((k) => { const ds = Object.keys(k.base.s).filter((s) => typeof k.last.s[s] === 'number').map((s) => k.last.s[s] - k.base.s[s]); return ds.length ? ds.reduce((a, b) => a + b, 0) / ds.length : null; }).filter((x) => x !== null);
  return { kids: kids.length, withBase: kids.filter((k) => k.base).length, pairs: per.length, avg: per.length ? per.reduce((a, b) => a + b, 0) / per.length : 0, up: per.filter((d) => d >= 2).length, down: per.filter((d) => d <= -2).length };
}
// Is it helping? School marks before PrepBuddy vs the latest, entered by parents (one child per device snapshot).
function marksCard(rows, card, kv) {
  const kids = [];
  for (const r of rows) for (const sn of (PILOT.activity[r.f.code] || [])) {
    const ms = (sn.marks || []).slice().sort((a, b) => String(a.when).localeCompare(String(b.when)));
    const base = ms.find((m) => m.kind === 'before'), later = ms.filter((m) => m.kind === 'later'), last = later[later.length - 1];
    kids.push({ fam: r.f.name, grade: sn.learner && sn.learner.grade, base, last });
  }
  const withBase = kids.filter((k) => k.base), pairs = withBase.filter((k) => k.last);
  const subj = {}, per = pairs.map((k) => {
    const ds = Object.keys(k.base.s).filter((s) => typeof k.last.s[s] === 'number').map((s) => { const d = k.last.s[s] - k.base.s[s]; (subj[s] || (subj[s] = [])).push(d); return d; });
    return { ...k, d: ds.length ? ds.reduce((a, b) => a + b, 0) / ds.length : null, n: ds.length };
  }).filter((k) => k.d !== null);
  const up = per.filter((k) => k.d >= 2).length, down = per.filter((k) => k.d <= -2).length, avg = per.length ? per.reduce((a, k) => a + k.d, 0) / per.length : null;
  const NAMES = { chi: 'Chinese', eng: 'English', math: 'Maths', gs: 'General Studies', other: 'Other' }, sg = (x) => (x > 0 ? '+' : '') + x.toFixed(1);
  return card('Is it helping? School marks', kv([
    ['Children with marks before PrepBuddy', `${withBase.length} of ${kids.length}`], ['… and later results', pairs.length],
    ['Average change (points)', avg === null ? '–' : sg(avg)], ['Improved / about the same / lower', per.length ? `${up} / ${per.length - up - down} / ${down}` : '–']])
    + (Object.keys(subj).length ? `<h3 class="pl-h3">By subject (average change)</h3>` + kv(Object.entries(subj).map(([s, ds]) => [NAMES[s] || s, `${sg(ds.reduce((a, b) => a + b, 0) / ds.length)} <small>(${ds.length})</small>`])) : '')
    + (per.length ? `<h3 class="pl-h3">By child</h3>` + kv(per.map((k) => [`${esc(k.fam)}${k.grade ? ` · ${esc(k.grade)}` : ''}`, `${sg(k.d)} <small>${esc(k.base.when)} → ${esc(k.last.when)}</small>`])) : ''),
    'Parents enter the last school test or exam before PrepBuddy, then later results (Parent dashboard, or the card on Today). “Improved” = 2+ points up on average across the subjects entered both times. Small numbers and no comparison group: treat as early signs, not proof.');
}
// The server's own count of AI cost per family per day (lib/spend.js), and the daily caps it enforces.
function spendCard(rows, card, kv) {
  const sp = PILOT && PILOT.spend; if (!sp || !sp.days) return '';
  const days = Object.keys(sp.days).sort().reverse(), today = days[0], name = (c) => { const r = rows.find((x) => x.f.code === c); return r ? r.f.name : c === 'SHARED' ? 'Shared access code' : c; };
  const t = sp.days[today] || {}, tot = Object.values(t).reduce((a, b) => a + b, 0);
  const week = {}; days.forEach((d) => Object.entries(sp.days[d]).forEach(([c, v]) => { week[c] = (week[c] || 0) + v; }));
  const near = Object.entries(t).filter(([, v]) => v >= sp.familyCap * 0.8);
  return card('Daily AI cap (server)', kv([['Today, all families', `${money(tot)} of ${money(sp.totalCap)}`], ['Cap per family per day', money(sp.familyCap)], ['Families at or near the cap today', near.length ? near.map(([c, v]) => `${esc(name(c))} · ${money(v)}`).join(', ') : 'None']])
    + `<h3 class="pl-h3">Last 7 days by family</h3>` + barList(Object.entries(week).sort((a, b) => b[1] - a[1]).map(([c, v]) => [name(c), v, `today ${money(t[c] || 0)}`]), money),
    'Counted on the server for every AI request, so it can’t be skipped like the app’s own limits. A family that reaches the cap can still practise saved questions until midnight (HK time). Change the caps in Vercel: FAMILY_DAILY_USD and DAILY_USD_CAP.');
}
function famDetail(r, fb, lite) {
  const a = r.a, t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 21 }, (_, i) => { const t = t0.getTime() - (20 - i) * 864e5; return { t, x: a.days[dayKey(t)] }; });
  const max = Math.max(10, ...days.map((d) => (d.x ? d.x.min : 0)));
  const fx = Object.entries(a.fx).filter(([k]) => !k.startsWith('screen:')).sort((x, y) => y[1].n - x[1].n);
  const scr = Object.entries(a.fx).filter(([k]) => k.startsWith('screen:')).sort((x, y) => y[1].n - x[1].n).slice(0, 10);
  // Progress first: each child's subject levels, school marks before → latest, and the weekly update to the parent.
  const kidsHere = (PILOT.activity[r.f.code] || []).filter((sn) => sn && (sn.prog || sn.marks || sn.total));
  const sgn = (x) => (x == null ? '' : (x > 0 ? '+' : '') + x.toFixed(1));
  const chipOf = (x) => `<span class="gsa ${x.status}">${esc(subjLabel(x.key))} ${x.level == null ? '–' : x.level.toFixed(1)}${x.status === 'rising' ? ` ▲${sgn(x.change)}` : x.status === 'dipping' ? ` ▼${sgn(x.change)}` : x.status === 'steady' ? ' =' : ' · early'}</span>`;
  const marksLine = (sn) => { const ms = (sn.marks || []).slice().sort((a, b) => String(a.when).localeCompare(String(b.when))); const b0 = ms.find((m) => m.kind === 'before'), l = ms.filter((m) => m.kind === 'later').pop();
    if (!b0) return '<small class="muted">no school marks yet</small>';
    return Object.keys({ ...b0.s, ...(l ? l.s : {}) }).map((k) => { const a1 = b0.s[k], b1 = l ? l.s[k] : undefined, d = typeof a1 === 'number' && typeof b1 === 'number' ? b1 - a1 : null;
      return `<span class="gsa ${d > 0 ? 'rising' : d < 0 ? 'dipping' : ''}">${esc(subjLabel(k === 'gs' ? 'gs' : k))} ${a1 ?? '–'}${l ? ` → ${b1 ?? '–'}` : ''}</span>`; }).join(' ') + ` <small>${esc(b0.when)}${l ? ` → ${esc(l.when)}` : ''}</small>`; };
  const progress = `<div class="fd-prog"><h3>Progress</h3>${kidsHere.length ? kidsHere.map((sn) => `<div class="fd-kid"><b>${esc(sn.name || 'Child')}</b>${sn.learner && sn.learner.grade ? ` <small>${esc(sn.learner.grade)}</small>` : ''}
      <div class="fd-row"><span>Levels</span><b class="fd-chips">${sn.prog && sn.prog.s && sn.prog.s.length ? sn.prog.s.slice(0, 6).map(chipOf).join(' ') : '<small class="muted">no answers yet</small>'}</b></div>
      <div class="fd-row"><span>School marks</span><b class="fd-chips">${marksLine(sn)}</b></div>
      ${LINKS && LINKS[`${r.f.code}/${sn.device}`] ? `<div class="fd-row"><span>Report link</span><b><a href="/r/${esc(LINKS[`${r.f.code}/${sn.device}`])}" target="_blank" rel="noopener">/r/${esc(LINKS[`${r.f.code}/${sn.device}`])}</a></b></div>` : ''}</div>`).join('') : '<p class="muted">Nothing synced yet.</p>'}
    <div class="fd-row"><span>Weekly update</span><b>${r.f.sent ? `sent ${ago(r.f.sent)}` : 'not sent yet'}${r.f.phone ? ` · +${esc(r.f.phone)}` : ' · <span class="muted">no WhatsApp number</span>'} · <a href="#updates" data-nav="updates">open</a></b></div></div>`;
  return `<div class="fd">${lite ? '' : progress}
    <div><h3>Minutes each day (last 3 weeks)</h3><div class="fd-bars">${days.map((d) => `<span title="${dayKey(d.t)}: ${d.x ? `${d.x.min} min, ${d.x.q} questions` : 'none'}"><i style="height:${d.x ? Math.max(4, Math.round(70 * d.x.min / max)) : 2}px" class="${d.x ? '' : 'none'}"></i></span>`).join('')}</div>
      <div style="margin-top:8px">${a.first ? `<div class="fd-row"><span>Started</span><b>${new Date(a.first).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</b></div>` : ''}${a.learner ? `<div class="fd-row"><span>${(a.grades || []).length > 1 ? 'Children (grades)' : 'Grade (set by parent)'}</span><b>${esc((a.grades || []).length > 1 ? a.grades.join(', ') : String(a.learner.grade || ''))}${a.learner.pace ? ` <small>${esc({ support: 'needs extra help', ontrack: 'about right', ahead: 'ahead' }[a.learner.pace] || '')}</small>` : ''}</b></div>` : ''}<div class="fd-row"><span>Plan on device</span><b>${esc(a.plans.join(', ') || '–')}</b></div>${a.devices.map((d) => `<div class="fd-row"><span>${d.name ? `${esc(d.name)}’s ` : ''}${esc(d.ua ? (d.name ? d.ua : d.ua[0].toUpperCase() + d.ua.slice(1)) : 'device')}${d.ios ? ' (iOS)' : ''}${d.inst ? ' · on Home Screen' : d.ios ? ' · <b style="color:#B22A1E">not on Home Screen</b>' : ''}</span><b>synced ${ago(d.synced)}</b></div>`).join('')}</div>
      ${r.f.note ? `<p class="hint" style="margin:6px 0 0"><b>Notes:</b> ${esc(r.f.note)}</p>` : ''}</div>
    <div><h3>Books</h3>${a.books.length ? a.books.map((b) => `<div class="fd-row"><span>${esc(b.title)} <small>${esc(b.subject)} ${esc(b.level)}</small></span><b>${b.pct === null ? '–' : b.pct + '%'}</b></div>`).join('') : '<p class="muted">None added yet.</p>'}
      <h3 style="margin-top:12px">Totals</h3>${[['Mistakes open', a.counts.mistakes], ['Mistakes fixed', a.counts.fixed], ['Lessons finished', a.counts.learned], ['Tests taken', a.counts.tests], ['School tests planned', a.counts.schoolTests], ['Homework sessions', a.counts.homework], ['Essays marked', a.counts.writing], ['Speaking answers', a.counts.speaking], ['Dictations', a.counts.dictation]].map(([k, v]) => `<div class="fd-row"><span>${k}</span><b>${v || 0}</b></div>`).join('')}</div>
    <div><h3>Features used</h3>${fx.length ? fx.map(([k, v]) => `<div class="fd-row"><span>${esc(fname(k))}</span><b>${v.n}× <small>${ago(v.last)}</small></b></div>`).join('') : '<p class="muted">Nothing yet.</p>'}</div>
    <div><h3>Screens visited</h3>${scr.map(([k, v]) => `<div class="fd-row"><span>${esc(k.slice(7))}</span><b>${v.n}</b></div>`).join('') || '<p class="muted">–</p>'}
      ${a.errs.length ? `<h3 style="margin-top:12px">Problems seen</h3>${a.errs.map((e) => `<div class="fd-err">${esc(e.m)} <small>${esc(e.v || '')} · ${ago(e.t)}</small></div>`).join('')}` : ''}
      ${fb.length ? `<h3 style="margin-top:12px">Their feedback</h3>${fb.map((x) => `<p class="fd-fb">“${esc(x.text)}” <small>${ago(x.at)}</small></p>`).join('')}` : ''}</div>
    <div><h3>Summary</h3>${lite ? '' : (() => { const x = famStatus(a, r.f); return `<div class="ins ${x.tone} fd-status"><i>●</i><div><b>${x.label}</b><p>${esc(x.why)}</p><p class="ins-act">→ ${esc(x.act)}</p></div></div>`; })()}
      <div class="fd-tiles">${[
        [a.actDays, `active day${a.actDays === 1 ? '' : 's'}`, a.wk2 === null ? '' : a.wk2 ? 'came back in week 2' : 'didn’t come back in week 2', a.wk2 === false ? 'down' : a.wk2 ? 'up' : ''],
        [a.tot.q, 'questions', `${a.w.q} this week · ${a.pw.q} last week`],
        [a.tot.min, 'minutes', `${a.w.min} this week · ${a.pw.min} last week`],
        [a.tot.acc === null ? '–' : a.tot.acc + '%', 'right overall', a.w.acc === null ? '' : `${a.w.acc}% this week`],
        [a.streak, `day streak`, `best ${a.best}`],
        [a.goal ? `${Number(a.goal.days) || 0}×${Number(a.goal.mins) || 0}` : '–', 'weekly goal', a.goal ? 'days × minutes' : 'not set'],
        [a.consent ? '✓' : '✗', 'parent consent', a.consent ? (a.consent.at ? new Date(a.consent.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'given') : 'not yet', a.consent ? 'up' : 'down'],
        [a.pin ? '✓' : '✗', 'parent PIN', `${a.parentUse} parent view${a.parentUse === 1 ? '' : 's'}`, a.pin ? 'up' : 'down'],
        ...(a.stars ? [[a.stars.total, 'stars earned', `${a.stars.bal} unspent · ${a.stars.redeemed} redeemed`], [a.stars.rushedQ, 'rushed questions', `hit daily cap ${a.stars.capDays}×`, a.stars.rushedQ ? 'down' : '']] : []),
        [money(a.usage.usd), 'AI cost', `${a.usage.calls} requests`],
      ].map(([v, l, sub, tone]) => `<div><b>${v}</b><span>${l}</span>${sub ? `<small class="${tone || ''}">${sub}</small>` : ''}</div>`).join('')}</div>
      ${Object.keys(a.modes).length ? `<h3 style="margin-top:12px">How they practise</h3>${Object.entries(a.modes).sort((x, y) => y[1].q - x[1].q).map(([k, v]) => `<div class="fd-row"><span>${esc(MODE_NAMES[k] || k)}</span><b>${v.q} q <small>· ${v.m ? pctOf(v.g, v.m) + '% right' : ''}</small></b></div>`).join('')}` : ''}</div>
    <div><h3>When they study</h3>${colBars(a.hours, a.hours.map((_, i) => (i % 3 === 0 ? String(i) : '')), (i, v) => `${i}:00: ${v} questions`)}
      <h3 style="margin-top:12px">Recent sets</h3>${a.sess.length ? a.sess.slice(-8).reverse().map((x) => `<div class="fd-row"><span>${esc(MODE_NAMES[x.k] || x.k || 'Practice')} <small>${new Date(x.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${x.n} q · ${x.min} min${x.r ? ' · <span class="tag red">rushed</span>' : ''}${x.e ? ' · left early' : ''}</small></span><b>${x.p}%</b></div>`).join('') : '<p class="muted">None yet.</p>'}</div>
  </div>`;
}

// 20 Dec 2026 (Philip): a family opens on its own page (it used to unfold inside the list, 4 screens long on a phone).
// In order: how they're doing, this week in 4 numbers, each child, the weekly update; everything else folds away;
// plan, note and Remove sit at the bottom so Remove can't be tapped by accident.
const planOpts = (cur) => [['', 'Default (Pro)'], ['free', 'Free'], ['plus', 'Plus'], ...(cur === 'pro' ? [['pro', 'Pro']] : [])].map(([p, l]) => `<option value="${p}" ${(cur || '') === p ? 'selected' : ''}>${l}</option>`).join('');
let UPD_OPEN = null; // the family whose weekly update opens straight away
async function renderFamily(code) {
  setHash('#fam/' + encodeURIComponent(code));
  if (!PILOT) { shell('families', '<header><h1>Family</h1></header><div class="card"><p class="muted" style="margin:0">Loading…</p></div>'); try { PILOT = await adminApi({ action: 'pilot' }); PILOT.at = Date.now(); } catch (e) { app.querySelector('.adm-body .card').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; } }
  const f = (PILOT.families || []).find((x) => x.code === code) || { code, name: '(not on the list)', created: 0 };
  const r = { f, a: mergeFamily(PILOT.activity[code] || []) }, a = r.a, fb = (PILOT.feedback || []).filter((x) => x.code === code), st = famStatus(a, f);
  const kids = (PILOT.activity[code] || []).filter((sn) => sn && (sn.prog || sn.marks || sn.total));
  const sgn = (x) => (x == null ? '' : (x > 0 ? '+' : '') + x.toFixed(1));
  const chipOf = (x) => `<span class="gsa ${x.status}">${esc(subjLabel(x.key))} ${x.level == null ? '–' : x.level.toFixed(1)}${x.status === 'rising' ? ` ▲${sgn(x.change)}` : x.status === 'dipping' ? ` ▼${sgn(x.change)}` : x.status === 'steady' ? ' =' : ''}</span>`;
  const marks = (sn) => { const ms = (sn.marks || []).slice().sort((p, q) => String(p.when).localeCompare(String(q.when))); const b0 = ms.find((m) => m.kind === 'before'), l = ms.filter((m) => m.kind !== 'before').pop();
    if (!b0) return '<small class="muted">none yet</small>';
    return Object.keys({ ...b0.s, ...(l ? l.s : {}) }).map((k) => { const x0 = b0.s[k], x1 = l ? l.s[k] : undefined, d = typeof x0 === 'number' && typeof x1 === 'number' ? x1 - x0 : null;
      return `<span class="gsa ${d > 0 ? 'rising' : d < 0 ? 'dipping' : ''}">${esc(subjLabel(k))} ${x0 ?? '–'}${l ? ` → ${x1 ?? '–'}` : ''}</span>`; }).join(' '); };
  const kidCard = (sn) => { const lk = LINKS && LINKS[`${code}/${sn.device}`];
    return `<div class="fp-kid"><div class="fp-kh"><b>${esc(sn.name || 'Child')}</b>${sn.learner && sn.learner.grade ? `<span class="tag">${esc(sn.learner.grade)}</span>` : ''}<small>${sn.last ? `active ${ago(sn.last)}` : ''}</small></div>
      <div class="fp-kr"><span>Levels</span><div>${sn.prog && sn.prog.s && sn.prog.s.length ? sn.prog.s.slice(0, 6).map(chipOf).join(' ') : '<small class="muted">building a picture</small>'}</div></div>
      <div class="fp-kr"><span>School marks</span><div>${marks(sn)}</div></div>
      ${lk ? `<a class="btn ghost small" href="/r/${esc(lk)}" target="_blank" rel="noopener">📄 Open ${esc(sn.name || 'their')}’s report</a>` : ''}</div>`; };
  const tile = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  shell('families', `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>${esc(f.name)}</h1><small class="pl-upd">${esc(code)}</small></header>
    <div class="ins ${st.tone} fp-st"><i>●</i><div><b>${st.label}</b><p>${esc(st.why)}</p><p class="ins-act">→ ${esc(st.act)}</p></div></div>
    <div class="pl-tiles fp-tiles">${tile(a.w.act, `day${a.w.act === 1 ? '' : 's'} active this week`)}${tile(a.w.q, 'questions this week')}${tile(a.w.min, 'minutes this week')}${tile(a.w.acc === null ? '–' : a.w.acc + '%', 'right this week')}</div>
    <div class="card"><h2>${kids.length > 1 ? 'Children' : 'Child'}</h2>${kids.length ? kids.map(kidCard).join('') : '<p class="muted" style="margin:0">Nothing synced yet.</p>'}</div>
    <div class="card"><h2>Weekly update</h2><p class="hint" style="margin:0 0 10px">${f.sent ? `Sent ${ago(f.sent)}` : 'Not sent yet'}${f.phone ? ` · +${esc(f.phone)}` : ' · no WhatsApp number yet'}</p><button class="btn" id="fpupd">📰 Open the weekly update</button></div>
    ${fb.length ? `<div class="card"><h2>Their feedback</h2>${fb.map((x) => `<p class="fd-fb">“${esc(x.text)}” <small>${ago(x.at)}</small></p>`).join('')}</div>` : ''}
    <details class="card fp-all"><summary><b>All details</b><span>minutes per day, books, features, devices</span></summary>${famDetail(r, fb, true)}</details>
    <div class="card"><h2>Settings</h2>
      <div class="fp-kr"><span>Plan</span><div><select class="pl-plan" data-code="${esc(code)}" aria-label="Plan">${planOpts(f.plan)}</select><small class="hint" id="fpsaved"></small></div></div>
      ${f.note ? `<div class="fp-kr"><span>Note</span><div>${esc(f.note)}</div></div>` : ''}
      <div class="fp-kr"><span>Joined</span><div>${f.created ? new Date(f.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'}</div></div>
      <button class="btn ghost danger fp-rm" id="fprm">Remove this family</button></div>`);
  $('back').onclick = () => navTo('families');
  $('fpupd').onclick = () => { UPD_OPEN = code; navTo('updates'); };
  app.querySelectorAll('[data-nav="updates"]').forEach((x) => (x.onclick = (e) => { e.preventDefault(); UPD_OPEN = code; navTo('updates'); }));
  const sel = app.querySelector('.pl-plan'); sel.onchange = async () => { sel.disabled = true;
    try { await adminApi({ action: 'pilot_note', code, plan: sel.value || null }); f.plan = sel.value || null; $('fpsaved').textContent = 'Saved. Applies next time they open the app.'; } catch (e) { alert('Couldn’t change the plan: ' + e.message); }
    sel.disabled = false; };
  $('fprm').onclick = async () => {
    if (!confirm(`Remove ${f.name}?\n\nTheir code (${code}) stops working, and their activity and feedback are deleted from the pilot. Progress on their own device isn't touched. This can't be undone.`)) return;
    $('fprm').disabled = true; $('fprm').textContent = 'Removing…';
    try { await adminApi({ action: 'pilot_remove', code }); PILOT = null; renderPilot(`Removed ${esc(f.name)}. Their code no longer works.`, 'families'); }
    catch (e) { $('fprm').disabled = false; $('fprm').textContent = 'Remove this family'; alert('Couldn’t remove: ' + e.message); }
  };
  window.scrollTo(0, 0);
}

/* ---------- questions students reported ---------- */
function renderReports() {
  setHash('#reports');
  shell('reports', `<header><h1>Reported questions</h1></header><div class="card" id="reports"><h2>Reported questions</h2><p class="muted" style="margin:0">Loading…</p></div>`);
  loadReports();
}
const REASON = { wrong_answer: 'The answer is wrong', unclear: 'The question doesn’t make sense', missing_figure: 'Needs a diagram or table they can’t see', off_topic: 'Not from the textbook', typo: 'Spelling or formatting mistake', other: 'Something else' };
async function loadReports() {
  const box = $('reports'); if (!box) return;
  let list;
  let stats = { right: 0, fine: 0, reasons: {} };
  try { const d = await adminApi({ action: 'reports' }); list = d.reports; stats = d.stats || stats; }
  catch (e) { box.innerHTML = `<h2>Reported questions</h2><div class="err">Couldn’t load reports: ${esc(e.message)}</div>`; return; }
  const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const qHTML = (q) => {
    const opts = Array.isArray(q.options) ? `<ol class="ropts" type="A">${q.options.map((o, i) => `<li class="${'ABCD'[i] === q.correct_option ? 'right' : ''}">${esc(o)}${'ABCD'[i] === q.correct_option ? ' ✓' : ''}</li>`).join('')}</ol>` : '';
    const parts = Array.isArray(q.parts) ? q.parts.map((p) => `<p class="rq-part"><b>${esc(p.label || '')}</b> ${esc(p.prompt || '')} <span class="muted">(${p.marks || 1} mark${p.marks > 1 ? 's' : ''})</span></p>${(p.mark_scheme || []).length ? `<ul class="rq-ms">${p.mark_scheme.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}`).join('') : '';
    return `${q.stem ? `<p class="rq-stem">${esc(q.stem)}</p>` : ''}${opts}${parts}${q.explanation ? `<p class="rq-exp"><b>Explanation:</b> ${esc(q.explanation)}</p>` : ''}${q.source_quote ? `<p class="hint" style="margin:0">Source${q.pages ? `, pp. ${esc(q.pages)}` : ''}: “${esc(q.source_quote)}”</p>` : ''}`;
  };
  box.innerHTML = `${list.length ? '' : '<h2>Reported questions</h2>'}
    ${list.length ? '<p class="hint" style="margin:0">Questions students flagged. Each question was written on that student’s device, so it only ever reached them, and they no longer see it. Decide who was right: it keeps a record of how often the AI gets questions wrong.</p>' : '<p class="muted" style="margin:0">Nothing to check. When a student taps “Report a problem” on a question, it shows up here.</p>'}
    ${stats.right + stats.fine ? `<p class="rstats">Checked so far: <b>${stats.right}</b> real problem${stats.right === 1 ? '' : 's'} · <b>${stats.fine}</b> question${stats.fine === 1 ? ' was' : 's were'} fine${stats.right ? ` · most common: ${esc(REASON[Object.entries(stats.reasons).sort((a, b) => b[1] - a[1])[0][0]] || '')}` : ''}</p>` : ''}
    ${list.map((r, i) => `<div class="rep" data-i="${i}">
      <div class="rep-top"><span class="rtag">${esc(REASON[r.reason] || r.reason)}</span><span class="muted" style="font-size:13px">${when(r.t)}${r.lang === 'zh' ? ' · 中文' : ''}</span></div>
      <div class="hint" style="margin:0">${esc((r.book || {}).title || 'Unknown book')}${(r.book || {}).code ? ` · ${esc(r.book.code)}` : (r.book || {}).library ? '' : ' · student’s own upload'}${(r.unit || {}).title ? ` · ${esc(r.unit.title)}` : ''}${r.q && r.q.level ? ` · Level ${r.q.level}` : ''}</div>
      ${r.note ? `<p class="rnote">“${esc(r.note)}”</p>` : ''}
      <details><summary>Show the question</summary><div class="rq">${qHTML(r.q || {})}${r.answer ? `<p class="rq-ans"><b>Student’s answer:</b> ${esc(r.answer)}</p>` : ''}</div></details>
      <div class="acts verdicts"><button class="btn small" data-resolve="${i}" data-v="right">Student is right: bad question</button><button class="btn ghost small" data-resolve="${i}" data-v="fine">Question is fine</button></div>
    </div>`).join('')}`;
  box.querySelectorAll('[data-resolve]').forEach((b) => (b.onclick = async () => {
    const r = list[+b.dataset.resolve]; const row = b.closest('.rep'); row.querySelectorAll('[data-resolve]').forEach((x) => (x.disabled = true)); const label = b.textContent; b.textContent = 'Saving…';
    try { await adminApi({ action: 'resolve', path: r.path, sha: r.sha, verdict: b.dataset.v }); loadReports(); }
    catch (e) { alert(e.message); row.querySelectorAll('[data-resolve]').forEach((x) => (x.disabled = false)); b.textContent = label; }
  }));
}

/* ---------- add a textbook ---------- */
let draft = null; // { fileName, pageCount, pageTexts, units: [{ title, startPage, endPage, text, figures }], hidden: [], lang, method }
const steps = (k) => `<div class="steps">${['1. Upload', '2. Check chapters', '3. Details', '4. Publish'].map((s, i) => `<span class="${i === k ? 'on' : ''}">${s}</span>`).join('')}</div>`;

// 30 Dec 2026 (Philip: "once I click upload, things should just work in the background"): the phone only sends the PDF,
// in pieces; the server reads it, finds the chapters, publishes it hidden from families and starts the autopilot.
function renderUpload(msg) {
  let lic = LICENCES[0], ucty = '', ulev = '';
  // 30 Dec 2026 (Philip): say up front which school system and level the book is for (or let Buddy work it out)
  const UCTY = [['hk', 'Hong Kong'], ['sg', 'Singapore'], ['', 'Let Buddy decide']], ULEV = ['P1–P2', 'P3–P4', 'P5–P6', 'S1–S3', 'S4–S6', ''];
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Add a book</h1></header>
  <div class="card">
    <h2>Upload the PDF</h2>
    <p class="hint" style="margin:0 0 10px">Choose the PDF. Once it has uploaded you can leave: Buddy reads it, publishes it (hidden from families) and sets it up by itself.</p>
    <b style="display:block;font-size:14px;margin-bottom:6px">Licence</b>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">${LICENCES.map((l, i) => `<button type="button" class="btn ${i ? 'ghost' : ''}" data-ulic="${esc(l)}">${esc(l)}</button>`).join('')}</div>
    <b style="display:block;font-size:14px;margin-bottom:6px">School system</b>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">${UCTY.map(([v, l]) => `<button type="button" class="btn ${v ? 'ghost' : ''}" data-ucty="${v}">${l}</button>`).join('')}</div>
    <b style="display:block;font-size:14px;margin-bottom:6px">Level</b>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">${ULEV.map((v) => `<button type="button" class="btn ${v ? 'ghost' : ''}" data-ulev="${v}">${v || 'Let Buddy decide'}</button>`).join('')}</div>
    <p class="hint" id="ustyle" style="margin:0 0 12px;background:#F2F4F9;border-radius:10px;padding:10px 12px"></p>
    <label class="check"><input type="checkbox" id="rights"> PrepBuddy owns the rights to this book (we wrote it or have a licence), so it can be shared with every PrepBuddy student.</label>
    <input type="file" id="file" accept="application/pdf,.pdf" disabled style="margin-top:10px">
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <div id="prog" hidden><div class="progress"><i id="bar" style="width:0%"></i></div><p class="hint" id="pmsg"></p></div>
  </div>
  <p class="hint" style="text-align:center"><a href="#" id="oldway">Check the chapters yourself before publishing (stay on the page)</a></p>`;
  $('back').onclick = () => renderLibrary();
  $('oldway').onclick = (e) => { e.preventDefault(); renderUploadOld(); };
  app.querySelectorAll('[data-ulic]').forEach((x) => (x.onclick = () => { lic = x.dataset.ulic; app.querySelectorAll('[data-ulic]').forEach((y) => y.classList.toggle('ghost', y !== x)); }));
  // 30 Dec 2026 (Philip: "make it clear for me"): what style the questions will follow, for the choice made
  const styleNote = () => { const t = !ucty || !ulev ? '<b>Question style:</b> Buddy works out the school system and level from the book’s first pages, then picks the style below. Hong Kong S4–S6 follows the DSE; the rest follow the book’s own exercises.'
    : ucty === 'hk' && ulev === 'S4–S6' ? '<b>Question style: the DSE.</b> Questions follow the real DSE papers for this subject (pictures, (1)(2)(3) questions, length). The book’s own exercises are used as examples.'
    : ucty === 'sg' && ulev === 'P5–P6' ? '<b>Question style: the PSLE.</b> Questions follow the PSLE style (an estimate until we have real papers), with the book’s exercises as examples.'
    : `<b>Question style: the book’s own exercises.</b> There’s no ${ucty === 'hk' ? 'DSE' : 'PSLE'} at this level, so Buddy copies the style of the book’s exercise questions${ucty === 'sg' ? ' (if it has none, a PSLE-based estimate)' : ' (if it has none, a general exam style)'}.`;
    $('ustyle').innerHTML = t; };
  styleNote();
  app.querySelectorAll('[data-ucty]').forEach((x) => (x.onclick = () => { ucty = x.dataset.ucty; app.querySelectorAll('[data-ucty]').forEach((y) => y.classList.toggle('ghost', y !== x)); styleNote(); }));
  app.querySelectorAll('[data-ulev]').forEach((x) => (x.onclick = () => { ulev = x.dataset.ulev; app.querySelectorAll('[data-ulev]').forEach((y) => y.classList.toggle('ghost', y !== x)); styleNote(); }));
  $('rights').onchange = () => { $('file').disabled = !$('rights').checked; };
  $('file').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return renderUpload('Choose a PDF file.');
    $('prog').hidden = false; $('file').disabled = true;
    const show = (pct, m) => { $('bar').style.width = pct + '%'; $('pmsg').textContent = m; };
    try {
      const uid = rand(12, 'abcdefghijkmnpqrstuvwxyz23456789'), SIZE = 2400000, n = Math.ceil(file.size / SIZE), shas = new Array(n);
      if (n > 60) throw new Error('This PDF is over 140 MB. Make it smaller first (e.g. one chapter per file).');
      const b64of = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(blob); });
      let k = 0, done = 0; show(2, `Uploading… 0 of ${n}`);
      await Promise.all([0, 1, 2].map(async () => { while (k < n) { const i = k++, b64 = await b64of(file.slice(i * SIZE, (i + 1) * SIZE));
        for (let t = 1; ; t++) { try { shas[i] = (await adminApi({ action: 'ingest_chunk', uid, b64 })).sha; break; } catch (er) { if (t >= 3 || er.status === 401) throw er; await new Promise((r) => setTimeout(r, 1500 * t)); } }
        done++; show(Math.round(95 * done / n), `Uploading… ${done} of ${n}`); } }));
      await adminApi({ action: 'ingest_start', uid, shas, fileName: file.name, licence: lic, country: ucty, level: ulev });
      app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Add a book</h1></header>
        <div class="card" style="border:2px solid #1E7A50"><span class="st-pill ok">Uploaded</span><h2 style="font-size:19px;margin:8px 0 4px">Buddy has “${esc(file.name)}”</h2>
        <p class="hint" style="margin:0">You can leave this page now. Buddy reads the book and publishes it (hidden from families) in about 5 minutes, then sets it up by itself, about 40 minutes more. Follow it in the Library.</p>
        <button class="btn" id="tolib" style="width:100%;margin-top:12px">Go to the Library</button></div>`;
      $('back').onclick = $('tolib').onclick = () => renderLibrary();
    } catch (err) { renderUpload(err.message || 'The upload stopped. Try again.'); }
  };
}
function renderUploadOld(msg) {
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Add a book</h1></header>${steps(0)}
  <div class="card">
    <h2>Upload the PDF</h2>
    <p class="hint" style="margin:0">Add a book PrepBuddy owns the rights to (written by us, or licensed to us). Its text is shared with every family who adds it.</p>
    <input type="file" id="file" accept="application/pdf,.pdf">
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <div id="prog" hidden><div class="progress"><i id="bar" style="width:0%"></i></div><p class="hint" id="pmsg"></p></div>
  </div>`;
  $('back').onclick = () => renderLibrary();
  $('file').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    $('prog').hidden = false; $('file').disabled = true;
    const show = (pct, m) => { $('bar').style.width = pct + '%'; $('pmsg').textContent = m; };
    try {
      const { readBook, unitsFromStarts } = await import('./book.js');
      const book = await readBook(new Uint8Array(await file.arrayBuffer()), (i, n, m) => show(Math.round(90 * i / n), m || `Reading page ${i} of ${n}`));
      let heads = [];
      try { heads = await readHeadings(file, book, show); } catch (e) { console.warn('headings', e); }
      if (heads.length) for (const u of book.units || []) if (u.startPage && u.endPage) u.text = book.pageTexts.slice(u.startPage - 1, u.endPage).join('\n\n');
      const hOut = heads.filter((h) => h.level !== 'sub').map((h) => `p${h.p}: ${h.number ? `${h.number} ` : ''}${h.title}${h.level === 'chapter' ? ' (chapter title)' : ' (section inside a chapter)'}`).join('\n');
      show(96, 'Checking chapter names with AI…');
      let units = book.units, method = book.method;
      try {
        const r = await aiApi('chapters', { title: file.name, text: hOut ? `HEADINGS READ FROM THE PAGE PICTURES (reliable: the text below can be garbled by scanning; use these for the titles, numbers and start pages)\n${hOut}\n\n${book.outline}` : book.outline, pageCount: book.pageCount });
        const t = unitsFromStarts(book.pageTexts, r.chapters || []);
        const chars = (us) => us.reduce((a, u) => a + u.text.length, 0);
        if (t.length >= 2 && t.length <= 150 && chars(t) >= 0.6 * chars(units)) {
          const figs = units.flatMap((u) => u.figures || []);
          t.forEach((u) => { u.figures = figs.filter((f, i, a) => f.page >= u.startPage && f.page <= u.endPage && a.findIndex((g) => g.page === f.page) === i).slice(0, 6); });
          units = t; method = 'ai';
        }
      } catch (err) { /* keep the reader's own split */ }
      const sample = units.slice(0, 3).map((u) => u.text).join(' ').slice(0, 20000);
      const kana = (sample.match(/[\u3040-\u30ff]/g) || []).length, cjk = (sample.match(/[㐀-鿿]/g) || []).length, words = (sample.match(/[A-Za-z]{2,}/g) || []).length;
      draft = { file, fileName: file.name, title: book.title, pageCount: book.pageCount, pageTexts: book.pageTexts, units, hidden: [], lang: kana >= 2 && kana > (kana + cjk) * 0.1 ? 'ja' : cjk > words ? 'zh-HK' : /\b(le|la|les|des|est|une|et|dans|pour)\b/gi.test(sample) && (sample.match(/\b(le|la|les|des|est|une|dans|pour)\b/gi) || []).length > (sample.match(/\b(the|and|is|of|to|in)\b/gi) || []).length ? 'fr' : 'en', method };
      // 29 Dec 2026 (Philip chose A): exercise / practice / revision sections are practice pages, not chapters
      if (draft.units.length > 1) { const pr = draft.units.filter((u) => PRACT.test(u.title)); if (pr.length && pr.length < draft.units.length) { draft.practice = pr; draft.units = draft.units.filter((u) => !pr.includes(u)); } }
      // the book's details (title, subject, level, licence…) are read from its first pages while chapters are checked
      draft.infoP = aiApi('bookinfo', { fileName: file.name, pdfTitle: book.title, text: book.pageTexts.slice(0, 8).join('\n\n').slice(0, 12000) }).catch(() => null);
      renderChapters();
    } catch (err) { renderUploadOld(err.message || 'That PDF could not be read.'); }
  };
}

// 29 Dec 2026 (Philip): scanned books often have a garbled text layer ("2.5" read as "回", a heading missing). Buddy reads
// the headings off small pictures of the pages, then the clean headings are put back into the page text, so the chapter
// split, the chapter maps and the plans all see "2.5 Prokaryotic cells and eukaryotic cells".
async function readHeadings(file, book, show) {
  const pdfjs = await import('../vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const N = Math.min(book.pageCount, 300), heads = [], B = 8; let done = 0;
  const shot = async (n) => { const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(2, 760 / v1.width) }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height); const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise; pg.cleanup(); const u = c.toDataURL('image/jpeg', 0.55); c.width = c.height = 0; return u; };
  const run = async (pages) => {
    const images = []; for (const n of pages) images.push(await shot(n));
    const text = pages.map((n, i) => `[image ${i + 1}]\n${book.pageTexts[n - 1] || ''}`).join('\n\n').padEnd(220, ' ');
    for (let t = 0; t < 2; t++) { try { const r = await aiApi('chapters', { mode: 'headings', title: file.name, text, images }); for (const h of r.headings || []) if (pages[h.i]) heads.push({ ...h, p: pages[h.i] }); break; } catch (e) { if (t) console.warn('headings', pages[0], e); } }
    done += pages.length; show(90 + Math.round(5 * done / N), `Reading the headings on the pages: ${done} of ${N}…`);
  };
  const batches = []; for (let p = 1; p <= N; p += B) batches.push(Array.from({ length: Math.min(B, N - p + 1) }, (_, k) => p + k));
  let k = 0; await Promise.all([0, 1, 2].map(async () => { while (k < batches.length) await run(batches[k++]); }));
  try { await pdf.destroy(); } catch (e) {}
  heads.sort((a, b) => a.p - b.p);
  // put the clean headings back into the text: replace the garbled line that holds the title, or add it at the top of its page
  const low = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (const h of heads) { if (h.level === 'sub' && !h.number) continue;
    const clean = `${h.number ? `${h.number} ` : ''}${h.title}`, lines = (book.pageTexts[h.p - 1] || '').split('\n'), want = low(h.title);
    if (!want || lines.some((l) => low(l) === low(clean))) continue;
    const j = lines.findIndex((l) => low(l).includes(want)); if (j >= 0 && low(lines[j]).length < want.length + 40) lines[j] = clean; else lines.unshift(clean);
    book.pageTexts[h.p - 1] = lines.join('\n'); }
  return heads;
}
// 29 Dec 2026 (Philip: "I need to see the PDF, those particular pages, not only what you extracted"): every page of a
// book is kept as a picture (library/<id>/pages/p<N>.jpg), so the chapter plan can show a part's real pages
async function pagePictures(file, pageCount, show) {
  const pdfjs = await import('../vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const N = Math.min(pdf.numPages, pageCount || pdf.numPages, 400), out = [];
  for (let n = 1; n <= N; n++) {
    const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(2, 1000 / v1.width) }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height); const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise; pg.cleanup();
    out.push({ n, b64: c.toDataURL('image/jpeg', 0.6).split(',')[1] }); c.width = c.height = 0;
    if (show) show(n, N);
  }
  try { await pdf.destroy(); } catch (e) {}
  return out;
}
// a part's pages in the PDF, as numbers (the same estimate as secPages)
const secPageNums = (u, list, x) => { const len = (list[list.length - 1] || {}).e || 1; if (!(u && u.startPage && u.endPage >= u.startPage)) return null;
  const n = u.endPage - u.startPage + 1, a = u.startPage + Math.min(n - 1, Math.floor((x.s / len) * n)), b = Math.max(a, u.startPage + Math.min(n - 1, Math.ceil((x.e / len) * n) - 1)); return [a, b]; };
// 29 Dec 2026: a section's pages in the PDF (from the chapter's own start and end pages), not a guess from text length
const secPages = (u, list, x) => { const len = (list[list.length - 1] || {}).e || 1;
  if (u && u.startPage && u.endPage >= u.startPage) { const n = u.endPage - u.startPage + 1, a = u.startPage + Math.min(n - 1, Math.floor((x.s / len) * n)), b = Math.max(a, u.startPage + Math.min(n - 1, Math.ceil((x.e / len) * n) - 1)); return a === b ? `p. ${a}` : `pp. ${a}–${b}`; }
  const a = Math.floor(x.s / 2500) + 1, b = Math.max(a, Math.ceil(x.e / 2500)); return `about ${a === b ? `page ${a}` : `pages ${a}–${b}`} of the chapter`; };
// 29 Dec 2026: a section whose title starts like this is the book's practice questions, not a chapter
const PRACT = /^\s*(?:\d+(?:\.\d+)*\s*)?(?:exercises?|practice(?:\s+(?:questions|tests?|papers?))?|revision(?:\s+(?:exercises?|questions))?|self[- ]?tests?|test yourself|quick checks?|check ?points?|review questions|chapter (?:review|tests?|exercises?)|end[- ]of[- ]chapter|questions?|練習|習題|評估|試題|溫習|温習)(?![a-z])/i;
function renderChapters(openSplit = -1) {
  const d = draft;
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Start again">‹</button><h1>Check the chapters</h1></header>${steps(1)}
  <div class="card">
    <p class="hint" style="margin:0">${d.units.length} chapters found in ${d.pageCount} pages${d.method === 'ai' ? ', checked by AI' : ''}. Rename, merge, split or hide parts students shouldn’t revise (contents, index, answers). Open “Preview” to check a chapter starts in the right place.</p>
    <div>${d.units.map((u, i) => `<div class="chap">
      <div class="top"><span class="num">${i + 1}</span><input value="${esc(u.title)}" data-title="${i}" aria-label="Chapter ${i + 1} name"><span class="pp">pp. ${u.startPage}–${u.endPage}</span></div>
      <details><summary>Preview</summary><pre>${esc(u.text.slice(0, 700))}${u.text.length > 700 ? '…' : ''}</pre></details>
      ${openSplit === i ? `<div class="split" style="display:block"><b style="display:block;margin:6px 0">Which page does the new part start on? Tap it.</b>${Array.from({ length: u.endPage - u.startPage }, (_, k) => u.startPage + 1 + k).map((p) => { const ls = (d.pageTexts[p - 1] || '').split('\n').map((x) => x.trim()).filter((x) => x.length > 3 && /[A-Za-z\u4e00-\u9fff]{3}/.test(x)).slice(0, 3);
          return `<button class="btn ghost" data-at="${p}" style="display:block;width:100%;text-align:left;margin:6px 0;padding:10px 12px;font-weight:400"><b>Page ${p}</b><span style="display:block;font-size:13px;color:#5A6480;margin-top:2px">${esc(ls.join(' · ').slice(0, 140)) || '(no text)'}</span></button>`; }).join('')}<button class="link" id="nosplit">Cancel</button></div>`
        : `<div class="acts">${i < d.units.length - 1 ? `<button class="link" data-merge="${i}">Merge with next</button>` : ''}${u.endPage > u.startPage ? `<button class="link" data-split="${i}">Split</button>` : ''}<button class="link" data-topr="${i}">Practice pages</button><button class="link red" data-hide="${i}">Hide</button></div>`}
    </div>`).join('')}</div>
    ${(d.practice || []).length ? `<h3>Practice pages (not chapters)</h3><p class="hint" style="margin:0 0 6px">The book’s own exercises. Buddy links each question to the part it tests and uses it as an example of how this book tests that part. Families don’t see these as chapters.</p><div>${d.practice.map((u, i) => `<div class="chap"><div><b>📝 ${esc(u.title)}</b> <span class="hint">pp. ${u.startPage}–${u.endPage}</span></div><div class="acts"><button class="link" data-pchap="${i}">Make it a chapter</button><button class="link red" data-phide="${i}">Hide</button></div></div>`).join('')}</div>` : ''}
    ${d.hidden.length ? `<h3>Hidden (${d.hidden.length})</h3><div>${d.hidden.map((u, i) => `<div class="row"><div class="meta"><b>${esc(u.title)}</b><span>pp. ${u.startPage}–${u.endPage}</span></div><button class="link" data-show="${i}">Show</button></div>`).join('')}</div>` : ''}
  </div>
  <button class="btn" id="next" ${d.units.length ? '' : 'disabled'}>Next: book details</button>`;
  $('back').onclick = () => { const m = draft && draft.match; draft = null; m ? renderMatchStart() : renderUpload(); };
  const pageText = (a, b) => d.pageTexts.slice(a - 1, b).join('\n\n');
  app.querySelectorAll('[data-title]').forEach((inp) => (inp.oninput = () => { d.units[+inp.dataset.title].title = inp.value; }));
  app.querySelectorAll('[data-merge]').forEach((b) => (b.onclick = () => {
    const i = +b.dataset.merge, A = d.units[i], B = d.units[i + 1];
    A.endPage = B.endPage; A.text = pageText(A.startPage, A.endPage);
    A.figures = [...(A.figures || []), ...(B.figures || [])].slice(0, 6);
    d.units.splice(i + 1, 1); renderChapters();
  }));
  app.querySelectorAll('[data-split]').forEach((b) => (b.onclick = () => renderChapters(+b.dataset.split)));
  const ns = $('nosplit'); if (ns) ns.onclick = () => renderChapters();
  app.querySelectorAll('[data-at]').forEach((b) => (b.onclick = () => {
    const i = openSplit, A = d.units[i], at = +b.dataset.at;
    const first = ((d.pageTexts[at - 1] || '').split('\n').map((x) => { x = x.trim(); return /[A-Za-z]{3}/.test(x) ? x.replace(/^[^A-Za-z0-9]+/, '') : x.replace(/^[^\p{L}\p{N}]+/u, ''); }).find((x) => x.length > 3 && /[A-Za-z\u4e00-\u9fff]{3}/.test(x)) || '').slice(0, 80);
    const B = { title: first || `${A.title} (part 2)`, startPage: at, endPage: A.endPage, text: pageText(at, A.endPage), figures: (A.figures || []).filter((f) => f.page >= at) };
    A.endPage = at - 1; A.text = pageText(A.startPage, A.endPage); A.figures = (A.figures || []).filter((f) => f.page < at);
    d.units.splice(i + 1, 0, B); renderChapters();
  }));
  app.querySelectorAll('[data-pchap]').forEach((b) => (b.onclick = () => { d.units.push(...d.practice.splice(+b.dataset.pchap, 1)); d.units.sort((x, y) => x.startPage - y.startPage); renderChapters(); }));
  app.querySelectorAll('[data-phide]').forEach((b) => (b.onclick = () => { d.hidden.push(...d.practice.splice(+b.dataset.phide, 1)); renderChapters(); }));
  app.querySelectorAll('[data-topr]').forEach((b) => (b.onclick = () => { d.practice = [...(d.practice || []), ...d.units.splice(+b.dataset.topr, 1)]; renderChapters(); }));
  app.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = () => { d.hidden.push(...d.units.splice(+b.dataset.hide, 1)); renderChapters(); }));
  app.querySelectorAll('[data-show]').forEach((b) => (b.onclick = () => { d.units.push(...d.hidden.splice(+b.dataset.show, 1)); d.units.sort((x, y) => x.startPage - y.startPage); renderChapters(); }));
  $('next').onclick = () => { if (d.units.some((u) => !u.title.trim())) return alert('Every chapter needs a name.'); d.match ? renderMatchMake() : renderDetails(null); };
  if (d.match) $('next').textContent = 'Next: make the matching book';
}

/* ---------- review a library book's shared questions (2 Dec 2026) ----------
   Every question in the book's bank with its answer; tick the bad ones and delete them. Phones that already have the
   book drop them at their next library check (the catalog's rev is bumped); a child's own record of a deleted question goes too. */
// questions write tables as markdown (| a | b |): show them as real tables
// blanks ("? × 10", "□", "[A]") shown as boxes, as in the app
const QBOX = 'display:inline-block;text-align:center;box-sizing:border-box;min-width:1.6em;padding:.3em .3em;border:2px solid #2F6FD6;border-radius:5px;vertical-align:baseline;text-box:trim-both cap alphabetic;color:#2F6FD6;font-size:.8em;font-weight:700;line-height:1';
const boxText = (h) => h.replace(/□|\[([A-F])\]|(^|[\s(=+\-−×÷])\?(?=[\s)=+\-−×÷,]|$)/gm, (m, letter, lead) => `${lead || ''}<span style="${QBOX}">${letter || '\u200b'}</span>`);
const mdText = (t) => {
  const out = [], lines = boxText(esc(t)).split('\n'); let tbl = [];
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const flush = () => { if (!tbl.length) return; const body = tbl.filter((l) => !/^\s*\|[\s:|-]+\|\s*$/.test(l));
    out.push(`<table style="border-collapse:collapse;margin:6px 0;white-space:normal">${body.map((l, k) => `<tr>${cells(l).map((c) => `<${k ? 'td' : 'th'} style="border:1px solid #DCE2EE;padding:3px 10px;text-align:left">${c}</${k ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table>`); tbl = []; };
  for (const l of lines) { if (/^\s*\|.*\|\s*$/.test(l)) tbl.push(l); else { flush(); out.push(l); } }
  flush(); return out.join('\n').replace(/\n?(<table)/g, '$1').replace(/(<\/table>)\n?/g, '$1');
};
const TYPE_NAME = { mcq: 'Multiple choice', graph: 'Pick the graph', short: 'Short answer', structured: 'Multi-part', essay: 'Writing', match: 'Matching', order: 'Put in order', select: 'Tap all that fit', sort: 'Sort into groups', drawchoice: 'Pick the drawing' };
// The app draws maths with KaTeX; this review page shows the same simple notation as plain text ($\text{km}^2$ → km²)
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
const latexPlain = (h) => String(h).replace(/\$([^$<]{1,80})\$/g, (m, x) => x
  .replace(/\\(?:text|mathrm|mathbf)\{([^}]*)\}/g, '$1').replace(/\\[dt]?frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2')
  .replace(/\^\{?(-?\d+)\}?/g, (n, d) => [...d].map((c) => SUP[c] || c).join(''))
  .replace(/\\times/g, '×').replace(/\\div/g, '÷').replace(/\\cdot/g, '·').replace(/\\pi/g, 'π').replace(/\\(?:,|;|quad| )/g, ' ').replace(/[{}]/g, ''));
// ---------- 18 Dec 2026 (Philip): a book's lessons, written once on the server and approved here ----------
// Families only get a library lesson once it's approved; until then each phone writes its own (as before).
async function renderLessons(book, note) {
  setHash('#library');
  const r = await libFetch(`library/${book.id}/lessons.json?t=${Date.now()}`, { cache: 'no-store' });
  const all = r.ok ? await r.json().catch(() => ({})) : {};
  const units = book.units || [];
  const lmd = (t) => esc(String(t || '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const st = (u) => { const l = all[u.id]; return !l || !Array.isArray(l.steps) || !l.steps.length ? 'none' : l.pending ? 'review' : 'ok'; };
  const count = (k) => units.filter((u) => st(u) === k).length;
  const chip = { none: '<span class="tag" style="background:#EEF1F8;color:#55607E">Not written</span>', review: '<span class="tag warn">To review</span>', ok: '<span class="tag" style="background:#E3F4EA;color:#137A4B">Approved</span>' };
  const chk = (c, label) => (c ? `<div style="margin:6px 0 0;padding:8px 10px;background:#F6F8FC;border-radius:8px"><div class="hint" style="margin:0 0 2px">${label}</div><b>${esc(c.question)}</b><ol type="A" style="margin:4px 0 0 20px;padding:0">${(c.options || []).map((o, k) => `<li ${k === c.answer ? 'style="font-weight:700;color:#1E7A50"' : ''}>${esc(o)}${k === c.answer ? ' ✓' : ''}</li>`).join('')}</ol>${c.why ? `<div class="hint" style="margin:4px 0 0">Why: ${esc(c.why)}</div>` : ''}</div>` : '');
  const lessonHTML = (l) => `${l.intro ? `<p style="margin:6px 0 10px"><i>${lmd(l.intro)}</i></p>` : ''}${l.steps.map((s, i) => `<div style="border:1px solid #DCE2EE;border-radius:10px;padding:10px 12px;margin:8px 0">
      <b>${i + 1}. ${esc(s.heading)}</b>${(s.examples || []).length ? ` <span class="hint">(${esc(s.examples.join(', '))})</span>` : ''}
      <div style="white-space:pre-wrap;margin:4px 0">${lmd(s.explain)}</div>${s.example ? `<div style="white-space:pre-wrap;background:#FFF8E8;border-radius:8px;padding:8px 10px;margin:6px 0">${lmd(s.example)}</div>` : ''}
      ${chk(s.check, 'Quick check (on phones this is replaced by the closest approved question when there is one)')}
      ${s.again ? `<details style="margin-top:6px"><summary class="hint">If they get it wrong: taught another way, checked again</summary><div style="white-space:pre-wrap;margin:6px 0">${lmd(s.again)}</div>${chk(s.check2, 'Second check')}${s.again2 ? `<div style="white-space:pre-wrap;margin:6px 0"><span class="hint">Third way:</span> ${lmd(s.again2)}</div>` : ''}</details>` : ''}
    </div>`).join('')}${(l.summary || []).length ? `<div style="margin:8px 0"><b>Summary</b><ul style="margin:4px 0 0 18px;padding:0">${l.summary.map((x) => `<li>${lmd(x)}</li>`).join('')}</ul></div>` : ''}`;
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Lessons</h1></header>
  ${note ? `<div class="ok">${esc(note)}</div>` : ''}
  <div class="card">
    <h2>${esc(book.title)}</h2>
    <p class="hint" style="margin:0 0 10px">Each chapter’s lesson is written once. Families only get it after you approve it, and then every family gets the same lesson. ${count('ok')} approved · ${count('review')} to review · ${count('none')} not written.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 6px">
      ${count('none') ? `<button class="btn" id="lwrite">Write the ${count('none')} missing lesson${count('none') === 1 ? '' : 's'}</button>` : ''}
      ${count('review') ? `<button class="btn" id="lokall" style="background:#1E7A50">Approve all ${count('review')} to review</button>` : ''}
    </div>
    ${units.map((u, i) => { const s = st(u), l = all[u.id]; return `<details ${s === 'review' && i === units.findIndex((x) => st(x) === 'review') ? 'open' : ''} style="border-top:1px solid #E6EAF4;padding:8px 0">
      <summary style="display:flex;gap:8px;align-items:center;cursor:pointer"><b style="flex:1">${i + 1}. ${esc(u.title)}</b>${chip[s]}</summary>
      ${s === 'none' ? '<p class="hint">No lesson yet.</p>' : lessonHTML(l)}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
        ${s === 'review' ? `<button class="btn" data-lok="${esc(u.id)}" style="background:#1E7A50">Approve this lesson</button>` : ''}
        <button class="btn ghost" data-lre="${esc(u.id)}">${s === 'none' ? 'Write this lesson' : 'Rewrite this lesson'}</button>
      </div></details>`; }).join('')}
    <div id="msg"></div>
  </div>`;
  $('back').onclick = () => renderBook(book);
  const saveAll = async (next, btn, done) => {
    btn.disabled = true; btn.textContent = 'Saving…';
    try { const { sha } = await adminApi({ action: 'blob', content: b64(JSON.stringify(next, null, 1)) }); await adminApi({ action: 'lessons', id: book.id, sha, note: done }); renderLessons(book, `${done}. Families get ${done.startsWith('Approved 1 ') ? 'it' : 'them'} in about 1–2 minutes.`); }
    catch (e) { $('msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; btn.disabled = false; btn.textContent = 'Try again'; }
  };
  const approve = (ids, btn) => { const next = JSON.parse(JSON.stringify(all)); for (const id of ids) if (next[id]) { delete next[id].pending; next[id].checked = true; } saveAll(next, btn, `Approved ${ids.length} lesson${ids.length === 1 ? '' : 's'}`); };
  app.querySelectorAll('[data-lok]').forEach((b) => (b.onclick = () => approve([b.dataset.lok], b)));
  if ($('lokall')) $('lokall').onclick = (e) => { if (confirm(`Approve all ${count('review')} lessons? Families will get them.`)) approve(units.filter((u) => st(u) === 'review').map((u) => u.id), e.target); };
  const write = async (ids, btn) => { btn.disabled = true; btn.textContent = 'Starting…'; try { const { job } = await adminApi({ action: 'lesson_start', id: book.id, units: ids }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · lessons`, t: Date.now() }]); renderJob(job); } catch (e) { $('msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; btn.disabled = false; btn.textContent = 'Try again'; } };
  app.querySelectorAll('[data-lre]').forEach((b) => (b.onclick = () => { if (st(units.find((u) => u.id === b.dataset.lre)) === 'none' || confirm('Write this chapter’s lesson again? The new one waits for your approval; families keep the current one until then.')) write([b.dataset.lre], b); }));
  if ($('lwrite')) $('lwrite').onclick = (e) => write(null, e.target);
}
// 18 Dec 2026 (Philip): each chapter's skills (what the learner must be able to do), written once by Buddy and checked here.
// Questions are aimed at the skills (and difficulties) with the fewest questions; lessons teach the skills in order.
const SK_LV = { 1: 'Remember', 2: 'Understand', 3: 'Apply', 4: 'Analyse' };
const SK_SH = ['#9DBBF3', '#2F6BDE', '#173A85']; // easy, medium, hard
// 29 Dec 2026 (Philip: why are these red): a key idea sits under its main part and can also cover other parts (k.also)
const covK = (k, t) => k.sec === t || (Array.isArray(k.also) && k.also.includes(t));
// 29 Dec 2026: the four coverage checks per chapter, shared by the Coverage page and the book page's steps
async function coverData(book) {
  const get = (f, d) => libFetch(`library/${book.id}/${f}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : d)).catch(() => d);
  const [sk, bank, secs] = await Promise.all([get('skills.json', {}), get('questions.json', {}), get('sections.json', {})]);
  const units = book.units || [], NEED = 3, txt = {};
  await Promise.all(units.map(async (u) => { if (secs[u.id] && Array.isArray(secs[u.id].list)) txt[u.id] = normT(await libFetch(`library/${book.id}/${u.id}.txt`).then((r) => (r.ok ? r.text() : '')).catch(() => '')); }));
  const check = (u) => {
    const S = secs[u.id] && Array.isArray(secs[u.id].list) ? secs[u.id].list : null, e = sk[u.id] || {}, ks = e.skills || [], qs = (bank[u.id] || []).filter((q) => !q.pending);
    if (!S) return { none: true };
    const teach = S.filter((x) => x.k === 'teach'), T = txt[u.id] || '';
    const inPart = S.map(() => 0); if (T) for (const q of qs) { const p = locateQ(T, q.source_quote || q.source); if (p < 0) continue; const i = S.findIndex((x) => p >= x.s && p < x.e); if (i >= 0) inPart[i]++; }
    const noIdea = teach.filter((x) => !ks.some((k) => covK(k, x.t)));
    const goals = Array.isArray(e.goals) ? e.goals.filter((g) => !g.skip) : null, openG = goals ? goals.filter((g) => !ks.some((k) => (k.goal || []).includes(g.q))) : null;
    const shortK = ks.map((k) => [k, qs.filter((q) => q.skill === k.id).length]).filter(([, n]) => n < NEED);
    const kOk = (t) => ks.some((k) => covK(k, t) && qs.filter((q) => q.skill === k.id).length >= NEED); // 29 Dec 2026: covered through its key idea
    const shortP = T ? S.map((x, i) => [x, inPart[i]]).filter(([x, n]) => x.k === 'teach' && x.e - x.s > 400 && n < NEED && !kOk(x.t)) : [];
    const c = [!!secs[u.id].checked, !!ks.length && !noIdea.length, !!goals && !openG.length, !!ks.length && !shortK.length && !shortP.length];
    return { S, teach, ks, noIdea, goals, openG, shortK, shortP, c, done: c.every(Boolean) };
  };
  return { sk, bank, secs, units, NEED, check };
}
// 29 Dec 2026 (Philip: "How can I be confident that we have covered what needs to be covered", chose B): one page per book.
// Each chapter passes four checks: its parts match the book (the admin confirms once), every teaching part has a key idea,
// the book's own Key learning is covered, and every key idea and teaching part has 3+ approved questions. Below: every
// part Buddy called "not taught", so the riskiest call is checked in one place.
async function renderCoverage(book, note, openId) {
  setHash('#library');
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Coverage</h1></header><div class="card"><p class="hint">Checking…</p></div>`;
  $('back').onclick = () => renderBook(book);
  const { sk, bank, secs, units, NEED, check } = await coverData(book);
  const R = {}; for (const u of units) R[u.id] = check(u);
  const save = async (note2, btn) => {
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try { const { sha } = await adminApi({ action: 'blob', content: b64(JSON.stringify(secs)) }); await adminApi({ action: 'sections_save', id: book.id, secSha: sha, note: note2 }); return true; }
    catch (er) { alert(`Couldn’t save: ${er.message}`); if (btn) { btn.disabled = false; btn.textContent = 'Try again'; } return false; }
  };
  const dot = (ok, amber) => `<i class="cv-d" style="background:${ok ? '#3E9E5A' : amber ? '#F2B94B' : '#E5534B'}"></i>`;
  const names = (arr, f) => arr.slice(0, 6).map(f).join(', ') + (arr.length > 6 ? ` and ${arr.length - 6} more` : '');
  const row = (ok, amber, title, sub, btns) => `<div class="cv-row">${dot(ok, amber)}<div style="flex:1;min-width:0"><b>${title}</b>${sub ? `<div class="hint" style="margin:2px 0 0">${sub}</div>` : ''}${btns ? `<div class="pl-row">${btns}</div>` : ''}</div></div>`;
  const detail = (u) => { const r = R[u.id];
    if (r.none) return `<p class="hint">This chapter has no chapter map yet. Open the chapter plan and tap “Make chapter plans”.</p><div class="pl-row"><button class="btn ghost small" data-cvplan="${esc(u.id)}">Open the chapter plan</button></div>`;
    const other = r.S.filter((x) => x.k !== 'teach' && x.k !== 'exercise').length;
    return row(r.c[0], !r.c[0], 'Parts match the book', r.c[0] ? `Checked on ${new Date(secs[u.id].checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : `${r.S.length} parts${other ? `, ${other} not taught` : ''}. Check them against the chapter’s headings once.`,
        r.c[0] ? `<button class="btn ghost small" data-cvplan="${esc(u.id)}">See the parts</button>` : `<button class="btn ghost small" data-cvplan="${esc(u.id)}">See the parts</button><button class="btn small" data-cvok="${esc(u.id)}" style="background:#1E7A50">Yes, they match</button>`)
      + row(r.c[1], false, 'Every teaching part has a key idea', !r.ks.length ? 'No key ideas yet.' : r.noIdea.length ? `Missing: ${names(r.noIdea, (x) => esc(x.t))}` : `${r.teach.length} of ${r.teach.length}`, r.c[1] ? '' : `<button class="btn ghost small" data-cvplan="${esc(u.id)}">Fix in the chapter plan</button>`)
      + row(r.c[2], false, 'The book’s Key learning is covered', !r.goals ? 'Not checked yet: tap “Make chapter plans” on the chapter plan page.' : !r.goals.length ? 'This chapter has no Key learning boxes.' : r.openG.length ? `Not covered: ${names(r.openG, (g) => `“${esc(g.q)}”`)}` : `${r.goals.length} of ${r.goals.length}`, r.c[2] ? '' : `<button class="btn ghost small" data-cvplan="${esc(u.id)}">Fix in the chapter plan</button>`)
      + row(r.c[3], false, `At least ${NEED} approved questions everywhere`, !r.ks.length ? 'No key ideas yet.' : r.c[3] ? 'Every key idea and every teaching part.' : [r.shortK.length && `Key ideas: ${names(r.shortK, ([k, n]) => `${esc(k.name)} (${n})`)}`, r.shortP.length && `Parts: ${names(r.shortP, ([x, n]) => `${esc(x.t)} (${n})`)}`].filter(Boolean).join('<br>'), r.c[3] ? '' : `<button class="btn small" data-cvgap="${esc(u.id)}">Fill the gaps in this chapter</button>`); };
  const draw = () => {
    const done = units.filter((u) => R[u.id].done).length;
    const nt = []; for (const u of units) for (const x of (R[u.id].S || [])) if (x.k !== 'teach' && x.k !== 'exercise') nt.push([u, x]);
    const why = (u, x) => { const g = ((sk[u.id] || {}).secSuggest || []).find((s) => s.sec === x.t && s.not_tested); return g ? g.not_tested : ''; };
    app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Coverage</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}
    <div class="card"><h2 style="margin:0">${esc(book.title)}</h2>
      <div style="display:flex;align-items:baseline;gap:8px;margin-top:8px"><span style="font-size:30px;font-weight:800">${done}</span><span class="hint" style="margin:0">of ${units.length} chapter${units.length === 1 ? '' : 's'} fully covered</span></div>
      <div class="cv-bar"><b style="width:${units.length ? Math.round(100 * done / units.length) : 0}%"></b></div>
      <p class="hint" style="margin:0 0 4px">Dots: parts match the book · key ideas · the book’s Key learning · ${NEED}+ questions. Tap a chapter to see what’s missing.</p>
      ${units.map((u, i) => { const r = R[u.id]; return `<details class="cv-ch" ${openId === u.id ? 'open' : ''}><summary><b style="flex:1">${i + 1}. ${esc(u.title)}</b>${r.none ? '<span class="tag">No map yet</span>' : `<span class="cv-dots">${r.c.map((ok, j) => dot(ok, j === 0 && !ok)).join('')}</span>${r.done ? '<span class="tag" style="background:#E3F3E7;color:#1E7A50">Covered</span>' : ''}`}</summary><div class="cv-body">${detail(u)}</div></details>`; }).join('')}
    </div>
    ${nt.length ? `<div class="card"><h3 style="margin:0">Pages that repeat the chapter (${nt.length})</h3>
      <p class="hint" style="margin:4px 0 6px">Opening stories, summaries, checkpoints and concept maps. Nothing is skipped: their content is tested through the topics they repeat, and the book’s checkpoint questions are used as questions. Nothing to do.</p>
      <details><summary class="hint" style="cursor:pointer">Show them</summary>${nt.map(([u, x]) => row(true, false, esc(x.t), esc(u.title), `<button class="btn ghost small" data-cvteach="${esc(u.id)}|${esc(x.t)}">This page teaches something new</button>`)).join('')}</details>
    </div>` : ''}`;
    $('back').onclick = () => renderBook(book);
    app.querySelectorAll('[data-cvplan]').forEach((b) => (b.onclick = () => renderSkills(book, null, b.dataset.cvplan)));
    app.querySelectorAll('[data-cvgap]').forEach((b) => (b.onclick = () => startJob(book, { units: [b.dataset.cvgap] }).catch((er) => { if (!er.cancelled) alert(`Couldn’t start: ${er.message}`); })));
    app.querySelectorAll('[data-cvok]').forEach((b) => (b.onclick = async () => { const uid = b.dataset.cvok; secs[uid].checked = Date.now(); if (await save('parts checked against the book', b)) { R[uid] = check(units.find((u) => u.id === uid)); openId = uid; draw(); } else delete secs[uid].checked; }));
    app.querySelectorAll('[data-cvteach]').forEach((b) => (b.onclick = async () => { const [uid, ...t] = b.dataset.cvteach.split('|'), x = (secs[uid].list || []).find((y) => y.t === t.join('|')); if (!x) return; const was = x.k; x.k = 'teach';
      if (await save(`marked taught: ${x.t}`, b)) { R[uid] = check(units.find((u) => u.id === uid)); note = `“${x.t}” is taught now. Give it a key idea in the chapter plan.`; openId = uid; draw(); } else x.k = was; }));
  };
  draw();
}

async function renderSkills(book, note, openId) {
  setHash('#library');
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Chapter plan</h1></header><div class="card"><p class="hint">Loading…</p></div>`;
  $('back').onclick = () => renderBook(book);
  const get = (f, d) => libFetch(`library/${book.id}/${f}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : d)).catch(() => d);
  const [saved, bank, secSaved] = await Promise.all([get('skills.json', {}), get('questions.json', {}), get('sections.json', {})]);
  const all = JSON.parse(JSON.stringify(saved)), units = book.units || [], dirty = new Set();
  // 29 Dec 2026 (Philip: "I need to be confident that we cover every aspect of the book"): the chapter plan. Each chapter's
  // parts (its map) with the key ideas (skills) placed under the part that teaches them; a teaching part with none is red.
  const secs = JSON.parse(JSON.stringify(secSaved));
  const SL = (uid) => (secs[uid] && Array.isArray(secs[uid].list) ? secs[uid].list : null);
  const pg = (x, u) => secPages(u, SL(u.id) || [], x);
  let editing = null, sorting = false, partEdit = null, glink = null, pcov = null, pread = null, preadOff = [0, 0]; const TXT = {}, IDEA = {}; // editing: `${uid}|${skill id}` or `${uid}|new`
  const st = (u) => { const e = all[u.id]; return !e || !(e.skills || []).length ? 'none' : e.pending ? 'review' : dirty.has(u.id) ? 'changed' : 'ok'; };
  const count = (k) => units.filter((u) => st(u) === k).length;
  const diff = (q) => { const l = Number(q.level) || 2; return l <= 2 ? 0 : l === 3 ? 1 : 2; };
  const tally = (uid, id) => { const c = [0, 0, 0]; let wait = 0; for (const q of bank[uid] || []) if (q.skill === id) { if (q.pending) wait++; else c[diff(q)]++; } return { c, wait, n: c[0] + c[1] + c[2] }; };
  const unsorted = (u) => { const ids = new Set(((all[u.id] || {}).skills || []).map((k) => k.id)); return (bank[u.id] || []).filter((q) => !ids.has(q.skill)).length; };
  const chip = { none: '<span class="tag" style="background:#EEF1F8;color:#55607E">Not written</span>', review: '<span class="tag warn">To review</span>', changed: '<span class="tag warn">Not saved</span>', ok: '<span class="tag" style="background:#E3F4EA;color:#137A4B">Approved</span>' };
  const ib = 'style="width:42px;height:42px;padding:0;display:grid;place-items:center;flex:none;font-size:17px"';
  const skillCard = (u, k) => {
    const key = `${u.id}|${k.id}`;
    if (editing === key) return editCard(u, k);
    const t = tally(u.id, k.id), w = Math.max(6, t.n);
    return `<div style="border:1px solid #DCE2EE;border-radius:12px;padding:10px 12px;margin:8px 0;background:#fff">
      <b style="display:block">${esc(k.name)}</b><div class="hint" style="margin:2px 0 0">${esc(k.detail)}</div>
      <span style="display:flex;height:8px;margin-top:8px;background:#EEF1F6;border-radius:99px;overflow:hidden">${t.c.map((n, d) => `<i style="width:${(100 * n / w).toFixed(1)}%;background:${SK_SH[d]}"></i>`).join('')}</span>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
        <span class="tag">${SK_LV[k.level] || 'Understand'}</span>
        <span style="flex:1;font-size:12.5px;font-weight:600;white-space:nowrap;color:${t.n ? '#3A4566' : '#B3261E'}">${t.n} question${t.n === 1 ? '' : 's'}${t.wait ? `<br><span style="font-weight:500;color:#8A93AD">+${t.wait} to review</span>` : ''}</span>
        <button class="btn ghost" ${ib} data-sked="${esc(key)}" aria-label="Edit">✏️</button><button class="btn ghost" ${ib} data-skdel="${esc(key)}" aria-label="Remove">🗑️</button>
      </div></div>`;
  };
  const editCard = (u, k) => `<div style="border:2px solid #2F6BDE;border-radius:12px;padding:10px 12px;margin:8px 0;background:#fff" data-form="${esc(u.id)}|${esc(k.id)}">
      <label class="hint" style="margin:0">Skill (a few words)</label><input id="skn" value="${esc(k.name)}" maxlength="60" style="width:100%">
      <label class="hint" style="margin:8px 0 0">What the learner must be able to do</label><textarea id="skd" rows="3" maxlength="240" style="width:100%">${esc(k.detail)}</textarea>
      <div class="hint" style="margin:8px 0 4px">Kind of thinking</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px">${[1, 2, 3, 4].map((l) => `<button class="btn ${Number(k.level) === l ? '' : 'ghost'} small" data-sklv="${l}" style="padding:10px 0">${SK_LV[l]}</button>`).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn" id="sksave" style="flex:1">Done</button><button class="btn ghost" id="skcancel">Cancel</button></div></div>`;
  // 29 Dec 2026: the book's own learning goals (Key learning boxes): each must be answered by a key idea
  const gBy = (ks, g) => ks.filter((k) => (k.goal || []).includes(g.q));
  const gOpen = (u) => { const e = all[u.id] || {}, ks = e.skills || []; return (e.goals || []).filter((g) => !g.skip && !gBy(ks, g).length).length; };
  // 29 Dec 2026: chapters planned before a key idea could cover several parts, with red parts: Buddy re-links them by itself
  const needLink = (u) => { const e = all[u.id] || {}, ks = e.skills || [], L = SL(u.id); return !!L && ks.length && ks.every((k) => k.sec) && !e.linkAt && L.some((x) => x.k === 'teach' && !ks.some((k) => covK(k, x.t))); };
  const needPlan = (u) => { const e = all[u.id] || {}, ks = e.skills || []; return !SL(u.id) || !ks.length || ks.some((k) => !k.sec) || !Array.isArray(e.goals); };
  const goalBox = (u, e, ks, g) => { const gi = e.goals.indexOf(g), by = gBy(ks, g), key = `${u.id}|${gi}`;
    return `<div class="pl-goal ${g.skip ? 'skip' : by.length ? '' : 'red'}"><small>The book’s key learning</small><b>${esc(g.q)}</b>
      ${g.a ? `<details><summary>The book’s answer</summary><div class="hint" style="margin:4px 0 0">${esc(g.a)}</div></details>` : ''}
      ${g.skip ? `<div class="hint" style="margin:4px 0 0">Marked as not needed. <button class="btn ghost small" data-gundo="${key}">Undo</button></div>`
      : by.length ? `<div style="margin-top:4px">✓ Covered by: ${by.map((k) => `<b>${esc(k.name)}</b>`).join(', ')}</div>`
      : `<div style="margin-top:4px;color:#B3261E"><b>No key idea covers this yet.</b></div>${g.name ? `<div style="margin-top:2px"><b>Buddy suggests:</b> ${esc(g.name)}<div class="hint" style="margin:2px 0">${esc(g.detail || '')}</div></div>` : ''}`}
      ${glink === key ? `<div class="hint" style="margin:6px 0 2px">Tap the key ideas that answer it:</div><div class="pl-row">${ks.map((k) => `<button class="btn ${(k.goal || []).includes(g.q) ? '' : 'ghost'} small" data-gtog="${key}|${esc(k.id)}">${esc(k.name)}</button>`).join('')}<button class="btn small" data-gdone="1" style="background:#1E7A50">Done</button></div>`
      : g.skip ? '' : `<div class="pl-row">${!by.length && g.name ? `<button class="btn small" data-gadd="${key}" style="background:#1E7A50">＋ Add it</button>` : ''}<button class="btn ghost small" data-glink="${key}">${by.length ? 'Change' : 'It’s covered by…'}</button>${by.length ? '' : `<button class="btn ghost small" data-gno="${key}">Not needed</button>`}</div>`}</div>`; };
  // the part's real pages (pictures of the PDF) and the text Buddy read from them
  const readPanel = (u, x, i) => { const L = SL(u.id) || [], nums = secPageNums(u, L, x), t = TXT[u.id];
    const a = nums ? Math.max(u.startPage, nums[0] - preadOff[0]) : 0, z = nums ? Math.min(u.endPage, nums[1] + preadOff[1]) : 0, pics = book.pagePics && nums;
    const pages = pics ? Array.from({ length: z - a + 1 }, (_, k) => a + k) : [];
    return `<div class="pl-read">${pics ? `<div class="hint" style="margin:0 0 6px">The book’s pages ${a === z ? a : `${a}–${z}`} (the part’s pages are worked out from its text, so it may start or end on the page before or after). Tap a page to open it full size.</div>
      ${a > u.startPage ? '<button class="btn ghost small" data-pmore="0">Show the page before</button>' : ''}
      ${pages.map((n) => `<a href="library/${esc(book.id)}/pages/p${n}.jpg" target="_blank" rel="noopener"><img src="library/${esc(book.id)}/pages/p${n}.jpg" alt="Page ${n}" loading="lazy" style="width:100%;border:1px solid #E3E6EE;border-radius:8px;margin:6px 0;display:block"></a><div class="hint" style="text-align:center;margin:0">Page ${n}</div>`).join('')}
      ${z < u.endPage ? '<button class="btn ghost small" data-pmore="1">Show the page after</button>' : ''}`
      : `<div class="hint" style="margin:0 0 6px">This book has no page pictures yet. <button class="btn ghost small" data-ppics="1">Add them (choose the book’s PDF)</button></div>`}
      <details style="margin-top:8px"${pics ? '' : ' open'}><summary class="hint" style="cursor:pointer">The text Buddy read from it</summary><div style="white-space:pre-wrap;font-size:13px;line-height:1.5;max-height:420px;overflow:auto;background:#F7F8FB;border-radius:8px;padding:8px;margin-top:6px">${t == null ? 'Loading…' : esc(t.slice(x.s, x.e).trim() || '(no text)')}</div></details></div>`; };
  // 29 Dec 2026: on a part with no key idea, Buddy writes one from the part's pages; one tap adds it (or links the existing one)
  const ideaCard = (u, x, i, key) => { const s2 = IDEA[key], ks = (all[u.id] || {}).skills || [];
    if (!s2) return `<div class="pl-row"><button class="btn small" data-idea="${key}" style="background:#1E7A50">Buddy: suggest a key idea</button></div>`;
    if (s2 === 'wait') return '<p class="hint" style="margin:6px 0">Buddy is reading this part…</p>';
    if (s2.err) return `<p class="hint" style="margin:6px 0;color:#B3261E">${esc(s2.err)} <button class="btn ghost small" data-idea="${key}">Try again</button></p>`;
    const cov = (s2.covered || []).map((id) => ks.find((k) => k.id === id)).filter(Boolean);
    return `<div class="pl-also" style="background:#F1F5FF;border-color:#C9D6F5"><div class="hint" style="margin:0 0 4px">${esc(s2.why)}</div>
      ${cov.length ? `<div style="margin-bottom:6px">Already taught by: ${cov.map((k) => `<b>${esc(k.name)}</b>`).join(', ')}</div><div class="pl-row" style="margin:0 0 8px"><button class="btn small" data-ilink="${key}" style="background:#1E7A50">Link ${cov.length === 1 ? 'it' : 'them'}</button></div><div class="hint" style="margin:0 0 4px">Or add a key idea of its own:</div>` : ''}
      <b>${esc(s2.name)}</b><div class="hint" style="margin:2px 0 6px">${esc(s2.detail)}</div>
      <div class="pl-row" style="margin:0"><button class="btn small" data-iadd="${key}" ${cov.length ? '' : 'style="background:#1E7A50"'}>＋ Add it</button><button class="btn ghost small" data-idea="${key}">Suggest another</button></div></div>`; };
  const planBody = (u, e, ks) => {
    const L = SL(u.id), titles = new Set(L.map((x) => x.t)), sg = e.secSuggest || [];
    const part = (x, i) => { const mine = ks.filter((k) => k.sec === x.t), gSug = (e.goals || []).some((g) => g.sec === x.t && !g.skip && g.name && !gBy(ks, g).length), alsoK = ks.filter((k) => k.sec !== x.t && covK(k, x.t)), sug = sg.filter((g) => g.sec === x.t && (g.not_tested || !gSug) && (g.not_tested || !alsoK.length)), teach = x.k === 'teach', gap = teach && !mine.length && !alsoK.length, key = `${u.id}|${i}`;
      return `<div class="pl-sec ${teach ? (gap ? 'gap' : '') : 'nt'}">
        <div class="pl-h"><b>${esc(x.t)}</b><small>${pg(x, u)}${teach ? '' : x.k === 'exercise' ? ' · exercises' : ' · not taught'}</small></div>
        ${(e.goals || []).filter((g) => g.sec === x.t).map((g) => goalBox(u, e, ks, g)).join('')}
        ${mine.map((k) => skillCard(u, k)).join('')}
        ${alsoK.length && pcov !== key ? `<div class="pl-also">✓ Also covered by: ${alsoK.map((k) => `<b>${esc(k.name)}</b>`).join(', ')} <button class="btn ghost small" data-pcov="${key}">Change</button></div>` : ''}
        ${pcov === key ? `<div class="pl-also"><div style="margin-bottom:4px">Tap the key ideas that also teach this part:</div><div class="pl-row" style="margin:0">${ks.filter((k) => k.sec !== x.t).map((k) => `<button class="btn ${covK(k, x.t) ? '' : 'ghost'} small" data-ptog="${key}|${esc(k.id)}">${esc(k.name)}</button>`).join('') || '<span class="hint">No key ideas in other parts yet.</span>'}<button class="btn small" data-pcdone="1" style="background:#1E7A50">Done</button></div></div>` : ''}
        ${editing === `${u.id}|new|${i}` ? editCard(u, { id: 'new', name: '', detail: '', level: 2 }) : ''}
        ${sug.map((g) => `<div class="pl-sug">${g.not_tested ? `<b>Buddy thinks this part wouldn’t be tested:</b> ${esc(g.not_tested)}` : `<b>${gap ? 'No key idea covers this part. ' : ''}Buddy suggests:</b> ${esc(g.name)}<div class="hint" style="margin:2px 0">${esc(g.detail)}</div>`}
          <div class="pl-row">${g.not_tested ? `<button class="btn small" data-pkind="${esc(u.id)}|${i}">Mark as not taught</button>` : `<button class="btn small" data-psadd="${esc(u.id)}|${sg.indexOf(g)}" style="background:#1E7A50">＋ Add it</button><button class="btn ghost small" data-psno="${esc(u.id)}|${sg.indexOf(g)}">Not needed</button>`}</div></div>`).join('')}
        ${gap && !sug.length ? '<div class="pl-sug red"><b>No key idea covers this part.</b> Add one, or mark it as not taught if it won’t be tested.</div>' : ''}
        ${gap && !sug.some((g) => !g.not_tested) ? ideaCard(u, x, i, key) : ''}
        ${pread === key ? readPanel(u, x, i) : ''}
        <div class="pl-row"><button class="btn ghost small" data-pread="${key}">${pread === key ? 'Close the pages' : 'Read this part'}</button>${teach ? `<button class="btn ghost small" data-padd="${esc(u.id)}|${i}">＋ Key idea here</button>` : ''}${teach && gap && pcov !== key ? `<button class="btn ghost small" data-pcov="${key}">It’s covered by…</button>` : ''}${partEdit === `${u.id}|${i}` ? `<button class="btn ghost small" data-pren="${esc(u.id)}|${i}">Rename</button>${i + 1 < L.length ? `<button class="btn ghost small" data-pjoin="${esc(u.id)}|${i}">Join with next</button>` : ''}<button class="btn ghost small" data-psplit="${esc(u.id)}|${i}">Split</button><button class="btn ghost small" data-pkind="${esc(u.id)}|${i}">${teach ? 'Not taught' : 'Taught'}</button>` : `<button class="btn ghost small" data-pedit="${esc(u.id)}|${i}">Change this part</button>`}</div>
      </div>`; };
    const loose = ks.filter((k) => !titles.has(k.sec)), G = (e.goals || []).filter((g) => !g.skip), gLeft = gOpen(u), gLoose = (e.goals || []).filter((g) => !titles.has(g.sec));
    const gaps = L.filter((x) => x.k === 'teach' && !ks.some((k) => covK(k, x.t))).length;
    return `<p class="hint" style="margin:6px 0">${L.filter((x) => x.k === 'teach').length - gaps} of ${L.filter((x) => x.k === 'teach').length} teaching parts have a key idea${gaps ? ` · <b style="color:#B3261E">${gaps} with none</b>` : ''}. Check the parts against the chapter’s headings in the book.${Array.isArray(e.goals) ? `<br>${e.goals.length ? `${G.length - gLeft} of ${G.length} of the book’s key learning points covered${gLeft ? ` · <b style="color:#B3261E">${gLeft} not covered</b>` : ''}.` : 'This chapter has no key learning boxes.'}` : ''}</p>
      ${gLoose.map((g) => goalBox(u, e, ks, g)).join('')}
      ${L.map(part).join('')}
      ${loose.length ? `<div class="pl-sec"><div class="pl-h"><b>Not placed in a part yet</b></div>${loose.map((k) => skillCard(u, k)).join('')}<button class="btn small" data-plan="${esc(u.id)}">Place them</button></div>` : ''}`;
  };
  // 30 Dec 2026 (Philip: "all I'm doing is going up and down, there's no summary"): the plan opens as a summary, one line per
  // key idea; the book's parts and every tool are one tap away ("Show the book's pages and parts")
  let simple = !openId;
  const drawSimple = () => {
    const rows = units.map((u, i) => { const ks = (all[u.id] || {}).skills || [];
      return `${units.length > 1 ? `<h3 style="font-size:16px;margin:16px 0 4px">${i + 1}. ${esc(u.title)}</h3>` : ''}${ks.length ? ks.map((k) => { const t = tally(u.id, k.id), ok = t.n >= 3;
        return `<button class="pl-k" data-kopen="${esc(u.id)}|${esc(k.id)}"><span class="pl-i ${ok ? 'ok' : 'sh'}">${ok ? '✓' : '…'}</span><span class="pl-t">${esc(k.name)}${t.wait ? `<small>${t.wait} waiting in Review</small>` : ''}</span><span class="pl-n">${t.n}</span><span class="chev">›</span></button>`; }).join('') : '<p class="hint">No key ideas yet: Buddy is planning this chapter.</p>'}`; }).join('');
    const K = units.flatMap((u) => ((all[u.id] || {}).skills || []).map((k) => tally(u.id, k.id))), ready = K.filter((t) => t.n >= 3).length, nq = K.reduce((a, t) => a + t.n, 0);
    app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Chapter plan</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}
    <div class="card"><h2 style="font-size:19px;margin:0">${esc(units.length === 1 ? units[0].title : book.title)}</h2>
      <p class="hint" style="margin:6px 0 0">Buddy tests <b>${K.length} key idea${K.length === 1 ? '' : 's'}</b> from ${units.length === 1 ? 'this chapter' : `these ${units.length} chapters`}. ${!K.length ? 'It is still planning.' : ready === K.length ? 'All of them have enough practice. Nothing for you to do.' : `${ready} have enough practice; Buddy is filling the other ${K.length - ready}.`}</p>
      <div class="pl-sum"><div><small>Questions</small><b>${nq}</b></div><div><small>Key ideas ready</small><b>${ready} / ${K.length}</b></div></div>
      <p class="hint" style="margin:14px 0 4px"><b>Key ideas</b> · number of questions</p>${rows}
      <p class="hint" style="margin:10px 0 0">Tap a key idea to see its questions, change it or remove it.</p></div>
    <div class="adm-list"><button class="adm-srow" id="plfull"><span aria-hidden="true">📖</span>Show the book’s pages and parts<b>›</b></button></div>`;
    $('back').onclick = () => renderBook(book);
    $('plfull').onclick = () => { simple = false; draw(); };
    app.querySelectorAll('[data-kopen]').forEach((b) => (b.onclick = () => { const [uid] = b.dataset.kopen.split('|'); simple = false; openId = uid; draw();
      setTimeout(() => { const el = [...app.querySelectorAll('b')].find((x) => x.textContent === (((all[uid] || {}).skills || []).find((k) => k.id === b.dataset.kopen.split('|')[1]) || {}).name); if (el) el.scrollIntoView({ block: 'center' }); }, 50); }));
  };
  const draw = (msg) => {
    if (simple && !msg) return drawSimple();
    const first = openId || (units.find((u) => st(u) === 'review') || units.find((u) => gOpen(u) || ((all[u.id] || {}).secSuggest || []).length || ((all[u.id] || {}).suggest || []).length) || {}).id;
    const bad = sorting ? 0 : units.filter((u) => st(u) === 'ok' && unsorted(u)).reduce((a, u) => a + unsorted(u), 0);
    app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Chapter plan</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <div class="card"><h2>${esc(book.title)}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap">

        ${count('review') > 1 ? `<button class="btn" id="skokall" style="background:#1E7A50">Approve all ${count('review')} chapters</button>` : ''}
        ${bad ? `<p class="hint" style="margin:0">Buddy is sorting ${bad} question${bad === 1 ? '' : 's'} into key ideas.</p>` : ''}
        ${units.some(needPlan) ? `<button class="btn" id="planall">Make chapter plans for ${units.filter(needPlan).length} chapter${units.filter(needPlan).length === 1 ? '' : 's'}</button>` : ''}
      </div></div>
    ${units.map((u, i) => { const s2 = st(u), e = all[u.id] || {}, ks = e.skills || [], left = unsorted(u);
      return `<div class="card" style="padding-top:10px"><details ${u.id === first || units.length === 1 ? 'open' : ''}>
        <summary style="display:flex;gap:8px;align-items:center;cursor:pointer;padding:4px 0"><b style="flex:1">${i + 1}. ${esc(u.title)}</b>${gOpen(u) ? `<span class="tag" style="background:#FDECEC;color:#B3261E">${gOpen(u)} key learning uncovered</span>` : ''}${SL(u.id) && s2 !== 'none' && SL(u.id).some((x) => x.k === 'teach' && !ks.some((k) => covK(k, x.t))) ? `<span class="tag" style="background:#FDECEC;color:#B3261E">${SL(u.id).filter((x) => x.k === 'teach' && !ks.some((k) => covK(k, x.t))).length} part${SL(u.id).filter((x) => x.k === 'teach' && !ks.some((k) => covK(k, x.t))).length === 1 ? '' : 's'} uncovered</span>` : ''}${(e.suggest || []).length ? `<span class="tag warn">${e.suggest.length} may be missing</span>` : ''}${chip[s2]}</summary>
        ${SL(u.id) && s2 !== 'none' ? planBody(u, e, ks) : s2 === 'none' ? '<p class="hint">No key ideas yet.</p>' : ks.map((k) => skillCard(u, k)).join('')}
        ${!SL(u.id) && s2 !== 'none' ? `<div class="ok" style="background:#FFF6E6;color:#7A4B00;margin:8px 0">This chapter has no map yet, so its key ideas aren’t placed in its parts. <button class="btn small" data-plan="${esc(u.id)}" style="margin-top:6px">Make the chapter plan</button></div>` : ''}
        ${editing === `${u.id}|new` ? editCard(u, { id: 'new', name: '', detail: '', level: 2 }) : ''}
        ${(e.suggest || []).length ? `<div style="border:1.5px dashed #E0A33A;background:#FFF8EC;border-radius:12px;padding:10px 12px;margin:10px 0">
          <b style="display:block;color:#8A5A00">Buddy thinks ${e.suggest.length === 1 ? 'this skill may be' : 'these skills may be'} missing</b>
          ${e.suggest.map((k, j) => `<div style="border-top:1px solid #F0DDB8;padding:8px 0 2px;margin-top:6px"><b>${esc(k.name)}</b><div class="hint" style="margin:2px 0">${esc(k.detail)}</div>${k.from ? `<div class="hint" style="margin:2px 0;font-style:italic">From the chapter: ${esc(k.from)}</div>` : ''}
            <div style="display:flex;gap:8px;margin-top:6px"><button class="btn small" data-sgadd="${esc(u.id)}|${j}" style="background:#1E7A50">＋ Add it</button><button class="btn ghost small" data-sgno="${esc(u.id)}|${j}">Not needed</button></div></div>`).join('')}</div>` : ''}
        ${!sorting && s2 !== 'none' && left && s2 === 'ok' ? `<p class="hint" style="margin:6px 0">${left} question${left === 1 ? ' isn’t' : 's aren’t'} sorted into a skill yet.</p>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 4px">
          ${s2 !== 'none' ? `<button class="btn ghost" data-skadd="${esc(u.id)}">＋ Add a skill</button>` : ''}
          ${s2 === 'review' || s2 === 'changed' ? `<button class="btn" data-skok="${esc(u.id)}" style="background:#1E7A50;flex:1">${s2 === 'review' ? `Approve these ${ks.length} skills` : 'Save changes'}</button>` : ''}
          <button class="btn ghost" data-skre="${esc(u.id)}">${s2 === 'none' ? 'Write skills' : 'Write again'}</button>
        </div></details></div>`; }).join('')}
    <div id="msg"></div>`;
    $('back').onclick = () => { if (!simple) { simple = true; openId = null; drawSimple(); window.scrollTo(0, 0); } else renderBook(book); };
    const find = (key) => { const [uid, id] = key.split('|'); return { uid, k: ((all[uid] || {}).skills || []).find((x) => x.id === id) }; };
    const touch = (uid) => { if (!(all[uid] || {}).pending) dirty.add(uid); openId = uid; };
    const ui = (key) => { const [uid, i] = key.split('|'); return { uid, i: Number(i), L: SL(uid) }; };
    const reSec = (uid, from, to) => { for (const k of (all[uid] || {}).skills || []) if (k.sec === from) k.sec = to; for (const g of (all[uid] || {}).secSuggest || []) if (g.sec === from) g.sec = to; for (const g of (all[uid] || {}).goals || []) if (g.sec === from) g.sec = to; for (const k of (all[uid] || {}).skills || []) if (Array.isArray(k.also)) { k.also = [...new Set(k.also.map((t) => (t === from ? to : t)))].filter((t) => t !== k.sec); if (!k.also.length) delete k.also; } };
    const planJob = async (uids, btn) => { if (btn) { btn.disabled = true; btn.textContent = 'Starting…'; }
      try { const { job } = await adminApi({ action: 'plan_start', id: book.id, units: uids }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · chapter plans`, t: Date.now() }]); renderJob(job); }
      catch (er) { if (btn) { btn.disabled = false; btn.textContent = 'Try again'; } $('msg').innerHTML = `<div class="err">${esc(er.message)}</div>`; } };
    if ($('planall')) $('planall').onclick = (ev) => planJob(units.filter(needPlan).map((u) => u.id), ev.target);
    app.querySelectorAll('[data-plan]').forEach((b) => (b.onclick = () => planJob([b.dataset.plan], b)));
    const gget = (key) => { const [uid, gi] = key.split('|'), e = all[uid]; return { uid, e, g: ((e || {}).goals || [])[Number(gi)] }; };
    app.querySelectorAll('[data-glink]').forEach((b) => (b.onclick = () => { glink = b.dataset.glink; openId = glink.split('|')[0]; draw(); }));
    app.querySelectorAll('[data-gdone]').forEach((b) => (b.onclick = () => { glink = null; draw(); }));
    app.querySelectorAll('[data-gtog]').forEach((b) => (b.onclick = () => { const [uid, gi, kid] = b.dataset.gtog.split('|'), { e, g } = gget(`${uid}|${gi}`), k = (e.skills || []).find((x) => x.id === kid); if (!g || !k) return;
      k.goal = (k.goal || []).includes(g.q) ? k.goal.filter((x) => x !== g.q) : [...(k.goal || []), g.q]; if (!k.goal.length) delete k.goal; touch(uid); draw(); }));
    app.querySelectorAll('[data-gadd]').forEach((b) => (b.onclick = () => { const { uid, e, g } = gget(b.dataset.gadd); if (!g || !g.name) return;
      e.skills = [...(e.skills || []), { id: `${Math.random().toString(36).slice(2, 6)}${(e.skills || []).length + 1}`, name: g.name, detail: g.detail || g.q, level: g.level || 2, ...(g.sec ? { sec: g.sec } : {}), goal: [g.q] }]; if (e.secSuggest && g.sec) e.secSuggest = e.secSuggest.filter((x) => x.sec !== g.sec || x.not_tested); touch(uid); draw(); }));
    app.querySelectorAll('[data-gno]').forEach((b) => (b.onclick = () => { const { uid, g } = gget(b.dataset.gno); if (!g) return; g.skip = true; touch(uid); draw(); }));
    app.querySelectorAll('[data-gundo]').forEach((b) => (b.onclick = () => { const { uid, g } = gget(b.dataset.gundo); if (!g) return; delete g.skip; touch(uid); draw(); }));
    app.querySelectorAll('[data-idea]').forEach((b) => (b.onclick = async () => { const key = b.dataset.idea, [uid, i] = key.split('|'), x = (SL(uid) || [])[Number(i)]; if (!x) return;
      IDEA[key] = 'wait'; openId = uid; draw();
      try { IDEA[key] = await adminApi({ action: 'idea_suggest', id: book.id, unit: uid, part: x.t }); } catch (er) { IDEA[key] = { err: `Couldn’t get a suggestion: ${er.message}` }; } draw(); }));
    app.querySelectorAll('[data-iadd]').forEach((b) => (b.onclick = () => { const key = b.dataset.iadd, [uid, i] = key.split('|'), x = (SL(uid) || [])[Number(i)], s2 = IDEA[key], e = all[uid]; if (!x || !s2 || !e) return;
      e.skills = [...(e.skills || []), { id: `${Math.random().toString(36).slice(2, 6)}${(e.skills || []).length + 1}`, name: s2.name, detail: s2.detail, level: s2.level || 2, sec: x.t }]; delete IDEA[key]; touch(uid); draw(); }));
    app.querySelectorAll('[data-ilink]').forEach((b) => (b.onclick = () => { const key = b.dataset.ilink, [uid, i] = key.split('|'), x = (SL(uid) || [])[Number(i)], s2 = IDEA[key], e = all[uid]; if (!x || !s2 || !e) return;
      for (const k of e.skills || []) if ((s2.covered || []).includes(k.id) && !covK(k, x.t)) k.also = [...(k.also || []), x.t]; delete IDEA[key]; touch(uid); draw(); }));
    app.querySelectorAll('[data-pread]').forEach((b) => (b.onclick = async () => { pread = pread === b.dataset.pread ? null : b.dataset.pread; preadOff = [0, 0]; openId = b.dataset.pread.split('|')[0]; draw();
      const uid = openId; if (pread && TXT[uid] == null) { TXT[uid] = await fetch(`library/${book.id}/${uid}.txt`).then((r) => (r.ok ? r.text() : '')).catch(() => ''); draw(); } }));
    app.querySelectorAll('[data-pmore]').forEach((b) => (b.onclick = () => { preadOff[+b.dataset.pmore]++; draw(); }));
    app.querySelectorAll('[data-ppics]').forEach((b) => (b.onclick = () => addPagePictures(book, () => draw())));
    app.querySelectorAll('[data-pcov]').forEach((b) => (b.onclick = () => { pcov = b.dataset.pcov; openId = pcov.split('|')[0]; draw(); }));
    app.querySelectorAll('[data-pcdone]').forEach((b) => (b.onclick = () => { pcov = null; draw(); }));
    app.querySelectorAll('[data-ptog]').forEach((b) => (b.onclick = () => { const [uid, i, kid] = b.dataset.ptog.split('|'), L = SL(uid), x = L && L[Number(i)], k = ((all[uid] || {}).skills || []).find((y) => y.id === kid); if (!x || !k) return;
      k.also = covK(k, x.t) ? (k.also || []).filter((t) => t !== x.t) : [...(k.also || []), x.t]; if (!k.also.length) delete k.also; touch(uid); draw(); }));
    app.querySelectorAll('[data-pedit]').forEach((b) => (b.onclick = () => { partEdit = b.dataset.pedit; openId = b.dataset.pedit.split('|')[0]; draw(); }));
    app.querySelectorAll('[data-padd]').forEach((b) => (b.onclick = () => { editing = `${b.dataset.padd.split('|')[0]}|new|${b.dataset.padd.split('|')[1]}`; openId = b.dataset.padd.split('|')[0]; draw(); }));
    app.querySelectorAll('[data-pren]').forEach((b) => (b.onclick = () => { const { uid, i, L } = ui(b.dataset.pren); const t = prompt('Name of this part', L[i].t); if (!t || !t.trim() || t.trim() === L[i].t) return;
      reSec(uid, L[i].t, t.trim().slice(0, 80)); L[i].t = t.trim().slice(0, 80); touch(uid); draw(); }));
    app.querySelectorAll('[data-pjoin]').forEach((b) => (b.onclick = () => { const { uid, i, L } = ui(b.dataset.pjoin); reSec(uid, L[i + 1].t, L[i].t); L[i].e = L[i + 1].e; L.splice(i + 1, 1); touch(uid); draw(); }));
    app.querySelectorAll('[data-psplit]').forEach((b) => (b.onclick = () => { const { uid, i, L } = ui(b.dataset.psplit), x = L[i], m = Math.round((x.s + x.e) / 2);
      L.splice(i, 1, { ...x, t: `${x.t} (1)`, e: m }, { ...x, t: `${x.t} (2)`, s: m }); reSec(uid, x.t, `${x.t} (1)`); touch(uid); draw(); }));
    app.querySelectorAll('[data-pkind]').forEach((b) => (b.onclick = () => { const { uid, i, L } = ui(b.dataset.pkind); L[i].k = L[i].k === 'teach' ? 'other' : 'teach';
      const e = all[uid]; if (e && e.secSuggest) { e.secSuggest = e.secSuggest.filter((g) => !(g.sec === L[i].t && g.not_tested)); } touch(uid); draw();
      // just made a taught part with no key idea: Buddy suggests one at once (29 Dec 2026)
      if (L[i].k === 'teach' && !((e && e.skills) || []).some((k) => covK(k, L[i].t))) { const key = `${uid}|${i}`; partEdit = null; IDEA[key] = 'wait'; draw();
        adminApi({ action: 'idea_suggest', id: book.id, unit: uid, part: L[i].t }).then((r) => { IDEA[key] = r; draw(); }).catch((er) => { IDEA[key] = { err: `Couldn’t get a suggestion: ${er.message}` }; draw(); }); } }));
    app.querySelectorAll('[data-psadd]').forEach((b) => (b.onclick = () => { const [uid, j] = b.dataset.psadd.split('|'), e = all[uid], g = (e.secSuggest || [])[Number(j)]; if (!g) return;
      e.skills = [...(e.skills || []), { id: `${Math.random().toString(36).slice(2, 6)}${(e.skills || []).length + 1}`, name: g.name, detail: g.detail, level: g.level || 2, sec: g.sec }];
      e.secSuggest = e.secSuggest.filter((_, k) => k !== Number(j)); touch(uid); draw(); }));
    app.querySelectorAll('[data-psno]').forEach((b) => (b.onclick = () => { const [uid, j] = b.dataset.psno.split('|'), e = all[uid], g = (e.secSuggest || [])[Number(j)]; if (!g) return;
      e.dismissed = [...(e.dismissed || []), g.name].slice(-30); e.secSuggest = e.secSuggest.filter((_, k) => k !== Number(j)); touch(uid); draw(); }));
    app.querySelectorAll('[data-sked]').forEach((b) => (b.onclick = () => { editing = b.dataset.sked; openId = b.dataset.sked.split('|')[0]; draw(); }));
    app.querySelectorAll('[data-skadd]').forEach((b) => (b.onclick = () => { editing = `${b.dataset.skadd}|new`; openId = b.dataset.skadd; draw(); }));
    app.querySelectorAll('[data-skdel]').forEach((b) => (b.onclick = () => {
      const { uid, k } = find(b.dataset.skdel); if (!k) return;
      const t = tally(uid, k.id);
      if (!confirm(`Remove “${k.name}”?${t.n + t.wait ? ` Its ${t.n + t.wait} question${t.n + t.wait === 1 ? '' : 's'} stay and get sorted into the other skills.` : ''}`)) return;
      all[uid].skills = all[uid].skills.filter((x) => x.id !== k.id); touch(uid); draw();
    }));
    const form = app.querySelector('[data-form]');
    if (form) {
      const [uid, id] = form.dataset.form.split('|'); let lv = Number((find(form.dataset.form).k || {}).level) || 2;
      form.querySelectorAll('[data-sklv]').forEach((b) => (b.onclick = () => { lv = Number(b.dataset.sklv); form.querySelectorAll('[data-sklv]').forEach((x) => x.classList.toggle('ghost', Number(x.dataset.sklv) !== lv)); }));
      $('skcancel').onclick = () => { editing = null; draw(); };
      $('sksave').onclick = () => {
        const name = $('skn').value.trim(), detail = $('skd').value.trim();
        if (!name || !detail) return alert('Give the skill a name and say what the learner must be able to do.');
        if (id === 'new') { const si = editing.split('|')[2], L = SL(uid); all[uid].skills.push({ id: `${Math.random().toString(36).slice(2, 6)}${Date.now().toString(36).slice(-3)}`, name, detail, level: lv, ...(si != null && L && L[Number(si)] ? { sec: L[Number(si)].t } : {}) }); }
        else Object.assign(find(form.dataset.form).k, { name, detail, level: lv });
        editing = null; touch(uid); draw();
      };
      setTimeout(() => form.scrollIntoView({ block: 'center' }), 50);
    }
    const save = async (uids, btn) => {
      btn.disabled = true; btn.textContent = 'Saving…';
      const next = JSON.parse(JSON.stringify(saved));
      for (const uid of uids) { const { pending, ...keep } = all[uid]; next[uid] = { ...keep, skills: all[uid].skills, at: Date.now() }; }
      const sNext = JSON.parse(JSON.stringify(secSaved)); let sCh = false; for (const uid of uids) if (SL(uid)) { sNext[uid] = { ...secs[uid], ok: Date.now() }; sCh = true; }
      try {
        const { sha } = await adminApi({ action: 'blob', content: b64(JSON.stringify(next, null, 1)) });
        const secSha = sCh ? (await adminApi({ action: 'blob', content: b64(JSON.stringify(sNext)) })).sha : null;
        const out = await adminApi({ action: 'skills', id: book.id, sha, secSha, approved: uids, note: `approved ${uids.length} chapter${uids.length === 1 ? '' : 's'}` });
        if (sCh) Object.assign(secSaved, sNext);
        const js = (out.jobs || []).map((j) => ({ job: j.job, id: book.id, title: `${book.title} · ${j.what === 'tag' ? 'sorting questions into skills' : 'lessons'}`, t: Date.now() }));
        if (js.length) saveJobs([...myJobs(), ...js]);
        const what = [(out.jobs || []).some((j) => j.what === 'tag') && 'sorting the existing questions into these skills', (out.jobs || []).some((j) => j.what === 'lessons') && 'writing the lesson from them'].filter(Boolean);
        Object.assign(saved, next); uids.forEach((u) => { all[u] = next[u]; dirty.delete(u); });
        if ((out.jobs || []).some((j) => j.what === 'tag')) sorting = true;
        note = `Saved. ${what.length ? `Buddy is now ${what.join(' and ')} (about 1–2 minutes; see the Library page).` : 'New questions will be aimed at these skills.'}`;
        draw();
      } catch (e) { btn.disabled = false; btn.textContent = 'Try again'; $('msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    app.querySelectorAll('[data-skok]').forEach((b) => (b.onclick = () => save([b.dataset.skok], b)));
    if ($('skokall')) $('skokall').onclick = (e) => save(units.filter((u) => st(u) === 'review').map((u) => u.id), e.target);
    const write = async (ids, btn) => {
      btn.disabled = true; btn.textContent = 'Starting…';
      try { const { job } = await adminApi({ action: 'skills_start', id: book.id, units: ids }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · skills`, t: Date.now() }]); renderJob(job); }
      catch (e) { btn.disabled = false; btn.textContent = 'Try again'; $('msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    if ($('skwrite')) $('skwrite').onclick = (e) => write(units.filter((u) => st(u) === 'none').map((u) => u.id), e.target);
    // 29 Dec 2026 (Philip: "what if we are not capturing all the necessary skills")
    if ($('skcover')) $('skcover').onclick = async (ev) => { const btn = ev.target; btn.disabled = true; btn.textContent = 'Starting…';
      try { const { job } = await adminApi({ action: 'skills_start', id: book.id, cover: true }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · missing skills check`, t: Date.now() }]); renderJob(job); }
      catch (er) { btn.disabled = false; btn.textContent = 'Try again'; $('msg').innerHTML = `<div class="err">${esc(er.message)}</div>`; } };
    const sg = (key) => { const [uid, j] = key.split('|'); return { uid, j: Number(j) }; };
    app.querySelectorAll('[data-sgadd]').forEach((b) => (b.onclick = () => { const { uid, j } = sg(b.dataset.sgadd), e = all[uid], k = (e.suggest || [])[j]; if (!k) return;
      e.skills = [...(e.skills || []), { id: `${Math.random().toString(36).slice(2, 6)}${(e.skills || []).length + 1}`, name: k.name, detail: k.detail, level: k.level || 2 }];
      e.suggest = e.suggest.filter((_, i) => i !== j); if (!e.suggest.length) delete e.suggest; touch(uid); draw(); }));
    app.querySelectorAll('[data-sgno]').forEach((b) => (b.onclick = () => { const { uid, j } = sg(b.dataset.sgno), e = all[uid], k = (e.suggest || [])[j]; if (k) e.dismissed = [...(e.dismissed || []), k.name].slice(-30); e.suggest = (e.suggest || []).filter((_, i) => i !== j); if (!e.suggest.length) delete e.suggest; touch(uid); draw(); }));
    app.querySelectorAll('[data-skre]').forEach((b) => (b.onclick = () => { if (st({ id: b.dataset.skre }) !== 'none' && !confirm('Write this chapter’s skills again? The new list waits for you to approve it.')) return; write([b.dataset.skre], b); }));
    // 30 Dec 2026 (Philip: "get rid of this page"): Buddy sorts loose questions into key ideas itself, no button
    if (bad && !sorting && !myJobs().some((j) => j.id === book.id && /sorting questions/.test(j.title) && Date.now() - j.t < 3600e3)) { sorting = true;
      adminApi({ action: 'skills_tag', id: book.id }).then(({ job }) => saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · sorting questions into skills`, t: Date.now() }])).catch(() => {}); }
    if ($('sktag')) $('sktag').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Starting…';
      try { const { job } = await adminApi({ action: 'skills_tag', id: book.id }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · sorting questions into skills`, t: Date.now() }]); renderJob(job); }
      catch (er) { e.target.disabled = false; e.target.textContent = 'Try again'; $('msg').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
    };
  };
  draw();
  const lk = units.filter(needLink), LK = `prepbuddy.link.${book.id}`;
  if (lk.length && !(Date.now() - Number(localStorage.getItem(LK) || 0) < 3600e3)) {
    try { localStorage.setItem(LK, String(Date.now())); } catch (e) {}
    adminApi({ action: 'plan_start', id: book.id, units: lk.map((u) => u.id) }).then(({ job }) => { saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · linking key ideas to their parts`, t: Date.now() }]);
      note = `Buddy is checking which parts each key idea teaches in ${lk.length} chapter${lk.length === 1 ? '' : 's'}. Red parts that a key idea already teaches turn green by themselves in a few minutes: nothing to tap.`; draw(); }).catch(() => {});
  }
}
// 18 Dec 2026 (Philip): the book's own style (how its examples are set out), read by Buddy once and checked here.
// Every new question for the book copies this shape with new wording, names and numbers.
async function renderStyle(book, note) {
  setHash('#library');
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Style of this book</h1></header><div class="card"><p class="hint">Loading…</p></div>`;
  $('back').onclick = () => renderBook(book);
  const saved = await libFetch(`library/${book.id}/style.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  let rules = saved && Array.isArray(saved.rules) ? saved.rules.slice() : [], layouts = saved && Array.isArray(saved.layouts) ? saved.layouts.map((x) => ({ ...x })) : [];
  let editing = -2, lyEdit = -2, dirty = false;
  // a layout's example, shown the way a child's phone shows it (tables drawn, Yes/No lines coloured)
  const showEx = (ex) => `<div class="st-ex">${mdText(String(ex || '')).replace(/(^|\n)(Yes\s*(?:→|->))/g, '$1<b style="color:#145C3B">$2</b>').replace(/(^|\n)(No\s*(?:→|->))/g, '$1<b style="color:#B3261E">$2</b>')}</div>`;
  const ib = 'class="btn ghost" style="width:42px;height:42px;padding:0;flex:none"';
  const lyForm = (x) => `<div class="adm-srow" style="display:block"><label class="hint">Name<input id="lyn" value="${esc(x.name || '')}" placeholder="e.g. Term sheet table" style="width:100%"></label>
      <label class="hint">When the book uses it<input id="lyu" value="${esc(x.use || '')}" placeholder="e.g. for every example’s terms" style="width:100%"></label>
      <label class="hint">Example (tables as rows like | Item | Terms |)<textarea id="lye" rows="7" style="width:100%;font-family:ui-monospace,monospace;font-size:13px">${esc(x.example || '| Item | Terms |\n|---|---|\n| Strike price | HKD 40 |')}</textarea></label>
      <div class="rv-row" style="margin-top:8px"><button class="rv-bt" id="lycan" style="background:#EEF1F6;color:#26337A;height:46px">Cancel</button><button class="rv-bt rv-ok" id="lyok" style="height:46px">Done</button></div></div>`;
  const draw = () => {
    const has = rules.length || layouts.length, st = !has ? 'none' : saved && saved.pending ? 'review' : dirty ? 'changed' : 'ok';
    app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Style of this book</h1></header>
    ${note ? `<div class="ok">${esc(note)}</div>` : ''}
    <div class="card"><h2>${esc(book.title)}</h2><p class="hint" style="margin:4px 0 0">How this book shows information and how it’s written. Every new question copies this <b>shape</b> with new wording, names and numbers. ${st === 'review' ? '<span class="tag warn">To check</span>' : st === 'ok' ? '<span class="tag" style="background:#E3F4EA;color:#137A4B">Approved</span>' : st === 'changed' ? '<span class="tag warn">Not saved</span>' : ''}</p></div>
    ${!has ? `<button class="adm-big" id="stread"><span aria-hidden="true">📖</span><span><b>Read the style from the book</b><small>Buddy reads it once (about a minute)</small></span></button>` : `
    <div class="adm-lab">How it shows information</div>
    ${layouts.map((x, k) => lyEdit === k ? `<div class="adm-list">${lyForm(x)}</div>` : `<div class="card st-ly"><div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><b>${esc(x.name)}</b>${x.use ? `<div class="hint" style="margin:2px 0 0">${esc(x.use)}</div>` : ''}</div><button ${ib} data-lyed="${k}" aria-label="Edit">✏️</button><button ${ib} data-lydel="${k}" aria-label="Remove">🗑️</button></div>${showEx(x.example)}</div>`).join('')}
    ${lyEdit === -1 ? `<div class="adm-list">${lyForm({})}</div>` : ''}
    <button class="btn ghost" id="lyadd" style="align-self:flex-start">＋ Add a layout</button>
    <div class="adm-lab">How it’s written</div>
    <div class="adm-list">${rules.map((r, k) => editing === k ? `<div class="adm-srow" style="display:block"><textarea id="stx" rows="3" style="width:100%">${esc(r)}</textarea><div class="rv-row" style="margin-top:8px"><button class="rv-bt" id="stcan" style="background:#EEF1F6;color:#26337A;height:46px">Cancel</button><button class="rv-bt rv-ok" id="stok" style="height:46px">Done</button></div></div>`
      : `<div class="adm-srow" style="align-items:flex-start"><span aria-hidden="true">${k + 1}.</span><span style="flex:1;width:auto;text-align:left;font-size:14.5px">${esc(r)}</span><button ${ib} data-sted="${k}" aria-label="Edit">✏️</button><button ${ib} data-stdel="${k}" aria-label="Remove">🗑️</button></div>`).join('')}
      ${editing === -1 ? `<div class="adm-srow" style="display:block"><textarea id="stx" rows="3" style="width:100%" placeholder="e.g. Work out gains and losses step by step."></textarea><div class="rv-row" style="margin-top:8px"><button class="rv-bt" id="stcan" style="background:#EEF1F6;color:#26337A;height:46px">Cancel</button><button class="rv-bt rv-ok" id="stok" style="height:46px">Add</button></div></div>` : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="stadd">＋ Add a rule</button>${st === 'review' || st === 'changed' ? '<button class="btn" id="stsave" style="background:#1E7A50;flex:1">Approve this style</button>' : ''}<button class="btn ghost" id="stagain">Read it again</button></div>`}
    <div id="msg"></div>`;
    $('back').onclick = () => renderBook(book);
    const read = async (btn) => { btn.disabled = true; try { const { job } = await adminApi({ action: 'style_start', id: book.id }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · style`, t: Date.now() }]); renderJob(job); } catch (e) { btn.disabled = false; $('msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; } };
    if ($('stread')) $('stread').onclick = (e) => read(e.currentTarget);
    if ($('stagain')) $('stagain').onclick = (e) => { if (confirm('Read the style from the book again? The new version waits for you to approve it.')) read(e.currentTarget); };
    if ($('stadd')) $('stadd').onclick = () => { editing = -1; lyEdit = -2; draw(); };
    if ($('lyadd')) $('lyadd').onclick = () => { lyEdit = -1; editing = -2; draw(); };
    app.querySelectorAll('[data-sted]').forEach((b) => (b.onclick = () => { editing = Number(b.dataset.sted); lyEdit = -2; draw(); }));
    app.querySelectorAll('[data-stdel]').forEach((b) => (b.onclick = () => { if (!confirm('Remove this rule?')) return; rules.splice(Number(b.dataset.stdel), 1); dirty = true; draw(); }));
    app.querySelectorAll('[data-lyed]').forEach((b) => (b.onclick = () => { lyEdit = Number(b.dataset.lyed); editing = -2; draw(); }));
    app.querySelectorAll('[data-lydel]').forEach((b) => (b.onclick = () => { if (!confirm('Remove this layout?')) return; layouts.splice(Number(b.dataset.lydel), 1); dirty = true; draw(); }));
    if ($('stcan')) $('stcan').onclick = () => { editing = -2; draw(); };
    if ($('stok')) $('stok').onclick = () => { const v = $('stx').value.trim(); if (v) { if (editing === -1) rules.push(v); else rules[editing] = v; dirty = true; } editing = -2; draw(); };
    if ($('lycan')) $('lycan').onclick = () => { lyEdit = -2; draw(); };
    if ($('lyok')) $('lyok').onclick = () => { const x = { name: $('lyn').value.trim(), use: $('lyu').value.trim(), example: $('lye').value.trim() };
      if (!x.name || !x.example) return alert('Give the layout a name and an example.');
      if (lyEdit === -1) layouts.push(x); else layouts[lyEdit] = x; dirty = true; lyEdit = -2; draw(); };
    const f = app.querySelector('#lyn, #stx'); if (f) setTimeout(() => f.scrollIntoView({ block: 'center' }), 50);
    if ($('stsave')) $('stsave').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Saving…';
      try { await adminApi({ action: 'style', id: book.id, rules, layouts, approve: true }); if (saved) delete saved.pending; dirty = false; note = 'Approved. New questions for this book follow this style and these layouts.'; draw(); }
      catch (er) { e.target.disabled = false; e.target.textContent = 'Try again'; $('msg').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
    };
  };
  draw();
}
// 18 Dec 2026 (Philip): the Questions page on a phone: how many wait, one big "Review one by one", then the chapters.
// 1 Jan 2027 (Ka Ho's test run: 5 questions on invertase in chocolate fillings came up in one test): a free check for
// topics tested far more than the textbook covers them. Per chapter: a fairly rare word shared by 6+ questions that are
// also alike overall, where the questions outnumber the textbook's own mentions of it at least 2 to 1.
const TG_STOP = new Set('which what when where that this these those with from into than then they their there have been were will would could should about other some most more only also each both does used make made makes uses called because between during after before under over such very many much true false correct statement statements following answer question shows shown below above part parts give state name explain describe suggest student students table graph diagram figure option options reason based using explains correctly cannot higher lower added needed gives three likely claim states compares feature features examined'.split(' '));
function topicGroups(qs, text) {
  const N = qs.length; if (N < 12) return [];
  const W = qs.map((q) => { const co = 'ABCD'.indexOf(q.correct_option), ans = co >= 0 && Array.isArray(q.options) ? String(q.options[co] || '') : '';
    const t = [q.stem, ans, ...(q.parts || []).map((p) => `${p.prompt || ''} ${(p.mark_scheme || []).join(' ')}`)].join(' ').toLowerCase();
    return new Set((t.match(/[a-z][a-z-]{3,}/g) || []).filter((w) => !TG_STOP.has(w)).map((w) => w.replace(/s$/, ''))); });
  const df = {}; W.forEach((s) => s.forEach((w) => (df[w] = (df[w] || 0) + 1)));
  const idf = (w) => Math.log(N / df[w]), tot = (a) => [...a].reduce((x, w) => x + idf(w), 0);
  const sim = (a, b) => { let i = 0; a.forEach((w) => { if (b.has(w)) i += idf(w); }); return i / (Math.min(tot(a), tot(b)) || 1); };
  const T = String(text || '').toLowerCase(), out = [];
  for (const [w, n] of Object.entries(df)) {
    if (n < 6 || n > 0.12 * N || w.length < 5) continue;
    const mem = W.map((s, k) => (s.has(w) ? k : -1)).filter((k) => k >= 0); let ps = 0, c = 0;
    for (let i = 0; i < mem.length; i++) for (let j = i + 1; j < mem.length; j++) { ps += sim(W[mem[i]], W[mem[j]]); c++; }
    if (ps / c < 0.45) continue;
    const tc = (T.match(new RegExp(`\\b${w.replace(/[-]/g, '\\-')}`, 'g')) || []).length;
    if (n < 2 * Math.max(1, tc)) continue;
    const g = out.find((x) => x.mem.filter((k) => mem.includes(k)).length >= 0.5 * Math.min(x.mem.length, mem.length));
    if (g) { g.words.push(w); if (mem.length > g.mem.length) { g.mem = mem; g.tc = tc; } } else out.push({ words: [w], mem, tc });
  }
  return out.sort((a, b) => b.mem.length - a.mem.length);
}
async function renderBank(book, note) {
  document.body.classList.remove('rev-on');
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Questions</h1></header><div class="card"><p class="hint">Loading…</p></div>`;
  $('back').onclick = () => renderBook(book);
  const bank = await libFetch(`library/${book.id}/questions.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const us = book.units || [], L = (u) => (Array.isArray(bank[u.id]) ? bank[u.id] : []);
  const waiting = us.reduce((a, u) => a + L(u).filter((q) => q.pending).length, 0), total = us.reduce((a, u) => a + L(u).length, 0);
  const spots = us.reduce((a, u) => a + L(u).filter((q) => q.spot && !q.pending).length, 0); // 28 Dec 2026: live ones Buddy approved, to glance at
  const unchecked = us.reduce((a, u) => a + L(u).filter((q) => q.auto && !q.ok && !q.pending).length, 0); // live ones Buddy approved that you haven't checked yet
  // 1 Jan 2027 (Philip: "this page is confusing"): one status line, three clear choices, a short mix chart, then the chapters
  const nChg = us.reduce((a, u) => a + L(u).filter(chgDue).length, 0);
  const live = us.flatMap((u) => L(u).filter((q) => !q.pending)), nK = (k) => live.filter((q) => kindOf(q) === k).length, nL = (l) => live.filter((q) => (Number(q.level) || 2) === l).length;
  const bar = (parts) => `<div class="qp-bar">${parts.filter((x) => x[0]).map(([n, c, t]) => `<i style="flex:${n};background:${c};color:${t}">${n}</i>`).join('')}</div>`;
  const qrow = (id, ic, t, sub) => `<button class="adm-srow" id="${id}"><span aria-hidden="true">${ic}</span><span style="flex:1;width:auto;text-align:left;font-size:inherit"><b>${t}</b><br><small style="color:#5A6380">${sub}</small></span><b>›</b></button>`;
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Questions</h1></header>
  ${note ? `<div class="ok">${esc(note)}</div>` : ''}
  <p class="hint" style="margin:-4px 6px 10px">${esc(book.title)} · ${waiting ? `<b style="color:#A1520A">${waiting} waiting for you</b>` : `<b style="color:#137A4B">${total - waiting} live · nothing waiting for you</b>`}</p>
  <div class="adm-list">
    ${waiting ? qrow('rev1', '🆕', `Review new ones: ${waiting}`, 'Not live yet. Approve or take off, one by one') : ''}
    ${unchecked ? qrow('live1', '📱', 'Check them one by one', `${unchecked} you haven’t looked at yet · on the child’s screen`) : ''}
    ${spots ? qrow('spot1', '👀', 'Quick sample', `${spots} picked at random, if you’re short of time`) : ''}
    ${nChg ? qrow('chg1', '✏️', `Changed by Claude: ${nChg}`, 'Give them your final approval, on the child’s screen') : ''}
    ${qrow('allq', '🔎', 'Find questions', 'By level or type')}
  </div>
  ${Object.keys(bank._removedWhy || {}).length ? `<details class="card"><summary style="cursor:pointer"><b>🗑️ Taken off by Claude: ${Object.keys(bank._removedWhy).length}</b> <span class="hint">tap to see why</span></summary><div style="margin-top:8px">${Object.entries(bank._removedWhy).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).map(([id, w]) => `<p style="margin:0 0 8px;font-size:14px;line-height:1.4"><b>${esc(w.stem || id)}</b><br><small class="hint">${esc(new Date(w.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))} · ${esc(w.why || '')}</small></p>`).join('')}</div></details>` : ''}
  <div id="tgbox"></div>
  <button class="card qp-mix" id="mixopen"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Mix</b><span class="hint">tap for details ›</span></div>
    <div class="qp-l">Kind</div>${bar([[nK('choice'), '#5B8DEF', '#fff'], [nK('short'), '#5DBB7A', '#fff'], [nK('long'), '#9B6FD6', '#fff']])}<div class="qp-k">Multiple choice · Short · Long</div>
    <div class="qp-l">Level</div>${bar([[nL(1), '#CFE0FA', '#1F2A5A'], [nL(2), '#8FB4F0', '#fff'], [nL(3), '#4E7FD6', '#fff'], [nL(4), '#26337A', '#fff']])}<div class="qp-k">Easy · Medium · Harder · Hardest</div></button>
  <div id="mixfull" hidden>
  ${mixCard(us, L, book.level)}</div>
  <div class="adm-list">${us.map((u, i) => { const n = L(u).length, w = L(u).filter((q) => q.pending).length;
    // 2 Jan 2027 (Philip: "I can't see how many I've approved vs not, which have my notes, and which you corrected"): your check, per chapter
    const live = L(u).filter((q) => !q.pending), nYou = live.filter(byYou).length, nChgU = live.filter(chgDue).length, nNote = live.filter((q) => q.anote).length, nTodo = live.filter((q) => !byYou(q) && !chgDue(q)).length;
    const chip = (by, ic, t, c) => `<button class="rvchip" data-chf="${esc(u.id)}:${by}" style="--cc:${c}">${ic} ${t}</button>`;
    return `<div class="adm-chbox"><button class="adm-srow" data-ch="${esc(u.id)}"><span aria-hidden="true">${i + 1}.</span><span style="flex:1;width:auto;text-align:left;font-size:inherit">${esc(u.title)}</span><em style="flex:none;max-width:none;margin-left:6px">${w ? `<b style="color:#A1520A;font-weight:600">${w} to review</b> · ` : ''}${n}</em><b>›</b></button>${live.length ? `<div class="rvchips">${chip('you', '✅', `${nYou} approved`, '#137A4B')}${nTodo ? chip('todo', '⬜', `${nTodo} not yet`, '#5A6380') : ''}${nChgU ? chip('chg', '✏️', `${nChgU} changed by Claude`, '#A1520A') : ''}${nNote ? chip('note', '📝', `${nNote} with your note`, '#2A6FD6') : ''}</div>` : ''}</div>`; }).join('')}</div>
  <div class="adm-list"><button class="adm-srow" id="mkvar"><span aria-hidden="true">🔁</span><span style="flex:1;width:auto;text-align:left;font-size:inherit">New-number versions</span><em style="flex:none;max-width:none;margin-left:6px">${us.reduce((a, u) => a + L(u).filter((q) => !q.pending && (q.variants || []).length).length, 0)} of ${us.reduce((a, u) => a + L(u).filter((q) => !q.pending && q.vary !== false && !q.layout && /\d/.test(String(q.stem || ''))).length, 0)} done</em><b>›</b></button>
  <button class="adm-srow" id="replaceall2"><span aria-hidden="true">♻️</span>Replace all with a fresh set<b>›</b></button></div>`;
  $('back').onclick = () => renderBook(book);
  if ($('rev1')) $('rev1').onclick = () => renderReview(book);
  app.querySelectorAll('[data-chf]').forEach((b) => (b.onclick = () => { const [ch, by] = b.dataset.chf.split(':'); renderReview(book, { all: true, ch, f: { lv: 'all', ty: 'all', cf: 'all', by }, back: (n) => renderBank(book, n) }); }));
  if ($('spot1')) $('spot1').onclick = () => renderReview(book, { spot: true });
  fillMaps(book, us, L).catch(() => {});
  // 28 Dec 2026: write more for one chapter, aimed at what it lacks (Fill the gaps is the default kind)
  app.querySelectorAll('[data-gap]').forEach((b) => (b.onclick = () => startJob(book, { units: [b.dataset.gap] }).catch((e) => { if (!e.cancelled) alert(`Couldn’t start: ${e.message}`); })));
  if ($('live1')) $('live1').onclick = () => renderReview(book, { all: true, live: true });
  if ($('chg1')) $('chg1').onclick = () => renderReview(book, { all: true, f: { ...BLF, lv: 'all', ty: 'all', cf: 'all', by: 'chg' }, back: (n) => renderBank(book, n) });
  app.querySelectorAll('[data-ch]').forEach((b) => (b.onclick = () => renderBankList(book, null, b.dataset.ch)));
  // 1 Jan 2027 (Philip couldn't find the level/type filters, which were only inside a chapter): one row for the whole book
  if ($('allq')) $('allq').onclick = () => renderBankList(book, null, null);
  // repeated topics (needs each chapter's text, so it fills in a moment later)
  Promise.all(us.map((u) => libFetch(`library/${book.id}/${u.id}.txt`).then((r) => (r.ok ? r.text() : '')).catch(() => ''))).then((TX) => {
    const G = us.flatMap((u, i) => topicGroups(L(u).filter((q) => !q.pending), TX[i]).map((g) => ({ ...g, u, qs: L(u).filter((q) => !q.pending) })));
    const box = $('tgbox'); if (!box || !G.length) return;
    box.innerHTML = `<details class="card"><summary style="cursor:pointer"><b>🔁 Repeated topics: ${G.length}</b> <span class="hint">tap to see</span></summary><p class="hint" style="margin:4px 0 8px">Many questions test the same idea, more than the textbook covers it. A child may meet several in one set.</p>
      ${G.map((g, i) => `<button class="adm-srow" data-tg="${i}"><span aria-hidden="true">🔁</span><span style="flex:1;width:auto;text-align:left;font-size:inherit"><b>${g.mem.length} questions on “${esc(g.words.slice(0, 3).join(', '))}”</b><br><small style="color:#5A6380">e.g. “${esc(String(g.qs[g.mem[0]].stem || '').replace(/\s+/g, ' ').slice(0, 70))}…”<br>${esc(g.u.title)} · the textbook mentions “${esc(g.words[0])}” ${g.tc} time${g.tc === 1 ? '' : 's'}</small></span><b>›</b></button>`).join('')}</details>`;
    box.querySelectorAll('[data-tg]').forEach((b) => (b.onclick = () => { const g = G[+b.dataset.tg]; renderReview(book, { ids: g.mem.map((k) => `${g.u.id}:${g.qs[k].id}`), all: true, back: () => renderBank(book) }); }));
  });
  $('mixopen').onclick = () => { $('mixfull').hidden = !$('mixfull').hidden; $('mixopen').querySelector('.hint').textContent = $('mixfull').hidden ? 'tap for details ›' : 'hide details ‹'; };
  $('mkvar').onclick = async (e) => { const b = e.currentTarget; b.disabled = true;
    try { const r = await adminApi({ action: 'variants_start', id: book.id }); saveJobs([...myJobs(), { job: r.job, id: book.id, title: `${book.title} · new-number versions`, t: Date.now() }]); renderJob(r.job); }
    catch (er) { b.disabled = false; alert(er.message); } };
  $('replaceall2').onclick = () => { if (confirm(`Replace all ${total} questions in “${book.title}” with a fresh set made with the latest rules? Families lose the old ones at their next library check, and the new ones wait for your approval here.`)) startJob(book, { replace: true }).catch((e) => { if (!e.cancelled) alert(`Couldn’t start: ${e.message}`); }); };
}
// 28 Dec 2026 (Philip: "I can't see the breakdown … whether it meets a certain adequacy ratio for each chapter"): the mix
// of APPROVED questions per chapter, by kind and by level, against a simple target (changeable here):
//   at least 30 approved; choice 35-60%, short 20-40%, long answers 15%+; level 3-4 (harder) 20%+, level 1 at most 35%
// 28 Dec 2026 (Philip): primary and secondary books have different targets (secondary is closer to HKDSE papers).
// Keep in step with AIMS in api/admin.js (what Fill the gaps aims for).
const SEC_LV = (lv) => /\b(S[1-6]|F\.?[1-6]|form|secondary|hkdse|dse|igcse|gcse|o level|a level|sec(ondary)? ?[1-5])\b/i.test(String(lv || '')) && !/\b(P[1-6]|primary)\b/i.test(String(lv || ''));
const MIXES = {
  primary: { name: 'Primary', aim: 'about 60% multiple choice, 20% short, 20% long; levels 1-4 about 25 / 40 / 25 / 10%',
    min: 30, choiceMax: 0.7, shortMin: 0.12, longMin: 0.12, hardMin: 0.25, easyMax: 0.4 },
  secondary: { name: 'Secondary', aim: 'about 65% multiple choice & tap, 20% short, 15% long (long only at level 4); levels 1-4 about 26 / 32 / 25 / 17%', // 1 Jan 2027: matches api/admin.js AIMS and SHARE
    min: 30, choiceMax: 0.75, shortMin: 0.12, longMin: 0.1, hardMin: 0.35, easyMax: 0.35 },
};
const MIX = { kinds: [['choice', 'Multiple choice & tap', '#5B8DEF'], ['short', 'Short answer', '#5DBB7A'], ['long', 'Long answer', '#9B6FD6']],
  levels: [[1, 'Level 1', '#CFE0FA'], [2, 'Level 2', '#8FB4F0'], [3, 'Level 3', '#4E7FD6'], [4, 'Level 4', '#26337A']] };
const kindOf = (q) => (['structured', 'essay'].includes(q.type) ? 'long' : ['short', 'sketch', 'griddraw'].includes(q.type) ? 'short' : 'choice');
const pct = (x) => `${Math.round(x * 100)}%`;
function mixFlags(qs, T) {
  const n = qs.length, k = (x) => qs.filter((q) => kindOf(q) === x).length / (n || 1), lv = (a) => qs.filter((q) => a.includes(Number(q.level) || 2)).length / (n || 1), f = [];
  if (n < T.min) f.push(`${T.min - n} more questions`);
  if (n) { if (k('long') < T.longMin) f.push('more long answers'); if (k('long') > 0.3) f.push('too many long answers'); if (k('short') < T.shortMin) f.push('more short answers'); if (k('choice') > T.choiceMax) f.push('too much multiple choice');
    if (lv([3, 4]) < T.hardMin) f.push('more harder (level 3-4)'); if (lv([1]) > T.easyMax) f.push('too many easy (level 1)'); }
  return f;
}
function mixBar(qs, parts, key) {
  const n = qs.length || 1;
  return `<div class="mx-bar">${parts.map(([id, , col]) => { const c = qs.filter((q) => key(q) === id).length; return c ? `<i style="width:${(100 * c / n).toFixed(1)}%;background:${col}" title="${c}"><b>${c}</b></i>` : ''; }).join('')}</div>`;
}
function mixCard(us, L, level) {
  const T = MIXES[SEC_LV(level) ? 'secondary' : 'primary'];
  const ap = (u) => L(u).filter((q) => !q.pending), all = us.flatMap(ap);
  if (!all.length) return '';
  const lvKey = (q) => Math.min(4, Math.max(1, Number(q.level) || 2));
  const legend = (parts) => `<div class="mx-leg">${parts.map(([, t, c]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
  const row = (title, qs, book, uid) => { const f = book ? [] : mixFlags(qs, T);
    return `<div class="mx-row"><div class="mx-h"><b>${esc(title)}</b><span class="${book ? '' : f.length ? 'mx-no' : 'mx-ok'}">${qs.length} approved${f.length || book ? '' : ' · enough'}</span></div>
      ${qs.length ? mixBar(qs, MIX.kinds, kindOf) + mixBar(qs, MIX.levels, lvKey) : ''}${book ? '' : `<div class="mx-map" data-map="${esc(uid)}"></div>`}<div class="mx-f" data-needs="${esc(uid)}" ${f.length ? '' : 'hidden'}>Needs: <span>${f.map(esc).join(' · ')}</span></div><button class="btn small" data-gap="${esc(uid)}" style="margin-top:8px" ${f.length ? '' : 'hidden'}>Fill the gaps in this chapter</button></div>`; };
  return `<div class="card mx"><h2 style="margin:0 0 4px">Mix of approved questions</h2><div id="mapbar"></div>
    <p class="hint" style="margin:0 0 8px">Top bar: kind of question. Bottom bar: level. <b>${T.name} target</b> per chapter: ${T.min}+ questions, at most ${pct(T.choiceMax)} multiple choice, ${pct(T.shortMin)}+ short, ${pct(T.longMin)}+ long, ${pct(T.hardMin)}+ at level 3–4. Fill the gaps aims for ${T.aim}.</p>
    ${legend(MIX.kinds)}${legend(MIX.levels)}
    ${row('Whole book', all, true)}${us.map((u, i) => row(`${i + 1}. ${u.title}`, ap(u), false, u.id)).join('')}</div>`;
}
// 29 Dec 2026 (Philip: "how do you know it covers everything I need to know?"): the chapter map. Each chapter's sections
// (library/<id>/sections.json, lib/sections.js) as a strip, wide as the section is long, coloured by how many approved
// questions come from it (found by each question's source quote). A teaching section with none is a gap, named under it.
const normT = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ');
function locateQ(T, quote) { // same as locate() in lib/sections.js
  const q = normT(quote).trim(); if (q.length < 8) return -1;
  let i = T.indexOf(q.slice(0, 40)); if (i >= 0) return i;
  const w = q.match(/[a-z]{4,}/g) || [];
  for (let k = 0; k + 2 < w.length; k++) { const m = new RegExp(`\\b${w[k]}\\W+(?:\\w+\\W+)?${w[k + 1]}\\W+(?:\\w+\\W+)?${w[k + 2]}`).exec(T); if (m) return m.index; }
  return -1;
}
async function fillMaps(book, us, L) {
  const sf = await libFetch(`library/${book.id}/sections.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const missing = us.filter((u) => !(sf[u.id] && sf[u.id].list && sf[u.id].list.length));
  const bar = $('mapbar');
  if (bar && missing.length) { bar.innerHTML = `<div class="ok" style="margin:6px 0 8px;background:#FFF6E6;color:#7A4B00">${missing.length === us.length ? 'Chapter maps aren’t made yet' : `${missing.length} chapter${missing.length === 1 ? ' has' : 's have'} no map yet`}: they show which parts of a chapter have no questions.<br><button class="btn small" id="mkmaps" style="margin-top:6px">Make chapter maps</button></div>`;
    $('mkmaps').onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Starting…';
      try { const { job } = await adminApi({ action: 'sections_start', id: book.id, units: missing.map((u) => u.id) }); saveJobs([...myJobs(), { job, id: book.id, title: `${book.title} · chapter maps`, t: Date.now() }]); renderJob(job); }
      catch (er) { e.target.disabled = false; e.target.textContent = 'Try again'; alert(er.message); } }; }
  for (const u of us) {
    const list = sf[u.id] && sf[u.id].list, el = app.querySelector(`[data-map="${CSS.escape(u.id)}"]`); if (!list || !el) continue;
    const text = await libFetch(`library/${book.id}/${u.id}.txt`).then((r) => (r.ok ? r.text() : '')).catch(() => ''); if (!text) continue;
    const T = normT(text), c = list.map(() => 0);
    for (const q of L(u)) { if (q.pending) continue; const p = locateQ(T, q.source_quote || q.source); if (p < 0) continue; const i = list.findIndex((x) => p >= x.s && p < x.e); if (i >= 0) c[i]++; }
    const len = list[list.length - 1].e || text.length, teach = list.map((x, i) => [x, i]).filter(([x]) => x.k === 'teach' && x.e - x.s > 400);
    const col = (x, n) => (x.k !== 'teach' ? '#E3E6EE' : !n ? '#E5534B' : n < 3 ? '#F2B94B' : n < 6 ? '#8CCB8F' : '#3E9E5A');
    const empty = teach.filter(([, i]) => !c[i]), thin = teach.filter(([, i]) => c[i] > 0 && c[i] < 3);
    el.innerHTML = `<div class="mx-strip">${list.map((x, i) => `<i style="width:${Math.max(0.6, 100 * (x.e - x.s) / len).toFixed(2)}%;background:${col(x, c[i])}" title="${esc(x.t)}: ${c[i]}"></i>`).join('')}</div>
      <details class="mx-secs"><summary>See the ${list.length === 1 ? 'section' : `${list.length} sections`}</summary>${list.map((x, i) => `<div class="mx-sec"><i style="background:${col(x, c[i])}"></i><span>${esc(x.t)}<small> · ${secPages(u, list, x)}${x.k === 'teach' ? '' : x.k === 'exercise' ? ' · exercises' : ' · not taught'}</small></span><b>${x.k === 'teach' ? c[i] : ''}</b></div>`).join('')}<p class="hint" style="margin:6px 0 0">Check this list against the chapter’s headings in the book. The sections run end to end, so every page is in one of them.</p></details>
      <div class="mx-mapt">${teach.length - empty.length} of ${teach.length} teaching section${teach.length === 1 ? ' has' : 's have'} questions${list.length > teach.length ? ` (the other ${list.length - teach.length} are exercises or not taught)` : ''}${empty.length ? ` · <b style="color:#B3261E">no questions: ${empty.map(([x]) => esc(x.t)).join('; ')}</b>` : ''}${thin.length ? ` · only 1-2: ${thin.map(([x]) => esc(x.t)).join('; ')}` : ''}</div>`;
    if (empty.length) { const nd = app.querySelector(`[data-needs="${CSS.escape(u.id)}"]`), gb = app.querySelector(`[data-gap="${CSS.escape(u.id)}"]`);
      if (nd) { nd.hidden = false; const sp = nd.querySelector('span'); sp.textContent = [sp.textContent, `questions on ${empty.length} section${empty.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '); }
      if (gb) gb.hidden = false;
      const ok = el.closest('.mx-row') && el.closest('.mx-row').querySelector('.mx-ok'); if (ok) { ok.className = 'mx-no'; ok.textContent = ok.textContent.replace(' · enough', ''); } }
  }
}
// One question at a time, filling the screen: Approve / Delete save as you go (in small batches), Fix it rewrites or edits.
// 19 Dec 2026: one question card, used by review mode and by a chapter's question list
const rvFmt = (t) => { const lines = String(t || '').split('\n'); let html = '', list = false, tb = [];
  const ft = () => { if (tb.length) { html += `<div class="rv-tbl">${mdText(tb.join('\n'))}</div>`; tb = []; } };
  for (const ln of lines) { if (/^\s*\|.*\|\s*$/.test(ln)) { if (list) { html += '</ul>'; list = false; } tb.push(ln); continue; } ft(); const m = ln.match(/^\s*[-•*]\s+(.*)/); if (m) { if (!list) { html += '<ul class="rv-ul">'; list = true; } html += `<li>${mdText(m[1])}</li>`; } else { if (list) { html += '</ul>'; list = false; } if (ln.trim()) html += `<p>${mdText(ln)}</p>`; } }
  ft(); return html + (list ? '</ul>' : ''); };
const rvCard = (q) => latexPlain(`${q.diagram ? `<div class="rv-fig">${diagramSVG(q.diagram)}</div>` : ''}<div class="rv-stem">${rvFmt(q.stem)}</div>
    ${(q.option_diagrams || []).length === 4 ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">${q.option_diagrams.map((d, k) => `<div class="rv-o ${'ABCD'[k] === q.correct_option ? 'ok' : ''}" style="display:block"><b>${'ABCD'[k]}</b>${diagramSVG(d)}</div>`).join('')}</div>` : ''}
    ${Array.isArray(q.options) && q.options.length ? q.options.map((o, k) => `<div class="rv-o ${'ABCD'[k] === q.correct_option ? 'ok' : ''}"><b>${'ABCD'[k]}</b><span>${mdText(o)}${'ABCD'[k] === q.correct_option ? ' ✓' : ''}</span></div>`).join('') : ''}
    ${(q.parts || []).map((p) => `<div class="rv-part"><div>${p.label ? `<b>${esc(p.label)}</b> ` : ''}${mdText(p.prompt)} <span class="hint">(${esc(p.marks)} mark${p.marks === 1 ? '' : 's'})</span></div>${Array.isArray(p.options) && Number.isInteger(p.answer) ? `<div class="rv-ans">Answer: ${esc(p.options[p.answer])}</div>` : (p.mark_scheme || []).length ? `<div class="rv-ans">Answer: ${esc(p.mark_scheme.join(' · '))}</div>` : ''}</div>`).join('')}
    ${q.explanation ? `<div class="rv-why"><b>Why</b>${rvFmt(q.explanation)}</div>` : ''}
    ${q.src === 'book' ? '<div class="rv-src"><b>From the textbook</b><p>This is one of the book’s own exercise questions, used as it is.</p></div>' : (q.source_passage || q.source_quote) && !/^\s*none\.?\s*$/i.test(q.source_passage || q.source_quote) ? `<div class="rv-src"><b>From the textbook${q.pages ? ` · pp. ${esc(q.pages)}` : ''}</b><p>${esc(q.source_passage || q.source_quote)}</p></div>` : '<div class="rv-src"><b>From the textbook</b><p class="hint" style="margin:0">Buddy didn’t note the passage for this question.</p></div>'}`); // 30 Dec 2026 (Philip): where in the book the answer is
// 28 Dec 2026 (Philip: "I can't see it the way the student sees it"): the question is shown by the app itself, in a frame
// the size of a phone (index.html?qpv=1 keeps nothing on this device), with the answer and the Why underneath
const rvAnswer = (q) => latexPlain(`${Array.isArray(q.options) && q.options.length && q.correct_option ? `<div class="rv-ans">Answer: <b>${esc(q.correct_option)}</b>${/\$|\\\(/.test(q.options['ABCD'.indexOf(q.correct_option)] || '') ? ' (as shown above)' : ` · ${mdText(q.options['ABCD'.indexOf(q.correct_option)] || '')}`}</div>` : ''}
    ${(q.parts || []).map((p) => `<div class="rv-ans">${p.label ? `<b>${esc(p.label)}</b> ` : ''}${Array.isArray(p.options) && Number.isInteger(p.answer) ? esc(p.options[p.answer]) : esc((p.mark_scheme || []).join(' · '))} <span class="hint">(${esc(p.marks)})</span></div>`).join('')}
    ${q.explanation ? `<div class="rv-why"><b>Why</b>${rvFmt(q.explanation)}</div>` : ''}
    ${q.pending && q.qnote ? `<div class="rv-src" style="background:#FDECEC;border-color:#F3C4C0"><b style="color:#9A2A20">Why Buddy held it back</b><p>${esc(String(q.qnote).replace(/^(Quality check|Checked again): /, ''))}</p></div>` : ''}
    ${q.src === 'book' ? '<div class="rv-src"><b>From the textbook</b><p>This is one of the book’s own exercise questions, used as it is.</p></div>' : (q.source_passage || q.source_quote) && !/^\s*none\.?\s*$/i.test(q.source_passage || q.source_quote) ? `<div class="rv-src"><b>From the textbook${q.pages ? ` · pp. ${esc(q.pages)}` : ''}</b><p>${esc(q.source_passage || q.source_quote)}</p></div>` : '<div class="rv-src"><b>From the textbook</b><p class="hint" style="margin:0">Buddy didn’t note the passage for this question.</p></div>'}`); // 30 Dec 2026 (Philip): where in the book the answer is
// 28 Dec 2026 (Philip: "I have to wait a few seconds for the picture"): ONE frame with the app in it is made when review
// starts and kept for the whole review (and the next one); each question is just handed to it, so it shows at once. The
// frame floats over a placeholder in the card, so redrawing the card never reloads it.
const CV = { f: null, ready: false, msg: null };
function cvFrame() {
  if (CV.f && document.body.contains(CV.f)) return CV.f;
  const f = document.createElement('iframe'); f.className = 'rv-frame rv-float'; f.title = 'The question on a child’s phone'; f.src = './?qpv=1#qpv'; // 29 Dec 2026: '#qpv' survives a redirect that drops the query (the live site showed the child's home screen)
  f.dataset.h = '560';
  document.body.appendChild(f); CV.f = f; CV.ready = false; return f;
}
// 1 Jan 2027 (Philip: "I can't tell whether the answer is valid; the Why and the textbook aren't clear"): a Quick check box.
// It finds the textbook sentence that backs the answer and highlights the matching words, says plainly whether the book backs
// it, and gives one short line on why each wrong option is wrong (taken from the explanation). No AI: words are matched here.
const QC_STOP = new Set('which what when where that this these those with from into than then they their there have been were will would could should about other some most more only also each both does used make made makes uses called because between during after before under over such very many much true false correct statement statements following answer question shows shown below above part parts give state name explain describe suggest'.split(' '));
const qcWords = (t) => [...new Set(String(t || '').toLowerCase().replace(/<[^>]+>|\$[^$]*\$/g, ' ').match(/[a-z][a-z-]{3,}/g) || [])].filter((w) => !QC_STOP.has(w));
const qcStem = (w) => w.replace(/(ies|es|s|ed|ing|um|a)$/, '');
const qcSent = (t) => String(t || '').replace(/\s+/g, ' ').split(/(?<=[.;!?])\s+(?=[A-Z(])/).map((x) => x.trim()).filter((x) => x.length > 3);
function qcBest(text, keys, must) {
  const K = keys.map(qcStem), M = must.map(qcStem); let best = null;
  for (const sn of qcSent(text)) { const W = qcWords(sn).map(qcStem), hit = K.filter((k) => W.includes(k)).length, mh = M.filter((k) => W.includes(k)).length;
    const sc = hit + 3 * mh; if ((!best || sc > best.sc) && (M.length ? mh : hit)) best = { sn, sc, mh, hit }; }
  return best;
}
const qcMark = (sn, keys) => { const K = keys.map(qcStem).filter((k) => k.length > 3); let h = esc(sn.length > 260 ? sn.slice(0, 257) + '…' : sn);
  return h.replace(/[A-Za-z][A-Za-z-]{3,}/g, (w) => (K.includes(qcStem(w.toLowerCase())) ? `<mark>${w}</mark>` : w)); };
function quickCheck(q) {
  const pass = q.src === 'book' ? '' : !/^\s*none\.?\s*$/i.test(q.source_passage || q.source_quote || '') ? String(q.source_passage || q.source_quote || '') : '';
  const stemK = qcWords([q.stem, ...(q.parts || []).map((p) => p.prompt)].join(' '));
  const out = ['<div class="qc-box"><div class="qc-h">Quick check</div>'];
  { const c = q.conf, b = confBand(q);
    if (c) out.push(`<div class="qc-cf ${b}"><b>${CONF_LAB[b]} · ${c.s}/100</b><div>${c.a ? '✓' : '✗'} Answer right · ${c.c ? '✓' : '✗'} Clear and complete · ${c.l ? '✓ Right level' : `✗ Level${c.al ? `: feels like ${['', 'Easy', 'Medium', 'Harder', 'Hardest'][c.al] || c.al}` : ' looks wrong'}`}</div>${c.n && c.s < 100 ? `<div class="qc-cn">${esc(c.n)}</div>` : ''}</div>`);
    else out.push('<div class="qc-cf none">Confidence not checked yet</div>'); }
  const say = (ok, t) => out.push(`<div class="qc-v ${ok ? 'ok' : 'warn'}">${ok ? '✓' : '!'} ${t}</div>`);
  const quote = (b, keys) => out.push(`<div class="qc-q"><small>The textbook says</small>“${qcMark(b.sn, keys)}”</div>`);
  const mcq = Array.isArray(q.options) && q.options.length && q.correct_option;
  if (mcq) { const i = 'ABCD'.indexOf(q.correct_option), at = String(q.options[i] || '');
    out.push(`<div class="qc-a">Answer: ${esc(q.correct_option)}${/\$|\\\(/.test(at) ? '' : ` · ${mdText(at)}`}</div>`);
    const aK = qcWords(at), combo = /^\(?\d\)?[\s,()\dand]*only$|^\(\d\),? .*\(\d\)$/i.test(at.trim()) || !aK.length;
    if (q.src === 'book') say(true, 'This is one of the book’s own exercise questions, with the book’s answer.');
    else if (!pass) say(false, 'Buddy didn’t note the textbook passage. Check this one yourself.');
    else if (combo) { const b = qcBest(pass, stemK, []); if (b) quote(b, stemK); out.push('<div class="qc-n">This answer is a choice of statements, so compare each statement with the textbook.</div>'); }
    else { const b = qcBest(pass, [...aK, ...stemK], aK); if (b && b.mh) { quote(b, [...aK, ...stemK]); say(true, 'The book backs this answer.'); } else if (Number(q.level) >= 3) out.push('<div class="qc-n">This answer is worked out from the question, not copied from the book. Check that the reasoning makes sense.</div>'); else say(false, 'Couldn’t find this answer in the textbook passage. Check this one.'); }
    const wrong = q.options.map((t, k) => ({ t: String(t), k })).filter((o) => o.k !== i && qcWords(o.t).length && !/^\(?\d\)?/.test(o.t.trim()));
    const lines = wrong.map((o) => { const w = qcWords(o.t), b = qcBest(q.explanation, w, w.slice(0, 1)); return b && b.mh ? `<li><b>${'ABCD'[o.k]} ${esc(o.t.length > 40 ? o.t.slice(0, 38) + '…' : o.t)}</b>: ${esc(b.sn.length > 140 ? b.sn.slice(0, 137) + '…' : b.sn)}</li>` : ''; }).filter(Boolean);
    if (lines.length) out.push(`<div class="qc-s">Why the others are wrong</div><ul class="qc-l">${lines.join('')}</ul>`);
  } else if ((q.parts || []).length) {
    let found = 0, tot = 0; const quotes = [];
    for (const p of q.parts) { const ms = Array.isArray(p.options) && Number.isInteger(p.answer) ? String(p.options[p.answer]) : (p.mark_scheme || []).join(' ');
      out.push(`<div class="qc-a">${p.label ? `${esc(p.label)} ` : ''}${esc(ms.length > 220 ? ms.slice(0, 217) + '…' : ms)} <span class="hint">(${esc(p.marks)})</span></div>`);
      if (!pass) continue; const k = qcWords(ms); if (!k.length) continue; tot++; const b = qcBest(pass, k, []); if (b && b.hit >= Math.min(2, k.length)) { found++; if (!quotes.some((x) => x.sn === b.sn)) quotes.push({ ...b, k }); } }
    if (q.src === 'book') say(true, 'This is one of the book’s own exercise questions, with the book’s answers.');
    else if (!pass) say(false, 'Buddy didn’t note the textbook passage. Check this one yourself.');
    else { quotes.slice(0, 2).forEach((b) => quote(b, b.k)); if (tot && found === tot) say(true, 'The book backs these answers.'); else if (found) say(false, `The book backs ${found} of ${tot} answers. Check the others.`); else if (Number(q.level) >= 3) out.push('<div class="qc-n">These answers are worked out from the question, not copied from the book. Check that the reasoning makes sense.</div>'); else say(false, 'Couldn’t find these answers in the textbook passage. Check this one.'); }
  }
  if (q.pending && q.qnote) out.push(`<div class="qc-v warn">! Buddy held it back: ${esc(String(q.qnote).replace(/^(Quality check|Checked again|Automatic check): /, ''))}</div>`);
  out.push('</div>'); return latexPlain(out.join(''));
}
const childView = (x) => `<div class="rv-phone" id="rvph"></div>${quickCheck(x.q)}<details class="rv-full"><summary>Full explanation and textbook passage</summary>${rvAnswer(x.q)}</details>`;
function childFeed(book, x) {
  cvFrame();
  const unit = (book.units || []).find((u) => u.id === x.u) || { id: x.u, title: '' };
  CV.msg = { pbqpv: 1, reveal: 1, book: { id: book.id, library: book.id, title: book.title, subject: book.subject, level: book.level, kind: book.kind, units: (book.units || []).map((u) => ({ id: u.id, title: u.title })) }, unit: { id: unit.id, title: unit.title }, q: x.q };
  if (CV.ready) try { CV.f.contentWindow.postMessage(CV.msg, location.origin); } catch (e) {}
}
addEventListener('message', (e) => { if (e.origin !== location.origin || !e.data || !CV.f || e.source !== CV.f.contentWindow) return;
  if (e.data.pbqpvReady) { CV.ready = true; if (CV.msg) try { CV.f.contentWindow.postMessage(CV.msg, location.origin); } catch (er) {} }
  if (e.data.pbqpvH) { CV.f.dataset.h = Math.max(240, Math.min(2400, e.data.pbqpvH)); childFit(); } });
// 28 Dec 2026 (Philip: "I need to scroll down to see it before I approve"): the phone is drawn at a real phone's width
// (393 px) and shrunk to fit between the top and the Approve buttons, so the whole question shows on one screen
function childFit() {
  const f = CV.f, ph = document.getElementById('rvph'); if (!f) return;
  if (!ph || !document.body.classList.contains('rev-on')) { f.style.display = 'none'; return; }
  const H = Number(f.dataset.h) || 560, act = app.querySelector('.rv-act'), r = ph.getBoundingClientRect(), top = r.top + window.scrollY;
  const avail = window.innerHeight - top - (act ? act.offsetHeight : 0) - 8, ww = ph.clientWidth;
  // 1 Jan 2027 (Philip: "it's so small"): fit the width only; the page scrolls for the rest (the buttons stay at the bottom)
  const sc = Math.min(1, ww / 393);
  ph.style.height = `${Math.ceil(H * sc)}px`;
  const r2 = ph.getBoundingClientRect();
  // 1 Jan 2027 (Philip: "when I scroll down I get stuck at the question"): a finger on the frame scrolled the frame, not the
  // page. The frame is a picture of the child's screen here, so touches pass through it to the page.
  Object.assign(f.style, { pointerEvents: 'none', display: 'block', position: 'absolute', zIndex: 2, width: '393px', height: `${H}px`, transform: `scale(${sc})`, transformOrigin: '0 0',
    left: `${r2.left + window.scrollX + Math.max(0, (ww - 393 * sc) / 2)}px`, top: `${r2.top + window.scrollY}px` });
}
addEventListener('resize', () => { try { childFit(); } catch (e) {} });
async function renderReview(book, o = {}) { // o.one {u, id}: just that question (Fix it from the questions list); o.back: where to go after
  document.body.classList.add('rev-on'); closeSheet(); cvFrame();
  app.innerHTML = `<div class="card"><p class="hint">Loading…</p></div>`;
  const get = (f) => libFetch(`library/${book.id}/${f}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const [bank, sk] = await Promise.all([get('questions.json'), get('skills.json')]);
  const SKN = {}; Object.values(sk || {}).forEach((e) => (e.skills || []).forEach((k) => (SKN[k.id] = k.name)));
  const us = book.units || [], CH = Object.fromEntries(us.map((u) => [u.id, u.title]));
  const queue = us.flatMap((u) => (Array.isArray(bank[u.id]) ? bank[u.id] : []).filter((q) => (o.ids ? o.ids.includes(`${u.id}:${q.id}`) : o.one ? u.id === o.one.u && String(q.id) === String(o.one.id) : o.all ? (!o.ch || u.id === o.ch) && (!o.f || blMatch(q, o.f)) && (!o.live || (!q.pending && q.auto && !q.ok)) : o.job ? String(q.id).startsWith(`j${String(o.job).slice(-5)}`) || q.auto === o.job : o.spot ? q.spot && !q.pending : q.pending)).map((q) => ({ u: u.id, q })));
  const LS = o.one ? `pbRev1:${book.id}` : o.all ? `pbRevA:${book.id}:${o.ch || ''}:${o.live ? 1 : 0}:${o.f ? `${o.f.lv}${o.f.ty}` : ''}` : o.job ? `pbRevJ:${o.job}` : o.spot ? `pbSpot:${book.id}` : `pbRev:${book.id}`, dec = new Map(); // key -> 'ok' | 'del'
  let unsaved = []; try { unsaved = JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) {}
  if (o.one) unsaved = [];
  unsaved.forEach((d) => dec.set(`${d.u}|${d.id}`, d.d));
  let idx = Math.max(0, queue.findIndex((x) => !dec.has(`${x.u}|${x.q.id}`))), saving = false, savedN = { ok: 0, del: 0 }, err = '';
  // 19 Dec 2026: "New numbers each time" (on unless switched off here); previews are fetched on request
  const canVaryC = (q) => !!q && !q.layout && !q.diagram && ['mcq', 'short', 'structured'].includes(q.type) && /\d/.test(String(q.stem || '')) && q.vary !== false;
  const noVary = new Set(), preview = {};
  if (queue.length && queue.every((x) => dec.has(`${x.u}|${x.q.id}`))) idx = queue.length;
  const keep = () => { try { localStorage.setItem(LS, JSON.stringify(unsaved)); } catch (e) {} };
  const flush = async (all) => {
    if (saving || !unsaved.length || (!all && unsaved.length < 5)) return;
    saving = true; const batch = unsaved.slice();
    try {
      const r0 = await adminApi({ action: 'q_decide', id: book.id, approve: batch.filter((d) => d.d === 'ok').map((d) => ({ u: d.u, id: d.id })), remove: batch.filter((d) => d.d === 'del').map((d) => ({ u: d.u, id: d.id })), novary: batch.filter((d) => d.d === 'ok' && d.nv).map((d) => ({ u: d.u, id: d.id })) });
      if (r0 && r0.job) saveJobs([...myJobs(), { job: r0.job, id: book.id, title: `${book.title} · new-number versions`, t: Date.now() }]);
      batch.forEach((d) => savedN[d.d]++); if (r0 && r0.more) savedN.more = (savedN.more || 0) + r0.more; unsaved = unsaved.filter((d) => !batch.includes(d)); keep(); err = '';
    } catch (e) { err = e.message; }
    saving = false; draw();
    if (all && unsaved.length && !err) return flush(true);
  };
  const leave = async () => { await flush(true); document.body.classList.remove('rev-on'); (o.back || ((n) => renderBank(book, n)))(savedN.ok + savedN.del ? `Saved: ${savedN.ok} ${o.spot ? 'looked good' : 'approved'}, ${savedN.del} deleted. ${savedN.more ? `Because Buddy approved one you deleted, the other ${savedN.more} it approved in that chapter are now in your spot check. ` : ''}Families get the changes in about 1–2 minutes.` : null); };
  const decide = (d) => { const x = queue[idx]; if (!x) return; const key = `${x.u}|${x.q.id}`;
    unsaved = unsaved.filter((y) => `${y.u}|${y.id}` !== key).concat([{ u: x.u, id: String(x.q.id), d, ...(d === 'ok' && noVary.has(key) ? { nv: true } : {}) }]); dec.set(key, d); keep(); idx++; draw(); flush(idx >= queue.length); };
  const fmt = rvFmt, card = rvCard;

  const draw = (fixHTML) => {
    const x = queue[idx], n = queue.length, done = idx >= n;
    const pend = unsaved.length;
    app.innerHTML = `<div class="rv-top"><button class="adm-back" id="back" aria-label="Back">‹</button><b>${done ? 'All done' : o.one ? 'This question' : o.all ? (o.live ? 'To check' : 'All questions') : o.job ? 'This run' : o.spot ? 'Spot check' : 'To review'}</b><small>${done ? '' : `${idx + 1} of ${n}`}</small></div>
      <div class="rv-bar"><i style="width:${n ? Math.round(100 * Math.min(idx, n) / n) : 100}%"></i></div>
      ${err ? `<div class="err">Couldn’t save (${esc(err)}). Your choices are kept on this phone; it tries again with the next one. <button class="btn small" id="retry">Try now</button></div>` : ''}
      ${done ? `<div class="card" style="margin-top:12px;text-align:center"><div style="font-size:44px">🎉</div><h2>All ${n} reviewed</h2>
          <p class="hint">${[...dec.values()].filter((d) => d === 'ok').length} approved · ${[...dec.values()].filter((d) => d === 'del').length} deleted${pend ? ` · saving ${pend}…` : ' · all saved'}</p>
          <button class="adm-big" id="fin" style="justify-content:center;margin-top:8px"><b>Back to the questions</b></button>${n ? '<p style="margin:10px 0 0"><button class="btn ghost small" id="prev2">‹ Look at the last one again</button></p>' : ''}</div>`
      : `${(() => { const c = x.q.conf, b = confBand(x.q); // 1 Jan 2027 (Philip): confidence at the very top
          return c ? `<div class="rv-conf ${b}"><b>${CONF_LAB[b]} · ${c.s}/100</b>${c.m === 'haiku' ? '<small>quick check</small>' : '<small>strong check</small>'}<span>${c.a ? '✓' : '✗'} Answer right · ${c.c ? '✓' : '✗'} Clear · ${c.l ? '✓' : '✗'} Level</span></div>` : '<div class="rv-conf none"><b>Confidence not checked yet</b></div>'; })()}<div class="rv-tags">${dec.get(`${x.u}|${x.q.id}`) === 'ok' ? '' : chgTag(x.q)}${x.q.anote ? `<span class="tag" style="background:#FFF4C2;color:#6B5300;font-weight:700">📝 ${esc(String(x.q.anote).slice(0, 60))}</span>` : ''}<span class="tag">${esc(CH[x.u] || '')}</span>${o.spot || ((o.job || o.all) && !x.q.pending) ? (dec.get(`${x.u}|${x.q.id}`) === 'ok' || byYou(x.q) ? '<span class="tag" style="background:#E3F4EA;color:#137A4B;font-weight:700">✓ Approved by you</span>' : `<span class="tag" style="background:#FDF1DC;color:#7A4A00">Live${x.q.auto ? ' · Buddy approved, not checked by you' : ' · not checked by you'}</span>`) : o.job || o.all ? '<span class="tag warn">Waiting for you</span>' : ''}${SKN[x.q.skill] ? `<span class="tag" style="background:#EAF1FF;color:#1F4FB0">🎯 ${esc(SKN[x.q.skill])}</span>` : ''}<span class="tag">${esc(TYPE_NAME[x.q.layout || x.q.type] || x.q.type)} · level ${esc(x.q.level || '?')}</span>${x.q.correct_option && Array.isArray(x.q.options) ? `<span class="tag" style="background:#E3F4EA;color:#137A4B;font-weight:700">Answer ${esc(x.q.correct_option)}</span>` : ''}${x.q.rewritten ? '<span class="tag" style="background:#F1E8FF;color:#6B3FB0">✨ rewritten</span>' : ''}${dec.has(`${x.u}|${x.q.id}`) ? `<span class="tag warn">You chose: ${dec.get(`${x.u}|${x.q.id}`) === 'ok' ? 'approve' : 'delete'}</span>` : ''}</div>
        <div class="rv-card">${childView(x)}${canVaryC(x.q) ? (() => { const key = `${x.u}|${x.q.id}`, on = !noVary.has(key), pv = preview[key];
          return `<div class="rv-var"><b>🔁 New numbers each time</b><div class="rv-vhint">When a child meets this again, the prices, amounts and names change, and the checker works out the new answer first.</div>
          <button class="rv-sw ${on ? 'on' : ''}" id="vsw" aria-pressed="${on}"><i></i><span>${on ? 'On' : 'Off: always the same numbers'}</span></button>
          ${on ? (pv === 'wait' ? '<div class="rv-vhint" style="margin-top:8px">✨ Making a version with new numbers and checking it… (about 30–60 s)</div>' : pv && pv.q ? `<div class="rv-vprev"><div class="rv-vhint" style="margin:0 0 6px"><b>A version with new numbers</b> (checked)</div>${card(pv.q)}</div>` : pv && pv.msg ? `<div class="rv-vhint" style="margin-top:8px">${esc(pv.msg)}</div>` : '<button class="rv-vbtn" id="vprev">👀 Show me a version with new numbers</button>') : ''}</div>`; })() : ''}</div>${fixHTML || ''}
        <div class="rv-peeksheet" id="peeksheet" hidden>${quickCheck(x.q)}<details class="rv-full"><summary>Full explanation and textbook passage</summary>${rvAnswer(x.q)}</details></div>
        <div class="rv-act"><button class="rv-peek" id="peek">🔍 Answer and why <small>· hold, or tap</small></button><div class="rv-row"><button class="rv-bt rv-del" id="del">🗑️ ${o.spot || ((o.job || o.all) && !x.q.pending) ? 'Take it off' : 'Delete'}</button><button class="rv-bt rv-ok" id="ok">✓ ${o.spot || ((o.job || o.all) && !x.q.pending) ? 'Looks good' : 'Approve'}</button></div>
          <div class="rv-sub"><button id="prev" ${idx ? '' : 'disabled'}>‹ Back</button><button id="ask">💬 Ask</button><button id="note">📝 Note${x.q.anote ? ' ●' : ''}</button><button id="fix">✏️ Fix</button><button id="skip">Skip ›</button></div></div>`}`;
    $('back').onclick = leave;
    // 1 Jan 2027 (Philip: "somewhere I can tap or hold to double check"): hold the button to peek at the answer and the
    // textbook line (let go to hide), or tap it to keep it open until tapped again
    if ($('peek')) { const pk = $('peek'), sh = $('peeksheet'); let t = 0, held = false;
      const show = (v) => { sh.hidden = !v; pk.classList.toggle('on', v); if (v) sh.style.bottom = `${app.querySelector('.rv-act').offsetHeight}px`; };
      pk.addEventListener('pointerdown', () => { held = false; t = setTimeout(() => { held = true; show(true); }, 250); });
      pk.addEventListener('pointerup', () => { clearTimeout(t); if (held) show(false); else show(sh.hidden); held = false; });
      pk.addEventListener('pointercancel', () => { clearTimeout(t); if (held) show(false); held = false; });
      pk.addEventListener('contextmenu', (e) => e.preventDefault()); }
    if ($('retry')) $('retry').onclick = () => flush(true);
    if (done) { childFit(); $('fin').onclick = leave; if ($('prev2')) $('prev2').onclick = () => { idx = n - 1; draw(); }; return; }
    $('ok').onclick = () => decide('ok'); $('del').onclick = () => decide('del');
    $('prev').onclick = () => { if (idx) { idx--; draw(); } };
    $('skip').onclick = () => { idx++; draw(); };
    $('fix').onclick = () => fixSheet(x);
    if ($('ask')) $('ask').onclick = () => askSheet(x);
    if ($('note')) $('note').onclick = () => noteSheet(x);
    childFeed(book, x); childFit();
    if ($('vsw')) $('vsw').onclick = () => { const key = `${x.u}|${x.q.id}`; noVary.has(key) ? noVary.delete(key) : noVary.add(key); const y = window.scrollY; draw(); window.scrollTo(0, y); };
    if ($('vprev')) $('vprev').onclick = async () => { const key = `${x.u}|${x.q.id}`; preview[key] = 'wait'; let y = window.scrollY; draw(); window.scrollTo(0, y);
      try { const r = await adminApi({ action: 'q_variant_preview', id: book.id, u: x.u, qid: x.q.id });
        preview[key] = r.variant ? { q: { ...x.q, ...r.variant } } : { msg: r.vary === false ? 'Buddy thinks this question doesn’t depend on its numbers, so it will stay the same. You can switch it off.' : `Couldn’t make a version that passed the check (${(r.problems || []).join('; ')}). It will try again after you approve.` }; }
      catch (e) { preview[key] = { msg: e.message }; }
      if (queue[idx] === x) { y = window.scrollY; draw(); window.scrollTo(0, y); } };
    window.scrollTo(0, 0);
  };
  // Fix it: why (tap any), an optional note, then Buddy rewrites it, or you edit it yourself
  const REASONS = ['Too wordy', 'Unclear', 'Too easy', 'Too hard', 'Answer is wrong', 'Not useful', 'Doesn’t match the book’s style'];
  // 1 Jan 2027 (Philip: "if I have a question about this question… no way to do it"): Ask Buddy about it, or keep a note
  const ASKS = ['Is the answer right?', 'Is it too hard for this level?', 'Is the wording clear?', 'Does it give the answer away?', 'Is it in the textbook?'];
  const askSheet = (x) => {
    const w = document.createElement('div'); w.id = 'admSheet';
    w.innerHTML = `<div class="adm-dim"></div><div class="adm-sheet rv-sheet" role="dialog" aria-label="Ask about this question"><div class="adm-grab"></div>
      <h2 style="margin:0 4px 4px">Ask about this question</h2><p class="hint" style="margin:0 4px 10px">Buddy answers using the textbook. About 1 US cent.</p>
      <div class="rv-chips">${ASKS.map((a) => `<button data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div>
      <textarea id="asktx" rows="2" placeholder="Or type your own question"></textarea>
      <div id="askout"></div>
      <div class="rv-row" style="margin-top:10px;grid-template-columns:1fr 1.4fr"><button class="rv-bt" id="askx" style="background:#EEF1F6;color:#26337A">Close</button><button class="rv-bt rv-ok" id="askgo" style="background:#1F4FA8">💬 Ask</button></div></div>`;
    document.body.appendChild(w);
    w.querySelector('.adm-dim').onclick = closeSheet; $('askx').onclick = closeSheet;
    w.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { $('asktx').value = b.dataset.a; }));
    $('askgo').onclick = async () => {
      const t = $('asktx').value.trim(); if (!t) return alert('Tap a question or type your own.');
      const out = $('askout'), go = $('askgo'); go.disabled = true; out.innerHTML = '<p class="hint" style="margin:10px 4px">Buddy is reading the question and the textbook…</p>';
      try {
        const r = await adminApi({ action: 'q_ask', id: book.id, u: x.u, qid: x.q.id, text: t });
        out.innerHTML = `<div class="ask-ans">${esc(r.answer).replace(/\n+/g, '<br>')}</div>${r.fix ? `<div class="ask-fix"><b>Suggested change:</b> ${esc(r.fix)}<button class="rv-bt rv-ok" id="askfix" style="background:#6B3FB0;margin-top:8px;width:100%">✨ Rewrite it this way</button></div>` : ''}<p class="hint" style="margin:6px 4px 0;font-size:12px">Cost: US$${(r.usd || 0).toFixed(3)}</p>`;
        if ($('askfix')) $('askfix').onclick = async () => {
          closeSheet(); draw(`<div class="rv-wait">✨ Buddy is rewriting this and checking it… about 30–60 seconds.</div>`);
          app.querySelectorAll('.rv-act button').forEach((b) => (b.disabled = true));
          try { const r2 = await adminApi({ action: 'q_rewrite', id: book.id, u: x.u, qid: x.q.id, reasons: [], note: r.fix });
            if (r2.failed) { draw(`<div class="err">Buddy’s new version didn’t pass the check (${esc((r2.problems || []).join('; '))}). Try Fix it, or edit it yourself.</div>`); return; }
            x.q = r2.q; draw(`<div class="ok">✨ Here’s the new version. Approve it, or Fix it again.</div>`); } catch (e) { draw(`<div class="err">${esc(e.message)}</div>`); } };
      } catch (e) { out.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
      go.disabled = false;
    };
  };
  const noteSheet = (x) => {
    const w = document.createElement('div'); w.id = 'admSheet';
    w.innerHTML = `<div class="adm-dim"></div><div class="adm-sheet rv-sheet" role="dialog" aria-label="Note for later"><div class="adm-grab"></div>
      <h2 style="margin:0 4px 4px">Note for later</h2><p class="hint" style="margin:0 4px 10px">Saved on this question. Find them all under Find questions → 📝 With a note, or ask Claude to go through your notes.</p>
      <textarea id="notetx" rows="3" placeholder="e.g. not sure about option C">${esc(x.q.anote || '')}</textarea>
      <div class="rv-row" style="margin-top:10px;grid-template-columns:1fr 1.4fr"><button class="rv-bt" id="notedel" style="background:#EEF1F6;color:#26337A">${x.q.anote ? 'Remove note' : 'Cancel'}</button><button class="rv-bt rv-ok" id="notego">📝 Save note</button></div></div>`;
    document.body.appendChild(w);
    w.querySelector('.adm-dim').onclick = closeSheet;
    const save = async (note) => { const b = $('notego'); b.disabled = true;
      try { await adminApi({ action: 'q_note', id: book.id, u: x.u, qid: x.q.id, note }); if (note) x.q.anote = note; else delete x.q.anote; closeSheet(); draw(note ? '<div class="ok">📝 Note saved.</div>' : ''); }
      catch (e) { b.disabled = false; alert(e.message); } };
    $('notego').onclick = () => save($('notetx').value.trim());
    $('notedel').onclick = () => (x.q.anote ? save('') : closeSheet());
  };
  const fixSheet = (x) => {
    const pick = new Set();
    const w = document.createElement('div'); w.id = 'admSheet';
    w.innerHTML = `<div class="adm-dim"></div><div class="adm-sheet rv-sheet" role="dialog" aria-label="Fix it"><div class="adm-grab"></div>
      <h2 style="margin:0 4px 4px">What’s wrong with it?</h2><p class="hint" style="margin:0 4px 10px">Tap any that fit. Buddy writes a new version for the same skill, checks it, and shows it here.</p>
      <div class="rv-chips">${REASONS.map((r) => `<button data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <textarea id="fxnote" rows="2" placeholder="Anything else? e.g. ${esc(((k) => (k === 'finance' ? 'use a basket of 3 stocks' : k === 'maths' ? 'use a word problem about shopping' : k === 'language' ? 'use a more everyday sentence' : 'ask about a different example'))(book.kind))}" style="width:100%;margin:10px 0 0"></textarea>
      <div class="rv-row" style="margin-top:10px"><button class="rv-bt" id="fxedit" style="background:#EEF1F6;color:#26337A">✏️ Edit it myself</button><button class="rv-bt rv-ok" id="fxgo" style="background:#6B3FB0">✨ Rewrite</button></div></div>`;
    document.body.appendChild(w);
    w.querySelector('.adm-dim').onclick = closeSheet;
    w.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { pick.has(b.dataset.r) ? pick.delete(b.dataset.r) : pick.add(b.dataset.r); b.classList.toggle('on'); }));
    $('fxedit').onclick = () => { closeSheet(); editForm(x); };
    $('fxgo').onclick = async () => {
      const note = $('fxnote').value.trim(); if (!pick.size && !note) return alert('Tap what’s wrong, or write a note.');
      closeSheet();
      draw(`<div class="rv-wait">✨ Buddy is rewriting this and checking it… about 30–60 seconds.</div>`);
      app.querySelectorAll('.rv-act button').forEach((b) => (b.disabled = true));
      try {
        const r = await adminApi({ action: 'q_rewrite', id: book.id, u: x.u, qid: x.q.id, reasons: [...pick], note });
        if (r.failed) { draw(`<div class="err">Buddy’s new version didn’t pass the check (${esc((r.problems || []).join('; '))}). Try other reasons, or edit it yourself.</div>`); return; }
        x.q = r.q; draw(`<div class="ok">✨ Here’s the new version. Approve it, or Fix it again.</div>`);
      } catch (e) { draw(`<div class="err">${esc(e.message)}</div>`); }
    };
  };
  const editForm = (x) => {
    const q = x.q, mcq = Array.isArray(q.options) && q.options.length === 4 && !q.layout;
    let co = q.correct_option || 'A';
    draw(`<div class="card rv-edit"><h2>Edit it yourself</h2>
      <label>Question<textarea id="eds" rows="6">${esc(q.stem || '')}</textarea></label>
      ${mcq ? `${q.options.map((o, k) => `<label>Option ${'ABCD'[k]}<input id="edo${k}" value="${esc(o)}"></label>`).join('')}
        <div class="hint" style="margin:6px 0 4px">Right answer</div><div class="rv-abcd">${'ABCD'.split('').map((l) => `<button data-co="${l}" class="${l === co ? 'on' : ''}">${l}</button>`).join('')}</div>`
      : q.layout ? '<p class="hint">The parts of this kind of question can’t be edited here: ask Buddy to rewrite it instead.</p>'
      : (q.parts || []).map((p, k) => `<label>Part ${esc(p.label || k + 1)}<textarea id="edp${k}" rows="2">${esc(p.prompt || '')}</textarea></label><label>Answer (one point per line)<textarea id="eda${k}" rows="2">${esc((p.mark_scheme || []).join('\n'))}</textarea></label>`).join('')}
      <label>Why<textarea id="edx" rows="4">${esc(q.explanation || '')}</textarea></label>
      <div class="rv-row"><button class="rv-bt" id="edcancel" style="background:#EEF1F6;color:#26337A">Cancel</button><button class="rv-bt rv-ok" id="edsave">Save</button></div></div>`);
    app.querySelector('.rv-act').style.display = 'none';
    setTimeout(() => { const f = app.querySelector('.rv-edit'); if (f) f.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
    app.querySelectorAll('[data-co]').forEach((b) => (b.onclick = () => { co = b.dataset.co; app.querySelectorAll('[data-co]').forEach((y) => y.classList.toggle('on', y === b)); }));
    $('edcancel').onclick = () => draw();
    $('edsave').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Saving…';
      const edit = { stem: $('eds').value, explanation: $('edx').value };
      if (mcq) { edit.options = [0, 1, 2, 3].map((k) => $(`edo${k}`).value); edit.correct_option = co; }
      else if (!q.layout) edit.parts = (q.parts || []).map((p, k) => ({ prompt: $(`edp${k}`).value, answer: $(`eda${k}`).value }));
      try { const r = await adminApi({ action: 'q_edit', id: book.id, u: x.u, qid: q.id, q: edit }); x.q = r.q; draw(`<div class="ok">Saved your changes. Approve it when you’re happy.</div>`); }
      catch (er) { e.target.disabled = false; e.target.textContent = 'Save'; alert(er.message); }
    };
  };
  draw();
}
// 31 Dec 2026 (Philip: "I don't have a way to view all the different levels or types"): tappable filters on the questions list
let BLF = { lv: 'all', ty: 'all', cf: 'all', by: 'all' };
// 1 Jan 2027 (Philip: "I can't tell which ones I've approved before"): q.ok = checked by you (set when you approve)
const byYou = (q) => !!q.ok && !q.pending && q.okBy !== 'Claude' && !(q.chg && typeof q.ok === 'number' && q.ok < (q.chg.at || 0)); // 2 Jan 2027: Claude's own sign-off (okBy) doesn't count as yours // approved again after any change by Claude
// 1 Jan 2027 (Philip: "how do I go back and review the stuff that you fixed?"): q.chg = { at, by, what } is kept on every
// question Claude changes; it waits for your final approval until you approve it after that change
const chgDue = (q) => !!(q.chg && !q.pending && !byYou(q));
const chgTag = (q) => (q.chg ? `<span class="tag" style="background:#EDE7FF;color:#4B2A85;font-weight:700">✏️ Changed by ${esc(q.chg.by || 'Claude')}, ${esc(new Date(q.chg.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}: ${esc(String(q.chg.what || '').slice(0, 140))}</span>` : '');
// 1 Jan 2027 (Philip: "give me the confidence level of each question"): from the stronger check, kept as q.conf
const confBand = (q) => (!q.conf ? 'none' : q.conf.s >= 85 ? 'high' : q.conf.s >= 60 ? 'mid' : 'low');
const CONF_LAB = { high: 'High confidence', mid: 'Medium confidence', low: 'Low confidence', none: 'Confidence not checked' };
const qKind = (q) => (q.type === 'mcq' ? 'mcq' : 'written');
const blMatch = (q, f = BLF) => (!f.by || f.by === 'all' || (f.by === 'chg' ? chgDue(q) : f.by === 'note' ? !!q.anote : f.by === 'you' ? byYou(q) : f.by === 'todo' ? !byYou(q) && !chgDue(q) && !q.pending : !byYou(q) && !q.pending)) && (!f.cf || f.cf === 'all' || confBand(q) === f.cf) && (f.lv === 'all' || String(q.level || 2) === f.lv) && (f.ty === 'all' || (f.ty === 'draw' ? !!(q.diagram || q.option_diagrams || q.figure) : f.ty === 'tap' ? !!(q.blanks || (q.parts || []).some((p) => p.options)) : f.ty === 'book' ? q.src === 'book' : qKind(q) === f.ty));
// 3 Jan 2027 (Philip: "a very high level summary so gaps are identified" + the full breakdown): a chapter's cover against its
// plan: how many questions at each level, the gaps first, then every key idea and every format with its count and levels
const LVN = { 1: 'Easy', 2: 'Medium', 3: 'Harder', 4: 'Hardest' }, LVC = { 1: '#8FD3A8', 2: '#6FB6F2', 3: '#F2B35A', 4: '#E8626A' };
function coverHTML(qs, fmts, skills) {
  if (!qs.length) return '';
  const lc = (l) => l.reduce((m, q) => ((m[q.level] = (m[q.level] || 0) + 1), m), {});
  const bar = (l) => { const c = lc(l); return `<span class="cv-bar">${[1, 2, 3, 4].filter((k) => c[k]).map((k) => `<i style="flex:${c[k]};background:${LVC[k]}"></i>`).join('')}</span>`; };
  const pills = (l) => { const c = lc(l); return [1, 2, 3, 4].filter((k) => c[k]).map((k) => `<span class="cv-lv" style="background:${LVC[k]}" title="${LVN[k]}">${c[k]}</span>`).join(''); };
  const byF = {}; qs.forEach((q) => (byF[q.fmt] = byF[q.fmt] || []).push(q));
  const all = lc(qs), gaps = [], n = qs.length, aim = Math.max(5, Math.round(n * 0.1));
  if ((all[4] || 0) < aim) gaps.push(['Hardest questions', `Only ${all[4] || 0} of ${n}. Aim for about ${aim}.`]);
  if ((all[1] || 0) < aim) gaps.push(['Easy questions', `Only ${all[1] || 0} of ${n}. Aim for about ${aim}.`]);
  const sk = skills.map((k) => ({ k, l: fmts.filter((f) => (f.skills || []).includes(k.id)).flatMap((f) => byF[f.id] || []), w: '' }));
  sk.forEach((s) => { const c = lc(s.l), hi = (c[3] || 0) + (c[4] || 0), lo = (c[1] || 0) + (c[2] || 0), m = s.l.length;
    s.w = !m ? 'No questions yet' : m < 8 ? `Only ${m} questions${!hi ? ', none harder' : !lo ? ', none easier' : ''}` : !hi ? `${m} questions, none harder` : '';
    if (s.w) gaps.push([s.k.name, s.w]); });
  const short = fmts.filter((f) => (byF[f.id] || []).length < (f.n || 0));
  if (short.length) gaps.push([`${short.length} format${short.length === 1 ? '' : 's'} short of the plan`, short.slice(0, 4).map((f) => `${f.name} (${(byF[f.id] || []).length}/${f.n})`).join(', ') + (short.length > 4 ? ' …' : '')]);
  const stray = fmts.length ? qs.filter((q) => !fmts.some((f) => f.id === q.fmt)).length : 0;
  if (stray) gaps.push(['Not in the plan', `${stray} question${stray === 1 ? '' : 's'} with a format the plan doesn't have`]);
  const row = (ic, t, d) => `<div class="cv-gap"><b class="${ic === '!' ? 'cv-x' : 'cv-ok'}">${ic}</b><div>${t ? `<b>${esc(t)}</b><br>` : ''}${esc(d)}</div></div>`;
  const allHave = sk.length && sk.every((s) => s.l.length) && fmts.every((f) => (byF[f.id] || []).length);
  const gapH = gaps.map(([t, d]) => row('!', t, d)).join('') + (gaps.length ? (allHave ? row('✓', '', `All ${sk.length} key ideas and all ${fmts.length} formats have questions.`) : '') : row('✓', '', 'No gaps: every key idea and format has enough questions at a spread of levels.'));
  const sum = `<div class="cv-sum"><span class="cv-chip">${n} questions</span>${[1, 2, 3, 4].map((k) => `<span class="cv-chip" style="background:${all[k] ? LVC[k] : '#F6E3E3'};${all[k] ? '' : 'color:#B3261E'}">${LVN[k]} ${all[k] || 0}</span>`).join('')}</div>`;
  const skRows = sk.map((s) => `<div class="cv-row"><div class="cv-nm">${esc(s.k.name)}${s.w ? `<small class="cv-w">${esc(s.w)}</small>` : ''}</div>${bar(s.l)}<b class="cv-n">${s.l.length}</b></div>`).join('');
  const fRows = fmts.map((f) => { const l = byF[f.id] || []; return `<div class="cv-row"><div class="cv-nm">${esc(f.name)}<small class="cv-k">${esc(f.kind || '')}${f.page ? ` · ${esc(f.page)}` : ''}</small></div><span class="cv-pills">${pills(l)}</span><b class="cv-n" style="color:${l.length < (f.n || 0) ? '#B3261E' : '#137A4B'}">${l.length}/${f.n || 0}</b></div>`; }).join('');
  const key = `<p class="cv-key">${[1, 2, 3, 4].map((k) => `<span class="cv-lv" style="background:${LVC[k]}">${LVN[k]}</span>`).join('')}</p>`;
  return `<div class="card"><h2 style="margin-bottom:6px">How well this chapter is covered</h2>${sum}<p class="cv-h">Gaps</p>${gapH}
    <p class="cv-h" style="margin-top:14px">Full breakdown</p>${sk.length || fmts.length ? `<div class="cv-tabs"><button class="cv-tab on" data-cvt="sk">Key ideas (${sk.length})</button><button class="cv-tab" data-cvt="fm">Formats (${fmts.length})</button></div>
    <div data-cvp="sk">${skRows || '<p class="hint">No key ideas saved for this chapter yet.</p>'}</div><div data-cvp="fm" hidden>${fRows || '<p class="hint">No format plan saved for this chapter yet.</p>'}</div>${key}` : '<p class="hint">No plan of key ideas and formats saved for this chapter yet.</p>'}</div>`;
}
async function renderBankList(book, note, only) {
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Questions</h1></header><div class="card"><p class="hint">Loading…</p></div>`;
  $('back').onclick = () => renderBank(book);
  const r = await libFetch(`library/${book.id}/questions.json?t=${Date.now()}`, { cache: 'no-store' });
  const bank = r.ok ? await r.json().catch(() => ({})) : {};
  const SKN = {}; await libFetch(`library/${book.id}/skills.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).then((m) => Object.values(m || {}).forEach((e) => (e.skills || []).forEach((k) => (SKN[k.id] = k.name)))).catch(() => {}); // 18 Dec 2026
  // 3 Jan 2027 (Philip: "I cannot see how adequate we are per skill and format"): the chapter's plan (formats and key ideas)
  const FMT = await libFetch(`library/${book.id}/formats.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
  const SKL = await libFetch(`library/${book.id}/skills.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
  const del = new Set(), ok = new Set();
  const qHTML = (q, uid) => {
    const key = `${uid}|${q.id}`;
    const pv = String(q.stem || (q.parts && q.parts[0] && q.parts[0].prompt) || '').replace(/[*_#|>]/g, ' ').replace(/\s+/g, ' ').trim();
    return `<details class="qrev bl-q bl-d"><summary class="bl-sum"><span class="bl-pv">${esc(pv.length > 140 ? pv.slice(0, 139) + '…' : pv)}</span><span class="bl-mt">${chgDue(q) ? '<b style="color:#4B2A85">✏️ Changed</b> · ' : ''}${q.anote ? '<b style="color:#6B5300">📝 Note</b> · ' : ''}${byYou(q) ? '<b style="color:#137A4B">✓ You</b> · ' : ''}${q.pending ? '<b class="w">To review</b> · ' : ''}${q.repeat ? '<b class="r">Repeat</b> · ' : ''}${SKN[q.skill] ? `🎯 ${esc(SKN[q.skill])} · ` : ''}level ${esc(q.level || '?')}${(q.variants || []).length ? ' · 🔁' : ''}</span></summary>
      <div class="bl-top"><div class="bl-tags">${chgTag(q)}${byYou(q) ? `<span class="tag" style="background:#E3F4EA;color:#137A4B">✓ Approved by you${typeof q.ok === 'number' && q.ok > 1e12 ? ` · ${new Date(q.ok).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}</span>` : ''}${q.pending ? '<span class="tag warn">To review</span>' : ''}${q.repeat ? `<span class="tag warn" style="background:#FDE8E8;color:#B3261E">Repeat: ${esc(q.repeat)}</span>` : ''}${SKN[q.skill] ? `<span class="tag" style="background:#EAF1FF;color:#1F4FB0">🎯 ${esc(SKN[q.skill])}</span>` : ''}<span class="tag">${esc(TYPE_NAME[q.layout || q.type] || q.type)} · level ${esc(q.level || '?')}</span>${(q.variants || []).length ? `<span class="tag" style="background:#F1E8FF;color:#4B2A85">🔁 ${q.variants.length} versions</span>` : ''}</div>
        <div class="bl-acts">${q.pending ? `<label class="check" style="color:#137A4B"><input type="checkbox" data-ok="${esc(key)}"> Approve</label>` : ''}<label class="check" style="color:#B3261E"><input type="checkbox" data-del="${esc(key)}" data-unit="${esc(uid)}" data-repeat="${q.repeat ? 1 : 0}" data-written="${q.type === 'mcq' || q.type === 'graph' || q.layout ? 0 : 1}"> Delete</label></div></div>
      <div class="rv-card">${rvCard(q)}</div><div class="bl-fix"><button class="btn ghost small" data-fix="${esc(key)}">✏️ Fix it</button></div></details>`;
  };
  const total = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + l.length, 0);
  const waiting = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + l.filter((q) => q.pending).length, 0);
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Questions</h1></header>
  ${note ? `<div class="ok">${esc(note)}</div>` : ''}
  ${(() => { // 2 Jan 2027 (Philip: "I don't get it"): your check for this chapter first, one tap each, in the order to do them
    const live = book.units.filter((u) => !only || u.id === only).flatMap((u) => bank[u.id] || []).filter((q) => !q.pending); if (!live.length) return '';
    const n = (by) => live.filter((q) => blMatch(q, { lv: 'all', ty: 'all', cf: 'all', by })).length, nt = n('todo'), nc = n('chg'), nn = n('note'), ny = n('you');
    const row = (by, ic, t, sub, num) => num ? `<button class="adm-srow" data-mychk="${by}"><span aria-hidden="true">${ic}</span><span style="flex:1;width:auto;text-align:left;font-size:inherit"><b>${t}: ${num}</b><br><small style="color:#5A6380">${sub}</small></span><b>›</b></button>` : '';
    return `<div class="card" style="padding-bottom:6px"><h2 style="margin-bottom:2px">Your check${only ? ' of this chapter' : ''}</h2><p class="hint" style="margin:0 0 6px">${ny} of ${live.length} approved by you${nt + nc + nn ? '. Tap a row to go through those questions one by one: tap Looks good, Note or Take it off on each.' : '. All done!'}</p>
      <div class="adm-list" style="margin:0">${row('todo', '1️⃣', 'Not looked at yet', 'Start here', nt)}${row('chg', '2️⃣', 'Changed by Claude', 'Including fixes for your notes. Look again and approve', nc)}${row('note', '📝', 'Your notes waiting for Claude', 'Tell Claude to fix these', nn)}${row('you', '✅', 'Approved by you', 'Done. Tap to look again', ny)}</div></div>`; })()}
  ${only ? coverHTML(bank[only] || [], (FMT && FMT[only]) || [], ((SKL && SKL[only]) || {}).skills || []) : ''}
  <div class="card">
    <h2>${esc(book.title)}</h2>
    <p class="hint" style="margin:0">${total} shared questions, with answers. Tick any that are wrong or unclear and press Delete. Families who already have the book lose them at their next library check; questions each child's app writes later aren't listed here (bad ones show under Reports).</p>
    ${(() => { const all = book.units.filter((u) => !only || u.id === only).flatMap((u) => bank[u.id] || []), cnt = (f) => all.filter((q) => blMatch(q, { ...BLF, ...f })).length;
      const chip = (k, v, lab) => `<button class="chip blf${BLF[k] === v ? ' on' : ''}" data-blf="${k}:${v}">${lab} <small>${cnt({ [k]: v })}</small></button>`;
      return `<div class="blf-box"><p class="blf-h">Level</p><div class="blf-row">${chip('lv', 'all', 'All')}${chip('lv', '1', 'Easy')}${chip('lv', '2', 'Medium')}${chip('lv', '3', 'Harder')}${chip('lv', '4', 'Hardest')}</div>
        <p class="blf-h">Type</p><div class="blf-row">${chip('ty', 'all', 'All')}${chip('ty', 'mcq', 'Multiple choice')}${chip('ty', 'written', 'Written')}${chip('ty', 'tap', 'Tap answers')}${chip('ty', 'draw', 'With a drawing')}${chip('ty', 'book', 'From the book')}</div>
        <p class="blf-h">Checked by</p><div class="blf-row">${chip('by', 'all', 'All')}${chip('by', 'you', '✓ Approved by you')}${chip('by', 'todo', 'Not looked at yet')}${chip('by', 'chg', '✏️ Changed by Claude')}${chip('by', 'note', '📝 With your note')}</div>
        <p class="blf-h">Confidence</p><div class="blf-row">${chip('cf', 'all', 'All')}${chip('cf', 'low', 'Low')}${chip('cf', 'mid', 'Medium')}${chip('cf', 'high', 'High')}${chip('cf', 'none', 'Not checked')}</div>
        ${BLF.lv !== 'all' || BLF.ty !== 'all' || BLF.cf !== 'all' || BLF.by !== 'all' ? `<p class="hint" style="margin:6px 0 0">Showing ${cnt({})} of ${all.length}. <button class="linkbtn" data-blf="reset:1">Show all</button></p>` : ''}</div>`; })()}
    ${total ? `<button class="adm-big" id="cview" style="justify-content:center;margin:10px 0"><b>${BLF.lv !== 'all' || BLF.ty !== 'all' || BLF.cf !== 'all' || BLF.by !== 'all' ? 'See these' : `See ${only ? 'this chapter’s' : 'all'}`} questions on the child’s screen →</b></button>` : ''}
    ${waiting ? `<div class="ok" style="margin:10px 0;background:#FFF6E6;border-color:#F2C27F;color:#7A4A00"><b>${waiting} new question${waiting === 1 ? '' : 's'} to review.</b> Children don’t get these until you approve them. Tick Approve on the good ones (or Delete on the bad ones). <button class="btn small" id="okall" style="margin-left:6px">Approve all ${waiting}</button></div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
      <button class="btn ghost small" data-pick="all">Select all</button>
      <button class="btn ghost small" data-pick="written">Select all written answers</button>
      ${Object.entries(bank).some(([k, l]) => !k.startsWith('_') && Array.isArray(l) && l.some((q) => q.repeat)) ? `<button class="btn ghost small" data-pick="repeat" style="color:#B3261E">Select all ${Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + l.filter((q) => q.repeat).length, 0)} repeats</button>` : ''}
      <button class="btn ghost small" data-pick="none">Clear selection</button>
    </div>
    ${book.units.filter((u) => !only || u.id === only).map((u, i) => { const l = (bank[u.id] || []).filter((q) => blMatch(q)); return `<details ${i === 0 ? 'open' : ''}><summary><b>${i + 1}. ${esc(u.title)}</b> <span class="hint" style="margin:0">${l.length} question${l.length === 1 ? '' : 's'}</span></summary>${l.length ? `<button class="btn ghost small" data-pick="unit:${esc(u.id)}" style="margin:6px 0">Select all ${l.length} in this chapter</button>` : ''}${(u.mix || []).length ? `<p class="hint" style="margin:6px 0">Formats for this chapter (from the textbook): ${esc(u.mix.map((x) => `${TYPE_NAME[x.type] || x.type} – ${x.format}`).join(' · '))}</p>` : (book.match ? '<p class="hint" style="margin:6px 0">No formats saved for this chapter (made before formats were captured).</p>' : '')}${l.map((q) => qHTML(q, u.id)).join('') || '<p class="hint">None yet.</p>'}</details>`; }).join('')}
    <div id="msg"></div>
    <div class="bank-bar" style="position:static;bottom:0;background:#fff;padding:10px 0;border-top:1px solid #DCE2EE;display:flex;gap:8px;flex-wrap:wrap">
${waiting ? '<button class="btn" id="okgo" disabled style="background:#1E7A50">Approve 0 questions</button>' : ''}
            <button class="btn" id="delgo" disabled style="background:#B3261E">Delete 0 questions</button>
      <button class="btn ghost" id="replaceall">Replace all with a fresh set</button>
    </div>
  </div>`;
  $('back').onclick = () => renderBank(book);
  app.querySelectorAll('[data-cvt]').forEach((b) => (b.onclick = () => { app.querySelectorAll('[data-cvt]').forEach((x) => x.classList.toggle('on', x === b)); app.querySelectorAll('[data-cvp]').forEach((x) => (x.hidden = x.dataset.cvp !== b.dataset.cvt)); }));
  app.querySelectorAll('[data-mychk]').forEach((b) => (b.onclick = () => renderReview(book, { all: true, ch: only || null, f: { lv: 'all', ty: 'all', cf: 'all', by: b.dataset.mychk }, back: (n) => renderBankList(book, n, only) })));
  if ($('cview')) $('cview').onclick = () => renderReview(book, { all: true, ch: only || null, f: { ...BLF }, back: (n) => renderBankList(book, n, only) });
  app.querySelectorAll('[data-blf]').forEach((b) => (b.onclick = () => { const [k, v] = b.dataset.blf.split(':'); BLF = k === 'reset' ? { lv: 'all', ty: 'all', cf: 'all', by: 'all' } : { ...BLF, [k]: v }; const y = window.scrollY; renderBankList(book, note, only).then(() => window.scrollTo(0, y)); }));
  app.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => { const [u, id] = b.dataset.fix.split('|'); renderReview(book, { one: { u, id }, back: (n) => renderBankList(book, n, only) }); }));
  // 28 Dec 2026: the buttons stay at the bottom of the screen only while something is ticked (on a phone they took half the screen)
  const barPin = () => { const b = app.querySelector('.bank-bar'); if (b) b.style.position = del.size || ok.size ? 'sticky' : 'static'; };
  const showDel = () => { barPin(); $('delgo').disabled = !del.size; $('delgo').textContent = `Delete ${del.size} question${del.size === 1 ? '' : 's'}`; };
  app.querySelectorAll('[data-del]').forEach((c) => (c.onchange = () => { c.checked ? del.add(c.dataset.del) : del.delete(c.dataset.del); showDel(); }));
  // the to-review pile (3 Dec 2026): "Make more" questions wait here; approving makes them live for families
  const showOk = () => { barPin(); const b = $('okgo'); if (b) { b.disabled = !ok.size; b.textContent = `Approve ${ok.size} question${ok.size === 1 ? '' : 's'}`; } };
  app.querySelectorAll('[data-ok]').forEach((c) => (c.onchange = () => { c.checked ? ok.add(c.dataset.ok) : ok.delete(c.dataset.ok); showOk(); }));
  const approve = async (keys, btn) => {
    btn.disabled = true; btn.textContent = 'Approving…';
    try {
      // 3 Jan 2027 (Philip's approval undid Claude's fixes made after the page opened): the server applies the approval to the
      // questions as they are NOW, instead of saving this page's older copy of the whole chapter over them
      const list = []; for (const [uid, l] of Object.entries(bank)) if (!uid.startsWith('_') && Array.isArray(l)) l.forEach((q) => { if (q.pending && (!keys || keys.has(`${uid}|${q.id}`))) list.push({ u: uid, id: q.id }); });
      for (let i = 0; i < list.length; i += 400) await adminApi({ action: 'q_decide', id: book.id, approve: list.slice(i, i + 400) });
      renderBankList(book, `Approved ${keys ? keys.size : waiting}. Families get them at their next library check (in about 1–2 minutes).`);
    } catch (err) { $('msg').innerHTML = `<div class="err">${esc(err.message)}</div>`; btn.disabled = false; btn.textContent = 'Approve'; }
  };
  if ($('okgo')) $('okgo').onclick = (e) => approve(new Set(ok), e.target);
  if ($('okall')) $('okall').onclick = (e) => { if (confirm(`Approve all ${waiting} new questions? Families will get them.`)) approve(null, e.target); };
  // bulk selection: everything, all written answers, one chapter, or nothing (the ticks stay editable one by one)
  app.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => {
    const how = b.dataset.pick;
    app.querySelectorAll('[data-del]').forEach((c) => {
      const on = how === 'all' || (how === 'repeat' && c.dataset.repeat === '1') || (how === 'written' && c.dataset.written === '1') || (how.startsWith('unit:') && c.dataset.unit === how.slice(5));
      if (how === 'none') c.checked = false; else if (on) c.checked = true;
      c.checked ? del.add(c.dataset.del) : del.delete(c.dataset.del);
    });
    showDel();
  }));
  $('replaceall').onclick = () => { if (confirm(`Replace all ${total} questions in “${book.title}” with a fresh set made with the latest rules? Families lose the old ones at their next library check, and the new ones wait for your approval here.`)) startJob(book, { replace: true }).catch((e) => { if (!e.cancelled) alert(`Couldn’t start writing questions: ${e.message}`); }); };
  $('delgo').onclick = async () => {
    if (!confirm(`Delete ${del.size} question${del.size === 1 ? '' : 's'} from “${book.title}”?`)) return;
    $('delgo').disabled = true; $('delgo').textContent = 'Deleting…';
    try {
      const list = [...del].map((key) => { const [u, id] = key.split('|'); return { u, id }; }); let n = book.questionCount;
      for (let i = 0; i < list.length; i += 400) { const r = await adminApi({ action: 'q_decide', id: book.id, remove: list.slice(i, i + 400) }); if (r.total != null) n = r.total; }
      renderBankList({ ...book, questionCount: n }, `Deleted ${del.size}. The library updates in about 1–2 minutes.`);
    } catch (err) { $('msg').innerHTML = `<div class="err">${esc(err.message)}</div>`; $('delgo').disabled = false; $('delgo').textContent = `Delete ${del.size} questions`; }
  };
}

/* ---------- a matching book (2 Dec 2026) ----------
   The admin uploads a textbook PrepBuddy owns. The PDF stays in this browser. For each chapter the AI writes a "recipe"
   (skills, level, formats, our own teaching notes); questions are then written from the recipe, never from the book.
   Only the recipe notes and our questions are published, never the book's text. Families at the linked schools get
   practice in the same chapter order, labelled "not affiliated with the publisher". */
const MSTEPS = (k) => `<div class="steps">${['1. Upload', '2. Check chapters', '3. Make', '4. Review & publish'].map((s, i) => `<span class="${i === k ? 'on' : ''}">${s}</span>`).join('')}</div>`;
// Tested subjects from the official lists (checked 2 Dec 2026). HK: General Studies is being replaced by Primary Science
// and Primary Humanities (P1 & P4 from 2025/26, P2 & P5 from 2026/27, all levels by 2027/28). SG: PSLE subjects; Science from P3.
const SUBJECTS = {
  HK: [['Chinese Language 中國語文', 'zh-HK'], ['English Language', 'en'], ['Mathematics 數學', ''], ['Primary Science 小學科學', ''], ['Primary Humanities 小學人文', ''], ['General Studies 常識', '']],
  SG: [['English Language', 'en'], ['Mathematics', 'en'], ['Science', 'en'], ['Chinese Language', 'zh-SG'], ['Higher Chinese Language', 'zh-SG'], ['Malay Language', 'ms'], ['Tamil Language', 'ta']],
};
let lastMatch = {};
function renderMatchStart(msg) {
  const m = lastMatch;
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Make a matching book</h1></header>${MSTEPS(0)}
  <form class="card" id="mf">
    <p class="hint" style="margin:0">Upload a textbook PrepBuddy owns. The PDF stays in this browser and is never published. For each chapter Buddy works out what it teaches, then writes <b>original</b> questions in the same chapter order. Only those are published.</p>
    <div class="grid2">
      <label>City<select id="m-city"><option value="HK" ${m.city !== 'SG' ? 'selected' : ''}>Hong Kong</option><option value="SG" ${m.city === 'SG' ? 'selected' : ''}>Singapore</option></select></label>
      <label>Grade<select id="m-grade">${['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((g) => `<option ${(m.grade || 'P5') === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </div>
    <div class="grid2">
      <label>Subject<select id="m-subject" required></select></label>
      <label>Taught in<select id="m-lang"><option value="en" ${m.lang !== 'zh-HK' ? 'selected' : ''}>English</option><option value="zh-HK" ${m.lang === 'zh-HK' ? 'selected' : ''}>Chinese 中文</option><option value="zh-SG" ${m.lang === 'zh-SG' ? 'selected' : ''}>Chinese, simplified (Singapore) 华文</option><option value="ms" ${m.lang === 'ms' ? 'selected' : ''}>Malay</option><option value="ta" ${m.lang === 'ta' ? 'selected' : ''}>Tamil</option></select></label>
    </div>
    <label>Textbook series and volume<input id="m-series" required value="${esc(m.series || '')}" placeholder="e.g. Primary Longman Elect 5A (2nd edition)"></label>
    <label>Schools that use it (one per line)<textarea id="m-schools" rows="3" placeholder="e.g. ABC Primary School">${esc((m.schools || []).join('\n'))}</textarea></label>
    <label>The textbook (PDF)<input type="file" id="m-file" accept="application/pdf,.pdf" required></label>
    <label class="check"><input type="checkbox" id="m-open" ${m.open ? 'checked' : ''}> This book has an open licence (CC BY, CC BY-SA or public domain): no copying check</label>
    <div id="m-openbox" ${m.open ? '' : 'hidden'}>
      <div class="grid2"><label>Licence<select id="m-lic">${['CC BY 4.0', 'CC BY-SA 4.0', 'Public domain'].map((l) => `<option ${m.open === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Credit (title, author, where it's from)<input id="m-credit" value="${esc(m.credit || '')}" placeholder="e.g. “Maths 5” by Jo Tan, from openbooks.example, CC BY 4.0"></label></div>
      <p class="hint" style="margin:0">Not for “NC” (non-commercial) or “ND” (no changes) licences: PrepBuddy is a paid service and rewrites the material. The credit shows with the book.</p>
    </div>
    <label class="check" id="m-ownrow" ${m.open ? 'hidden' : ''}><input type="checkbox" id="m-own" ${m.open ? '' : 'required'}> PrepBuddy owns this copy. I understand only original questions and notes are published, never the book.</label>
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <div id="prog" hidden><div class="progress"><i id="bar" style="width:0%"></i></div><p class="hint" id="pmsg"></p></div>
    <button class="btn" id="m-go">Read the book</button>
  </form>`;
  $('back').onclick = () => renderLibrary();
  const fillSubjects = () => { const list = SUBJECTS[$('m-city').value] || SUBJECTS.HK, cur = $('m-subject').value || m.subject;
    $('m-subject').innerHTML = list.map(([x]) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join(''); setLang(); };
  // the teaching language follows the subject where it's fixed (languages, and everything in Singapore); HK Maths/Science/Humanities: the school decides
  const setLang = () => { const hit = (SUBJECTS[$('m-city').value] || []).find(([x]) => x === $('m-subject').value); if (hit && hit[1]) $('m-lang').value = hit[1]; };
  $('m-city').onchange = fillSubjects; $('m-subject').onchange = setLang; fillSubjects();
  $('m-open').onchange = () => { const o = $('m-open').checked; $('m-openbox').hidden = !o; $('m-ownrow').hidden = o; $('m-own').required = !o; $('m-credit').required = o && $('m-lic').value !== 'Public domain'; };
  $('m-lic').onchange = $('m-open').onchange;
  $('mf').onsubmit = async (e) => {
    e.preventDefault();
    const file = $('m-file').files[0]; if (!file) return;
    const meta = { city: $('m-city').value, grade: $('m-grade').value, subject: $('m-subject').value.trim(), lang: $('m-lang').value, series: $('m-series').value.trim(),
      schools: $('m-schools').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 200),
      ...($('m-open').checked ? { open: $('m-lic').value, credit: $('m-credit').value.trim().slice(0, 300) } : {}) };
    lastMatch = meta;
    $('prog').hidden = false; $('m-go').disabled = true;
    const show = (pct, t) => { $('bar').style.width = pct + '%'; $('pmsg').textContent = t; };
    try {
      const { readBook, unitsFromStarts } = await import('./book.js');
      const book = await readBook(new Uint8Array(await file.arrayBuffer()), (i, n, t) => show(Math.round(90 * i / n), t || `Reading page ${i} of ${n}`));
      show(92, 'Finding the chapters with AI…');
      let units = book.units, method = book.method;
      // the PDF's own bookmarks are the publisher's chapter list: keep them; otherwise the AI reads the contents page
      // the contents page, read and checked page by page: the same book always gives the same chapters
      const fromContents = book.contents ? unitsFromStarts(book.pageTexts, book.contents.list) : [];
      if (fromContents.length >= 3) { units = fromContents; method = 'contents'; }
      else if (method !== 'bookmarks' || units.length > 40) try {
        const r = await aiApi('chapters', { mode: 'match', title: file.name, text: book.outline, pageCount: book.pageCount, lang: meta.lang });
        const t = unitsFromStarts(book.pageTexts, r.chapters || []);
        const chars = (us) => us.reduce((a, u) => a + u.text.length, 0);
        if (t.length >= 2 && t.length <= 150 && chars(t) >= 0.6 * chars(units)) { units = t; method = 'ai'; }
      } catch (err) { /* keep the reader's own split */ }
      // Pages with diagrams are kept in this browser only, so the AI can SEE which kinds of pictures each chapter uses
      // (bar models, shapes, graphs). They are never saved or published: matching books carry no pictures from the book.
      const pics = {}; book.units.forEach((u) => (u.figures || []).forEach((f) => { if (f.img) pics[f.page] = f.img; }));
      units.forEach((u) => { delete u.figures; });
      draft = { fileName: file.name, title: meta.series, pageCount: book.pageCount, pageTexts: book.pageTexts, units, hidden: [], lang: meta.lang, method, match: meta, pics };
      renderChapters();
    } catch (err) { renderMatchStart(err.message || 'That PDF could not be read.'); }
  };
}
// Copy guard: drop anything that repeats 8+ words (or 12+ Chinese characters) of the book in a row.
// Copy guard (relaxed 2 Dec 2026): a run of 12+ words (or 20+ Chinese characters) that also appears in the book.
// Runs the book itself repeats 3+ times are stock instructions ("Fill in the blanks with…"), not the author's content.
const RUN_W = 12, RUN_C = 20;
function shinglesOf(text, counts) {
  const t = String(text || '').toLowerCase(), out = counts || new Set();
  const add = (k) => (counts ? counts.set(k, (counts.get(k) || 0) + 1) : out.add(k));
  const w = t.match(/[a-z0-9']+/g) || []; for (let i = 0; i + RUN_W <= w.length; i++) add(w.slice(i, i + RUN_W).join(' '));
  const c = (t.match(/[㐀-鿿]/g) || []).join(''); for (let i = 0; i + RUN_C <= c.length; i++) add(c.slice(i, i + RUN_C));
  return out;
}
function bookShingles(text) { const m = shinglesOf(text, new Map()); return new Set([...m].filter(([, n]) => n < 3).map(([k]) => k)); }
// the matching run ('' if none), so the review can show what was too close
const copies = (text, book) => { for (const k of shinglesOf(text)) if (book.has(k)) return k; return ''; };
const qText = (q) => [q.stem, ...(q.options || []), ...((q.parts || []).flatMap((p) => [p.prompt, ...(p.mark_scheme || [])])), q.explanation].filter(Boolean).join(' ');
const recipeText = (title, rc, grade) => [`${title}`, `Level: ${grade}${rc.theme ? ` · Topic: ${rc.theme}` : ''}`,
  'What this chapter teaches:', ...rc.skills.map((k) => `- ${k.name}: ${k.detail}`),
  rc.formats.length ? `Question formats used for this chapter: ${rc.formats.join('; ')}` : '',
  rc.key_words.length ? `Key words: ${rc.key_words.join(', ')}` : '', '', 'Teaching notes:', rc.notes].filter((x) => x !== '').join('\n');
async function renderMatchMake() {
  const d = draft, m = d.match, units = d.units;
  app.innerHTML = `<header><h1>Making the matching book</h1></header>${MSTEPS(2)}
    <div class="card"><h2>${esc(m.series)}</h2><div class="progress"><i id="bar" style="width:0%"></i></div><p class="hint" id="pmsg">Reading chapter 1…</p>
    <p class="hint" style="margin:0">Keep this page open. About a minute per chapter. Nothing is published until you review it.</p></div>`;
  const book = m.open ? new Set() : bookShingles(d.pageTexts.join('\n')); // open-licence books: no copying check
  const kind = guessKind(m.subject), items = starterItems({ kind, lang: m.lang, level: m.grade });
  let next = 0, done = 0, made = 0, dropped = 0;
  const tag = Date.now().toString(36).slice(-4);
  // up to 4 of the chapter's diagram pages, spread through it (JPEG base64; looked at, never kept)
  const picsOf = (u) => { const ps = Object.keys(d.pics || {}).map(Number).filter((p) => p >= u.startPage && p <= u.endPage).sort((a, b) => a - b);
    const pick = ps.length <= 4 ? ps : [0, 1, 2, 3].map((k) => ps[Math.round(k * (ps.length - 1) / 3)]);
    let room = 3200000; // keep the request well under the server's 4.5 MB limit
    return pick.map((p) => d.pics[p].split(',')[1]).filter((x) => x && x.length < 900000 && (room -= x.length) >= 0); };
  const one = async (u, i) => {
    u.recipe = null; u.qs = [];
    let rc = null;
    for (let t = 1; t <= 2 && !rc; t++) { try { rc = runAdd.r(await aiApi('chapters', { mode: 'recipe', title: u.title, text: u.text, grade: m.grade, subject: m.subject, series: m.series, city: m.city, lang: m.lang, images: picsOf(u) })); } catch (e) { if (t === 2) { u.err = e.message; return; } } }
    if (!rc || !rc.skills.length) { u.err = 'No skills found'; return; }
    // notes: drop any sentence that repeats the book
    rc.notes = rc.notes.split(/(?<=[.!?。！？])\s*/).filter((x) => !copies(x, book)).join(' ');
    u.recipe = rc; u.ours = recipeText(u.title, rc, m.grade);
    // the chapter's own mix (shaped like the book's exercises), else the standard one.
    const mix = (rc.mix || []).length >= 4 ? rc.mix.slice(0, 8) : [...items, ...items];
    u.why = { check: 0, shape: 0, copy: 0, error: 0 }; u.notes = [];
    // 18 Dec 2026: all 8 written in ONE request and checked in ONE batch; a second round only if fewer than 6 passed
    for (let r = 0; r < 2 && u.qs.length < 6; r++) {
      let gen = null; try { gen = await aiApi('generate', { title: u.title, text: u.ours, items: mix, kind, bookLevel: m.grade, lang: m.lang, avoid: u.qs.map((q) => q.stem || '').slice(0, 20) }); runAdd(gen); } catch (e) { runErr(e); u.why.error++; continue; }
      const ok = [];
      for (const q of ((gen && gen.questions) || [])) {
        if (q.figure || !okQ(q)) { u.why.shape++; continue; }
        const cp = copies(qText(q), book);
        if (cp) { dropped++; u.why.copy++; if (u.notes.length < 6) u.notes.push(`${(q.stem || (q.parts[0] || {}).prompt || '').slice(0, 90)} → same words as the book: “${cp}”`); continue; }
        ok.push(q);
      }
      (await checkAll(u.title, u.ours, ok)).forEach((v, k) => { const q = ok[k];
        if (v.passed) u.qs.push({ ...q, ...(v.level ? { level: v.level } : {}), id: `m${tag}${i}${r}${k}` });
        else { u.why.check++; if (u.notes.length < 4) u.notes.push(`${(q.stem || (q.parts[0] || {}).prompt || '').slice(0, 90)} → ${(v.problems || []).join('; ').slice(0, 200)}`); } });
    }
    made += u.qs.length;
  };
  const worker = async () => { while (next < units.length) { const i = next++; await one(units[i], i); done++; $('bar').style.width = `${Math.round(100 * done / units.length)}%`; $('pmsg').textContent = `Chapter ${done} of ${units.length} · ${made} questions ready${dropped ? ` · ${dropped} dropped for copying the book` : ''}`; } };
  runStart();
  await Promise.all(Array.from({ length: Math.min(6, units.length) }, worker));
  d.dropped = dropped; d.runNote = runNote().trim();
  renderMatchReview();
}
// "· 7 failed the answer check · 1 badly formed": why a chapter has fewer questions than asked for
const dropTxt = (u) => { const w = u.why || {}; return [w.check && `${w.check} failed the answer check`, w.shape && `${w.shape} badly formed`, w.copy && `${w.copy} too close to the book`, w.error && `${w.error} AI errors`].filter(Boolean).map((x) => ` · ${x}`).join(''); };
// formats the AI found in a book's chapters that PrepBuddy can't make yet, merged across chapters
function gapsOf(units) {
  const m = new Map();
  units.forEach((u, i) => ((u.recipe || {}).missing || []).forEach((x) => {
    const k = x.format.toLowerCase(), g = m.get(k) || { format: x.format, needs: x.needs, count: 0, chapters: [] };
    g.count += x.count; if (!g.chapters.includes(i + 1)) g.chapters.push(i + 1); m.set(k, g);
  }));
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 15);
}
function renderMatchReview(msg) {
  const d = draft, m = d.match, ok = d.units.filter((u) => u.recipe);
  const total = ok.reduce((a, u) => a + u.qs.length, 0);
  app.innerHTML = `<header><h1>Review the matching book</h1><button class="btn ghost small" id="back">Back to chapters</button></header>${MSTEPS(3)}
  ${d.runNote ? `<div class="card"><p class="hint" style="margin:0">${esc(d.runNote)}</p></div>` : ''}
  <div class="card">
    <h2>${esc(m.series)}</h2>
    <p class="hint" style="margin:0">${m.city === 'SG' ? 'Singapore' : 'Hong Kong'} · ${esc(m.grade)} ${esc(m.subject)} · ${ok.length} of ${d.units.length} chapters · ${total} original questions${d.dropped ? ` · ${d.dropped} dropped because they repeated the book` : ''}${m.schools.length ? ` · schools: ${esc(m.schools.join(', '))}` : ''}</p>
    ${gapsOf(d.units).length ? `<div class="err" style="background:#FFF6E5;color:#7A4A00;border-color:#F2C46D"><b>Formats in this book PrepBuddy can’t make yet:</b> ${esc(gapsOf(d.units).map((g) => `${g.format} (${g.count} in ${g.chapters.length} chapter${g.chapters.length === 1 ? '' : 's'})`).join(' · '))}. Questions for those are left out for now. They’re saved with the book, and listed under Library → “Formats we can’t make yet”.</div>` : ''}
    <p class="hint">Skills taught = what the AI found the chapter teaches (open a chapter to check them). Every question is answered again by a second AI and dropped if it disagrees with the answer key or the question is unclear; “Add more questions” in the Library tops up later. Only what you see here is published (no book text).</p>
    ${d.units.map((u, i) => `<details class="chap" ${i === 0 ? 'open' : ''}><summary><b>${i + 1}. ${esc(u.title)}</b> <span class="hint" style="margin:0">${u.recipe ? `${u.recipe.skills.length} skills taught · ${u.qs.length} question${u.qs.length === 1 ? '' : 's'} passed${dropTxt(u)}` : `<span style="color:#B3261E">failed: ${esc(u.err || 'unknown')}</span>`}</span></summary>
      ${u.recipe ? `<ul style="margin:6px 0 8px 18px;padding:0">${u.recipe.skills.map((k) => `<li><b>${esc(k.name)}</b>: ${esc(k.detail)}</li>`).join('')}</ul>
        ${u.recipe.formats.length ? `<p class="hint" style="margin:0 0 6px">Formats in the book: ${esc(u.recipe.formats.join('; '))}</p>` : ''}
        ${(u.recipe.mix || []).length ? `<p class="hint" style="margin:0 0 6px">Question mix: ${esc(u.recipe.mix.map((x) => `${{ mcq: 'multiple choice', short: 'short answer', structured: 'multi-part', essay: 'writing', match: 'matching', order: 'put in order', select: 'tap all that fit', sort: 'sort into groups', drawchoice: 'pick the drawing' }[x.type]} (${x.format})`).join(' · '))}</p>` : ''}
        ${(u.recipe.missing || []).length ? `<p class="hint" style="margin:0 0 6px;color:#9A5B00">Can’t make yet: ${esc(u.recipe.missing.map((x) => `${x.format} (${x.count}; needs ${x.needs})`).join(' · '))}</p>` : ''}
        ${(u.notes || []).length ? `<p class="hint" style="margin:0 0 6px">Why some were dropped:<br>${u.notes.map((x) => esc(x)).join('<br>')}</p>` : ''}
        ${u.qs.slice(0, 3).map((q) => `<div style="border:1px solid #DCE2EE;border-radius:10px;padding:8px 10px;margin:6px 0">${q.diagram ? diagramSVG(q.diagram) : ''}<b>${esc(q.stem || (q.parts[0] || {}).prompt || '')}</b>${q.options ? `<ol type="A" style="margin:4px 0 0 18px;padding:0">${q.options.map((o, k) => `<li ${'ABCD'[k] === q.correct_option ? 'style="font-weight:700;color:#1E7A50"' : ''}>${esc(o)}</li>`).join('')}</ol>` : ''}${(q.parts || []).length ? `<div class="hint" style="margin:4px 0 0">${q.parts.map((p) => `${esc(p.prompt)} (${p.marks})`).join(' · ')}</div>` : ''}</div>`).join('')}` : ''}
    </details>`).join('')}
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px"><button class="btn" id="pub" ${ok.length ? '' : 'disabled'}>Publish (hidden from families until you choose who)</button><button class="btn ghost" id="redo">Make it again</button></div>
  </div>`;
  $('back').onclick = () => renderChapters();
  $('redo').onclick = () => renderMatchMake();
  $('pub').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Publishing…';
    try { const entry = await publishMatch(); renderLibrary(`Published “${entry.title}” (code ${entry.code}) with ${entry.questionCount} questions, all waiting for approval: open its Questions page to approve them. It's hidden: use “Who can find it” to show it to the right families. It appears in about 1–2 minutes.`); }
    catch (err) { renderMatchReview(err.message); }
  };
}
// Library → "Formats we can't make yet": every gap across the library, most common first, with a copy-to-Claude button
function renderGaps(cat) {
  const m = new Map();
  for (const b of cat) for (const g of b.gaps || []) {
    const k = g.format.toLowerCase(), x = m.get(k) || { format: g.format, needs: g.needs, count: 0, books: [] };
    x.count += g.count; x.books.push(`${b.title} (ch. ${g.chapters.join(', ')})`); m.set(k, x);
  }
  const list = [...m.values()].sort((a, b) => b.count - a.count);
  const text = `PrepBuddy formats we can't make yet (from ${cat.filter((b) => (b.gaps || []).length).length} books):\n` + list.map((g, i) => `${i + 1}. ${g.format}: about ${g.count} exercises. Needs: ${g.needs}. In: ${g.books.join('; ')}`).join('\n');
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Formats we can’t make yet</h1></header>
  <div class="card"><p class="hint" style="margin:0 0 8px">Found by the AI while reading each matching book. Those exercises are left out until PrepBuddy can make them. Copy the list and send it to Claude to have them built; then use “Add more questions” on the books.</p>
  ${list.map((g) => `<div class="row"><div class="meta"><b>${esc(g.format)}</b><span>About ${g.count} exercises · needs ${esc(g.needs)}</span><span>${esc(g.books.join(' · '))}</span></div></div>`).join('')}
  <div style="display:flex;gap:10px;margin-top:12px"><button class="btn" id="copy">Copy the list for Claude</button></div><div id="msg"></div></div>`;
  $('back').onclick = () => renderLibrary();
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(text); $('msg').innerHTML = '<div class="ok">Copied. Paste it into your chat with Claude.</div>'; } catch (e) { $('msg').innerHTML = `<textarea rows="8" style="width:100%">${esc(text)}</textarea>`; } };
}
async function publishMatch() {
  const d = draft, m = d.match, units = d.units.filter((u) => u.recipe);
  const cat = await catalog();
  const sub = m.subject.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3) || 'BK';
  let code = `${sub}-${m.grade}M${rand(3)}`; while (cat.some((b) => b.code === code)) code = `${sub}-${m.grade}M${rand(3)}`;
  const slug = `match-${m.city}-${m.grade}-${m.series}`.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34);
  const id = `${slug}-${rand(4, 'abcdefghjkmnpqrstuvwxyz23456789')}`;
  // 3 Dec 2026 (Philip): a new book's questions start in the to-review pile; children get them once approved
  const bank = {}; units.forEach((u, i) => { if (u.qs.length) bank[`u${i}`] = u.qs.map((q) => ({ ...q, pending: true })); });
  // ONLY our own words: the recipe notes per chapter and our questions. Never the book's page text.
  const files = [...units.map((u, i) => ({ path: `library/${id}/u${i}.txt`, content: u.ours })), { path: `library/${id}/questions.json`, content: JSON.stringify(bank) }];
  const out = [];
  for (const f of files) { const { sha } = await adminApi({ action: 'blob', content: f.b64 || b64(f.content) }); out.push({ path: f.path, sha }); } // f.b64: a picture, already base64 (28 Dec 2026)
  const qc = Object.values(bank).reduce((a, l) => a + l.length, 0);
  const entry = {
    id, code, title: `${m.series} · PrepBuddy practice`, subject: m.subject, level: m.grade, kind: guessKind(m.subject), publisher: 'PrepBuddy',
    licence: m.open || 'My own material', credit: m.open ? `${m.credit ? `Adapted from ${m.credit}. ` : ''}${m.open === 'Public domain' ? '' : `Licensed under ${m.open}. `}Changes: rewritten as PrepBuddy practice.` : `Original PrepBuddy practice that follows the chapters of ${m.series}. Independent: not affiliated with or endorsed by its publisher.`,
    lang: m.lang, pageCount: 0, addedAt: new Date().toISOString().slice(0, 10), questionCount: qc, families: false,
    country: m.city === 'SG' ? 'sg' : 'hk', match: { city: m.city, grade: m.grade, series: m.series, schools: m.schools },
    ...(gapsOf(units).length ? { gaps: gapsOf(units) } : {}),
    units: units.map((u, i) => ({ id: `u${i}`, title: u.title.trim(), chapter: null, ...((u.recipe.mix || []).length >= 4 ? { mix: u.recipe.mix } : {}) })),
  };
  await adminApi({ action: 'publish', entry, files: out });
  draft = null;
  return entry;
}

/* ---------- details (new book, or editing one already in the library) ---------- */
const LICENCES = ['My own material', 'Licensed from the publisher']; // 29 Dec 2026 (Philip): only these two; a book saved with an older one keeps it until changed
const KINDS = [['science', 'Science'], ['maths', 'Maths'], ['language', 'Language'], ['humanities', 'Humanities'], ['finance', 'Finance / business']];
function guessKind(t) {
  t = String(t || '');
  if (/math|數學|algebra|calculus|statistic/i.test(t)) return 'maths';
  if (/english|chinese|中文|中國語文|literature|reading|writing/i.test(t)) return 'language';
  if (/invest|financ|bank|insurance|equity|bond|fund|derivative|structured product|金融|投資|銀行|保險/i.test(t)) return 'finance';
  if (/history|geograph|econom|citizenship|social|business|歷史|地理|經濟|公民/i.test(t)) return 'humanities';
  return 'science';
}
async function renderDetails(existing, cat) {
  const d = draft;
  let b = existing || {};
  let ai = null;
  if (!existing && d && d.infoP) {
    app.innerHTML = `<header><h1>Book details</h1></header>${steps(2)}<div class="card"><p class="hint" style="margin:0">Reading the title and copyright pages…</p><div class="progress"><i style="width:60%"></i></div></div>`;
    ai = await d.infoP;
    if (ai) b = { title: ai.title, subject: ai.subject, level: ai.level, kind: ai.kind, publisher: ai.publisher, licence: LICENCES.includes(ai.licence) ? ai.licence : LICENCES[0], credit: ai.credit, country: ai.country };
  }
  const defTitle = b.title || (d && (d.title && d.title.length > 3 && !/^untitled|microsoft word/i.test(d.title) ? d.title : d.fileName.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ')));
  app.innerHTML = `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>${existing ? 'Edit book details' : 'Book details'}</h1></header>${existing ? '' : steps(2)}
  <form class="card" id="f">
    ${ai ? `<div class="aifill">✨ Filled in from the book’s first pages${ai.confidence === 'low' ? ' (not sure: check carefully)' : ''}. Please check before publishing, especially the licence.</div>` : ''}
    <label>Title<input id="title" required value="${esc(defTitle)}"></label>
    <div class="grid2">
      <label>Subject<input id="subject" required placeholder="e.g. Biology, 中國語文" value="${esc(b.subject || '')}"></label>
      <label>Level<input id="level" list="levels" placeholder="e.g. S4–S6 (HKDSE)" value="${esc(b.level || 'S4–S6 (HKDSE)')}">
        <datalist id="levels"><option>S1–S3</option><option>S4–S6 (HKDSE)</option><option>Primary</option><option>IGCSE</option><option>IB</option><option>Adult / professional</option></datalist></label>
    </div>
    <label>School system (sets the question and exam style for this book)<select id="country"><option value="hk" ${b.country !== 'sg' && b.country !== 'other' ? 'selected' : ''}>Hong Kong</option><option value="sg" ${b.country === 'sg' ? 'selected' : ''}>Singapore</option><option value="other" ${b.country === 'other' ? 'selected' : ''}>Other / international</option></select></label>
    <div class="grid2">
      <label>Subject type<select id="kind">${KINDS.map(([k, l]) => `<option value="${k}" ${(b.kind || guessKind(defTitle)) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Publisher<input id="publisher" placeholder="e.g. OpenStax" value="${esc(b.publisher || '')}"></label>
    </div>
    <div style="margin:4px 0 12px"><b style="display:block;font-size:14px;margin-bottom:6px">Licence</b><input type="hidden" id="licence" value="${esc(b.licence && !LICENCES.includes(b.licence) ? b.licence : b.licence === LICENCES[1] ? LICENCES[1] : LICENCES[0])}">
      <div id="licrow" style="display:flex;gap:8px;flex-wrap:wrap">${[...LICENCES, ...(b.licence && !LICENCES.includes(b.licence) ? [b.licence] : [])].map((l) => `<button type="button" class="btn ${(b.licence || LICENCES[0]) === l || (!b.licence && l === LICENCES[0]) ? '' : 'ghost'} small" data-lic="${esc(l)}">${esc(l)}</button>`).join('')}</div>
      <p class="hint" id="lichint" style="margin:6px 0 0"></p></div>
    <div class="grid2">
      <label>Book code<input id="code" value="${esc(b.code || '')}" ${existing ? 'disabled' : ''} placeholder="made automatically"></label>
    </div>
    ${existing && existing.match ? `<label>Schools that use it (one per line). Remove a school when it stops using this book; the book stays for the others.<textarea id="schools" rows="4">${esc((existing.match.schools || []).join('\n'))}</textarea></label>` : ''}
    <label id="creditrow">Credit line (shown to students)<input id="credit" placeholder="e.g. © Example Publishing Ltd. Used with permission." value="${esc(b.credit || '')}"></label>
    ${'' /* 29 Dec 2026: no starter-questions box; the autopilot writes the questions after publishing */}
    ${existing ? '' : `<label class="check"><input type="checkbox" id="rights" required> PrepBuddy owns the rights to this book (we wrote it or have a licence), so it can be shared with every PrepBuddy student.</label>`}
    <div id="msg"></div>
    <button class="btn" id="go">${existing ? 'Save changes' : 'Publish to the library'}</button>
  </form>`;
  $('back').onclick = () => (existing ? renderBook(existing) : renderChapters());
  if (!existing) $('subject').oninput = () => { if (!$('code').dataset.touched) $('code').placeholder = codeFor($('subject').value); };
  $('code') && ($('code').oninput = () => { $('code').dataset.touched = '1'; });
  const licShow = () => { const v = $('licence').value, own = v === LICENCES[0];
    app.querySelectorAll('[data-lic]').forEach((x) => x.classList.toggle('ghost', x.dataset.lic !== v));
    $('lichint').textContent = own ? 'PrepBuddy owns this book: no limits, no credit line needed.' : v === LICENCES[1] ? 'The publisher owns it and has given PrepBuddy permission. Add the credit line the agreement asks for.' : 'An older licence. Tap one of the two above to change it.';
    $('creditrow').hidden = own && !$('credit').value.trim(); };
  app.querySelectorAll('[data-lic]').forEach((x) => (x.onclick = () => { $('licence').value = x.dataset.lic; licShow(); }));
  licShow();
  $('f').onsubmit = async (e) => {
    e.preventDefault();
    const val = (id) => $(id).value.trim();
    const details = { title: val('title'), subject: val('subject'), level: val('level'), country: $('country').value, kind: $('kind').value, publisher: val('publisher'), licence: $('licence').value, credit: val('credit') };
    const btn = $('go'); btn.disabled = true;
    try {
      if (existing) {
        btn.textContent = 'Saving…';
        if (existing.match && $('schools')) details.match = { ...existing.match, schools: $('schools').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 200) };
        await adminApi({ action: 'update', id: existing.id, changes: details });
        return renderBook({ ...existing, ...details }, `Saved “${details.title}”. The library updates in about 1–2 minutes.`);
      }
      const wantStarter = !!($('starter') && $('starter').checked);
      const pub = await publish(details, val('code'));
      // 29 Dec 2026 (Philip: "can't this all be done in one go when I upload the book"): chapter maps too
      // 29 Dec 2026 (Philip chose A): the autopilot sets the whole book up (plans, questions, lessons, coverage) by itself
      adminApi({ action: 'auto_start', id: pub.entry.id }).then(({ job }) => saveJobs([...myJobs(), { job, id: pub.entry.id, title: `${pub.entry.title} · setting up`, t: Date.now() }])).catch(() => {});
      adminApi({ action: 'style_start', id: pub.entry.id, autopilot: true }).then(({ job }) => saveJobs([...myJobs(), { job, id: pub.entry.id, title: `${pub.entry.title} · style`, t: Date.now() }])).catch(() => {});
      if (wantStarter) {
        try { return await startJob(pub.entry, { pending: true }); }
        catch (e2) { if (e2.cancelled) return renderLibrary(`Published “${details.title}” with book code ${pub.code}. Add questions any time from its Questions page.`); return renderLibrary(`Published “${details.title}” (code ${pub.code}), but the starter questions didn’t finish: ${e2.message}. Use “Add starter questions” to try again.`); }
      }
      renderLibrary(`Published “${details.title}” with book code ${pub.code}. It will appear in the library in about 1–2 minutes, while Vercel updates the site.`);
    } catch (err) { $('msg').innerHTML = `<div class="err">${esc(err.message)}</div>`; btn.disabled = false; btn.textContent = existing ? 'Save changes' : 'Publish to the library'; }
  };
}
function codeFor(subject) {
  const letters = String(subject || '').normalize('NFKD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3);
  return `${letters.length >= 2 ? letters : 'BK'}-${rand(4)}`;
}

// 28 Dec 2026 (Philip): Buddy looks at pictures of each chapter's pages (exercise pages first, then pages with diagrams) and
// notes which drawings its questions use. Only those notes are kept ({ u0: { uses, cant, at } }), never the pictures.
const EX_PAGE = /exercise|practice|questions|self-test|exam|check ?point|test yourself|revision|練習|習題|評估|試題/i;
// 28 Dec 2026 (Philip): Buddy looks at every page of each chapter (up to 30) and finds its figures; each one is cut out
// of a sharp copy of the page and published with the book as library/<id>/figs/u<i>-<k>.jpg, listed in figures.json
// ({ u0: [{ file, page, what, kind, exercise }] }). Questions then show the book's own figures.
async function findFigures(d, details) {
  const index = {}, files = [];
  if (!d.file || !d.units.length) return { index, files };
  const pdfjs = await import('../vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await d.file.arrayBuffer()), isEvalSupported: false }).promise;
  const render = async (n, w, q) => { const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(3, w / v1.width) }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height); const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise; pg.cleanup(); return q ? (() => { const u = c.toDataURL('image/jpeg', q); c.width = c.height = 0; return u; })() : c; };
  const cut = (c, box) => { const [l, t, r, b] = box, m = 0.012, x0 = Math.max(0, (l - m) * c.width), y0 = Math.max(0, (t - m) * c.height), x1 = Math.min(c.width, (r + m) * c.width), y1 = Math.min(c.height, (b + m) * c.height);
    const w = Math.round(x1 - x0), h = Math.round(y1 - y0), k = Math.min(1, 1100 / Math.max(w, h)), o = document.createElement('canvas'); o.width = Math.round(w * k); o.height = Math.round(h * k);
    const ctx = o.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, o.width, o.height); ctx.drawImage(c, x0, y0, w, h, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', 0.82).split(',')[1]; };
  let done = 0;
  for (let i = 0; i < d.units.length; i++) {
    const u = d.units[i]; if (!u.startPage || !u.endPage) continue;
    const pages = []; for (let p = u.startPage; p <= u.endPage && pages.length < 30; p++) pages.push(p);
    const list = [];
    for (let j = 0; j < pages.length; j += 6) {
      const batch = pages.slice(j, j + 6);
      if ($('pmsg')) $('pmsg').textContent = `Finding the figures: chapter ${i + 1} of ${d.units.length}, pages ${batch[0]}–${batch[batch.length - 1]}…`;
      try { const imgs = []; for (const n of batch) imgs.push(await render(n, 1000, 0.6));
        const r = await adminApi({ action: 'fig_find', title: u.title, subject: details.subject, level: details.level, images: imgs });
        // 28 Dec 2026 (Philip): no pictures cut from the page; tables, timelines and charts are kept as clean tables Buddy
        // rewrote from the printed page, and other figures are only listed (what they show)
        for (const f of r.figures || []) { const n = batch[f.page - 1]; if (!n) continue;
          list.push({ page: n, what: f.what, kind: f.kind, exercise: !!f.exercise, ...(f.table ? { table: f.table } : {}) }); }
      } catch (e) { console.warn('figures', u.title, e); }
    }
    if (list.length) index[`u${i}`] = list;
    done++; if ($('bar')) $('bar').style.width = `${Math.round(100 * done / d.units.length)}%`;
  }
  try { await pdf.destroy(); } catch (e) {}
  return { index, files };
}
async function lookDrawings(d, details) {
  if (!d.file || !d.units.length) return {};
  const pdfjs = await import('../vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await d.file.arrayBuffer()), isEvalSupported: false }).promise;
  const shot = async (n) => { const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(2, 1000 / v1.width) }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height); const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise; const url = c.toDataURL('image/jpeg', 0.6); c.width = c.height = 0; pg.cleanup(); return url; };
  const pick = (u) => { const ps = []; for (let p = u.startPage; p <= u.endPage; p++) ps.push(p);
    const ex = ps.filter((p) => EX_PAGE.test(d.pageTexts[p - 1] || '')), fig = (u.figures || []).map((f) => f.page);
    let out = [...new Set([...ex.slice(-4), ...fig, ...ex])].slice(0, 6);
    if (out.length < 3) { const k = Math.min(6, ps.length); out = [...new Set([...out, ...Array.from({ length: k }, (_, i) => ps[Math.floor((i + 0.5) * ps.length / k)])])].slice(0, 6); }
    return out.sort((a, b) => a - b); };
  const res = {}; let next = 0, done = 0;
  const one = async (i) => { const u = d.units[i]; if (!u.startPage || !u.endPage) return;
    try { const pages = pick(u), images = [];
      for (const n of pages) images.push(await shot(n));
      const r = await adminApi({ action: 'draw_look', title: u.title, subject: details.subject, level: details.level, text: pages.map((n) => d.pageTexts[n - 1] || '').join('\n\n').slice(0, 12000), images });
      if ((r.uses || []).length || (r.cant || []).length) res[`u${i}`] = { uses: r.uses || [], cant: r.cant || [], at: Date.now() };
    } catch (e) { console.warn('drawings', e); } };
  const worker = async () => { while (next < d.units.length) { const i = next++; await one(i); done++;
    if ($('pmsg')) $('pmsg').textContent = `Looking at the drawings: chapter ${done} of ${d.units.length}…`; if ($('bar')) $('bar').style.width = `${Math.round(100 * done / d.units.length)}%`; } };
  await Promise.all(Array.from({ length: Math.min(3, d.units.length) }, worker));
  try { await pdf.destroy(); } catch (e) {}
  return res;
}
async function publish(details, codeIn) {
  const d = draft;
  const cat = await catalog();
  let code = (codeIn || codeFor(details.subject)).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  while (cat.some((b) => b.code === code)) code = codeFor(details.subject);
  const slug = details.title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'book';
  const id = `${slug}-${rand(4, 'abcdefghjkmnpqrstuvwxyz23456789')}`.replace(/^-/, '');
  app.innerHTML = `<header><h1>Publishing</h1></header>${steps(3)}
    <div class="card"><div class="progress"><i id="bar" style="width:0%"></i></div><p class="hint" id="pmsg">Looking at the drawings…</p></div>`;
  const drawings = await lookDrawings(d, details).catch(() => ({})); // 28 Dec 2026: what drawings each chapter's exercises use
  const figs = await findFigures(d, details).catch((e) => { console.warn('figures', e); return { index: {}, files: [] }; }); // 28 Dec 2026: the book's own figures, cut out
  // files: chapter text, diagram pictures, an empty question bank
  const files = [];
  d.units.forEach((u, i) => {
    files.push({ path: `library/${id}/u${i}.txt`, content: u.text });
    if ((u.figures || []).length) files.push({ path: `library/${id}/figs/u${i}.json`, content: JSON.stringify(u.figures) });
  });
  (d.practice || []).forEach((u, i) => files.push({ path: `library/${id}/p${i}.txt`, content: u.text })); // 29 Dec 2026: practice pages
  files.push({ path: `library/${id}/questions.json`, content: '{}' });
  if (Object.keys(drawings).length) files.push({ path: `library/${id}/drawings.json`, content: JSON.stringify(drawings) });
  figs.files.forEach((f) => files.push({ path: `library/${id}/figs/${f.name}`, b64: f.b64 }));
  if (Object.keys(figs.index).length) files.push({ path: `library/${id}/figures.json`, content: JSON.stringify(figs.index) });
  if (d.file) { try { const pics = await pagePictures(d.file, d.pageCount, (n, N) => { $('pmsg').textContent = `Saving pictures of the pages: ${n} of ${N}…`; $('bar').style.width = `${Math.round(100 * n / N)}%`; });
    pics.forEach((p) => files.push({ path: `library/${id}/pages/p${p.n}.jpg`, b64: p.b64 })); d.pagePics = pics.length; } catch (e) { console.warn('page pictures', e); } }
  $('pmsg').textContent = 'Uploading files…'; $('bar').style.width = '0%';
  // Upload 4 files at a time; each file gets up to 3 tries if the connection hiccups.
  const out = new Array(files.length);
  let next = 0, doneCount = 0;
  const upload = async (k) => {
    for (let tryNo = 1; ; tryNo++) {
      try { const { sha } = await adminApi({ action: 'blob', content: files[k].b64 || b64(files[k].content) }); out[k] = { path: files[k].path, sha }; return; } // b64: a picture, already base64 (28 Dec 2026)
      catch (err) { if (tryNo >= 3 || err.status === 401) throw err; await new Promise((r) => setTimeout(r, 1500 * tryNo)); }
    }
  };
  const worker = async () => {
    while (next < files.length) {
      const k = next++;
      await upload(k);
      doneCount++;
      $('pmsg').textContent = `Uploaded ${doneCount} of ${files.length} files…`;
      $('bar').style.width = `${Math.round(90 * doneCount / files.length)}%`;
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, files.length) }, worker));
  $('pmsg').textContent = 'Adding it to the library…';
  const entry = {
    id, code, ...details, lang: d.lang, pageCount: d.pageCount, ...(d.pagePics ? { pagePics: d.pagePics } : {}), addedAt: new Date().toISOString().slice(0, 10), questionCount: 0,
    units: d.units.map((u, i) => ({ id: `u${i}`, title: u.title.trim(), chapter: null, startPage: u.startPage, endPage: u.endPage, ...((u.figures || []).length ? { figs: true } : {}) })),
    ...((d.practice || []).length ? { practice: d.practice.map((u, i) => ({ id: `p${i}`, title: u.title.trim(), startPage: u.startPage, endPage: u.endPage })) } : {}),
  };
  await adminApi({ action: 'publish', entry, files: out });
  const units = d.units.map((u, i) => ({ id: `u${i}`, title: u.title.trim(), text: u.text }));
  draft = null;
  return { entry, code, units };
}

/* ---------- starter questions ----------
   4 questions per chapter (3 multiple choice at rising levels + 1 short written), each checked by the second AI
   exactly as in the app, published as the book's question bank. Students who add the book get them at once. */
const STARTER = [{ level: 1, type: 'mcq' }, { level: 2, type: 'mcq' }, { level: 3, type: 'mcq' }, { level: 2, type: 'short' }];
// Primary English books: 2 MCQs, 1 short written item and 1 cloze passage (the HK test formats); others as before.
const STARTER_PEN = [{ level: 1, type: 'mcq' }, { level: 2, type: 'mcq' }, { level: 2, type: 'short' }, { level: 3, type: 'structured' }];
const STARTER_ADULT = [{ level: 1, type: 'mcq' }, { level: 2, type: 'mcq' }, { level: 3, type: 'mcq' }, { level: 3, type: 'short' }, { level: 4, type: 'mcq' }, { level: 4, type: 'short' }]; // 18 Dec 2026: adult books, half apply/analyse
const starterItems = (e) => /adult|professional|成人|專業/i.test(String(e.level || '')) ? STARTER_ADULT : (e.kind === 'language' && (e.lang || 'en') === 'en' && /^P[1-6]$/i.test(String(e.level || '').trim()) ? STARTER_PEN : STARTER);
const okQ = (q) => q && (q.type === 'mcq' ? Array.isArray(q.options) && q.options.length === 4 && 'ABCD'.includes(q.correct_option || '?')
  : Array.isArray(q.parts) && q.parts.length > 0 && q.parts.every((p) => p && p.prompt && Array.isArray(p.mark_scheme) && p.marks > 0));
// 18 Dec 2026: question writing runs on the SERVER. The page only starts it and shows progress, so it can be closed.
const JOBS_KEY = 'pb.admin.jobs';
const myJobs = () => { try { return JSON.parse(localStorage.getItem(JOBS_KEY) || '[]').filter((j) => Date.now() - j.t < 2 * 86400e3); } catch (e) { return []; } };
const saveJobs = (l) => { try { localStorage.setItem(JOBS_KEY, JSON.stringify(l.slice(-10))); } catch (e) {} };
// "How many per chapter?" (18 Dec 2026): 1-4 rounds of the book's usual set, written at the same time on the server.
async function startJob(book, opts = {}) {
  if (opts.skilled === undefined) { const m = await libFetch(`library/${book.id}/skills.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
    opts = { ...opts, skilled: (book.units || []).filter((u) => (!opts.units || [...opts.units].includes(u.id)) && m[u.id] && !m[u.id].pending && (m[u.id].skills || []).length).length }; }
  // 19 Dec 2026 (Philip): pick the chapters (each shows how many questions it has; "Thinnest" picks the ones below average)
  const qb = await libFetch(`library/${book.id}/questions.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
  const all = book.units || [], cnt = Object.fromEntries(all.map((u) => [u.id, Array.isArray(qb[u.id]) ? qb[u.id].length : 0]));
  // 20 Dec 2026 (Philip): a chapter is full when every approved skill in it is full (see fullSet in api/admin.js)
  const skm = await libFetch(`library/${book.id}/skills.json?t=${Date.now()}`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
  const isFull = (u) => { const F = (qb._full || {})[u.id] || {}, L = Array.isArray(qb[u.id]) ? qb[u.id] : [], e = skm[u.id], sks = e && !e.pending ? (e.skills || []).map((k) => String(k.id)) : [];
    const ok = (k) => F[k] != null && (k === '*' ? L.length : L.filter((q) => String(q.skill) === k).length) >= F[k];
    return sks.length ? sks.every(ok) : ok('*'); };
  const FULL = new Set(all.filter(isFull).map((u) => u.id));
  const avg = all.length ? all.reduce((a, u) => a + cnt[u.id], 0) / all.length : 0;
  const sel = new Set(opts.units ? [...opts.units] : all.filter((u) => !FULL.has(u.id)).map((u) => u.id));
  if (!sel.size) all.forEach((u) => sel.add(u.id));
  return new Promise((resolve, reject) => {
    let us = all.filter((u) => sel.has(u.id));
    const u0 = us[0] || {}, base = Math.min(8, Math.max(Array.isArray(u0.mix) && u0.mix.length >= 4 ? u0.mix.length : starterItems(book).length, 4));
    // 28 Dec 2026 (Philip): a long chapter gets more questions. About one round (up to 8 questions) per 8 pages, 1 to 4 rounds;
    // the four choices are half, the suggested amount, one and a half times and double it (at most 6 rounds a chapter).
    // Sent as a question count per chapter; the last round is cut short to match.
    const pagesOf = (u) => Math.max(1, (Number(u.endPage) || 0) - (Number(u.startPage) || 0) + 1);
    const sizeOf = (u) => Math.max(1, Math.min(4, Math.round(pagesOf(u) / 8)));
    const MULT = [0.5, 1, 1.5, 2], countOf = (u, m) => Math.max(2, Math.min(6 * base, Math.round(sizeOf(u) * base * m)));
    const totalFor = (m) => us.reduce((a, u) => a + countOf(u, m), 0);
    let mul = 1, lv = 'balanced', ty = 'all';
    setHash('#library');
    const tl = (attr, v, cur, label, sub) => `<button class="btn ${cur === v ? '' : 'ghost'}" ${attr}="${v}" style="padding:10px 4px;display:flex;flex-direction:column;align-items:center;gap:2px;line-height:1.2"><b>${label}</b>${sub ? `<span style="font-size:12px;font-weight:500;opacity:.8">${sub}</span>` : ''}</button>`;
    const draw = () => {
      const est = Math.max(0.01, 0.004 * totalFor(mul));
      shell('library', `<header class="adm-hd"><button class="adm-back" id="jqback" aria-label="Back">‹</button><h1>${opts.replace ? 'Replace all questions' : 'Write questions'}</h1></header>
      <div class="card"><h2>${esc(book.title)}</h2>
        ${opts.replace || all.length < 2 ? '' : `<p class="hint" style="margin:0 0 8px">Which chapters? <span style="opacity:.8">(questions each has now)</span></p>
        <div class="jq-chs">${all.map((u, i) => `<button class="${sel.has(u.id) ? 'on' : ''} ${FULL.has(u.id) ? 'full' : cnt[u.id] < avg * 0.6 ? 'thin' : ''}" data-chq="${esc(u.id)}"><span>${sel.has(u.id) ? '✓ ' : ''}${i + 1}. ${esc(u.title)}</span><em>${cnt[u.id]}${FULL.has(u.id) ? ' · full' : ''}</em></button>`).join('')}</div>
        ${FULL.size ? `<p class="hint" style="margin:0 0 8px">“Full” chapters already have a different question for every way of testing their skills; Buddy skips them. Delete some of their questions to free them up.</p>` : ''}
        <div style="display:flex;gap:8px;margin:8px 0 14px"><button class="btn ghost small" id="jqall">All</button><button class="btn ghost small" id="jqthin">Thinnest only</button></div>`}
        <p class="hint" style="margin:0 0 10px">${us.length} chapter${us.length === 1 ? '' : 's'}${opts.replace ? ' · the current questions are replaced' : ''}. How many questions? <span style="opacity:.8">(longer chapters get more)</span></p>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${MULT.map((m, k) => `<button class="btn ${mul === m ? '' : 'ghost'}" data-mul="${m}" style="padding:10px 0;display:flex;flex-direction:column;align-items:center;gap:2px;line-height:1.2"><b style="font-size:18px">${totalFor(m)}</b><span style="font-size:11px;opacity:.85">${['Fewer', 'Suggested', 'More', 'Most'][k]}</span></button>`).join('')}</div>
        <p class="hint" style="margin:14px 0 8px">What kind of questions?</p>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${tl('data-lv', 'easier', lv, 'Easier', 'mostly recall')}${tl('data-lv', 'balanced', lv, 'Fill the gaps', 'what each chapter lacks')}${tl('data-lv', 'harder', lv, 'Harder', 'apply &amp; analyse')}</div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:8px">${tl('data-ty', 'all', ty, 'All types')}${tl('data-ty', 'mcq', ty, 'Multiple choice only')}</div>
        ${opts.skilled ? `<p class="hint" style="margin:10px 0 0;color:#1F4FB0">🎯 ${opts.skilled === us.length ? 'Aimed' : `${opts.skilled} of ${us.length} chapters aimed`} at the skills and difficulties with the fewest questions.</p>` : ''}
        <p class="hint" style="margin:10px 0">About ${totalFor(mul)} questions in all · about 2–4 minutes · about US$${est.toFixed(2)}. Some don’t pass the check, so a few fewer usually arrive. Multiple-choice and short questions that pass every check go straight to children (you glance at 5 per chapter); the rest wait in “To review”.</p>
        <button class="btn" id="jqgo" style="width:100%;padding:14px 0">Start writing</button></div>`);
      $('jqback').onclick = () => { reject(Object.assign(new Error('cancelled'), { cancelled: true })); renderBook(book); };
      app.querySelectorAll('[data-mul]').forEach((b) => (b.onclick = () => { mul = Number(b.dataset.mul); draw(); }));
      const pickCh = () => { us = all.filter((u) => sel.has(u.id)); draw(); };
      app.querySelectorAll('[data-chq]').forEach((b) => (b.onclick = () => { const id = b.dataset.chq; if (sel.has(id)) { if (sel.size > 1) sel.delete(id); } else sel.add(id); pickCh(); }));
      if ($('jqall')) $('jqall').onclick = () => { sel.clear(); const o = all.filter((u) => !FULL.has(u.id)); (o.length ? o : all).forEach((u) => sel.add(u.id)); pickCh(); };
      if ($('jqthin')) $('jqthin').onclick = () => { const t = all.filter((u) => cnt[u.id] < avg && !FULL.has(u.id)); sel.clear(); (t.length ? t : all).forEach((u) => sel.add(u.id)); pickCh(); };
      app.querySelectorAll('[data-lv]').forEach((b) => (b.onclick = () => { lv = b.dataset.lv; draw(); }));
      app.querySelectorAll('[data-ty]').forEach((b) => (b.onclick = () => { ty = b.dataset.ty; draw(); }));
      $('jqgo').onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Starting…'; try { const { skilled, ...o2 } = opts; await runJob(book, { ...o2, ...(us.length < all.length ? { units: us.map((u) => u.id) } : {}), per: base, counts: Object.fromEntries(us.map((u) => [u.id, countOf(u, mul)])), mix: { level: lv, type: ty } }); resolve(); } catch (err) { reject(err); } };
    };
    draw();
  });
}
async function runJob(book, { units = null, pending = true, replace = false, per = 0, counts = null, mix = null } = {}) {
  const { job } = await adminApi({ action: 'job_start', id: book.id, units: units ? [...units] : null, pending, auto: true, replace, per, counts, mix });
  saveJobs([...myJobs(), { job, id: book.id, title: book.title, t: Date.now() }]);
  renderJob(job);
}
const JOB_ICON = { waiting: '⏳', writing: '✍️', checking: '🔎', done: '✅', failed: '⚠️' };
function jobLine(c) {
  const why = Object.entries(c.why || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ');
  if (c.what === 'skills' || c.what === 'tag' || c.what === 'style' || c.what === 'variants') { const t = c.state === 'writing' ? (c.what === 'tag' ? `sorting ${c.n} questions…` : c.what === 'variants' ? `making new-number versions of ${c.n} questions…` : c.what === 'style' ? 'reading the book’s style…' : 'writing the skills…') : c.state === 'done' ? (c.what === 'tag' ? `${c.tagged} of ${c.n} questions sorted` : c.what === 'variants' ? `${c.varied} of ${c.n} questions got versions` : c.what === 'style' ? `${c.skills} style rules` : c.skills ? `${c.skills} skills written${c.missing ? ` · ${c.missing} may be missing` : ''}` : c.missing ? `${c.missing} skill${c.missing === 1 ? '' : 's'} may be missing` : 'nothing missing') : c.state === 'failed' ? 'didn’t finish' : 'waiting…';

    return `<div class="row" style="align-items:flex-start"><div class="meta"><b>${JOB_ICON[c.state] || ''} ${esc(c.title)}</b><span>${esc(t)}${(c.errs || []).length ? `<br>Error: ${esc(c.errs[0])}` : ''}</span></div></div>`; }
  if (c.what === 'lessons') { const t = c.state === 'writing' ? 'writing the lesson…' : c.state === 'done' ? `lesson written · ${c.steps} steps` : c.state === 'failed' ? 'didn’t finish' : 'waiting…';
    return `<div class="row" style="align-items:flex-start"><div class="meta"><b>${JOB_ICON[c.state] || ''} ${esc(c.title)}</b><span>${esc(t)}${(c.errs || []).length ? `<br>Error: ${esc(c.errs[0])}` : ''}</span></div></div>`; }
  // 29 Dec 2026 (Philip chose A): progress first; what the questions aim at is folded into one line
  const F = c.focus || [], fk = F.filter((f) => !/^§/.test(f.name)), fp = F.filter((f) => /^§/.test(f.name));
  const fo = F.length ? `<details class="jb-aim"><summary>Aimed at ${[fk.length && `${fk.length} key idea${fk.length === 1 ? '' : 's'}`, fp.length && `${fp.length} part${fp.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}</summary><div>${F.map((f) => `<span class="jb-chip">${esc(String(f.name).replace(/^§\s*/, ''))}${f.n > 1 ? ` ×${f.n}` : ''}</span>`).join('')}</div></details>` : '';
  if (c.full) return `<div class="row" style="align-items:flex-start"><div class="meta"><b>🟰 ${esc(c.title)}</b><span>Full: every skill here already has enough different questions, so nothing new was written.</span></div></div>`;
  const st = c.state === 'writing' ? `writing and checking ${c.n} questions…` : c.state === 'checking' ? `checking ${c.n} questions…` : c.state === 'done' ? (c.wrote ? `${c.kept} of ${c.wrote} kept` : 'no questions came back') : c.state === 'failed' ? 'didn’t finish' : 'waiting…';
  if (c.state === 'writing' || c.state === 'checking' || c.state === 'waiting') return `<div class="row" style="align-items:flex-start;display:block"><b style="font-size:16px">${JOB_ICON[c.state] || ''} ${c.state === 'waiting' ? 'Waiting to start' : `${c.state === 'checking' ? 'Checking' : 'Writing'} ${c.n || ''} questions`}</b><div class="hint" style="margin:2px 0 0">${esc(c.title)}${c.state === 'writing' ? ' · writing, then Buddy checks each one' : ''}</div>${fo}</div>`;
  return `<div class="row" style="align-items:flex-start"><div class="meta"><b>${JOB_ICON[c.state] || ''} ${esc(c.title)}</b><span>${esc(st)}${why ? ` · thrown away: ${esc(why)}` : ''}${c.fullNow ? '<br><b>Now marked full</b> for the skills that only brought back repeats: they’re skipped next time.' : ''}${(c.errs || []).length ? `<br>Error: ${esc(c.errs[0])}` : ''}</span></div></div>`;
}
function jobSummary(s) {
  const end = s.merged || Date.now(), m = Math.round((end - s.t0) / 1000), u = s.use || {}, inp = (u.input || 0) + (u.cache_write || 0) + (u.cache_read || 0);
  const wrote = s.chapters.reduce((a, c) => a + c.wrote, 0), kept = s.chapters.reduce((a, c) => a + c.kept, 0);
  return `${m >= 60 ? `${Math.floor(m / 60)} min ${m % 60} s` : `${m} s`} · about US$${(u.usd || 0).toFixed(2)} · ${u.calls || 0} AI requests · ${inp ? Math.round(100 * (u.cache_read || 0) / inp) : 0}% re-used from the cache · ${kept} of ${wrote} written questions kept`;
}
async function renderJob(job) {
  setHash('#library');
  shell('library', `<header class="adm-hd"><button class="adm-back" id="jback" aria-label="Back">‹</button><h1>Working on it</h1></header><div class="card" id="jbox"><p class="hint">Starting…</p></div>`);
  $('jback').onclick = () => renderLibrary();
  let stop = false, timer = 0, busy = false;
  const draw = async () => {
    clearTimeout(timer); if (stop || busy || !$('jbox')) return; busy = true;
    let s; try { s = await adminApi({ action: 'job_status', job }); } catch (e) { if ($('jbox') && !$('jbox').querySelector('h2')) $('jbox').innerHTML = '<p class="hint">Reconnecting… The questions keep being written on the server either way.</p>'; busy = false; timer = setTimeout(draw, 4000); return; } // 18 Dec 2026: a missed check (phone in the background) keeps the last progress on screen
    busy = false; if (!$('jbox')) return;
    const done = s.chapters.filter((c) => c.state === 'done' || c.state === 'failed').length;
    const wasOpen = [...$('jbox').querySelectorAll('details')].map((d) => d.open); // keep what was unfolded across the 6-second refresh
    $('jbox').innerHTML = `<h2>${esc(s.title)}</h2>
      <div class="progress"><i style="width:${Math.round(100 * done / s.chapters.length)}%"></i></div>
      <p class="hint">${s.merged && s.what === 'variants' ? `<b>Finished.</b> ${s.added} question${s.added === 1 ? '' : 's'} now come back with new numbers.` : s.merged && s.what === 'style' ? '<b>Finished.</b> Check the style and approve it; new questions then follow it.' : s.merged && s.what === 'skills' ? `<b>Finished.</b> Skills written for ${s.added} chapter${s.added === 1 ? '' : 's'}. Check them and approve, then questions and lessons follow them.` : s.merged && s.what === 'tag' ? `<b>Finished.</b> ${s.added} question${s.added === 1 ? '' : 's'} sorted into skills.` : s.merged && s.what === 'lessons' ? `<b>Finished.</b> ${s.added} lesson${s.added === 1 ? '' : 's'} ready for you to read and approve. Families don’t get ${s.added === 1 ? 'it' : 'them'} until you do.` : s.merged && s.auto_n ? `<b>Finished.</b> ${s.auto_n} passed every check and are live for children${s.added - s.auto_n ? ` · <b>${s.added - s.auto_n} need you</b> in “To review”` : ''} · ${s.spot_n} to spot check.` : s.merged ? `<b>Finished.</b> ${s.added} new question${s.added === 1 ? '' : 's'} added${s.pending ? ' to the “To review” pile: approve the good ones so children get them' : ''}.` : `${done} of ${s.chapters.length} chapters done · <b>you can close this page</b>: the server keeps going, and the questions are added by themselves.`}</p>
      ${s.merged ? `<details class="jb-aim" style="margin:0 0 8px"><summary>Time and cost</summary><div class="hint" style="margin:4px 0 0">${esc(['lessons', 'skills', 'tag', 'style', 'variants'].includes(s.what) ? jobSummary(s).split(' · ').slice(0, 3).join(' · ') : jobSummary(s))}</div></details>` : ''}
      ${s.chapters.map((c) => jobLine({ ...c, what: s.what })).join('')}
      ${s.merged ? `<p style="margin-top:12px"><button class="btn" id="jrev">${s.what === 'lessons' ? 'Read the lessons' : s.what === 'style' ? 'Check the style' : s.what === 'skills' || s.what === 'tag' ? 'Check the skills' : s.added ? `See all ${s.added} on the child’s screen` : 'Review the questions'}</button></p>` : ''}`;
    $('jbox').querySelectorAll('details').forEach((d, i) => { if (wasOpen[i]) d.open = true; });
    if (s.merged) { $('jrev').onclick = async () => { const cat = await catalog(); const b = cat.find((x) => x.id === s.id); !b ? renderLibrary() : (s.what || 'questions') === 'questions' && s.added ? renderReview(b, { job: s.job || job }) : s.what === 'lessons' ? renderLessons(b) : s.what === 'style' ? renderStyle(b) : s.what === 'skills' || s.what === 'tag' ? renderSkills(b) : renderBank(b); }; saveJobs(myJobs().map((j) => (j.job === job ? { ...j, done: true } : j))); return; }
    timer = setTimeout(draw, 6000);
  };
  draw();
  // back from another app: check straight away instead of waiting for the next timer
  const vis = () => { if (!$('jbox')) return document.removeEventListener('visibilitychange', vis); if (document.visibilityState === 'visible') draw(); };
  document.addEventListener('visibilitychange', vis);
}
// On the Library page: jobs started from this browser in the last 2 days that haven't been looked at since they finished.
async function jobsCard() {
  const el = $('jobs'), l = myJobs().filter((j) => !j.seen); if (!el || !l.length) return;
  const rows = await Promise.all(l.map((j) => adminApi({ action: 'job_status', job: j.job }).catch(() => null)));
  if (!$('jobs')) return;
  const live = l.map((j, i) => [j, rows[i]]).filter(([, s]) => s);
  if (!live.length) return;
  // 28 Dec 2026 (Philip: "all this junk I have to keep scrolling"): runs still writing show in full; finished ones fold into
  // one row (their questions are waiting on each book's page anyway), with Clear to take them away
  const row = ([j, s]) => { const done = s.chapters.filter((c) => c.state === 'done' || c.state === 'failed').length;
    return `<div class="row"><div class="meta"><b>${esc(s.title)}</b><span>${s.merged && s.what === 'variants' ? `✅ Finished · ${s.added} questions got new-number versions` : s.merged && s.what === 'style' ? '✅ Finished · style to check' : s.merged && s.what === 'skills' ? `✅ Finished · skills for ${s.added} chapter${s.added === 1 ? '' : 's'} to check` : s.merged && s.what === 'tag' ? `✅ Finished · ${s.added} questions sorted into skills` : s.merged && s.what === 'lessons' ? `✅ Finished · ${s.added} lesson${s.added === 1 ? '' : 's'} to review` : s.merged ? `✅ Finished · ${s.added} new question${s.added === 1 ? '' : 's'}${s.pending ? ' to review' : ''}` : `✍️ ${done} of ${s.chapters.length} chapters done`}</span></div><div class="acts"><button class="btn small" data-job="${esc(j.job)}">${s.merged ? 'See' : 'Progress'}</button></div></div>`; };
  const running = live.filter(([, s]) => !s.merged), finished = live.filter(([, s]) => s.merged);
  const open = jobsCard.open;
  el.innerHTML = `<div class="card">${running.length ? `<h2>Writing now</h2>${running.map(row).join('')}` : ''}
    ${finished.length ? `<div class="jb-fin"><button class="adm-srow" id="jbfold" style="flex:1"><span aria-hidden="true">✅</span><span style="flex:1;width:auto;text-align:left;font-size:inherit">${finished.length} finished run${finished.length === 1 ? '' : 's'}</span><b>${open ? '⌃' : '›'}</b></button><button class="btn ghost small" id="jbclear">Clear</button></div>${open ? finished.map(row).join('') : ''}` : ''}</div>`;
  if ($('jbfold')) $('jbfold').onclick = () => { jobsCard.open = !open; jobsCard(); };
  if ($('jbclear')) $('jbclear').onclick = () => { const ids = new Set(finished.map(([x]) => x.job)); saveJobs(myJobs().map((x) => (ids.has(x.job) ? { ...x, seen: true } : x))); jobsCard.open = false; el.innerHTML = ''; jobsCard(); };
  el.querySelectorAll('[data-job]').forEach((b) => (b.onclick = () => { const j = b.dataset.job, s = (live.find(([x]) => x.job === j) || [])[1]; if (s && s.merged) saveJobs(myJobs().map((x) => (x.job === j ? { ...x, seen: true } : x))); renderJob(j); }));
}
// 18 Dec 2026: what a question-writing run cost, shown when it finishes (time, US$, how much of the chapter text was re-used
// from the cache, and why questions were thrown away).
let RUN = null;
const runStart = () => (RUN = { t0: Date.now(), usd: 0, calls: 0, input: 0, cached: 0, wrote: 0, kept: 0, why: {}, errs: [], step: {} });
const runErr = (e) => { const m = String((e && e.message) || e || '').slice(0, 220); if (RUN && m && !RUN.errs.includes(m) && RUN.errs.length < 3) RUN.errs.push(m); };
const runAdd = (d) => { const u = d && d.usage; if (!RUN || !u) return; RUN.usd += u.usd || 0; RUN.calls += u.calls || 0; RUN.input += (u.input || 0) + (u.cache_write || 0) + (u.cache_read || 0); RUN.cached += u.cache_read || 0; };
const runWhy = (problems) => { if (!RUN) return; const p = String((problems || [])[0] || 'other').replace(/^checker chose.*/, 'checker got a different answer').replace(/^checker notes:.*/, 'other'); RUN.why[p] = (RUN.why[p] || 0) + 1; };
runAdd.r = (d) => { runAdd(d); return d.recipe; };
// live steps, one line per chapter, with a running timer (so a long wait never looks frozen)
function runShow(uid, text) {
  if (!RUN) return; if (uid) RUN.step[uid] = text;
  const el = $('psteps'); if (!el) return;
  const m = Math.round((Date.now() - RUN.t0) / 1000);
  el.innerHTML = `<b>${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}</b> elapsed<br>` + Object.values(RUN.step).map(esc).join('<br>');
}
function runNote() {
  if (!RUN) return '';
  const m = Math.round((Date.now() - RUN.t0) / 1000), why = Object.entries(RUN.why).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ');
  return ` Took ${m >= 60 ? `${Math.floor(m / 60)} min ${m % 60} s` : `${m} s`} · about US$${RUN.usd.toFixed(2)} · ${RUN.calls} AI requests · ${RUN.input ? Math.round(100 * RUN.cached / RUN.input) : 0}% of the text re-used from the cache · ${RUN.kept} of ${RUN.wrote} written questions kept` + (why ? ` (thrown away: ${why})` : '') + '.' + (RUN.errs.length ? ` Errors: ${RUN.errs.join(' | ')}` : '');
}
// Check a chapter's questions in one request (all answered blind, then all judged); if that fails, one by one.
async function checkAll(title, text, qs) {
  if (!qs.length) return [];
  try { const d = await aiApi('verify', { title, text, questions: qs }); runAdd(d); if (Array.isArray(d.results) && d.results.length === qs.length) return d.results; } catch (e) { runErr(e); }
  return Promise.all(qs.map(async (q) => { try { const v = await aiApi('verify', { title, text, question: q }); runAdd(v); return v; } catch (e) { return { passed: false, problems: ['check failed'] }; } }));
}
async function makeBank(entry, units, existing = {}, opts = {}) {
  app.innerHTML = `<header><h1>Starter questions</h1></header>
    <div class="card"><h2>${esc(entry.title)}</h2><div class="progress"><i id="bar" style="width:0%"></i></div><p class="hint" id="pmsg">Writing and checking questions…</p>
    <p class="hint" id="psteps" style="line-height:1.6"></p>
    <p class="hint" style="margin:0">Keep this page open until it finishes: this page is what asks Buddy for each step. The book is already published; this adds questions to it.</p></div>`;
  runStart(); const tick = setInterval(() => (document.getElementById('psteps') ? runShow() : clearInterval(tick)), 1000);
  const bank = JSON.parse(JSON.stringify(existing || {})); let done = 0, made = 0, next = 0;
  const tag = Date.now().toString(36).slice(-4);
  const lang = entry.lang || 'en';
  const one = async (u) => {
    if (!u.text || u.text.length < 300) return;
    // matching books: each chapter's own mix (types and formats from its textbook), up to 8 in ONE request; others: the standard 4
    const items = Array.isArray(u.mix) && u.mix.length >= 4 ? u.mix.slice(0, 8) : starterItems(entry);
    const name = `${u.title}`.slice(0, 40);
    const write = (its) => aiApi('generate', { title: u.title, text: u.text, items: its, kind: entry.kind, bookLevel: entry.level || '', lang, avoid: (existing[u.id] || []).map((q) => q.stem || '').slice(-30) }).then((g) => { runAdd(g); return (g && g.questions) || []; });
    runShow(u.id, `${name}: writing ${items.length} questions…`);
    let got = null;
    try { got = await write(items); } catch (e) { runErr(e); }
    if (!got && items.length > 4) { // all in one request failed: the old way, two requests of 4 at the same time
      runShow(u.id, `${name}: trying again in two halves…`);
      const halves = await Promise.all([items.slice(0, 4), items.slice(4)].map((h) => write(h).catch((e) => { runErr(e); return null; })));
      if (halves.some(Boolean)) got = halves.flatMap((h) => h || []);
    } else if (!got) { try { got = await write(items); } catch (e) { runErr(e); } }
    if (!got) { runWhy(['request failed']); runShow(u.id, `${name}: ✗ Buddy didn’t answer`); return; }
    const qs = got.filter((q) => { const ok = !q.figure && okQ(q); if (!ok) runWhy(['badly formed']); return ok; });
    RUN && (RUN.wrote += qs.length);
    runShow(u.id, `${name}: checking ${qs.length} questions…`);
    const passed = [];
    (await checkAll(u.title, u.text, qs)).forEach((v, k) => { if (v && v.passed) passed.push({ ...qs[k], ...(v.level ? { level: v.level } : {}), ...(opts.pending ? { pending: true } : {}), id: `s${tag}${k}` }); else runWhy(v && v.problems); });
    runShow(u.id, `${name}: ✓ ${passed.length} of ${qs.length} kept`);
    RUN && (RUN.kept += passed.length);
    if (passed.length) { bank[u.id] = [...(bank[u.id] || []), ...passed]; made += passed.length; }
  };
  const worker = async () => { while (next < units.length) { const u = units[next++]; await one(u); done++; $('bar').style.width = `${Math.round(95 * done / units.length)}%`; $('pmsg').textContent = `Chapter ${done} of ${units.length} · ${made} questions ready`; } };
  try { await Promise.all(Array.from({ length: Math.min(6, units.length) }, worker)); } finally { clearInterval(tick); }
  if (!made) throw new Error('no questions passed the check.' + runNote());
  $('pmsg').textContent = 'Publishing the questions…';
  const { sha } = await adminApi({ action: 'blob', content: b64(JSON.stringify(bank)) });
  const total = Object.entries(bank).filter(([k]) => !k.startsWith('_')).reduce((a, [, l]) => a + l.length, 0);
  await adminApi({ action: 'bank', id: entry.id, sha, count: total, bump: true }); // phones that already have the book get the new questions
  return made;
}
// For a book already in the library: fetch its chapters and make the bank.
// Library → Question supply (3 Dec 2026): for each chapter, how many library questions it has and how many the
// furthest-ahead child has already used (from the pilot families' devices), so more can be made and reviewed
// before a chapter runs out. Children who use them all get old ones back, and big chapters get no AI extras.
const isChoiceQ = (q) => q.type === 'mcq' || q.type === 'graph' || q.type === 'drawchoice' || (q.option_diagrams || []).length === 4;
async function supplyRows(cat) {
  if (!PILOT) { PILOT = await adminApi({ action: 'pilot' }); PILOT.at = Date.now(); }
  const snaps = Object.values(PILOT.activity || {}).flat().filter((x) => x && x.used);
  const rows = [];
  for (const b of cat) {
    let bank = {}; try { const r = await libFetch(`library/${b.id}/questions.json?t=${Date.now()}`, { cache: 'no-store' }); if (r.ok) bank = await r.json(); } catch (e) {}
    for (const u of b.units || []) {
      const list = bank[u.id] || [], live = list.filter((q) => !q.pending);
      const nc = live.filter(isChoiceQ).length, nw = live.length - nc, review = list.length - live.length;
      let best = null, days = null;
      for (const x of snaps) {
        let o = ((x.used || {})[b.id] || {})[u.id]; if (!o) continue;
        if (typeof o === 'number') o = { c: 0, w: o, r: 0 }; // older phones sent one number
        // the type this child is furthest through decides how close they are to running out
        const pc = nc ? o.c / nc : o.c ? 1 : 0, pw = nw ? o.w / nw : o.w ? 1 : 0, pct = Math.min(1, Math.max(pc, pw));
        if (!best || pct > best.pct) best = { pct, c: o.c, w: o.w };
        if (o.r > 0) { const left = pc >= pw ? nc - o.c : nw - o.w, d = Math.max(0, Math.round(left / (o.r / 14))); days = days === null ? d : Math.min(days, d); }
      }
      const kids = snaps.filter((x) => ((x.used || {})[b.id] || {})[u.id]).length;
      rows.push({ b, u, n: live.length, nc, nw, review, kids, pct: best ? best.pct : 0, c: best ? best.c : 0, w: best ? best.w : 0, days });
    }
  }
  return rows;
}
async function renderSupply(cat) {
  shell('library', `<header class="adm-hd"><button class="adm-back" id="back" aria-label="Back">‹</button><h1>Question supply</h1></header><div class="card"><p class="hint">Loading what the families have used…</p></div>`);
  $('back').onclick = () => renderLibrary();
  let rows; try { rows = await supplyRows(cat); } catch (e) { app.querySelector('.card').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const low = (r) => r.pct >= 0.5 || (r.days !== null && r.days <= 14);
  const tag = (r) => r.pct >= 0.8 || (r.days !== null && r.days <= 7) ? '<span class="tag bad">Running out</span>' : low(r) ? '<span class="tag warn">Getting low</span>' : r.kids ? '<span class="tag ok">Plenty</span>' : '<span class="tag">Not started</span>';
  const books = cat.filter((b) => rows.some((r) => r.b === b && (r.kids || r.review)));
  app.querySelector('.card').outerHTML = `<div class="card"><p class="hint" style="margin-top:0">For each chapter: its reviewed questions (multiple choice · written), how many the child furthest ahead has done, and roughly how many days are left at that child’s pace over the last 2 weeks. From the pilot families’ phones, updated when they open PrepBuddy. A child who has done them all gets old ones back (missed ones first), so nothing breaks, but it gets repetitive.</p>
    ${books.length ? books.map((b) => { const rs = rows.filter((r) => r.b === b), lows = rs.filter(low), waiting = rs.reduce((a, r) => a + r.review, 0);
      return `<h2>${esc(b.title)}</h2>${waiting ? `<p><span class="tag warn">${waiting} new question${waiting === 1 ? '' : 's'} waiting for review</span> <button class="btn ghost small" data-rev="${esc(b.id)}">Review them</button></p>` : ''}<div class="pl-tablewrap"><table class="pl-table"><thead><tr><th>Chapter</th><th>Questions<br><span class="hint">MC · written</span></th><th>Most done by one child<br><span class="hint">MC · written</span></th><th>Days left</th><th>Children</th><th></th><th></th></tr></thead><tbody>
      ${rs.map((r) => `<tr><td>${esc(r.u.title)}</td><td>${r.nc} · ${r.nw}${r.review ? ` <span class="hint">(+${r.review} to review)</span>` : ''}</td><td>${r.kids ? `${r.c} · ${r.w} (${Math.round(100 * r.pct)}%)` : '–'}</td><td>${r.days === null ? '–' : r.days === 0 ? 'none' : `about ${r.days}`}</td><td>${r.kids}</td><td>${tag(r)}</td><td>${low(r) ? `<button class="btn small" data-more="${esc(b.id)}|${esc(r.u.id)}">Make more</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      ${lows.length > 1 ? `<p><button class="btn" data-more="${esc(b.id)}|${lows.map((r) => esc(r.u.id)).join(',')}">Make more for all ${lows.length} low chapters</button></p>` : ''}`; }).join('')
    : '<p class="hint">No family has practised a library book yet (or their phones haven’t synced since this was added).</p>'}
    <p class="hint">“Make more” writes and checks new questions, then puts them in the book’s <b>to review</b> pile: children don’t get them until you approve them on the book’s Questions page.</p></div>`;
  app.querySelectorAll('[data-rev]').forEach((x) => (x.onclick = () => renderBank(cat.find((b) => b.id === x.dataset.rev))));
  app.querySelectorAll('[data-more]').forEach((x) => (x.onclick = async () => {
    const [id, us] = x.dataset.more.split('|'), book = cat.find((b) => b.id === id), ids = new Set(us.split(','));
    try { await startJob(book, { units: ids }); } catch (e) { if (!e.cancelled) { renderLibrary(); alert(`Couldn’t start writing questions: ${e.message}`); } }
  }));
}
async function starterFor(book, replace = false, only = null, pending = true) {
  app.innerHTML = `<header><h1>Starter questions</h1></header><div class="card"><p class="hint">Downloading the chapters…</p></div>`;
  const units = await Promise.all(book.units.filter((u) => !only || only.has(u.id)).map(async (u) => { const r = await libFetch(`library/${book.id}/${u.id}.txt`); return { id: u.id, title: u.title, text: r.ok ? await r.text() : '', mix: u.mix }; }));
  const qr = await libFetch(`library/${book.id}/questions.json?t=${Date.now()}`, { cache: 'no-store' });
  let existing = qr.ok ? await qr.json().catch(() => ({})) : {};
  // replace: every current question is marked removed (phones drop them at their next library check) and a fresh set is made
  if (replace) existing = { _removed: [...new Set([...(existing._removed || []), ...Object.entries(existing).filter(([k]) => !k.startsWith('_')).flatMap(([, l]) => l.map((q) => String(q.id)))])].slice(-2000) };
  return makeBank(book, units, existing, { pending });
}

if (pw) adminApi({ action: 'check' }).then(aiCheck).then(() => home()).catch(() => { pw = ''; renderLogin(); });
else renderLogin();


/* ---------- 7 Dec 2026: References (private reference shelf) ----------
   Past papers, assessment books, mock and practice papers PrepBuddy owns. The PDF is read in this browser, a few pages at a
   time; the AI lists each question (topic, type, marks, difficulty, wording) and then writes a profile (exam format, topic
   weights, style notes). Only that is saved, in the PRIVATE pilot repo. Students never see any of it. */
const RKIND = { exam: 'School exam', mock: 'Prelim / mock exam', assess: 'Assessment book', practice: 'Practice paper' };
const RSUBJ = ['Maths', 'Science', 'English', 'Chinese'];
const RLEVEL = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'S1', 'S2', 'S3'];
function renderRefs(msg) {
  setHash('#refs');
  shell('refs', `<header><h1>References</h1></header>
  <div class="card"><h2>Add a reference</h2>
    <p class="hint" style="margin:0">A past paper, assessment book, mock or practice paper PrepBuddy owns. Buddy reads it to learn how this level is tested: the paper's format, which topics carry the marks, and how questions are worded. It's kept in the private repo and never shown to students; only what Buddy read is saved, not the PDF.</p>
    <div class="grid2">
      <label>PDF<input type="file" id="rf-file" accept="application/pdf"></label>
      <label>Title<input id="rf-title" placeholder="e.g. 2024 SA2 P5 Maths, Nanyang"></label>
      <label>Level<select id="rf-level">${RLEVEL.map((x) => `<option ${x === 'P5' ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>Subject<select id="rf-subj">${RSUBJ.map((x) => `<option>${x}</option>`).join('')}</select></label>
      <label>Type<select id="rf-kind">${Object.entries(RKIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Country<select id="rf-country"><option value="SG">Singapore</option><option value="HK">Hong Kong</option></select></label>
      <label>Pages (optional)<input id="rf-pages" placeholder="e.g. 1-24 (blank = all)"></label>
    </div>
    <div><button class="btn" id="rf-go">Read it</button></div>
    <div id="rf-prog" hidden><div class="progress"><i id="rf-bar" style="width:0%"></i></div><p class="hint" id="rf-st" style="margin:6px 0 0"></p></div>
    ${msg ? `<div class="ok">${esc(msg)}</div>` : ''}
  </div>
  <div class="card" id="rf-list"><h2>On the shelf</h2><p class="muted" style="margin:0">Loading…</p></div>`);
  $('rf-go').onclick = readRef;
  loadRefs();
}
async function loadRefs() {
  const box = $('rf-list'); if (!box) return;
  let refs; try { refs = (await adminApi({ action: 'ref_list' })).refs || []; } catch (e) { box.innerHTML = `<h2>On the shelf</h2><div class="err">${esc(e.message)}</div>`; return; }
  if (!refs.length) { box.innerHTML = '<h2>On the shelf</h2><p class="muted" style="margin:0">Nothing yet. Add a past paper above.</p>'; return; }
  const groups = {}; refs.forEach((r) => (groups[`${r.level} ${r.subject}`] = groups[`${r.level} ${r.subject}`] || []).push(r));
  box.innerHTML = `<h2>On the shelf</h2>${Object.entries(groups).sort().map(([g, rs]) => `<h3 style="margin-top:8px">${esc(g)} <span class="muted" style="font-weight:400">· ${rs.length}</span></h3>
    ${rs.map((r) => `<div class="row"><div class="meta"><b>${esc(r.title)}</b><span>${esc(RKIND[r.kind] || r.kind)} · ${r.country} · ${r.questions} questions · ${r.pages || '?'} pages · ${new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div>
      <div class="acts"><button class="link" data-rv="${esc(r.id)}">View</button><button class="link red" data-rx="${esc(r.id)}">Remove</button></div></div>`).join('')}`).join('')}`;
  box.querySelectorAll('[data-rv]').forEach((b) => (b.onclick = () => viewRef(b.dataset.rv)));
  box.querySelectorAll('[data-rx]').forEach((b) => (b.onclick = async () => { if (!confirm('Remove this reference? What Buddy read from it is deleted.')) return; try { await adminApi({ action: 'ref_remove', id: b.dataset.rx }); loadRefs(); } catch (e) { alert(e.message); } }));
}
const rangeOf = (txt, n) => { const m = String(txt || '').match(/^\s*(\d+)\s*[-–]\s*(\d+)\s*$/); if (!m) return [1, n]; return [Math.max(1, +m[1]), Math.min(n, +m[2])]; };
async function readRef() {
  const f = $('rf-file').files[0]; if (!f) return alert('Choose a PDF first.');
  const meta = { title: $('rf-title').value.trim() || f.name.replace(/\.pdf$/i, ''), level: $('rf-level').value, subject: $('rf-subj').value, kind: $('rf-kind').value, country: $('rf-country').value };
  const go = $('rf-go'), st = $('rf-st'), bar = $('rf-bar'); go.disabled = true; $('rf-prog').hidden = false;
  const say = (t, pct) => { st.textContent = t; if (pct != null) bar.style.width = `${Math.round(pct)}%`; };
  try {
    const pdfjs = await import('../vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    const pdf = await pdfjs.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise;
    const [a, z] = rangeOf($('rf-pages').value, pdf.numPages);
    // each page: its text, and a picture when there's little text (scanned papers) or a diagram-heavy page
    const pages = [];
    for (let i = a; i <= z; i++) {
      say(`Opening page ${i} of ${z}…`, 5 + 15 * (i - a) / Math.max(1, z - a));
      const pg = await pdf.getPage(i); const tc = await pg.getTextContent(); const text = tc.items.map((x) => x.str).join(' ').replace(/\s+/g, ' ').trim();
      let img = null;
      if (text.length < 400) { const v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(2, 1100 / v1.width) }); const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: ctx, viewport: vp }).promise; img = c.toDataURL('image/jpeg', 0.7); c.width = c.height = 0; }
      pg.cleanup(); pages.push({ n: i, text: text.slice(0, 8000), img });
    }
    // a few pages per request: 3 with pictures, 6 text-only
    const batches = []; let cur = [];
    for (const p of pages) { cur.push(p); const imgs = cur.filter((x) => x.img).length; if (imgs >= 3 || cur.length >= 6) { batches.push(cur); cur = []; } }
    if (cur.length) batches.push(cur);
    let qs = [], answers = [], info = [];
    for (let b = 0; b < batches.length; b++) {
      say(`Reading pages ${batches[b][0].n}–${batches[b][batches[b].length - 1].n} (${b + 1} of ${batches.length})…`, 20 + 65 * b / batches.length);
      let r; for (let t = 0; t < 2; t++) { try { r = await adminApi({ action: 'ref_read', meta, pages: batches[b] }); break; } catch (e) { if (t) throw e; } }
      qs.push(...(r.questions || []).map((q) => ({ ...q, page: batches[b][0].n }))); answers.push(...(r.answers || [])); if (r.paper_info) info.push(r.paper_info);
    }
    // answers from the answer key go onto their questions
    const key = (n, sec) => `${String(sec || '').toLowerCase().replace(/\s+/g, '')}|${String(n).replace(/[^0-9a-z()]/gi, '')}`;
    const amap = new Map(answers.map((x) => [key(x.number, x.section), x.answer])), anum = new Map(answers.map((x) => [String(x.number).replace(/[^0-9a-z()]/gi, ''), x.answer]));
    qs = qs.map((q) => (q.answer ? q : { ...q, answer: amap.get(key(q.number, q.section)) || anum.get(String(q.number).replace(/[^0-9a-z()]/gi, '')) || '' }));
    if (!qs.length) throw new Error('No questions were found on those pages.');
    say(`Found ${qs.length} questions. Writing the profile…`, 88);
    const prof = await adminApi({ action: 'ref_profile', meta, questions: qs, info }); delete prof.usage;
    const id = `${meta.level}-${meta.subject}-${meta.kind}-${Date.now().toString(36)}`.toLowerCase().replace(/[^a-z0-9-]/g, '');
    say('Saving to the private repo…', 96);
    await adminApi({ action: 'ref_save', ref: { id, ...meta, pages: z - a + 1, questions: qs, info, profile: prof, at: Date.now() } });
    bar.style.width = '100%';
    renderRefs(`Read “${meta.title}”: ${qs.length} questions. Open it below to check what Buddy learnt.`);
    setTimeout(() => viewRef(id), 300);
  } catch (e) { say('', null); alert(`Couldn’t read it: ${e.message}`); go.disabled = false; }
}
async function viewRef(id) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(20,28,60,.45);display:flex;align-items:center;justify-content:center;padding:16px';
  box.innerHTML = '<div class="card" style="max-width:860px;width:100%;max-height:90vh;overflow:auto;margin:0"><p class="hint">Loading…</p></div>';
  document.body.appendChild(box); box.onclick = (e) => { if (e.target === box) box.remove(); };
  let r; try { r = (await adminApi({ action: 'ref_get', id })).ref; } catch (e) { box.firstChild.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const P = r.profile || {}, F = P.exam_format || {}, qs = r.questions || [];
  const byType = {}; qs.forEach((q) => (byType[q.type] = (byType[q.type] || 0) + 1));
  const ans = qs.filter((q) => q.answer).length;
  box.firstChild.innerHTML = `<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2 style="margin:0">${esc(r.title)}</h2><p class="hint" style="margin:4px 0 0">${esc(r.level)} ${esc(r.subject)} · ${esc(RKIND[r.kind] || r.kind)} · ${esc(r.country)} · ${qs.length} questions (${Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(', ')}) · ${ans} with answers</p></div><button class="link" id="rv-x">Close</button></div>
    ${F.sections && F.sections.length ? `<h3>Exam format${F.duration_min ? ` · ${F.duration_min} min` : ''}${F.total_marks ? ` · ${F.total_marks} marks` : ''}</h3><div class="pl-tablewrap"><table class="pl-table pl-mini"><tr><th>Section</th><th>Type</th><th>Questions</th><th>Marks each</th><th>Marks</th></tr>${F.sections.map((x) => `<tr><td>${esc(x.name)}${x.instructions ? `<small>${esc(x.instructions)}</small>` : ''}</td><td>${esc(x.type || '')}</td><td>${x.count ?? ''}</td><td>${esc(x.marks_each || '')}</td><td>${x.marks_total ?? ''}</td></tr>`).join('')}</table></div>` : ''}
    ${(P.topic_weights || []).length ? `<h3>Topics by weight</h3><div class="pl-feats">${P.topic_weights.slice(0, 15).map((t) => `<div><span>${esc(t.topic)}</span><i style="background:#E3E8F2;border-radius:4px;height:8px"><b style="display:block;height:100%;width:${Math.min(100, t.share)}%;background:var(--accent);border-radius:4px"></b></i><b>${Math.round(t.share)}%</b></div>`).join('')}</div>` : ''}
    ${P.difficulty_mix ? `<p class="hint">Difficulty: ${['easy', 'medium', 'hard'].map((k) => `${k} ${Math.round(P.difficulty_mix[k] || 0)}%`).join(' · ')}</p>` : ''}
    ${(P.command_words || []).length ? `<h3>Command words</h3><p class="hint" style="margin:0">${P.command_words.map(esc).join(' · ')}</p>` : ''}
    ${(P.style_notes || []).length ? `<h3>How questions are written</h3><ul style="margin:0;padding-left:20px;line-height:1.6;font-size:14px">${P.style_notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <details><summary style="cursor:pointer;font-weight:600;margin-top:8px">All ${qs.length} questions</summary>${qs.map((q) => `<div class="rq"><p><b>${esc(q.section ? q.section + ' · ' : '')}Q${esc(q.number)}</b> <span class="tag">${esc(q.type)}</span> ${q.marks ? `<span class="tag">${q.marks}m</span>` : ''} <span class="tag">d${q.difficulty || '?'}</span> <span class="muted">${esc(q.topic)}</span>${q.has_diagram ? ' <span class="tag warn">diagram</span>' : ''}</p><p style="white-space:pre-wrap">${esc(q.text)}</p>${q.answer ? `<p class="muted">Answer: ${esc(q.answer)}</p>` : ''}</div>`).join('')}</details>`;
  box.querySelector('#rv-x').onclick = () => box.remove();
}
