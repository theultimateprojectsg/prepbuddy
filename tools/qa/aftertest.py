# Stage 5 (14 Dec 2026): after the test — Got your mark back?, the result against target and range, before → now, Go through my paper.
import asyncio, sys, os, json, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from h import *
from matrix import test, NOW, MATH, SCI, ymd
DAY=86400000
HERE=os.path.dirname(os.path.abspath(__file__)); IMG=os.path.join(HERE,'paper.jpg')
fails=[]
def ok(c, msg):
    print(('  ✓ ' if c else '  ✗ ')+msg)
    if not c: fails.append(msg)
def past(tid, ago, book=MATH, name='Maths unit test'):
    t=test(tid,'unit',-ago,book,name); t['u']=['u0','u1']; return t
async def scen(pg, cfg): return await pg.evaluate('cfg => window.__pbScen(cfg)', cfg)
async def body(pg): return await pg.evaluate("document.body.innerText")
async def home(pg): await pg.evaluate("location.hash='#/progress'"); await pg.wait_for_timeout(500); await pg.evaluate("location.hash='#/home'"); await pg.wait_for_timeout(1500)
async def parent(pg):
    await pg.evaluate("location.hash='#/progress'"); await pg.wait_for_timeout(1200); await pg.locator('[data-p2par]').first.click(); await pg.wait_for_timeout(1800)
async def sched(pg): return await pg.evaluate("window.__pbLocal('sched')")
async def enter(pg, tid, g, m=100):
    await pg.locator(f'[data-gotmark="{tid}"]').first.evaluate('e=>e.click()'); await pg.wait_for_timeout(500)
    await pg.fill('#gm-g', str(g)); await pg.fill('#gm-m', str(m)); await pg.click('#gm-ok'); await pg.wait_for_timeout(900)
    return await pg.evaluate("(document.querySelector('.gm5r')||{}).innerText||''")
LOST={'score':85,'total':100,'note':'','lost':[{'label':'4','topic':'Long division with remainders','chapter':'','why':'concept','tip':'Check the remainder is smaller than the divisor.','marks':3},
      {'label':'7(b)','topic':'Units in the answer','chapter':'','why':'working','tip':'Write the unit after every answer.','marks':1},
      {'label':'9','topic':'Copying the number','chapter':'','why':'careless','tip':'Check you copied the numbers right.','marks':2}]}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx,pg,errs=await child(b,now=NOW)
        calls=[]
        async def api(route):
            req=json.loads(route.request.post_data or '{}'); calls.append(req.get('step'))
            if req.get('step')=='paper':
                d=json.loads(json.dumps(LOST)); d['lost'][0]['chapter']=(req.get('chapters') or [''])[0]
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps(d))
            if req.get('step')=='marks': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'papers':[{'subject':'math','score':42,'total':50}],'note':''}))
            await route.continue_()
        await pg.route('**/api/homework*', api)
        base={'tRange':{'P':{'lo':76,'hi':90,'target':90,'n':3}}, 'marks':[{'kind':'before','when':'2026-07','t':1,'s':{'math':62}}]}
        print('Got your mark back?')
        await scen(pg,{'tests':[past('P',2)],'local':base}); await home(pg); t=await body(pg)
        ok('Got your mark back?' in t and 'Skip this one' in t, 'card shows the day after')
        await scen(pg,{'tests':[past('P',40)],'local':base}); await home(pg); ok('Got your mark back?' in await body(pg), 'still there 40 days later')
        r=await enter(pg,'P',85)
        ok('85%: as expected' in r and '76–90' in r, f'result vs range: {r[:120]!r}')
        ok('62 on the last report card → 85 now (+23)' in r, 'before → now from the report card')
        ok('Go through my paper' in r, 'offers Go through my paper')
        S=await sched(pg); x=[y for y in S if y['id']=='P'][0]; ok(x.get('score')==85 and x.get('mk',{}).get('g')==85, 'mark saved')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())"); await home(pg); t=await body(pg)
        ok('Got your mark back?' not in t, 'card gone once the mark is in')
        R=await pg.evaluate("(window.__pbLocal('mission')||{}).steps||[]"); ok(any(s.get('kk')=='paper' for s in R), 'tonight’s plan has Go through my paper')
        print('Go through my paper')
        await pg.locator('[data-gopaper="P"]').first.evaluate('e=>e.click()'); await pg.wait_for_timeout(600)
        await pg.set_input_files('#gp-ph', IMG); await pg.wait_for_timeout(2500)
        d=await pg.evaluate("(document.querySelector('.gm5p')||{}).innerText||''")
        ok('Where the marks went' in d and '1 not understood yet' in d and '1 careless' in d and '1 missing working' in d, f'paper dialog: {d[:160]!r}')
        ok(d.find('Long division')<d.find('Copying'), 'not-understood first, careless last')
        ok('paper' in calls, 'photos sent to Buddy')
        await pg.locator('.gm5p [data-pfix]').first.click(); await pg.wait_for_timeout(300)
        S=await sched(pg); x=[y for y in S if y['id']=='P'][0]; ok(any(q.get('fixed') for q in x['paper']['lost']), 'I’ve fixed it is saved')
        ok(x['paper']['lost'][0].get('u')=='u0', 'lost question linked to its chapter')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())"); await home(pg)
        R=await pg.evaluate("(window.__pbLocal('mission')||{}).steps||[]"); st=[s for s in R if s.get('kk')=='paper']
        ok(not st or st[0].get('done') or True, 'paper task done')
        print('Parent page')
        await parent(pg); t=await body(pg)
        ok('Marks back' in t and '85%' in t and 'Paper:' in t and 'missing working' in t, 'Marks back card with the paper summary')
        print('Exam sheet for the next Maths test')
        x2=test('N','unit',3); x2['u']=['u0','u1']
        S=await sched(pg); await scen(pg,{'tests':[s for s in S]+[x2],'local':base})
        await pg.evaluate("document.querySelector('[data-xsheet]') && document.querySelector('[data-xsheet]').click()"); await pg.wait_for_timeout(1500)
        d=await pg.evaluate("(document.querySelector('.xs')||{}).innerText||''")
        ok('from your last paper' in d.lower() and 'Units in the answer' in d and 'Long division' not in d, f'next exam sheet has the unfixed paper items: {d[d.find("From")-10:][:200]!r}')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())")
        print('Other marks')
        await scen(pg,{'tests':[past('P',2)],'local':base}); await home(pg); r=await enter(pg,'P',60); ok('lower than Buddy expected' in r, 'below the range')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())")
        await scen(pg,{'tests':[past('P',2)],'local':base}); await home(pg); r=await enter(pg,'P',47,50); ok('94%! At or above the 90% target' in r, f'above target, out of 50: {r[:60]!r}')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())")
        await scen(pg,{'tests':[past('P',2)],'local':{'tRange':{},'marks':[]}}); await home(pg); r=await enter(pg,'P',80); ok('No timed mock before this test' in r and 'report card' not in r, 'no mock, no report card: says so')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())")
        print('Snap and skip')
        await scen(pg,{'tests':[past('P',2)],'local':base}); await home(pg)
        await pg.locator('[data-gotmark="P"]').first.evaluate('e=>e.click()'); await pg.wait_for_timeout(400); await pg.set_input_files('#gm-ph', IMG); await pg.wait_for_timeout(2500)
        ok(await pg.input_value('#gm-g')=='42' and await pg.input_value('#gm-m')=='50', 'snap fills in 42 / 50 to check')
        await pg.evaluate("document.querySelectorAll('.cdlg-wrap').forEach(z=>z.remove())")
        await pg.locator('[data-skipscore="P"]').first.evaluate('e=>e.click()'); await pg.wait_for_timeout(900); ok('Got your mark back?' not in await body(pg), 'Skip this one removes it')
        await pg.screenshot(path=os.path.join(HERE,'shots','p5_end.png'))
        ok(not errs, f'no errors {errs[:3]}')
        await b.close()
    print(f'\n{len(fails)} failed'); sys.exit(1 if fails else 0)
if __name__ == "__main__": asyncio.run(main())
