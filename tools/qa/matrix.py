# Every test type × stage × status (and some two-test weeks), checked against the rules in the
# "Tonight's plan" doc. Run before every deploy: python3 matrix.py  → prints FAILURES and exits 1 if any rule breaks.
import asyncio, sys, datetime, json, re
sys.path.insert(0, __import__('os').path.dirname(__file__)); from h import *

NOW = datetime.datetime(2026, 12, 14, 19, 0)
MATH, SCI = 'lib-pb-p4-maths', 'lib-pb-p4-science'
STAGE_LEFT = {
    'unit': {'before': 16, 'early': 12, 'buildup': 8, 'last': 6, 'final': 3, 'daybefore': 1, 'testday': 0},
    'quiz': {'before': 7, 'learn': 4, 'final': 2, 'daybefore': 1, 'testday': 0},
    'term': {'before': 45, 'early': 35, 'buildup': 20, 'last': 12, 'final': 5, 'daybefore': 1, 'testday': 0},
    'major': {'before': 75, 'early': 60, 'buildup': 35, 'last': 20, 'final': 10, 'daybefore': 1, 'testday': 0},
}
STATUSES = [None, 'ready', 'ontrack', 'slightly', 'behind', 'far']
NEED = {'ontrack': 5, 'slightly': 14, 'behind': 45, 'far': 400}

def test(tid, tt, left, book=MATH, name=None):
    return {'id': tid, 'kind': 'test', 'tt': tt, 'name': name or f'{tt} {tid}', 'date': ymd(NOW + datetime.timedelta(days=left)), 'subj': 'math' if book == MATH else 'sci', 'b': book, 'u': ['u0', 'u1'], 'at': int(NOW.timestamp() * 1000)}

def cases():
    for tt, st in STAGE_LEFT.items():
        for stage, left in st.items():
            for s in STATUSES:
                if s and stage in ('before', 'testday'): continue
                dev = None
                if s: dev = {'key': 'm', 'id': 'A', 'status': s, **({'need': NEED[s]} if s in NEED else {}), **({'range': {'lo': 90, 'hi': 96, 'n': 3}} if s == 'ready' else {})}
                yield (f'{tt}/{stage}/{s or "real"}', [test('A', tt, left)], dev, {'A': (tt, stage, s)})
    # two tests at once
    yield ('two: unit final + science quiz learning', [test('A', 'unit', 3), test('B', 'quiz', 4, SCI)], None, {'A': ('unit', 'final', None), 'B': ('quiz', 'learn', None)})
    yield ('two: unit day before + science term early', [test('A', 'unit', 1), test('B', 'term', 35, SCI)], None, {'A': ('unit', 'daybefore', None), 'B': ('term', 'early', None)})
    yield ('two: both on the same day (day before)', [test('A', 'unit', 1), test('B', 'unit', 1, SCI)], None, {'A': ('unit', 'daybefore', None), 'B': ('unit', 'daybefore', None)})
    yield ('exam week: maths today, science tomorrow', [test('A', 'term', 0), test('B', 'term', 1, SCI)], None, {'A': ('term', 'testday', None), 'B': ('term', 'daybefore', None)})
    # a new chapter at school (English Unit 3 started today): its lesson tonight even on a busy test night, never the day before
    for lbl, left, st, stat, want in [('final revision, behind', 3, 'final', 'behind', True), ('final revision, far behind', 3, 'final', 'far', False), ('day before', 1, 'daybefore', 'behind', False), ('far behind, early', 12, 'early', 'far', True)]:
        yield (f'new chapter at school + maths unit {lbl}', [test('A', 'unit', left)], {'key': 'm', 'id': 'A', 'status': stat, 'need': NEED[stat]}, {'A': ('unit', st, stat)}, {'inClass': {'lib-pb-p4-english': 'u2'}, 'newch': want})
    yield ("three (Philip's): english day before + science build-up + maths not started", [test('A', 'unit', 1, 'lib-pb-p4-english'), test('B', 'unit', 8, SCI), test('C', 'unit', 21)], None, {'A': ('unit', 'daybefore', None), 'B': ('unit', 'buildup', None), 'C': ('unit', 'before', None)})
    yield ('two: maths quiz day before + science unit early', [test('A', 'quiz', 1), test('B', 'unit', 12, SCI)], None, {'A': ('quiz', 'daybefore', None), 'B': ('unit', 'early', None)})

def check(name, tests, dev, exp, R, errs):
    bad = []
    steps, cards, cal = R['steps'], R['cards'], R['cal'] or {'tests': []}
    calOf = {t['id']: t for t in cal['tests']}
    mins = sum((s.get('mins') or 13) for s in steps)
    if errs: bad.append(f'page errors: {errs}')
    if not steps: bad.append('empty plan')
    big = [tid for tid, (tt, stg, s) in exp.items() if tt != 'quiz']
    for tid, (tt, stage, s) in exp.items():
        mine = [x for x in steps if x.get('tid') == tid]
        mock = [i for i, x in enumerate(steps) if x.get('tid') == tid and x.get('kk') == 'mixed']
        C = calOf.get(tid)
        if stage in ('before', 'testday', 'past'):
            if mine: bad.append(f'{tid}: {stage} but {len(mine)} task(s) for the test')
            if C and C['mins']: bad.append(f'{tid}: {stage} but {C["mins"]} test minutes')
            continue
        if not C: bad.append(f'{tid}: not planned at all'); continue
        if C['stage'] != stage: bad.append(f'{tid}: stage {C["stage"]}, expected {stage}')
        if s and C['status'] != s: bad.append(f'{tid}: status {C["status"]}, expected {s}')
        if tt == 'quiz' and mock: bad.append(f'{tid}: a quiz got a mock')
        if tt != 'quiz' and stage == 'daybefore':
            if not mock: bad.append(f'{tid}: day before without a mock')
            if any(x.get('kk') == 'learn' for x in mine): bad.append(f'{tid}: a new lesson on the day before')
        if mock and len(exp) == 1 and mock[0] != 0: bad.append(f'{tid}: mock is task {mock[0] + 1}, not first')
        if tt == 'quiz' and C['mins'] > 15: bad.append(f'{tid}: quiz gets {C["mins"]} min (max 15)')
    # class work: a quiz never stops it; final revision / day before / far behind of a big test stops it (except lessons, never the day before)
    other = [x for x in steps if not x.get('tid')]
    stopping = [tid for tid in big if exp[tid][1] in ('final', 'daybefore') or (calOf.get(tid) or {}).get('status') == 'far']
    if stopping and any(x.get('tid') for x in steps):
        extra = [x for x in other if x.get('kk') != 'learn' or any(exp[t][1] == 'daybefore' for t in stopping)]
        if extra: bad.append(f'class work on a test-only night: {[x["t"][:30] for x in extra]}')
    elif not other and sum((x.get('mins') or 13) for x in steps) + 12 <= max([t['night'] or 0 for t in cal['tests']] + [30]) and not any(exp[t][1] in ('final', 'daybefore', 'last') or (calOf.get(t) or {}).get('status') in ('behind', 'far', 'slightly', 'started') for t in big):
        bad.append('no class work, but no test needs the whole night')
    for c in cards:
        if re.search(r'\bbehind\b', c, re.I): bad.append(f'child card says behind: {c[:80]!r}')
    for tid, (tt, stage, s) in exp.items():
        if s == 'ready' and not any('Ready' in c for c in cards): bad.append(f'{tid}: Ready not shown on the card')
    tm = sum((t['mins'] or 0) for t in cal['tests']); L0 = max([t['limit'] or 0 for t in cal['tests']] + [0])
    if L0 and tm > L0: bad.append(f'tests get {tm} min together, the limit is {L0}')
    lim = max([t['night'] or 0 for t in cal['tests']] + [t['limit'] or 0 for t in cal['tests'] if t['status'] == 'far'] + [0])
    mockm = sum((x.get('mins') or 0) for x in steps if x.get('kk') == 'mixed')
    if lim and mins > lim + mockm + 25 and len(steps) > 1: bad.append(f'{mins} min planned, night is {lim} (+mock {mockm})')
    return bad

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, pg, errs = await child(b, now=NOW)
        n = fails = 0; out = []
        for C in cases():
            name, tests, dev, exp = C[:4]; xtra = C[4] if len(C) > 4 else {}
            errs.clear()
            R = await pg.evaluate('cfg => window.__pbScen(cfg)', {'tests': tests, 'dev': dev, 'inClass': xtra.get('inClass')})
            bad = [] if 'newch' in xtra else check(name, tests, dev, exp, R, list(errs)); n += 1
            if 'newch' in xtra:
                has = any(x.get('kk') == 'learn' and 'english' in str(x.get('attr', '')) and '|u2|' in str(x.get('attr', '')) for x in R['steps'])
                if has != xtra['newch']: bad.append(f"new-chapter lesson {'missing' if xtra['newch'] else 'planned the day before'}")
                if errs: bad.append(f'page errors: {list(errs)}')
            if bad:
                fails += 1; out.append(f'✗ {name}\n    ' + '\n    '.join(bad) + '\n    plan: ' + ' | '.join(f'{(x.get("tid") or "-")}:{x["s"].split(" · ", 1)[-1][:22]}({x.get("mins")})' for x in R['steps']))
        await b.close()
    print('\n'.join(out)); print(f'\n{n} scenarios, {fails} failed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    asyncio.run(main())
