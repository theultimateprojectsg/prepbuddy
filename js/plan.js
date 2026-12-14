// Tonight's plan rules (doc "Tonight's plan: every scenario and what Buddy does", decided 11–13 Dec 2026).
// Pure functions only: no DOM, no storage. app.js feeds them numbers and turns the answers into tasks.

// Test types: when prep starts and when the child should be ready (days before the test).
// Final revision runs from the ready-by date up to (not including) the day before.
export const TEST_TYPES = {
  quiz: { prep: 5, ready: 2, en: 'Quiz', zh: '小測' },
  unit: { prep: 14, ready: 4, en: 'Unit test', zh: '單元測驗' },
  term: { prep: 42, ready: 8, en: 'Term exam', zh: '期中／期末考' },
  major: { prep: 70, ready: 15, en: 'Major exam', zh: '大型考試' },
};
export const DEFAULT_TYPE = 'unit';
export const typeOf = (x) => (x && TEST_TYPES[x.tt] ? x.tt : x && x.kind === 'dict' ? 'quiz' : DEFAULT_TYPE);
// the parent can change the ready-by days per test type (Settings); prep start stays with the type
export const readyDays = (tt, custom) => Math.max(2, Math.round((custom && custom[tt]) || TEST_TYPES[tt].ready));
export const prepDays = (tt, custom) => Math.max(TEST_TYPES[tt].prep, readyDays(tt, custom) + 1);

// The stage of a test, from the number of days left (0 = test day).
// before · early · buildup · last · learn (quiz/dictation: no stages) · final · daybefore · testday · past
export function stageOf(tt, left, custom) {
  if (left < 0) return 'past';
  if (left === 0) return 'testday';
  if (left === 1) return 'daybefore';
  const R = readyDays(tt, custom), P = prepDays(tt, custom);
  if (left <= R) return 'final';
  if (left > P) return 'before';
  if (tt === 'quiz') return 'learn';
  const L = P - R, e = P - left; // nights of learning, and how many have gone
  return e < L / 2 ? 'early' : e < (3 * L) / 4 ? 'buildup' : 'last';
}
// nights left to learn before the ready-by date (tonight included); 0 once final revision has started
export const nightsToReady = (tt, left, custom) => Math.max(0, left - readyDays(tt, custom));

// The share of the night the test gets, by stage and status (the "How tonight is split" table).
const SHARE = {
  early: { ontrack: 0.25, slightly: 0.5, ready: 0.15 },
  buildup: { ontrack: 0.5, slightly: 0.75, ready: 0.25 },
  last: { ontrack: 0.75, slightly: 1, ready: 0.5 },
};
export const shareOf = (stage, status) => (SHARE[stage] ? SHARE[stage][status] ?? 1 : 1);

// The most a night can be when a test is coming: Buddy's own limit by age (not asked at setup), never lower
// than the normal minutes. The parent can set another number, or no limit ('none').
export const LIMIT_BY_BAND = { p12: 60, p34: 90, p56: 120, s13: 150, s46: 150 };
export function testLimit(band, daily, custom) {
  if (custom === 'none') return Infinity;
  const base = Number(custom) > 0 ? Number(custom) : LIMIT_BY_BAND[band] || 120;
  return Math.max(base, daily || 0);
}

// Status by minutes: the work left to be ready, spread over the nights to the ready-by date, compared with the time
// the child has. (Ready needs a second check: the mocks; see readyCheck.)
//   need: minutes a night the test needs · daily: the child's normal minutes · limit: testLimit
export function statusOf(stage, need, daily, limit) {
  if (!(need > 0)) return 'ontrack';
  if (stage === 'final' || stage === 'daybefore') return need <= limit ? (need <= daily ? 'ontrack' : 'behind') : 'far';
  const s = SHARE[stage] || SHARE.last;
  if (need <= s.ontrack * daily + 0.5) return 'ontrack';
  if (need <= s.slightly * daily + 0.5) return 'slightly';
  return need <= limit ? 'behind' : 'far';
}
// minutes a night the test needs: work left ÷ nights to the ready-by date (in final revision: nights to the day before)
export function needPerNight(workMins, tt, left, custom) {
  if (!(workMins > 0)) return 0;
  const n = nightsToReady(tt, left, custom) || Math.max(1, left - 1);
  return Math.ceil(workMins / n);
}

// 14 Dec 2026 (Philip: "what would a tutor do?"): a tutor lays the remaining sessions out on a calendar and checks they
// fit before the test. tasks: the work left in order [{u: chapter or '*' for a mock, k: kind, m: minutes}]. Night by night,
// up to `budget` minutes (the first task of a night always goes in), the way the plan sets them: a chapter's tasks in order,
// one chapter test per chapter a night and at most 2 a night, one mock a night and never two nights running.
export function packNights(tasks, budget, maxNights = 200) {
  const left = tasks.map((t, i) => ({ ...t, i })); let n = 0, first = 0, lastMock = -9;
  while (left.length && n < maxNights) {
    let used = 0, tests = 0; const blocked = new Set(), testU = new Set(), took = [];
    for (const t of left) {
      const u = t.u || '*';
      if (blocked.has(u)) continue;
      const isMock = t.k === 'mixed', isTest = t.k === 'test';
      const ok = (used === 0 || used + t.m <= budget + 5) && !(isTest && (testU.has(u) || tests >= 2)) && !(isMock && (n - lastMock < 2 || took.some((x) => x.k === 'mixed')));
      if (!ok) { blocked.add(u); if (isMock) blocked.add('*'); continue; }
      took.push(t); used += t.m; if (isTest) { tests++; testU.add(u); } if (isMock) lastMock = n;
      if (used >= budget) break;
    }
    if (!took.length) { n++; continue; } // nothing could go in tonight (a mock waiting a night): the next night
    if (n === 0) first = used;
    took.forEach((t) => left.splice(left.indexOf(t), 1)); n++;
  }
  return { nights: left.length ? Infinity : n, first };
}
// Status by fitting the work into the nights left: On track if it fits in the test's normal share of the night,
// Slightly behind with one step more, Behind if it needs extra time up to the limit, Far behind if not even that.
// Returns the status and the minutes the test needs tonight at that level.
export function statusFit(stage, tasks, nights, daily, limit) {
  if (!tasks.length) return { status: 'ontrack', need: 0 };
  const N = Math.max(1, nights), S = SHARE[stage] || null;
  const levels = S ? [['ontrack', S.ontrack * daily], ['slightly', S.slightly * daily], ['behind', limit]] : [['ontrack', daily], ['behind', limit]];
  for (const [st, b] of levels) { const P = packNights(tasks, Math.max(5, b), N + 1); if (P.nights <= N) return { status: st, need: P.first }; }
  return { status: 'far', need: packNights(tasks, limit, 1).first || limit };
}

// Tonight's minutes for the test, and the whole night's length.
export function tonight(stage, status, need, daily, limit, tt) {
  if (stage === 'testday' || stage === 'past' || stage === 'before') return { test: 0, night: daily };
  // a quiz or dictation: short practice of exactly what is tested, about 10–15 min a night; class carries on
  if (tt === 'quiz') return { test: Math.min(15, Math.max(10, need || 10)), night: daily };
  if (stage === 'final' || stage === 'daybefore') { const t = status === 'far' ? limit : Math.min(limit, Math.max(daily, need)); return { test: t, night: Math.max(daily, t) }; }
  if (status === 'far') return { test: limit, night: limit };
  if (status === 'behind') { const t = Math.min(limit, need); return { test: t, night: Math.max(daily, t) }; }
  if (stage === 'learn') return { test: Math.min(15, Math.max(10, need)), night: daily }; // quiz or dictation: a short slice; class carries on
  return { test: Math.round(shareOf(stage, status) * daily), night: daily };
}

// Steady status: On track, Slightly behind and Behind change only after 2 nights in a row; Far behind shows at once.
// prev: { s, cand, n, d } kept per test; day: the date (start of day). Returns the new record.
export function steady(prev, now, day) {
  if (!prev || !prev.s) return { s: now, cand: null, n: 0, d: day };
  if (prev.d === day) return prev; // once a night
  if (now === prev.s) return { s: now, cand: null, n: 0, d: day };
  if (now === 'far') return { s: 'far', cand: null, n: 0, d: day };
  const n = prev.cand === now ? prev.n + 1 : 1;
  return n >= 2 ? { s: now, cand: null, n: 0, d: day } : { s: prev.s, cand: now, n, d: day };
}

// The expected mark from the last 3 timed mocks (newest last): weighted 50/30/20, a range that is wider when there are
// few mocks or they jump around, then moved down 2. Example 75, 75, 95 → 76–90.
export function expectedRange(scores) {
  const s = (scores || []).filter((x) => x != null && isFinite(x)).slice(-3);
  if (!s.length) return null;
  const w = s.length === 3 ? [0.2, 0.3, 0.5] : s.length === 2 ? [0.4, 0.6] : [1];
  const mid = s.reduce((a, x, i) => a + x * w[i], 0);
  const mean = s.reduce((a, x) => a + x, 0) / s.length, sd = Math.sqrt(s.reduce((a, x) => a + (x - mean) ** 2, 0) / s.length);
  const half = Math.min(12, Math.max(3, Math.round(0.75 * sd)) + (3 - s.length) * 2);
  const lo = Math.max(0, Math.round(mid - half - 2)), hi = Math.min(100, Math.round(mid + half - 2));
  return { lo, hi, mid: Math.round(mid), n: s.length };
}
// Ready: On track by minutes AND the low end of the expected range reaches the target
export const readyCheck = (status, range, target) => status === 'ontrack' && !!range && range.lo >= target;

// Mocks: the first comes when final revision starts, or earlier once every test chapter has passed its chapter test
// 3 times; then at most every other day (every night for a target of 95%+). The day before always has a practice mock
// (not for a quiz or dictation). daysSinceMock: days since the last mock of this test (Infinity if none).
export function mockTonight(tt, stage, allPassed3, daysSinceMock, target) {
  if (tt === 'quiz') return false;
  if (stage === 'daybefore') return true;
  if (stage === 'testday' || stage === 'past' || stage === 'before') return false;
  const gap = stage === 'final' && target >= 95 ? 1 : 2;
  return (stage === 'final' || allPassed3) && daysSinceMock >= gap;
}

// 14 Dec 2026 (Philip): for the first 2 nights of a test's prep (or after it was added, if later), Behind or Slightly
// behind shows as "Just started": a tutor says "we've just started, here's the plan". The plan still gives the extra time.
// Far behind shows at once.
export const startedShown = (status, nightsIn) => (nightsIn < 2 && (status === 'behind' || status === 'slightly') ? 'started' : status);

// Plain words for the parent
export const STATUS_WORDS = {
  started: ['Just started', '剛開始'], ready: ['Ready', '準備好'], ontrack: ['On track', '進度正常'], slightly: ['Slightly behind', '稍為落後'], behind: ['Behind', '落後'], far: ['Far behind', '嚴重落後'],
};
export const STAGE_WORDS = {
  before: ['Prep not started', '未開始準備'], early: ['Early', '初段'], buildup: ['Build-up', '加強期'], last: ['Last stretch', '衝刺期'], learn: ['Learning', '學習中'],
  final: ['Final revision', '最後溫習'], daybefore: ['Day before', '考試前一天'], testday: ['Test day', '考試日'], past: ['Done', '已完成'],
};

// ---- Stage 4 (14 Dec 2026): parent cards ----
// The extra minutes a night (in 5s) that let the work left fit by the ready-by night, on top of the test-time limit.
// null when nothing up to `cap` extra is enough.
export function extraToFit(tasks, nights, limit, cap = 240) {
  if (!tasks.length) return 0;
  const N = Math.max(1, nights);
  for (let x = 5; x <= cap; x += 5) if (packNights(tasks, limit + x, N + 1).nights <= N) return x;
  return null;
}
// Saturdays and Sundays from `from` (a day start, included) up to but not including `to`.
export function weekendNights(from, to, DAY = 864e5) {
  let n = 0; for (let d = from; d < to; d += DAY) { const w = new Date(d).getDay(); if (w === 0 || w === 6) n++; } return n;
}
// The same total extra time, put on weekend nights only (in 5s).
export function weekendShare(extra, nights, wk) { return wk ? Math.ceil((extra * Math.max(1, nights)) / wk / 5) * 5 : 0; }
// A child's habits over the last week: full plan done in under 3/4 of the time (early) and started but unfinished nights.
// days: [{ done, total, mins }] for each past night with a plan; daily: the night's minutes.
export function habitOf(days, daily) {
  const early = days.filter((d) => d.total && d.done >= d.total && d.mins > 0 && d.mins < 0.75 * daily).length;
  const unf = days.filter((d) => d.total && d.done > 0 && d.done < d.total);
  const avgMin = unf.length ? Math.round(unf.reduce((a, d) => a + d.mins, 0) / unf.length) : 0;
  return { early: early >= 3, unfinished: unf.length >= 3, nUnf: unf.length, nEarly: early, stopsAt: avgMin, stopsEarly: unf.length >= 3 && avgMin > 0 && avgMin < 0.8 * daily };
}
