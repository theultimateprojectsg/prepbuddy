// Weekly progress report: built on the student's device from the activity log, shared as a link.
// The report data travels inside the link after "#", so it is never sent to the server.

const DAY = 864e5;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function dayStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

// Minutes spent: time between answers in the same sitting (gaps over 5 min don't count), plus 1 min per sitting.
export function minutesOf(entries) {
  const ts = entries.map((e) => e.t).sort((a, b) => a - b);
  let ms = 0;
  ts.forEach((t, i) => { const gap = i ? t - ts[i - 1] : Infinity; ms += gap <= 5 * 60e3 ? gap : 60e3; });
  return Math.round(ms / 60e3);
}

function acc(entries) {
  const m = entries.reduce((s, e) => s + e.m, 0);
  return m ? Math.round(100 * entries.reduce((s, e) => s + e.g, 0) / m) : null;
}

const shortTitle = (c) => c.replace(/\s*\(part \d+ of \d+\)$/i, '');

// Build the report from the log. `stats` gives the spaced-review box per question.
export function buildReport({ log, stats, name, books, lang, ms, mk, fx, goal, exam, ts, sr, gs, un, x }) {
  const zh = lang === 'zh'; const T = (en, c) => (zh ? c : en);
  const today = dayStart(Date.now());
  const from = today - 6 * DAY, prevFrom = from - 7 * DAY;
  const week = log.filter((e) => e.t >= from);
  const prev = log.filter((e) => e.t >= prevFrom && e.t < from);

  const days = Array.from({ length: 7 }, (_, i) => {
    const d0 = from + i * DAY;
    return minutesOf(week.filter((e) => e.t >= d0 && e.t < d0 + DAY));
  });

  // chapters practised this week
  const byChapter = new Map();
  const chOf = (e) => { const k = String(e.q || '').split(':').slice(0, 2).join(':'); return (un && un[k]) || shortTitle(e.c || T('Other', '其他')); };
  for (const e of week) { const c = chOf(e); if (!byChapter.has(c)) byChapter.set(c, []); byChapter.get(c).push(e); }
  const prevBy = new Map();
  for (const e of prev) { const c = chOf(e); if (!prevBy.has(c)) prevBy.set(c, []); prevBy.get(c).push(e); }
  const chapters = [...byChapter.entries()].map(([c, es]) => [c, acc(es), es.length, (prevBy.get(c) || []).length >= 3 ? acc(prevBy.get(c)) : null])
    .sort((a, b) => b[2] - a[2]).slice(0, 8);

  // needs work: lowest chapter with 3+ answers, under 70%
  let weak = '', weakChapter = null;
  const low = chapters.filter((x) => x[2] >= 3 && x[1] < 70).sort((a, b) => a[1] - b[1])[0];
  const gainOf = (c) => { const es = byChapter.get(c), p = prevBy.get(c); return es && p && es.length >= 3 && p.length >= 3 ? { now: acc(es), was: acc(p) } : null; };
  if (low) {
    weakChapter = low[0];
    const es = byChapter.get(low[0]);
    const missed = es.filter((e) => e.g < e.m).length;
    const g = gainOf(low[0]);
    weak = T(`${low[0]}: ${missed} of ${es.length} questions not fully right` +
      (g && g.now > g.was ? `, though improving (up from ${g.was}% last week).` : '.'),
      `${low[0]}：${es.length} 題中有 ${missed} 題未完全答對` + (g && g.now > g.was ? `，但有進步（上週 ${g.was}%）。` : '。'));
  }

  // getting better: biggest gain vs last week (not the chapter that still needs work); otherwise the best chapter
  let up = '';
  let best = null;
  for (const [c] of byChapter) {
    if (c === weakChapter) continue;
    const g = gainOf(c);
    if (g && g.now > g.was && (!best || g.now - g.was > best.now - best.was)) best = { c, ...g };
  }
  if (best) up = T(`${best.c}: up from ${best.was}% to ${best.now}% since last week.`, `${best.c}：由上週 ${best.was}% 進步至 ${best.now}%。`);
  else {
    const top = chapters.filter((x) => x[2] >= 3 && x[0] !== weakChapter).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 70) up = T(`${top[0]}: ${top[1]}% correct this week.`, `${top[0]}：本週答對 ${top[1]}%。`);
  }

  // spaced review
  const reviewDays = new Set(week.filter((e) => e.k === 'spaced').map((e) => dayStart(e.t))).size;
  const longTerm = Object.values(stats || {}).filter((s) => (s.box || 0) >= 3).length;
  const lt = longTerm, rd = reviewDays;
  const rev = reviewDays || longTerm
    ? T(`Did spaced review on ${reviewDays} day${reviewDays === 1 ? '' : 's'} this week. ${longTerm} question${longTerm === 1 ? ' is' : 's are'} now remembered a week or more after first learning ${longTerm === 1 ? 'it' : 'them'}.`,
        `本週有 ${reviewDays} 日做了間隔溫習。現有 ${longTerm} 條題目在初次學習一星期或以上後仍然記得。`)
    : T('Spaced review starts the day after the first practice: questions come back so they stick.', '間隔溫習會在首次練習翌日開始：題目會再出現，幫助記牢。');

  const next = weakChapter
    ? T(`Two 15-minute sessions on ${weakChapter}, and keep up daily review.`, `為「${weakChapter}」做兩次 15 分鐘練習，並保持每日溫習。`)
    : week.length ? T('Keep up daily review, and start the next chapter.', '保持每日溫習，並開始下一章。') : T('Start with one 15-minute session on the current chapter.', '先為目前的章節做一次 15 分鐘練習。');

  // Thinking skills over the last 30 days: % of marks by question level (1 recall … 4 analyse/evaluate).
  const month = log.filter((e) => e.t >= today - 29 * DAY);
  const sk = [1, 2, 3, 4].map((l) => { const es = month.filter((e) => (e.l || 2) === l); return [acc(es), es.length]; });
  const tr = Array.from({ length: 6 }, (_, i) => { const end = today + DAY - (5 - i) * 7 * DAY; return acc(log.filter((e) => e.t >= end - 7 * DAY && e.t < end)); });
  const daysPractised = days.filter((m) => m > 0).length;
  // days in a row with practice, up to today (or yesterday)
  const pdays = new Set(log.map((e) => dayStart(e.t)));
  let st = 0; for (let d = pdays.has(today) ? today : today - DAY; pdays.has(d); d -= DAY) st++;
  const a = acc(week), pa = acc(prev);
  return {
    v: 1, u: zh ? 'zh' : 'en', n: (name || '').trim().slice(0, 30), b: (books || []).slice(0, 3), from, at: Date.now(),
    days, q: week.length, a, pa, dp: daysPractised, tr, st, pq: prev.length, pm: minutesOf(prev), mk: mk ?? null, fx: fx ?? null, lt, rd, ch: chapters, up, weak, rev, next, sk, ms: (ms || []).slice(0, 6).map(([n, p, by]) => (by === undefined ? [String(n).slice(0, 40), p] : [String(n).slice(0, 40), p, by])),
    g: goal ? { d: goal.days, m: goal.mins, met: days.filter((x) => x >= goal.mins).length } : null, ex: exam || null, ts: ts || [], sr: sr || null, gs: gs && gs.s && gs.s.length ? gs : null, ...(x ? { x } : {}),
  };
}

/* ---------- link encoding ---------- */
export function encodeReport(r) {
  const bytes = new TextEncoder().encode(JSON.stringify(r));
  let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeReport(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

/* ---------- rendering (used by the report page and the in-app preview) ---------- */
let ZH = false;
const T = (en, c) => (ZH ? c : en);
const fmtDate = (t, opts) => new Date(t).toLocaleDateString(ZH ? 'zh-HK' : 'en-GB', opts);
function hm(min) { const h = Math.floor(min / 60), m = min % 60; return ZH ? (h ? `${h} 小時 ${m} 分鐘` : `${m} 分鐘`) : (h ? `${h}h ${m}m` : `${m} min`); }

// How the week went, counting effort as well as scores:
// strong = practised most days (or scores clearly up) without practising much less than last week;
// lighter = clearly less practice than last week (time down by more than 30%).
export function weekTone(r) {
  if (!r.q) return 'none';
  const mins = (r.days || []).reduce((x, m) => x + m, 0);
  const less = r.pm !== undefined && r.pm >= 20 && mins < r.pm * 0.7;
  const better = r.a !== null && r.pa !== null && r.a - r.pa >= 5;
  const goalMissed = r.g && r.g.met < r.g.d; // with a weekly goal set, 'strong' also needs the goal met
  if (!less && !goalMissed && (r.dp >= 5 || (better && r.dp >= 3))) return 'strong';
  if (less) return 'lighter';
  if (r.dp >= 3) return 'steady';
  return 'start';
}

export function headline(r) {
  ZH = r.u === 'zh';
  const who = r.n || T('Your child', '你的子女');
  const nt = r.x && r.x.nt;
  if (nt && nt.r != null && r.q) {
    const nm = nt.n;
    if (nt.st === 'ok') return T(`${who} is on track for the ${nm}`, `${who}已準備好應付「${nm}」`);
    if (nt.st === 'close') return T(`${who} is close to ready for the ${nm}`, `${who}快要準備好應付「${nm}」`);
    if (nt.st === 'risk') return T(`${who} needs a push before the ${nm}`, `${who}在「${nm}」前需要加把勁`);
  }
  const whoMid = r.n || T('your child', '你的子女'); // inside a sentence
  const k = weekTone(r);
  if (k === 'none') return T(`${who} didn't practise this week`, `${who}本週沒有練習`);
  if (k === 'strong') return T(`${who} had a strong week`, `${who}本週表現出色`);
  if (k === 'lighter') return T(`${who} had a lighter week`, `${who}本週練習較少`);
  if (k === 'steady') return T(`${who} had a steady week`, `${who}本週表現穩定`);
  return T(`${who} made a start this week`, `${who}本週已經起步`);
}

// Weekly score as six columns: reads well on a phone and on paper.
function trendBars(r) {
  const tone = (p) => (p >= 80 ? 'good' : p >= 60 ? 'mid' : 'low');
  return `<div class="rp-wk">${r.tr.map((a, i) => `<div class="${i === 5 ? 'now' : ''}"><small>${a === null ? '–' : a + '%'}</small><i class="${a === null ? 'none' : tone(a)}" style="height:${a === null ? 4 : Math.max(6, Math.round(a * 1.1))}px"></i><span>${i === 5 ? T('This week', '本週') : fmtDate(r.from - (5 - i) * 7 * DAY, { day: 'numeric', month: 'short' })}</span></div>`).join('')}</div>`;
}

const RI = {
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5.5 1-8.5z"/>',
  up: '<path d="M4 16l5-5 4 4 7-7"/><path d="M15 8h5v5"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  bars: '<path d="M5 20V11M12 20V5M19 20v-6"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
  ring: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 9 9"/>',
  line: '<path d="M3 17l5-6 4 3 5-7 4 4"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
  memory: '<path d="M12 21a9 9 0 1 1 9-9"/><path d="M12 7v5l3 2"/><path d="M17 17l2 2 3-3"/>',
  pencil: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  repeat: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
};
const ri = (k, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RI[k]}</svg>`;

// opts.live: the same report shown live in the app's parent dashboard, with extra cards (opts.top / opts.side).
export function reportHTML(r, opts = {}) {
  ZH = r.u === 'zh';
  const who = r.n || T('Your child', '你的子女');
  const whoMid = r.n || T('your child', '你的子女'); // inside a sentence
  const range = `${fmtDate(r.from, { day: 'numeric', month: 'short' })} – ${fmtDate(r.from + 6 * DAY, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const maxMin = Math.max(30, ...r.days);
  const dayNames = Array.from({ length: 7 }, (_, i) => fmtDate(r.from + i * DAY, { weekday: 'short' }));
  const longest = r.days.indexOf(Math.max(...r.days));
  const total = r.days.reduce((s, m) => s + m, 0);
  const trendOld = r.a !== null && r.pa !== null
    ? (r.a >= r.pa ? `<em class="up">▲ ${T(`from ${r.pa}% last week`, `上週 ${r.pa}%`)}</em>` : `<em class="down">▼ ${T(`from ${r.pa}% last week`, `上週 ${r.pa}%`)}</em>`) : '';
  const tone = (p) => (p >= 80 ? 'good' : p >= 60 ? 'mid' : 'low');
  const label = (p) => (p >= 80 ? T('Strong', '強') : p >= 60 ? T('Getting there', '漸入佳境') : T('Needs work', '需加強'));
  // the chapter that needs most work (same rule as the "needs more practice" note)
  const low = (r.ch || []).filter((x) => x[2] >= 3 && x[1] < 70).sort((a, b) => a[1] - b[1])[0];
  const help = !r.q ? T(`A short routine helps most: suggest 15 minutes at the same time each day, and ask ${whoMid} to show you the app.`, `建立習慣最有用：建議每天固定時間練習 15 分鐘，並請${whoMid}示範一下這個應用程式。`)
    : low ? T(`Ask ${whoMid} to explain one idea from “${low[0]}” to you in their own words. Teaching it back is one of the best ways to learn it.`, `請${whoMid}用自己的話，向你解釋「${low[0]}」中的一個概念。把內容教給別人，是最有效的學習方法之一。`)
    : T(`Ask ${whoMid} which question was hardest this week, and praise the effort as well as the score.`, `問問${whoMid}本週哪一題最難，並稱讚他們付出的努力，而不只是分數。`);
  const stat = (ic, v, label, extra) => `<div><span class="rp-sic">${ri(ic, 16)}</span><b>${v}</b><span>${label}</span>${extra}</div>`;
  const chg = (now, was, unit) => { const d = now - was; if (!was && !now) return ''; return d === 0 ? `<em>${T('same as last week', '與上週相同')}</em>` : `<em class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}${unit} ${T('vs last week', '對比上週')}</em>`; };
  const X = r.x || null;
  const op = (t) => `<span class="rp-op">${T('Only PrepBuddy', '只有 PrepBuddy')} · ${t}</span>`;
  const subline = [r.q ? T(`Practised ${r.dp} of 7 days`, `7 日中練習了 ${r.dp} 日`) : '', X && X.mx && X.mx.length ? T(`${X.mx.length} mix-up${X.mx.length === 1 ? '' : 's'} to fix`, `${X.mx.length} 個混淆要改正`) : ''].filter(Boolean).join(' · ');
  // what PrepBuddy did this week: the work a tutor would do
  const did = X && X.dw ? [[X.dw.q, T('questions from their own textbooks', '條題目來自自己的課本')], [X.dw.w, T('written answers marked, with feedback', '條文字答案已批改並有評語')], [X.dw.mx, T(X.dw.mx === 1 ? 'mix-up found by reading their answers' : 'mix-ups found by reading their answers', '個混淆從答案中找出')],
    [X.dw.rv, T('reviews brought back just before they’d forget', '條溫習題在快忘記前再出現')], [X.dw.fx, T('mistakes fixed on a second try', '題錯題再做時改正')], [X.dw.ls, T('lessons taught by Buddy', '堂 Buddy 課堂')], [X.dw.hw, T('homework sheets helped with', '份功課得到協助')]].filter(([n]) => n > 0).slice(0, 6) : [];
  const didHTML = did.length ? `<section class="rp-card rp-did"><div class="rp-card-head"><h2>${ri('check')} ${T('What PrepBuddy did this week', 'PrepBuddy 本週做了甚麼')}</h2></div><p class="rp-sub">${T(`The work a good tutor does, every day ${whoMid} practised.`, `好導師會做的事，${whoMid}每次練習都有。`)}</p>
    <div class="rp-didg">${did.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div></section>` : '';
  // the next test, with the forecast and Buddy's plan
  const nt = X && X.nt;
  const ntHTML = nt ? (() => { const st = nt.st, lab = { ok: T('On track', '進度理想'), close: T('Close', '接近'), risk: T('Needs a push', '需要加把勁'), none: T('Not started', '未開始') }[st];
    return `<section class="rp-card rp-nt ${st}"><div class="rp-nt-h"><div><h2>${esc(nt.n)}</h2><span>${fmtDate(nt.d, { weekday: 'short', day: 'numeric', month: 'short' })} · ${nt.l === 0 ? T('today', '今天') : nt.l === 1 ? T('tomorrow', '明天') : T(`in ${nt.l} days`, `${nt.l} 日後`)}${nt.sc ? ` · ${esc(nt.sc)}` : ''}</span></div><em class="rp-pill ${st}">${lab}</em></div>
      ${nt.r != null ? `<div class="rp-ntbar"><div class="rp-ntn"><b>${nt.r}%</b><span>${T('ready now', '現在')}</span></div><div class="rp-ntt ${st}"><i style="width:${nt.r}%"></i>${nt.f != null && nt.f > nt.r ? `<em style="left:${nt.r}%;width:${nt.f - nt.r}%"></em>` : ''}<s style="left:100%"></s></div>${nt.f != null && nt.f !== nt.r ? `<div class="rp-ntn"><b class="${st}">${nt.f}%</b><span>${T('by the test', '考試時')}</span></div>` : ''}</div>
      <p>${nt.pace ? esc(nt.pace) : nt.f != null && nt.f !== nt.r ? T(`At today’s pace, ${whoMid} reaches about ${nt.f}% on test day; the goal is 100%.`, `照現時步伐，${whoMid}考試時約 ${nt.f}%；目標是 100%。`) : st === 'ok' ? T('Ready already. Short reviews keep it there.', '已經準備好，短時間溫習保持狀態。') : T('The goal is 100% by the test.', '目標：考試前達到 100%。')}${nt.pl && nt.pl.length ? ` ${T('Buddy has planned the rest:', 'Buddy 已安排好：')}` : ''}</p>` : ''}
      ${nt.pl && nt.pl.length ? `<div class="rp-plan">${nt.pl.map(([t, x]) => `<span><b>${fmtDate(t, { weekday: 'short', day: 'numeric' })}</b> · ${esc(x)}</span>`).join('')}</div>` : ''}
      ${op(T('planned from their own textbook and test date', '按自己的課本和考試日期安排'))}</section>`; })() : '';
  // what Buddy noticed
  // Buddy's findings from the Progress page, worded for parents; the older built-in notes fill in when there aren't any
  const nbs = X && X.nb && X.nb.length ? X.nb.map(([c, t, d]) => `<div class="rp-nb ${esc(c)}"><b>${esc(t)}</b>${d ? `<p>${esc(d)}</p>` : ''}</div>`) : null;
  const notes = nbs ? nbs.slice(0, 5) : [...(X && X.mx ? X.mx.map(([t, d], i) => `<div class="rp-nb red"><b>${esc(t)}</b>${d ? `<p>${esc(d)}</p>` : ''}${i === 0 ? op(T('found by reading their answers', '從答案中找出')) : ''}</div>`) : []),
    ...(X && X.hi && X.hi[0] - X.hi[1] >= 8 ? [`<div class="rp-nb green"><b>${T('Needs hints far less', '越來越少需要提示')}</b><p>${T(`${X.hi[0]}% of answers without help, up from ${X.hi[1]}% before. Working things out on their own.`, `現在 ${X.hi[0]}% 的題目不用提示，之前是 ${X.hi[1]}%。越來越能自己想通。`)}</p></div>`] : []),
    ...(r.up ? [`<div class="rp-nb green"><b>${T('Getting better', '有進步')}</b><p>${esc(r.up)}</p></div>`] : []),
    ...(r.weak ? [`<div class="rp-nb orange"><b>${T('Needs more practice', '需要多加練習')}</b><p>${esc(r.weak)}</p></div>`] : [])].slice(0, 4);
  const notHTML = notes.length ? `<section class="rp-card"><div class="rp-card-head"><h2>${ri('brain')} ${T('What Buddy noticed', 'Buddy 的觀察')}</h2></div><div class="rp-nbs">${notes.join('')}</div></section>` : '';
  // proof it's working
  const gl = { above: T(`Above ${X && X.gn}`, `高於${X && X.gn}`), meet: T(`Meeting ${X && X.gn}`, `達到${X && X.gn}`), build: T(`Building to ${X && X.gn}`, `邁向${X && X.gn}`) };
  const proof = X ? [
    ...(X.pc || []).map(([n, a, b]) => `<div class="rp-pr"><span>${T('Progress check, same chapters and level', '進度檢查（相同章節及程度）')}</span><div><b>${esc(n)}</b><em><s>${a}%</s> → <b class="${b > a ? 'good' : b < a ? 'low' : ''}">${b}%</b></em></div>${op(T('before and after at the same level', '相同程度的前後對比'))}</div>`),
    ...((X.ge || []).length ? [`<div class="rp-pr"><span>${T(`Against ${X.gn} expectations`, `與${X.gn}要求比較`)}</span>${X.ge.map(([n, k]) => `<div><b>${esc(n)}</b><em class="rp-ge ${k}">${gl[k]}</em></div>`).join('')}</div>`] : []),
    ...((X.mk || []).length ? [`<div class="rp-pr"><span>${T('School marks, before PrepBuddy → latest', '學校成績：使用 PrepBuddy 前 → 最新')}</span>${X.mk.map(([n, a, b]) => `<div><b>${esc(n)}</b><em>${a} → <b>${b}</b> <b class="${b - a >= 2 ? 'good' : b - a <= -2 ? 'low' : ''}">${b - a > 0 ? '+' : ''}${b - a}</b></em></div>`).join('')}</div>`] : []),
  ] : [];
  const proofHTML = proof.length ? `<section class="rp-card"><div class="rp-card-head"><h2>${ri('up')} ${T('Proof it’s working', '成效證明')}</h2></div><div class="rp-prs">${proof.join('')}</div></section>` : '';
  const ring = (p, size = 64) => `<span class="rp-ring ${tone(p)}" style="--p:${p};width:${size}px;height:${size}px"><b>${p}%</b></span>`;
  return `<div class="rp">
  <header class="rp-head">
    <div class="rp-brand"><span class="rp-logo"><svg width="24" height="24" viewBox="0 0 100 100" aria-hidden="true"><circle cx="53" cy="40" r="26" fill="#FFFFFF"/><path d="M27 40 H40 V73 L27 86 Z" fill="#FFFFFF"/><g transform="translate(53 40) scale(0.4118) translate(-50 -50)"><path d="M50 14 C50 9 52 6 57 5 C57 10 54 13 50 14 Z" fill="#18966A"/><path d="M50 13 V17" stroke="#18966A" stroke-width="2.5" stroke-linecap="round"/><circle cx="50" cy="50" r="34" fill="#FFE066"/><ellipse cx="29" cy="60" rx="5.5" ry="3.4" fill="#FF8F8F" opacity="0.65"/><ellipse cx="71" cy="60" rx="5.5" ry="3.4" fill="#FF8F8F" opacity="0.65"/><ellipse cx="38" cy="47" rx="6.5" ry="8" fill="#26357A"/><ellipse cx="62" cy="47" rx="6.5" ry="8" fill="#26357A"/><circle cx="40.5" cy="43.5" r="2.4" fill="#FFFFFF"/><circle cx="64.5" cy="43.5" r="2.4" fill="#FFFFFF"/><path d="M44 61 L49 66 L58 57" fill="none" stroke="#26357A" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>PrepBuddy</span><span>${opts.live ? `<i class="rp-live">●</i> ${T('Live dashboard', '即時主頁')} · ${T(`last 7 days to ${fmtDate(r.from + 6 * DAY, { day: 'numeric', month: 'short' })}`, `截至 ${fmtDate(r.from + 6 * DAY, { day: 'numeric', month: 'short' })} 的 7 日`)}` : `${r.sm ? `${T('Sample report', '報告樣本')} · ` : ''}${T('Weekly report', '每週報告')} · ${range}`}</span></div>
    <div class="rp-hero">
      <div class="rp-title">
        <h1>${esc(headline(r))}</h1>
        <p>${esc(subline || (r.b && r.b.length ? r.b.join(' · ') : T('PrepBuddy practice', 'PrepBuddy 練習')))}</p>
        ${r.g || (r.ex && r.ex.left !== null) ? `<div class="rp-chips">${r.g ? `<span class="${r.g.met >= r.g.d ? 'ok' : ''}">${ri('target', 14)} ${T(`Goal ${r.g.d} days × ${r.g.m} min: met on ${r.g.met} day${r.g.met === 1 ? '' : 's'}`, `目標每星期 ${r.g.d} 日 × ${r.g.m} 分鐘：達成 ${r.g.met} 日`)}</span>` : ''}${r.ex ? `<span>${ri('flag', 14)} ${T(`${r.ex.left} days to the exam`, `距離考試 ${r.ex.left} 日`)}</span>` : ''}</div>` : ''}
        <div class="rp-week" aria-label=""${T(`Practised ${r.dp} of 7 days`, `7 日中有 ${r.dp} 日練習`)}">${r.days.map((m, i) => `<span class="${m ? 'on' : ''}" title="${dayNames[i]}: ${m} min">${ZH ? fmtDate(r.from + i * DAY, { weekday: 'narrow' }) : dayNames[i].slice(0, 2)}</span>`).join('')}<small>${T(`${r.dp} of 7 days`, `${r.dp}/7 日`)}</small></div>
      </div>
      <div class="rp-stats">
        ${stat('check', r.q, T('questions answered', '已答題目'), r.pq !== undefined ? chg(r.q, r.pq, '') : '')}
        ${stat('clock', hm(total), T('time practising', '練習時間'), r.pm !== undefined ? chg(total, r.pm, T(' min', ' 分鐘')) : '')}
        ${stat('target', r.a === null ? '–' : r.a + '%', T('marks scored', '得分率'), r.a !== null && r.pa !== null ? chg(r.a, r.pa, T(' pts', ' 個百分點')) : '')}
        ${r.st !== undefined ? stat('flame', r.st, T(r.st === 1 ? 'day in a row' : 'days in a row', '連續練習日數'), '') : ''}
      </div>
    </div>
  </header>
  <div class="rp-grid">
    <aside class="rp-side">
      ${opts.sideTop || ''}
      ${didHTML}
      ${X ? '' : `<h2 class="rp-side-h">${T('At a glance', '重點')}</h2>
      ${r.up ? `<section class="rp-call good"><span class="rp-cic">${ri('up')}</span><div><h3>${T('Getting better', '有進步')}</h3><p>${esc(r.up)}</p></div></section>` : ''}
      ${r.weak ? `<section class="rp-call weak"><span class="rp-cic">${ri('alert')}</span><div><h3>${T('Needs more practice', '需要多加練習')}</h3><p>${esc(r.weak)}</p></div></section>` : ''}`}
      <section class="rp-call next"><span class="rp-cic">${ri('flag')}</span><div><h3>${T('Suggested for next week', '下週建議')}</h3><p>${esc(r.next)}</p></div></section>
      <section class="rp-call help"><span class="rp-cic">${ri('heart')}</span><div><h3>${T('How you can help', '家長可以怎樣幫忙')}</h3><p>${esc(help)}</p></div></section>
    </aside>
    <main class="rp-main">
      ${opts.top || ''}
      ${ntHTML}${notHTML}${proofHTML}
      ${X ? `<details class="rp-more" ${opts.live ? 'open' : ''}><summary>${T('See every chapter and chart', '查看所有章節和圖表')}</summary><div class="rp-more-b">` : ''}
      ${r.gs ? strongerHTML(r.gs, ZH) : ''}
      <section class="rp-card">
        <div class="rp-card-head"><h2>${ri('bars')} ${T('Practice this week', '本週練習')}</h2><span>${r.q ? T(`Longest: ${fmtDate(r.from + longest * DAY, { weekday: 'long' })}, ${r.days[longest]} min`, `最長：${fmtDate(r.from + longest * DAY, { weekday: 'long' })}，${r.days[longest]} 分鐘`) : T('No practice in these 7 days', '這 7 日沒有練習')}</span></div>
        <div class="rp-bars" role="img" aria-label="${T('Minutes practised each day', '每日練習分鐘')}: ${r.days.map((m, i) => `${dayNames[i]} ${m}`).join(', ')}">
          ${r.days.map((m, i) => `<div><small>${m ? m + T("'", '分') : ''}</small><i style="height:${m ? Math.max(8, Math.round(110 * m / maxMin)) : 4}px" class="${m ? '' : 'none'}"></i><span>${dayNames[i]}</span></div>`).join('')}
        </div>
      </section>
      ${r.ch.length ? `<section class="rp-card"><div class="rp-card-head"><h2>${ri('book')} ${T('Chapters practised', '練習過的章節')}</h2><span>${T('% of marks this week', '本週得分率')}</span></div>
        <div class="rp-chs">${r.ch.map(([c, p, n, was]) => `<div class="rp-ch"><div class="rp-ch-top"><span>${esc(c)}</span><b class="${tone(p)}">${p}%</b></div><div class="rp-bar ${tone(p)}"><i style="width:${p}%"></i></div><small>${label(p)} · ${T(`${n} answered`, `${n} 題`)}${was === null || was === undefined ? '' : p === was ? ` · ${T('same as last week', '與上週相同')}` : ` · <span class="${p > was ? 'cu' : 'cd'}">${p > was ? '▲' : '▼'} ${T(`from ${was}%`, `上週 ${was}%`)}</span>`}</small></div>`).join('')}</div>
      </section>` : ''}
      ${r.ms && r.ms.length ? `<section class="rp-card"><div class="rp-card-head"><h2>${ri('ring')} ${T('How ready for each subject', '各科準備程度')}</h2></div>
        <div class="rp-mast">${r.ms.map(([n, p, by]) => `<div>${ring(p)}<span>${esc(n)}${by !== undefined && r.ex ? `<small class="${tone(by)}">${by >= 85 ? T(`On track: ~${by}% by the exam`, `進度理想：考試時約 ${by}%`) : T(`At this pace: ~${by}% by the exam`, `按現時進度：考試時約 ${by}%`)}</small>` : ''}</span></div>`).join('')}</div>
        <p class="rep-note">${T('Based on how much of the book is covered, scores, reviews and chapter tests.', '根據課本涵蓋範圍、分數、溫習及章節測驗計算。')}</p></section>` : ''}
      ${(r.tr || []).filter((x) => x !== null).length >= 2 ? `<section class="rp-card"><div class="rp-card-head"><h2>${ri('line')} ${T('Score over 6 weeks', '過去 6 星期的分數')}</h2><span>${T('% of marks each week', '每週得分率')}</span></div>${trendBars(r)}</section>` : ''}
      ${r.ts && r.ts.length ? `<section class="rp-card"><div class="rp-card-head"><h2>${ri('pencil')} ${T('Tests and mock exams', '測驗及模擬考試')}</h2><span>${T('last 30 days', '過去 30 日')}</span></div>
        <div class="rp-tests">${r.ts.map(([k, title, t, p, min]) => `<div><span class="rp-tk ${k}">${k === 'test' ? T('Chapter test', '章節測驗') : k === 'mini' ? T('Mini mock', '小型模擬') : T('Mock exam', '模擬考試')}</span><span class="rp-tn">${esc(String(title).replace(/^(Chapter test|章節測驗) · /, ''))}<small>${fmtDate(t, { day: 'numeric', month: 'short' })} · ${min} ${T('min', '分鐘')}</small></span><b class="${tone(p)}">${p}%${k === 'test' ? `<small>${p >= 80 ? T('Passed', '合格') : T('Not yet', '未合格')}</small>` : ''}</b></div>`).join('')}</div></section>` : ''}
      ${r.sr ? `<section class="rp-card rp-stars"><div class="rp-card-head"><h2>⭐ ${T('Stars and rewards', '星星與獎勵')}</h2><span>${T('earned for practising', '練習賺取')}</span></div>
        <div class="rp-tiles"><div><b>${r.sr.w}</b><span>${T('stars earned this week', '本週賺取的星星')}</span></div><div><b>${r.sr.bal}</b><span>${T('stars saved up', '已儲起的星星')}</span></div></div>
        ${r.sr.b.length ? `<p><b>${T('New badges', '新徽章')}:</b> ${r.sr.b.map(esc).join(' · ')}</p>` : ''}
        ${r.sr.r.length ? `<p><b>${T('Rewards given', '已換領獎勵')}:</b> ${r.sr.r.map(esc).join(' · ')}</p>` : ''}
        <p class="rep-note">${T('Your child spends stars on rewards you set in PrepBuddy (Star shop → For parents). Each one needs your PIN.', '孩子可用星星換領你在 PrepBuddy 設定的獎勵（星星商店 → 家長專區），每次都需要你的密碼。')}</p></section>` : ''}
      ${r.bs ? `<section class="rp-card rp-basic"><h2>${ri('book')} ${T('Want the full picture?', '想看完整報告？')}</h2><p>${T('With PrepBuddy Standard, this report also shows scores for each chapter, how ready your child is for each subject, 6-week trends, tests and mock exams, and thinking skills.', '升級 PrepBuddy 標準計劃後，報告會顯示各章分數、各科準備程度、6 星期趨勢、測驗及模擬考試成績和思考能力。')}</p></section>` : ''}
      <div class="rp-two" ${r.bs ? 'hidden' : ''}>
        ${skillsHTML(r)}
        <section class="rep-card"><h2>${ri('memory')} ${T('Remembering and fixing', '記憶與改正')}</h2>
          <div class="rp-tiles">
            ${r.lt !== undefined ? `<div><span class="rp-tic g">${ri('memory', 16)}</span><b>${r.lt}</b><span>${T('questions remembered a week or more', '題記得一星期或以上')}</span></div>` : ''}
            ${r.rd !== undefined ? `<div><span class="rp-tic b">${ri('repeat', 16)}</span><b>${r.rd}</b><span>${T(r.rd === 1 ? 'day of review this week' : 'days of review this week', '日本週有溫習')}</span></div>` : ''}
            ${r.mk !== null && r.mk !== undefined ? `<div><span class="rp-tic r">${ri('pencil', 16)}</span><b>${r.mk}</b><span>${T('mistakes still to fix', '題錯題仍待改正')}</span>${r.fx ? `<em>${T(`${r.fx} fixed this week`, `本週改正 ${r.fx} 題`)}</em>` : ''}</div>` : ''}
          </div>
          ${r.lt === undefined ? `<p>${esc(r.rev)}</p>` : ''}
        </section>
      </div>
      ${X ? '</div></details>' : ''}
      ${opts.bottom || ''}
    </main>
  </div>
  ${opts.live ? '' : `<footer class="rp-foot">
    <p>${T(`Sent by ${esc(who)} on ${fmtDate(r.at, { weekday: 'short', day: 'numeric', month: 'short' })}. Every question comes from ${esc(who)}’s own textbooks; written answers are marked by AI. This report was made on ${esc(who)}’s device, and its data travels only inside this link.`,
      `由${esc(who)}於 ${fmtDate(r.at, { month: 'long', day: 'numeric', weekday: 'short' })} 傳送。題目來自${esc(who)}自己的課本；文字題由 AI 批改。`)}</p>
    <button class="rp-print" onclick="window.print()">${T('Print or save as PDF', '列印或儲存為 PDF')}</button>
  </footer>`}
  </div>`;
}

// "Getting stronger": each subject's level (1-4: the difficulty the child gets about 2 in 3 marks on) and its
// trend, which allows for questions getting harder (see progress.js). gs = { s: [[subject, level, status,
// change, since, weekly levels, books, uncertainty, answers]], fx, kt }. cls: the card class of the page.
export function strongerHTML(gs, zh, cls = 'rp-card', kid = false) {
  const was = ZH; ZH = !!zh;
  try {
    if (!gs || !gs.s || !gs.s.length) return '';
    const f1 = (x) => (x == null ? '–' : Number(x).toFixed(1));
    const mon = (k) => { try { return fmtDate(new Date(k + 'T00:00:00').getTime(), { day: 'numeric', month: 'short' }); } catch (e) { return ''; } };
    const chip = (st, ch, since) => st === 'rising' ? `<span class="gs-chip up">▲ ${T('Getting stronger', '進步中')} <b>+${f1(ch)}</b></span>`
      : st === 'dipping' ? `<span class="gs-chip down">▼ ${T('Slipping', '退步')} <b>${f1(ch)}</b></span>`
      : st === 'steady' ? `<span class="gs-chip">= ${T('Holding steady', '保持穩定')}</span>`
      : `<span class="gs-chip wait">${T('Building a picture', '收集數據中')}</span>`;
    // before a trend: an early read of the level once there are 10+ answers, and roughly when the trend will show
    const early = (n, wk) => (!n || n < 10 ? `<span class="gs-chip wait">${T('Just started', '剛開始')}</span>`
      : `<span class="gs-chip wait">${T(`Early read · trend in ~${Math.max(1, wk || 1)} wk${Math.max(1, wk || 1) > 1 ? 's' : ''}`, `初步評估 · 約 ${Math.max(1, wk || 1)} 星期後顯示走勢`)}</span>`);
    const spark = (pts) => { if (!pts || pts.length < 2) return '<svg class="gs-sp" viewBox="0 0 120 34" aria-hidden="true"></svg>';
      const X = (i) => 4 + i * 112 / (pts.length - 1), Y = (v) => 30 - (Math.max(0.5, Math.min(4.5, v)) - 0.5) / 4 * 26;
      return `<svg class="gs-sp" viewBox="0 0 120 34" aria-hidden="true"><line x1="0" x2="120" y1="${Y(2.5)}" y2="${Y(2.5)}" class="gs-mid"/><polyline points="${pts.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>${pts.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === pts.length - 1 ? 3 : 1.8}"/>`).join('')}</svg>`; };
    const ready = gs.s.filter((x) => x[2] !== 'building'), up = ready.filter((x) => x[2] === 'rising').length, started = gs.s.some((x) => x[1] != null);
    const lead = !ready.length ? (started ? T('Starting levels are in. A trend shows after about 3 weeks of practice in a subject.', '已有初步程度。每科練習約 3 星期後便會顯示走勢。')
        : T('Levels appear after about 10 questions in a subject, and a trend after about 3 weeks.', '每科完成約 10 題後會顯示程度，約 3 星期後顯示走勢。'))
      : up ? T(`Getting stronger in ${up} of ${ready.length} subject${ready.length > 1 ? 's' : ''}${kid ? '. Keep it up!' : ', even as the questions get harder.'}`, `${ready.length} 科中有 ${up} 科在進步${kid ? '，繼續加油！' : '，即使題目愈來愈難。'}`)
      : T('Holding steady so far. Steady practice on the weakest chapters is what moves the level up.', '目前保持穩定。多練習最弱的章節，程度就會提升。');
    // nothing to show yet (the child's own Progress page): one short line instead of a card of dashes
    if (kid && !started) return `<section class="${cls} gs-card gs-empty"><div class="rp-card-head"><h2>${ri('up')} ${T('Your levels', '你的程度')}</h2></div><p class="gs-lead" style="margin:0">${T('Your level in each subject shows after about 10 questions.', '每科完成約 10 題後會顯示你的程度。')}</p></section>`;
    const rows = gs.s.map(([name, lvl, st, ch, since, line, books, , n, wk, next]) => `<div class="gs-row"><div class="gs-name"><b>${esc(name)}</b><small>${st !== 'building' && since ? T(`since ${mon(since)}`, `自 ${mon(since)}`) : st === 'building' && lvl != null ? T('starting level', '初步程度') : ''}</small></div>
        ${spark(line)}<div class="gs-lvl"><b>${f1(lvl)}</b><small>${T('level', '程度')}</small></div>${st === 'building' ? early(n, wk) : chip(st, ch)}</div>
        ${next && next[0] ? (kid && next[1] ? `<button class="gs-next" data-unit="${esc(next[1])}">→ ${esc(next[0])}</button>` : `<p class="gs-next">→ ${T('Next', '下一步')}: ${esc(next[0])}</p>`) : ''}
        ${(books || []).map(([t, l, bst]) => `<div class="gs-book"><span>${esc(t)}</span><b>${f1(l)}</b><em class="${bst === 'rising' ? 'up' : bst === 'dipping' ? 'down' : ''}">${bst === 'rising' ? '▲' : bst === 'dipping' ? '▼' : bst === 'steady' ? '=' : '…'}</em></div>`).join('')}`).join('');
    const pc = (a) => (a && a[1] >= 5 ? Math.round(100 * a[0] / a[1]) + '%' : null);
    const extra = [pc(gs.fx) ? T(`Mistakes fixed on a retry: <b>${pc(gs.fx)}</b>`, `重做時改正錯題：<b>${pc(gs.fx)}</b>`) : '', pc(gs.kt) ? T(`Remembered a week or more later: <b>${pc(gs.kt)}</b>`, `一星期後仍記得：<b>${pc(gs.kt)}</b>`) : ''].filter(Boolean);
    return `<section class="${cls} gs-card"><div class="rp-card-head"><h2>${ri('up')} ${T(kid ? 'Your levels' : 'Getting stronger?', kid ? '你的程度' : '有進步嗎？')}</h2><span>${T('level 1–4, allowing for harder questions', '程度 1–4，已計及題目難度')}</span></div>
      <p class="gs-lead">${lead}</p><div class="gs-rows">${rows}</div>
      ${extra.length ? `<p class="gs-extra">${extra.join(' · ')}</p>` : ''}
      <p class="rep-note">${kid ? T('Questions get harder as you improve, so your % can stay the same while you get stronger. Your level is the difficulty you get about 2 in 3 right, from first tries only.', '你進步時題目會愈來愈難，所以得分率可能不變，但你其實在進步。「程度」是你大約答對三分之二的題目難度，只計第一次作答。') : T('Questions get harder as your child improves, so the % of marks can stay the same while they get stronger. Level is the difficulty they get about 2 in 3 right, from first tries only: 60% on harder questions is a higher level than 70% on easier ones. A trend is only called once it’s clear.', '孩子進步時題目會愈來愈難，所以得分率可能不變，但實力其實在提升。「程度」是孩子大約答對三分之二的題目難度，只計第一次作答：難題答對六成，比易題答對七成的程度更高。只有走勢明顯時才會顯示進步或退步。')}</p></section>`;
  } finally { ZH = was; }
}

// Shared by the report and the in-app progress screen.
export const SKILL_NAMES = { en: ['Remembering facts', 'Understanding', 'Using it', 'Thinking it through'], zh: ['記憶事實', '理解', '應用', '深入思考'] };
export function skillsHTML(r, zhOverride) {
  if (zhOverride !== undefined) ZH = zhOverride;
  const sk = r.sk || [];
  if (!sk.some(([, n]) => n >= 3)) return '';
  const names = SKILL_NAMES[ZH ? 'zh' : 'en'];
  const rated = sk.map(([a, n], i) => ({ a, n, i })).filter((x) => x.n >= 3 && x.a !== null);
  const best = rated.slice().sort((x, y) => y.a - x.a)[0], worst = rated.slice().sort((x, y) => x.a - y.a)[0];
  const insight = best && worst && best.i !== worst.i && best.a - worst.a >= 15
    ? T(`Best at ${names[best.i].toLowerCase()} (${best.a}%). ${names[worst.i]} needs the most work (${worst.a}%).`,
        `最擅長「${names[best.i]}」（${best.a}%）；「${names[worst.i]}」最需要加強（${worst.a}%）。`)
    : T('Skills are fairly even across question types.', '各類題型的表現大致平均。');
  return `<section class="rep-card"><h2>${ri('brain')} ${T('Question types (last 30 days)', '題型表現（過去 30 日）')}</h2>
    ${sk.map(([a, n], i) => n ? `<div class="rep-ch"><div><span>${names[i]}</span><b class="${a >= 70 ? 'ok' : 'warn'}">${a}%</b></div><div class="rep-bar ${a >= 70 ? 'ok' : 'warn'}"><i style="width:${a}%"></i></div></div>` : '').join('')}
    <p class="rep-note">${insight}</p></section>`;
}

export const REPORT_CSS = `
.rp-op{display:inline-block;align-self:flex-start;font-size:11.5px;font-weight:600;color:#26357A;border:1px solid #C9D1EE;border-radius:999px;padding:3px 9px;margin-top:8px;background:#fff}
.rp-sub{margin:-4px 0 10px;font-size:13px;color:#5A6380}
.rp-didg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.rp-didg div{background:#F6F7FB;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}.rp-didg b{font-size:22px;color:#1E2A5A}.rp-didg span{font-size:12.5px;color:#3F4868;line-height:1.35}
.rp-nt{border-width:1px}.rp-nt.close{border-color:#F2C99C}.rp-nt.risk{border-color:#F3B4AC}.rp-nt.ok{border-color:#BFE3D2}
.rp-nt-h{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px}.rp-nt-h h2{margin:0;font-size:18px}.rp-nt-h span{font-size:13px;color:#5A6380}
.rp-pill{font-style:normal;font-size:12px;font-weight:600;border-radius:999px;padding:4px 10px;white-space:nowrap;background:#EEF1FB;color:#26357A}.rp-pill.ok{background:#D3F0E2;color:#0E6E4D}.rp-pill.close{background:#FFE3C4;color:#8A3A10}.rp-pill.risk{background:#FBD9D4;color:#B22A1E}
.rp-ntbar{display:flex;align-items:center;gap:10px}.rp-ntn{display:flex;flex-direction:column;align-items:center}.rp-ntn b{font-size:24px;line-height:1}.rp-ntn b.ok{color:#0E6E4D}.rp-ntn b.close{color:#8A3A10}.rp-ntn b.risk{color:#B22A1E}.rp-ntn span{font-size:11px;color:#5A6380}
.rp-ntt{flex:1;position:relative;height:10px;border-radius:999px;background:#E9ECF3}.rp-ntt i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:#26357A}.rp-ntt.ok i{background:#18966A}.rp-ntt.close i{background:#E8891C}.rp-ntt.risk i{background:#D93A2B}
.rp-ntt em{position:absolute;top:0;bottom:0;background:repeating-linear-gradient(90deg,rgba(30,42,90,.25) 0 5px,transparent 5px 8px)}.rp-ntt s{position:absolute;top:-5px;width:2px;height:20px;background:#1E2A5A}
.rp-nt p{margin:12px 0 8px;font-size:14px;line-height:1.5;color:#3F4868}
.rp-plan{display:flex;flex-direction:column;gap:5px;font-size:13.5px;color:#3F4868}.rp-plan b{color:#1E2A5A}
.rp-nbs{display:flex;flex-direction:column;gap:8px}.rp-nb{border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:4px;background:#F6F7FB}.rp-nb.red{background:#FFF5F4}.rp-nb.green{background:#F3FBF7}.rp-nb.orange{background:#FFF8EE}
.rp-nb>b{font-size:15px}.rp-nb p{margin:0;font-size:13.5px;line-height:1.5;color:#3F4868}
.rp-prs{display:flex;flex-direction:column;gap:12px}.rp-pr{display:flex;flex-direction:column;gap:6px;padding-bottom:12px;border-bottom:1px solid #EEF1F6}.rp-pr:last-child{border-bottom:0;padding-bottom:0}
.rp-pr>span{font-size:13px;color:#5A6380}.rp-pr>div{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px}.rp-pr em{font-style:normal;white-space:nowrap}.rp-pr s{text-decoration:none;color:#5A6380}
.rp-pr b.good{color:#0E6E4D}.rp-pr b.low{color:#B22A1E}.rp-ge{font-size:12px;font-weight:600;border-radius:999px;padding:3px 10px;background:#EEF1FB;color:#26357A}.rp-ge.above{background:#E5F5EE;color:#0E6E4D}.rp-ge.build{background:#FFF1E0;color:#8A3A10}
.rp-more{margin-top:4px}.rp-more>summary{list-style:none;cursor:pointer;font-weight:600;font-size:15px;color:#26357A;background:#fff;border:1px solid #DCE2EE;border-radius:12px;padding:12px 16px;display:flex;justify-content:space-between}
.rp-more>summary::after{content:'▾'}.rp-more[open]>summary::after{content:'▴'}.rp-more>summary::-webkit-details-marker{display:none}
.rp-more-b{display:flex;flex-direction:column;gap:16px;margin-top:16px}
@media print{.rp-more>summary{display:none}.rp-more-b{display:flex!important}}
.rp-print.rp-wa{background:#26357A;color:#fff;border-color:#26357A;margin-right:8px}@media print{.rp-wa{display:none}}

.rep-card{background:#fff;border:1px solid #DCE2EE;border-radius:16px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.rep-card h2{margin:0;font-size:15px;color:#1E2A5A}.rep-card p{margin:0;font-size:14px;line-height:1.55;color:#3F4868}
.rep-note{font-size:13px!important;color:#5A6380!important;line-height:1.5}
.rep-ch{display:flex;flex-direction:column;gap:6px}
.rep-ch>div:first-child{display:flex;justify-content:space-between;gap:12px;font-size:14px;color:#1E2A5A}
.rep-ch b{font-size:13px;white-space:nowrap}.rep-ch b.ok{color:#0E6E4D}.rep-ch b.warn{color:#B4531A}
.rep-ch small{font-size:12px;color:#7A829C}
.rep-bar{height:8px;border-radius:4px;background:#EEF1F6;overflow:hidden}.rep-bar i{display:block;height:100%;background:#18966A}.rep-bar.warn i{background:#E07A2E}
/* the weekly report page */
.rp{--ink:#1E2A5A;--accent:#26357A;--muted:#5A6380;--line:#DCE2EE;--good:#18966A;--mid:#26357A;--low:#E07A2E;color:var(--ink);font-family:'Lexend',system-ui,-apple-system,'PingFang HK','PingFang TC','Microsoft JhengHei','Noto Sans TC',sans-serif}
.rp-live{font-style:normal;color:#7FE0B5;margin-right:2px}
.rp-today{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.rp-today div{background:#F7F8FB;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}.rp-today b{font-size:20px}.rp-today span{font-size:12px;color:var(--muted)}.rp-today .warn b{color:#B4531A}
.rp-up{display:flex;flex-direction:column;gap:10px}.rp-up>div{display:flex;align-items:center;gap:12px}.rp-cal{flex:none;width:46px;height:50px;border-radius:12px;border:1.5px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:center}.rp-cal b{font-size:18px;line-height:1}.rp-cal small{font-size:10.5px;color:var(--muted);text-transform:uppercase}.rp-cal.soon{border-color:#E0A12F;background:#FFF6E0}
.rp-ut{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:14px}.rp-ut small{font-size:12.5px;color:var(--muted)}.rp-ut small.rp-pace{color:#8A4B14;line-height:1.4;margin-top:2px}.rp-ut small.rp-pace.ok{color:#0E6E4D}.rp-up b.good{color:#0E6E4D}.rp-up b.mid{color:var(--accent)}.rp-up b.low{color:#B4531A}
.rp-feed{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}.rp-feed li{display:flex;gap:10px;font-size:14px;line-height:1.4}.rp-feed li small{display:block;font-size:12px;color:var(--muted)}.rp-fi{flex:none;width:26px;height:26px;border-radius:8px;background:#EEF1FB;color:var(--accent);display:grid;place-items:center}
.rp-head{background:var(--ink);color:#fff;padding:20px 20px 24px;display:flex;flex-direction:column;gap:18px}
.rp-brand{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;font-size:13px;color:#C9D0EA}
.rp-logo{font-weight:700;font-size:16px;color:#fff;display:inline-flex;align-items:center;gap:6px}
.rp-hero{display:flex;flex-direction:column;gap:18px}
.rp-title{display:flex;flex-direction:column;gap:8px}
.rp-title h1{margin:0;font-size:27px;line-height:1.2;font-weight:700}
.rp-title p{margin:0;font-size:14px;color:#DDE2F3;line-height:1.5}
.rp-week{display:flex;gap:6px;align-items:center;margin-top:4px;flex-wrap:wrap}
.rp-week span{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:600;background:rgba(255,255,255,.1);color:#AEB7DA}
.rp-week span.on{background:#FFE066;color:var(--ink)}
.rp-week small{margin-left:6px;font-size:13px;color:#DDE2F3}
.rp-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.rp-stats div{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:3px}
.rp-stats b{font-size:21px;font-weight:700;line-height:1.1;white-space:nowrap}.rp-stats span{font-size:12px;color:#C9D0EA}
.rp-basic{background:#FFF8E1;border-color:#F4D27A}.rp-basic p{margin:6px 0 0;line-height:1.55}.rp-two[hidden]{display:none}
.rp-stats em{font-style:normal;font-size:12px;font-weight:600}.rp-stats em.up{color:#7FE0B5}.rp-stats em.down{color:#FFB98A}
.rp-grid{display:flex;flex-direction:column;gap:16px;padding:18px 16px}
.rp-main{display:flex;flex-direction:column;gap:16px}
.rp-side{display:flex;flex-direction:column;gap:12px}
.rp-call{border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:6px;border:1px solid transparent}
.rp-call h3{margin:0;font-size:13px;font-weight:700}
.rp-call p{margin:0;font-size:15px;line-height:1.5}
.rp-call.good{background:#E5F5EE}.rp-call.good h3{color:#0E6E4D}
.rp-call.weak{background:#FFF1E6}.rp-call.weak h3{color:#B4531A}
.rp-call.next{background:#fff;border-color:var(--accent);border-width:2px}.rp-call.next h3{color:var(--accent)}
.rp-call.help{background:#FFF8D6}.rp-call.help h3{color:#7A5B00}
.rp-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px 18px;display:flex;flex-direction:column;gap:14px}
.rp-card-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
.gs-lead{margin:4px 0 8px;font-size:14.5px}.gs-rows{display:flex;flex-direction:column}
.gs-row{display:grid;grid-template-columns:minmax(90px,1.2fr) 120px 52px minmax(120px,auto);gap:12px;align-items:center;padding:9px 0;border-top:1px solid #EEF1F6}
.gs-name b{display:block;font-size:14.5px}.gs-name small{color:#6B7591;font-size:12px}
.gs-sp{width:120px;height:34px}.gs-sp polyline{fill:none;stroke:#2C3E8F;stroke-width:2;stroke-linejoin:round}.gs-sp circle{fill:#2C3E8F}.gs-sp .gs-mid{stroke:#E3E7F2;stroke-dasharray:3 3}
.gs-lvl{text-align:center}.gs-lvl b{display:block;font-size:20px;line-height:1.1}.gs-lvl small{font-size:11px;color:#6B7591}
.gs-chip{justify-self:end;font-size:12.5px;font-weight:600;padding:4px 10px;border-radius:999px;background:#EEF1F8;color:#3B4668;white-space:nowrap}.gs-chip.up{background:#E3F5EA;color:#14804A}.gs-chip.down{background:#FDEEE3;color:#B4531A}.gs-chip.wait{background:#F4F5F9;color:#6B7591;font-weight:500}
.gs-book{display:grid;grid-template-columns:1fr 52px 20px;gap:12px;padding:3px 0 6px 14px;font-size:13px;color:#4A5370}.gs-book b{text-align:center}.gs-book em{font-style:normal;text-align:center}.gs-book em.up{color:#14804A}.gs-book em.down{color:#B4531A}
.gs-extra{font-size:13px;color:#4A5370;margin:8px 0 0}
.gs-next{display:block;width:100%;text-align:left;margin:0 0 6px;padding:7px 12px;border-radius:10px;background:#F4F6FC;border:0;font:inherit;font-size:13.5px;color:#2C3E8F}button.gs-next{cursor:pointer;font-weight:600}button.gs-next:hover{background:#E9EDFA}
@media (max-width:560px){.gs-row{grid-template-columns:1fr auto;row-gap:4px}.gs-sp{grid-column:1;grid-row:2;width:100%}.gs-chip{grid-column:2;grid-row:2;justify-self:end}.gs-lvl{grid-column:2;grid-row:1}}
.rp-card p{margin:0}.rp-card-head h2{margin:0;font-size:16px}.rp-card-head span{font-size:12.5px;color:var(--muted)}
.rp-bars{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;align-items:end;height:150px}
.rp-bars div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;height:100%}
.rp-bars i{display:block;width:min(36px,70%);border-radius:8px 8px 3px 3px;background:var(--accent)}.rp-bars i.none{background:#E3E8F1;border-radius:2px}
.rp-bars span{font-size:12px;color:var(--muted)}.rp-bars small{font-size:11px;color:var(--muted);min-height:14px}
.rp-chs{display:flex;flex-direction:column;gap:14px}
.rp-ch{display:flex;flex-direction:column;gap:6px}
.rp-ch-top{display:flex;justify-content:space-between;gap:12px;font-size:14px}
.rp-ch-top b{font-size:14px}.rp-ch-top b.good{color:#0E6E4D}.rp-ch-top b.mid{color:var(--accent)}.rp-ch-top b.low{color:#B4531A}
.rp-ch small{font-size:12px;color:#7A829C}
.rp-bar{height:10px;border-radius:5px;background:#EEF1F6;overflow:hidden}.rp-bar i{display:block;height:100%;border-radius:5px}
.rp-bar.good i{background:var(--good)}.rp-bar.mid i{background:var(--accent)}.rp-bar.low i{background:var(--low)}
.rp-mast{display:flex;flex-wrap:wrap;gap:18px}
.rp-mast div{display:flex;align-items:center;gap:12px;font-size:14px;font-weight:600;min-width:160px}
.rp-ring{--c:var(--low);flex:none;border-radius:50%;background:conic-gradient(var(--c) calc(var(--p)*1%),#E9ECF4 0);display:grid;place-items:center}
.rp-ring.good{--c:var(--good)}.rp-ring.mid{--c:var(--accent)}
.rp-ring b{width:calc(100% - 14px);height:calc(100% - 14px);border-radius:50%;background:#fff;display:grid;place-items:center;font-size:14px}
.rp-two{display:grid;grid-template-columns:1fr;gap:16px;align-items:start}
.rp-card-head h2,.rep-card h2{display:flex;align-items:center;gap:8px}.rp-card-head h2 svg,.rep-card h2 svg{color:#26357A;flex:none}
.rp-stats>div{position:relative}.rp-sic{width:28px;height:28px;border-radius:9px;background:rgba(255,255,255,.12);display:grid;place-items:center;color:#FFE066;margin-bottom:4px}
.rp-side-h{margin:0 0 2px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5A6380}
.rp-call{flex-direction:row!important;gap:12px!important;align-items:flex-start}.rp-call>div{display:flex;flex-direction:column;gap:4px;min-width:0}
.rp-cic{flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(255,255,255,.7)}
.rp-call.good .rp-cic{color:#0E6E4D}.rp-call.weak .rp-cic{color:#B4531A}.rp-call.next .rp-cic{color:#26357A;background:#E8EDFB}.rp-call.help .rp-cic{color:#B07A00}
.rp-ch small .cu{color:#0E6E4D;font-weight:600}.rp-ch small .cd{color:#B4531A;font-weight:600}
.rp-wk{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:end;height:150px}
.rp-wk div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;height:100%}
.rp-wk i{display:block;width:min(40px,72%);border-radius:8px 8px 3px 3px;background:var(--accent)}
.rp-wk i.good{background:var(--good)}.rp-wk i.low{background:var(--low)}.rp-wk i.none{background:#E3E8F1;border-radius:2px}
.rp-wk small{font-size:12.5px;font-weight:700;color:var(--ink)}.rp-wk span{font-size:11.5px;color:var(--muted);text-align:center;white-space:nowrap}
.rp-wk .now span{font-weight:700;color:var(--ink)}.rp-wk div:not(.now) i{opacity:.55}
.rp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.rp-tiles>div{border:1px solid #E6E9F0;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:3px}
.rp-tiles b{font-size:24px;line-height:1.1}.rp-tiles span{font-size:12.5px;color:var(--muted);line-height:1.35}.rp-tiles em{font-style:normal;font-size:12px;font-weight:600;color:#0E6E4D}
.rp-tic{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;margin-bottom:4px}.rp-tic.g{background:#E3F4EC;color:#0E6E4D}.rp-tic.b{background:#E8EDFB;color:#26357A}.rp-tic.r{background:#FDECEA;color:#C23B2C}
.rp-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:2px}.rp-chips span{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.1);color:#E6E9F7}.rp-chips span.ok{background:#FFE066;color:#1E2A5A}
.rp-mast span{display:flex;flex-direction:column;gap:2px}.rp-mast small{font-size:12px;font-weight:600}.rp-mast small.good{color:#0E6E4D}.rp-mast small.mid{color:#26357A}.rp-mast small.low{color:#B4531A}
.rp-tests{display:flex;flex-direction:column}.rp-tests>div{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #EEF1F6}.rp-tests>div:first-child{border-top:none;padding-top:0}
.rp-tk{flex:none;font-size:11px;font-weight:700;padding:4px 8px;border-radius:8px;background:#E8EDFB;color:#26357A}.rp-tk.test{background:#F1E9FB;color:#7A3FC4}.rp-tk.mini{background:#FFF0E0;color:#B05A0E}
.rp-tn{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:14px}.rp-tn small{font-size:12px;color:var(--muted)}
.rp-tests b{font-size:16px;display:flex;flex-direction:column;align-items:flex-end}.rp-tests b small{font-size:11px;font-weight:600}.rp-tests b.good{color:#0E6E4D}.rp-tests b.mid{color:#26357A}.rp-tests b.low{color:#B4531A}
.rp-foot{padding:0 16px 24px;display:flex;flex-direction:column;gap:12px}
.rp-foot p{margin:0;font-size:12px;line-height:1.55;color:var(--muted)}
.rp-print{align-self:flex-start;border:1.5px solid var(--line);background:#fff;color:var(--ink);font:600 14px 'Lexend',system-ui,sans-serif;border-radius:12px;padding:10px 16px;cursor:pointer;white-space:nowrap;flex:none}
@media (min-width:900px){
  .rp-head{padding:28px 40px 34px}
  .rp-hero{flex-direction:row;align-items:flex-end;justify-content:space-between;gap:32px}
  .rp-title h1{font-size:34px}
  .rp-stats{min-width:560px;grid-template-columns:repeat(4,minmax(0,1fr))}
  .rp-stats b{font-size:28px}
  .rp-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:22px;padding:26px 40px;align-items:start}
  .rp-side{grid-column:2;grid-row:1;position:sticky;top:20px}
  .rp-main{grid-column:1;grid-row:1}
  .rp-chs{display:grid;grid-template-columns:1fr 1fr;gap:16px 28px}
  .rp-two{grid-template-columns:1fr 1fr}
  .rp-foot{padding:0 40px 36px;flex-direction:row;justify-content:space-between;align-items:flex-start;gap:24px}
}
@media print{
  .rp-print{display:none}
  .rp-head,.rp-week span.on,.rp-call,.rp-bar i,.rp-bars i,.rp-wk i,.rp-ring,.rp-tic,.rp-cic,.rp-sic{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .rp-side{position:static}
  .rp-card,.rp-call{break-inside:avoid}
}
`;
