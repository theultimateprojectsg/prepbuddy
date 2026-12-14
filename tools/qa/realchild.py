# A real child working night after night (no preview statuses): the app's own plan, sets finished with the DEV
# finish-at buttons at the child's accuracy, lessons marked done, then the clock moves to the next evening.
# Checks every night against the doc's rules (matrix.check) and prints how the stage and status move.
import asyncio, sys, datetime, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from h import *
from matrix import check
NOW = datetime.datetime(2026, 12, 14, 19, 0)
MATH = 'lib-pb-p4-maths'
PROFILES = {
    'diligent': dict(rate=100, share=1.0, skip=set(), expect='never far'),     # does everything, scores full marks
    'average':  dict(rate=80,  share=1.0, skip=set()),     # does everything at 80%
    'half':     dict(rate=80,  share=0.5, skip=set(), expect='not ready'),     # does half of each night
    'skipper':  dict(rate=80,  share=1.0, skip={0, 1, 2, 3}, expect='drops then recovers'),  # does nothing for 4 nights, then everything
}
async def do_step(pg, st, rate):
    if st.get('kk') == 'learn' and st.get('chk', {}).get('u'):
        await pg.evaluate('([b,u]) => window.__pbLearn(b,u)', [st['chk']['b'], st['chk']['u']]); await pg.reload(); await pg.wait_for_timeout(4500); return 'lesson'
    attr = st.get('attr') or ''
    if '=' not in attr: return 'skip'
    k, v = attr.split('=', 1); v = v.strip('"')
    el = pg.locator(f'[{k}="{v}"]').first
    if not await el.count(): return 'no button'
    await el.evaluate('e => e.click()'); await pg.wait_for_timeout(1200)
    for _ in range(2):  # the step preview (#unGo), then a mock's time dialog
        dl = pg.locator('#unGo:visible, .cdlg-wrap button:visible:has-text("Start")')
        if await dl.count(): await dl.first.click(); await pg.wait_for_timeout(1500)
    for _ in range(30):
        if await pg.locator(f'[data-devpass="{rate}"]').count():
            await pg.click(f'[data-devpass="{rate}"]'); await pg.wait_for_timeout(1800); break
        await pg.wait_for_timeout(400)
    else:
        return 'no set'
    await pg.reload(); await pg.wait_for_timeout(4500)
    return 'done'
async def run(b, name, P, left=12, tt='unit'):
    test = {'id': 'A', 'kind': 'test', 'tt': tt, 'name': 'Maths test', 'date': ymd(NOW + datetime.timedelta(days=left)), 'subj': 'math', 'b': MATH, 'u': ['u0', 'u1'], 'at': int(NOW.timestamp() * 1000)}
    ctx, pg, errs = await child(b, seed={'sched': [test]}, now=NOW)
    await pg.evaluate("localStorage.setItem('pb.devpass','1');localStorage.setItem('pb.norush','1')")
    bad_all, log, hist = [], [], []
    for night in range(left + 1):
        day = NOW + datetime.timedelta(days=night)
        if night:
            await pg.clock.set_fixed_time(day); await pg.reload(); await pg.wait_for_timeout(5000)
        L = await pg.evaluate("JSON.parse(localStorage.getItem('prepbuddy.v2'))")
        steps = (L.get('mission') or {}).get('steps', []); cal = await pg.evaluate('window.__pbCal')
        cards = await pg.evaluate("[...document.querySelectorAll('.tqc, .tdc')].map(x=>x.innerText)")
        T = (cal or {}).get('tests', [{}])
        T = next((t for t in T if t.get('id') == 'A'), {})
        stage = T.get('stage') or ('testday' if left - night == 0 else 'past')
        bad = check(f'{name} night {night}', [test], None, {'A': (tt, stage, None)}, {'steps': steps, 'cards': cards, 'cal': cal}, list(errs))
        errs.clear()
        if bad: bad_all.append((night, bad))
        did = []
        if night not in P['skip'] and left - night > 0:
            todo = steps[: max(1, round(len(steps) * P['share']))]
            for st in todo:
                try: r = await do_step(pg, st, P['rate'])
                except Exception as e: r = 'error ' + str(e)[:60]; await pg.evaluate("location.hash='#/home'"); await pg.wait_for_timeout(1500)
                did.append((st.get('kk') or '?')[:5] + ':' + r)
        hist.append((stage, T.get('status')))
        log.append(f"  night {night:2} ({left - night:2} left) {stage:10} {T.get('status', '-'):9} test {T.get('mins', 0):3} min · plan {len(steps)} tasks · did {len(did)} {[d for d in did if not d.endswith(('done','lesson'))] or ''}")
    await ctx.close()
    # how the status should move for this child (a tutor's view)
    st = [h[1] for h in hist]; fin = [h[1] for h in hist if h[0] in ('final', 'daybefore')]
    exp = P.get('expect')
    if st and st[0] in ('behind', 'slightly'): bad_all.append(('-', [f'first night shows {st[0]}, not Just started']))
    if exp == 'never far' and 'far' in st: bad_all.append(('-', ['a child doing every task was shown Far behind']))
    if exp == 'never far' and fin and fin[-1] not in ('ready', 'ontrack'): bad_all.append(('-', [f'a child doing every task ends {fin[-1]}']))
    if exp == 'drops then recovers' and 'far' not in st[:6]: bad_all.append(('-', ['skipping 4 nights never showed Far behind']))
    # (4 nights lost on a 12-day test can honestly stay Far behind: chapter tests need separate nights)
    if exp == 'not ready' and fin and fin[-1] == 'ready': bad_all.append(('-', ['half the work, yet Ready']))
    return bad_all, log
async def main():
    names = sys.argv[1:] or list(PROFILES)
    fails = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for n in names:
            bad, log = await run(b, n, PROFILES[n])
            print(f'== {n}'); print('\n'.join(log))
            for night, x in bad: fails += 1; print(f'  ✗ night {night}: ' + '; '.join(x))
        await b.close()
    print(f'\n{len(names)} children, {fails} bad nights'); sys.exit(1 if fails else 0)
asyncio.run(main())
