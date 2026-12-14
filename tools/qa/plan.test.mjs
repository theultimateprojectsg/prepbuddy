import * as P from '../../js/plan.js';
let bad = 0; const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', m, a, '!=', b); } };
// unit test: prep 14, ready 4. days left 14..5 learning (10 nights): early e<5 → left 14..10, buildup e<7.5 → 9..7, last 6..5
eq([15,14,10,9,7,6,5,4,3,2,1,0,-1].map(l=>P.stageOf('unit',l)), ['before','early','early','buildup','buildup','last','last','final','final','final','daybefore','testday','past'], 'unit stages');
// quiz: Fri dictation: Sun(5) Mon(4) Tue(3) learn, Wed(2) final, Thu(1) day before
eq([6,5,4,3,2,1,0].map(l=>P.stageOf('quiz',l)), ['before','learn','learn','learn','final','daybefore','testday'], 'quiz stages');
// term: final revision 7 days (8..2)
eq([8,2,9].map(l=>P.stageOf('term',l)), ['final','final','last'], 'term final');
eq(P.expectedRange([75,75,95]), {lo:76,hi:90,mid:85,n:3}, 'expected 76-90');
eq(P.testLimit('p12', 20), 60, 'p12 limit'); eq(P.testLimit('p12', 90), 90, 'never below daily'); eq(P.testLimit('p56',45,'none'), Infinity, 'no limit');
// status in early with 60 min: ontrack ≤15, slightly ≤30, behind ≤ limit 120, far >120
eq([10,15,20,30,31,120,121].map(n=>P.statusOf('early',n,60,120)), ['ontrack','ontrack','slightly','slightly','behind','behind','far'], 'early status');
eq(P.needPerNight(175,'unit',9), 35, '175 over 5 nights');
eq(P.tonight('early','slightly',20,60,120), {test:30,night:60}, 'slightly early 30 of 60');
eq(P.tonight('early','behind',80,60,120), {test:80,night:80}, 'behind early');
eq(P.tonight('testday','ontrack',0,60,120), {test:0,night:60}, 'test day nothing');
eq(P.tonight('learn','ontrack',12,30,90).test, 12, 'quiz learn slice');
// steady
let s = P.steady(null,'ontrack',1); s = P.steady(s,'behind',2); eq(s.s,'ontrack','1 night no change'); s = P.steady(s,'behind',3); eq(s.s,'behind','2 nights change'); s=P.steady(s,'far',4); eq(s.s,'far','far at once');
eq(P.readyCheck('ontrack',{lo:76},90), false, 'not ready'); eq(P.readyCheck('ontrack',{lo:90},90), true, 'ready');
eq([P.mockTonight('unit','early',false,9,90), P.mockTonight('unit','early',true,9,90), P.mockTonight('unit','final',false,1,90), P.mockTonight('unit','final',false,2,90), P.mockTonight('unit','final',false,1,95), P.mockTonight('quiz','daybefore',false,9,90), P.mockTonight('unit','daybefore',false,0,90), P.mockTonight('unit','testday',true,9,90)], [false,true,false,true,true,false,true,false], 'mocks');
// packing: 2 chapters, each 3 sets + 3 chapter tests, then 2 mocks
const T=[]; for (const u of ['a','b']) { for (let i=0;i<3;i++) T.push({u,k:'practise',m:13}); for (let i=0;i<3;i++) T.push({u,k:'test',m:15}); } T.push({u:'*',k:'mixed',m:40},{u:'*',k:'mixed',m:40});
const P30 = P.packNights(T, 30); console.log('nights at 30 min:', P30.nights, 'first', P30.first);
eq(P.packNights(T, 30).nights, 10, '30 min: 10 nights'); eq(P.packNights(T, 90).nights <= 8, true, 'fits in 8 nights at 90 min'); eq(P.statusFit('early', T, 8, 30, 90).status, 'behind', 'fresh 2-chapter unit test, 30 min: behind (needs extra time)');
eq(P.statusFit('early', T, 8, 30, 90).status === 'far', false, 'diligent child not far');
eq(P.statusFit('early', T, 2, 30, 90).status, 'far', '2 nights is far');
eq([P.startedShown('behind',0), P.startedShown('slightly',1), P.startedShown('behind',2), P.startedShown('far',0)], ['started','started','behind','far'], 'just started');
// stage 4: parent cards
const check = (m, c) => eq(!!c, true, m), PR = P;
{ const T = Array.from({ length: 9 }, (_, i) => ({ u: 'abc'[i % 3], k: 'practise', m: 20 }));
  { const x = PR.extraToFit(T, 2, 60); check(`extraToFit: 180 min of sets in 2 nights at 60 needs about +30–35, whole sets (${x})`, x >= 30 && x <= 35); }
  check('extraToFit: fits already → 5 or less', PR.extraToFit(T, 3, 60) <= 5);
  check('weekendNights: Mon 14 Dec → Mon 21 Dec has 2', PR.weekendNights(new Date(2026, 11, 14).getTime(), new Date(2026, 11, 21).getTime()) === 2);
  check('weekendShare: 10/night × 6 nights on 2 weekend nights = 30', PR.weekendShare(10, 6, 2) === 30);
  const H = PR.habitOf([{ done: 3, total: 3, mins: 8 }, { done: 3, total: 3, mins: 9 }, { done: 3, total: 3, mins: 10 }], 30);
  check('habitOf: 3 quick full nights = early', H.early && !H.unfinished);
  const U = PR.habitOf([{ done: 1, total: 3, mins: 10 }, { done: 2, total: 3, mins: 12 }, { done: 1, total: 3, mins: 11 }], 30);
  check('habitOf: 3 unfinished nights, stops at ~11 min', U.unfinished && U.stopsEarly && U.stopsAt === 11); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
