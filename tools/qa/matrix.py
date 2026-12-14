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
        first_i = 1 if steps and steps[0].get('kk') == 'sheet' and steps[0].get('tid') == tid else 0
        if mock and len(exp) == 1 and mock[0] != first_i: bad.append(f'{tid}: mock is task {mock[0] + 1}, not first (after the exam sheet)')
        # stage 3: the day before starts with My exam sheet; final revision and the day before end on a win; never for a quiz
        sheet = [i for i, x in enumerate(steps) if x.get('tid') == tid and x.get('kk') == 'sheet']
        win = [i for i, x in enumerate(steps) if x.get('tid') == tid and x.get('kk') == 'win']
        if tt != 'quiz' and stage == 'daybefore' and not sheet: bad.append(f'{tid}: day before without My exam sheet')
        if (tt == 'quiz' or stage not in ('daybefore',)) and sheet: bad.append(f'{tid}: exam sheet task outside the day before (or for a quiz)')
        if tt != 'quiz' and stage in ('final', 'daybefore') and mine and not win: bad.append(f'{tid}: {stage} night does not end on a win set')
        if win and win[0] != max(i for i, x in enumerate(steps) if x.get('tid') == tid): bad.append(f'{tid}: win set is not the last task for the test')
        if (tt == 'quiz' or stage not in ('final', 'daybefore')) and win: bad.append(f'{tid}: win set outside final revision / the day before')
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

STAGE_EN = {'before': 'Prep not started', 'early': 'Early', 'buildup': 'Build-up', 'last': 'Last stretch', 'learn': 'Learning', 'final': 'Final revision', 'daybefore': 'Day before', 'testday': 'Test day'}
STATUS_EN = {'started': 'Just started', 'ready': 'Ready', 'ontrack': 'On track', 'slightly': 'Slightly behind', 'behind': 'Behind', 'far': 'Far behind'}
MON = {m: i for i, m in enumerate(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], 1)}
OLD = ['Goal was', 'Goal is', 'That’s after the test', "That's after the test", 'Nothing done for this test yet', 'Behind the goal']
def dates(txt):  # every "<day> <Mon>" after "Ready by" / "ready by"
    out = []
    for m in re.finditer(r'(?:Ready by|ready by)\s*(\d{1,2}) ([A-Z][a-z]{2})|🚩\s*(\d{1,2}) ([A-Z][a-z]{2})', txt):
        d, mo = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        if mo in MON:
            y = NOW.year + (1 if MON[mo] < NOW.month - 1 else 0)
            out.append(datetime.datetime(y, MON[mo], int(d)))
    return out
def screens(tests, exp, R):
    bad = []; cal = {t['id']: t for t in (R['cal'] or {}).get('tests', [])}
    for t in tests:
        tid, (tt, stage, s) = t['id'], exp[t['id']]
        tdate = datetime.datetime.strptime(t['date'], '%Y-%m-%d')
        card = next((c for c in R['cards'] if t['name'] in c), '')
        sheet = (R.get('sheets') or {}).get(tid, '')
        C = cal.get(tid)
        if not card: bad.append(f'{tid}: no test card'); continue
        if stage not in ('testday', 'past'):
            want = STAGE_EN.get(stage)
            if want and want not in card and not (C and C['status'] == 'ready' and 'Ready' in card): bad.append(f'{tid} card: stage "{want}" missing')
            if want and sheet and want not in sheet and not sheet.startswith('ERROR'): bad.append(f'{tid} plan sheet: stage "{want}" missing')
        if sheet.startswith('ERROR'): bad.append(f'{tid} plan sheet: {sheet}')
        for where, txt in (('card', card), ('plan sheet', sheet)):
            for d in dates(txt):
                if d >= tdate: bad.append(f'{tid} {where}: ready-by {d:%d %b} is not before the test ({tdate:%d %b})')
            if stage != 'before':
                for o in OLD:
                    if o in txt: bad.append(f'{tid} {where}: old pace text "{o}"')
            if re.search(r'\bbehind\b', txt, re.I): bad.append(f'{tid} {where}: child sees "behind"')
        par = R.get('parent') or ''
        if par.startswith('ERROR'): bad.append(f'parent page: {par}')
        elif C and stage not in ('before', 'testday', 'past') and t['name'] in par:
            line = next((l for l in par.split('\n') if t['name'] in l), '') + ' ' + par.split(t['name'], 1)[1][:120]
            if STATUS_EN[C['status']] not in line: bad.append(f'{tid} parent page: status "{STATUS_EN[C["status"]]}" not shown')
    return bad

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, pg, errs = await child(b, now=NOW)
        n = fails = 0; out = []
        for C in cases():
            name, tests, dev, exp = C[:4]; xtra = C[4] if len(C) > 4 else {}
            errs.clear()
            R = await pg.evaluate('cfg => window.__pbScen(cfg)', {'tests': tests, 'dev': dev, 'inClass': xtra.get('inClass'), 'screens': True})
            bad = [] if 'newch' in xtra else check(name, tests, dev, exp, R, list(errs)); n += 1
            if 'newch' in xtra:
                has = any(x.get('kk') == 'learn' and 'english' in str(x.get('attr', '')) and '|u2|' in str(x.get('attr', '')) for x in R['steps'])
                if has != xtra['newch']: bad.append(f"new-chapter lesson {'missing' if xtra['newch'] else 'planned the day before'}")
                if errs: bad.append(f'page errors: {list(errs)}')
            bad += screens(tests, exp, R)
            if bad:
                fails += 1; out.append(f'✗ {name}\n    ' + '\n    '.join(bad) + '\n    plan: ' + ' | '.join(f'{(x.get("tid") or "-")}:{x["s"].split(" · ", 1)[-1][:22]}({x.get("mins")})' for x in R['steps']))
        await b.close()
    print('\n'.join(out)); print(f'\n{n} scenarios, {fails} failed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    asyncio.run(main())
