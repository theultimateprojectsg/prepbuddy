# Simple mode (14 Dec 2026): test prep only, switched for every family from the admin page (config.json).
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from h import *
from matrix import test, NOW, MATH, SCI
fails=[]
def ok(c, msg):
    print(('  ✓ ' if c else '  ✗ ')+msg)
    if not c: fails.append(msg)
async def scen(pg, cfg): return await pg.evaluate('cfg => window.__pbScen(cfg)', cfg)
async def body(pg): return await pg.evaluate("document.body.innerText")
async def L(pg, k): return await pg.evaluate("k => window.__pbLocal(k)", k)
def t2(tid, tt, left, u, book=MATH): t=test(tid,tt,left,book); t['u']=u; return t
async def kid(b, mode):
    ctx,pg,errs=await child(b,now=NOW)
    await pg.route('**/config.json*', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'mode':mode})))
    await pg.evaluate("m => localStorage.setItem('pb.mode', m)", mode); await pg.reload(); await pg.wait_for_timeout(2500)
    return ctx,pg,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx,pg,errs=await kid(b,'simple')
        print('No test')
        R=await scen(pg,{'tests':[],'local':{'pin':'1234'}}); t=await body(pg)
        ok(not R['steps'], f'no tasks planned ({len(R["steps"])})')
        ok('No tests coming up' in t and 'Add a test' in t and 'Go to Books' in t and 'Get me closer' not in t, 'no test: add one, or go to Books')
        ok('Tests' in (await pg.evaluate("[...document.querySelectorAll('#tabs [data-tabgo=home]')].map(x=>x.innerText).join()")), 'the Today tab is called Tests')
        ok('Sharpen your skills' not in t and 'Homework helper' not in t, 'only the tests on Today')
        await pg.click('#smBooks'); await pg.wait_for_timeout(1500); ok('books' in await pg.evaluate("location.hash"), 'Go to Books opens Books')
        await pg.goto(BASE+'#/home'); await pg.wait_for_timeout(2500)
        print('Test coming')
        R=await scen(pg,{'tests':[t2('A','unit',10,['u0','u1'])],'local':{'pin':'1234'}})
        ok(R['steps'] and all(MATH in json.dumps(s) or s.get('tid')=='A' for s in R['steps']), f'only the Maths test’s work ({[s.get("key") for s in R["steps"]]})')
        ok(not await L(pg,'tAdd') or not (await L(pg,'tAdd')).get('A',{}).get('m'), 'Buddy adds no time by itself')
        R=await scen(pg,{'tests':[t2('A','unit',1,['u0','u1'])],'local':{'pin':'1234'}}); ks=[s.get('kk') for s in R['steps']]
        ok('sheet' in ks and 'win' not in ks, f'day before: exam sheet, no finish-on-a-win {ks}')
        R=await scen(pg,{'tests':[t2('A','unit',3,['u0','u1'])],'local':{'pin':'1234'}}); ks=[s.get('kk') for s in R['steps']]
        ok('win' not in ks, 'final revision: no finish-on-a-win')
        print('Mark back')
        P=t2('P','unit',-2,['u0','u1']); P['score']=80; P['mk']={'g':80,'m':100,'t':int(NOW.timestamp()*1000)}
        R=await scen(pg,{'tests':[P],'local':{'pin':'1234'}}); ok(any(s.get('kk')=='paper' for s in R['steps']), 'Go through my paper is planned')
        print('Parent page')
        R=await scen(pg,{'tests':[t2('A','unit',10,['u0','u1'])],'local':{'pin':'1234','planSet':None}})
        await pg.evaluate("location.hash='#/progress'"); await pg.wait_for_timeout(1200); await pg.locator('[data-p2par]').first.click(); await pg.wait_for_timeout(1800); t=await body(pg)
        ok('Set up Buddy’s plan' in t and 'Tests coming up' in t, 'setup + tests')
        ok('This week' not in t and 'Habits' not in t and 'Buddy added' not in t, 'nothing else')
        ok(await pg.locator('#suCh').count()==0, 'no Change (no settings in simple mode)')
        await pg.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)),'shots','p7_parent.png'))
        await pg.evaluate("location.hash='#/settings'"); await pg.wait_for_timeout(900); ok(await pg.locator('[data-sec="plan"]').count()==0, 'no Buddy’s plan in Settings')
        await scen(pg,{'tests':[],'local':{'pin':'1234'}}); await pg.evaluate("location.hash='#/progress'"); await pg.wait_for_timeout(500); await pg.evaluate("location.hash='#/home'"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)),'shots','p7_today.png'))
        ok(not errs, f'no errors {errs[:3]}')
        print('Full mode still the full tutor')
        ctx2,pg2,errs2=await kid(b,'full')
        R=await scen(pg2,{'tests':[],'local':{}}); ok(len(R['steps'])>=2, f'class work every night ({len(R["steps"])})')
        ok(not errs2, 'no errors')
        print('Switching')
        ctx3,pg3,errs3=await kid(b,'full'); await pg3.unroute('**/config.json*')
        await pg3.route('**/config.json*', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'mode':'simple'})))
        await pg3.reload(); await pg3.wait_for_timeout(3000)
        ok(await pg3.evaluate("localStorage.getItem('pb.mode')")=='simple', 'the admin switch reaches the family on the next start')
        await b.close()
    print(f'\n{len(fails)} failed'); sys.exit(1 if fails else 0)
if __name__ == "__main__": asyncio.run(main())
