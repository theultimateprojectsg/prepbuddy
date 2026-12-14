# Simple mode variants A and B (14 Dec 2026): Today = subject mastery, tests with their own tools, homework helper.
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from h import *
from matrix import test, NOW, MATH, SCI
HERE=os.path.dirname(os.path.abspath(__file__))
fails=[]
def ok(c, msg):
    print(('  ✓ ' if c else '  ✗ ')+msg)
    if not c: fails.append(msg)
async def scen(pg, cfg): return await pg.evaluate('cfg => window.__pbScen(cfg)', cfg)
async def body(pg): return await pg.evaluate("document.body.innerText")
def t2(tid, tt, left, u, book=MATH, name=None): t=test(tid,tt,left,book,name); t['u']=u; return t
async def kid(b, v):
    ctx,pg,errs=await child(b,now=NOW)
    await pg.evaluate("v => localStorage.setItem('pb.modeDev', v)", v); await pg.reload(); await pg.wait_for_timeout(2500)
    return ctx,pg,errs
TESTS=[t2('A','unit',10,['u0','u1'],MATH,'Maths unit test'), t2('B','term',20,['u0','u1'],SCI,'Science term exam')]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for v in ['a','b']:
            print('Variant', v.upper())
            ctx,pg,errs=await kid(b,v)
            await scen(pg,{'tests':TESTS}); await pg.wait_for_timeout(500); t=await body(pg)
            ok('Subject mastery' in t and t.count('Get me closer to 100%')>=3, 'a mastery row for each book with its button')
            ok('Maths unit test' in t and 'Science term exam' in t, 'each test has its card')
            for tl in ['Mock exam','Exam sheet','Revision','Flashcards','Weak spots','Mistake book']: ok(t.count(tl)>=2, f'tool: {tl}')
            ok(('Tonight' in t.upper() or 'TONIGHT' in t) == (v=='a'), 'tonight’s steps only in A')
            ok('Tonight’s plan' not in t and 'Sharpen your skills' not in t, 'no other cards')
            ok(await pg.evaluate("[...document.querySelectorAll('#tabs [data-tabgo=home]')].map(x=>x.innerText).join()")=='Today', 'tab is Today')
            await pg.screenshot(path=os.path.join(HERE,'shots',f'p8{v}.png'), full_page=True)
            await pg.locator('[data-smtool^="cards|A"]').click(); await pg.wait_for_timeout(1500); ok('cards' in await pg.evaluate("location.hash"), 'Flashcards opens for the test')
            await pg.goto(BASE+'#/home'); await pg.wait_for_timeout(2000)
            await pg.locator('[data-smtool^="mist|A"]').click(); await pg.wait_for_timeout(1500); ok('mistakes' in await pg.evaluate("location.hash"), 'Mistake book opens')
            await pg.goto(BASE+'#/home'); await pg.wait_for_timeout(2000)
            await pg.locator('[data-smclose]').first.click(); await pg.wait_for_timeout(2500); ok(await pg.locator('#unGo, .un3, .cdlg').count()>0 or 'Subject mastery' not in await body(pg), 'Get me closer starts the next step')
            await pg.goto(BASE+'#/home'); await pg.wait_for_timeout(2000)
            await pg.locator('[data-smtool^="weak|A"]').click(); await pg.wait_for_timeout(2500); ok('QUESTION 1' in (await body(pg)).upper(), 'Weak spots starts a set')
            await pg.goto(BASE+'#/home'); await pg.wait_for_timeout(2000)
            if v=='a':
                R=await scen(pg,{'tests':[t2('S','unit',2,['u0','u1','u2'],SCI,'Science test')]}); ks=[x.get('kk') or x.get('key') for x in R['steps']]
                fm=[i for i,x in enumerate(R['steps']) if str(x.get('key','')).startswith('mm:')]; fl=[i for i,x in enumerate(R['steps']) if 'Lesson' in json.dumps(x)]
                ok(fl and (not fm or fm[0]>fl[-1]), f'chapters not taught yet: lessons before the mock {[x.get("key") for x in R["steps"]]}')
                t=await body(pg); ok('more' in t and t.count('Start')<=4+0, 'only the next 2 shown, the rest folded')
            ok(not errs, f'no errors {errs[:3]}')
            await ctx.close()
        await b.close()
    print(f'\n{len(fails)} failed'); sys.exit(1 if fails else 0)
if __name__ == "__main__": asyncio.run(main())
