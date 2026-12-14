# Stage 4 (14 Dec 2026): Buddy handles it like a tutor: it makes the change itself and the parent page says what it did, with Undo.
import asyncio, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from h import *
from matrix import test, NOW, MATH, SCI
DAY=86400000
fails=[]
def ok(c, msg):
    print(('  ✓ ' if c else '  ✗ ')+msg)
    if not c: fails.append(msg)
async def scen(pg, cfg): cfg.setdefault('screens', True); return await pg.evaluate('cfg => window.__pbScen(cfg)', cfg)
async def parent(pg):
    await pg.evaluate("location.hash='#/progress'"); await pg.wait_for_timeout(1200); await pg.locator('[data-p2par]').first.click(); await pg.wait_for_timeout(1800)
    return await pg.evaluate("[...document.querySelectorAll('.pc4')].map(z=>z.innerText)")
async def tap(pg, label, pin=True):
    await pg.locator(f'.pc4 button:has-text("{label}")').first.click(); await pg.wait_for_timeout(300)
    if pin and await pg.locator('#pn-in').count(): await pg.fill('#pn-in','1234'); await pg.click('#pn-ok')
    await pg.wait_for_timeout(1400)
async def local(pg, k): return await pg.evaluate("k => window.__pbLocal(k)", k)
async def state(pg): return {k: await local(pg,k) for k in ['tAdd','pcard','pnotes','dayMin','dayAdd']}
def t2(tid, left, u, book=MATH): t=test(tid,'unit',left,book); t['u']=u; return t
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx,pg,errs=await child(b,now=NOW)
        base={'pin':'1234'}; FAR=[t2('A',10,['u0','u1'])]
        print('Far behind: Buddy adds the time itself')
        R=await scen(pg,{'tests':FAR,'local':base}); c=R['pcards']; x=(R['tAdd'].get('A') or {}).get('m',0)
        ok(x>=10, f'time added with no tap ({x} min)')
        ok(len(c)==1 and f'Buddy added {x} min a night for Maths' in c[0] and 'Undo' in c[0] and 'Got it' in c[0], f'parent is told: {c[:1]}')
        ok(R['cal']['tests'][0]['limit']==90+x, f'tonight uses it (limit {R["cal"]["tests"][0]["limit"]})')
        st=await state(pg); R=await scen(pg,{'tests':FAR,'local':{**base,**st}})
        ok((R['tAdd'].get('A') or {}).get('m')==x and len(R['pcards'])==1, 'opening again the same day adds nothing more')
        await parent(pg); await tap(pg,'Undo'); st=await state(pg)
        ok(not (st['tAdd'].get('A') or {}).get('m') and (st['tAdd'].get('A') or {}).get('keep'), f'Undo takes the time back {st["tAdd"]}')
        txt=await pg.evaluate("document.body.innerText")
        ok('Buddy added' not in txt, 'note gone')
        ok('target may not be reached' in txt, 'the test row says the target may not be reached: '+txt[txt.find('Tests coming up'):][:200].replace(chr(10),' / '))
        R=await scen(pg,{'tests':FAR,'local':{**base,**st}}); ok(not (R['tAdd'].get('A') or {}).get('m') and not R['pcards'], 'after Undo Buddy does not add it again')
        print('Got it')
        R=await scen(pg,{'tests':FAR,'local':base}); await parent(pg); await tap(pg,'Got it',pin=False); st=await state(pg)
        ok((st['tAdd'].get('A') or {}).get('m',0)>=10 and not await pg.evaluate("document.querySelectorAll('.pc4').length"), 'note gone, time stays, no PIN')
        print('Too few nights')
        R=await scen(pg,{'tests':[t2('A',5,['u0','u1','u2'])],'local':base}); c=R['pcards']
        ok(len(c)==1 and 'far behind for Maths' in c[0] and 'enough nights' in c[0] and 'Undo' not in c[0], f'a note, no Undo: {c[:1]}')
        ok(not (R['tAdd'].get('A') or {}).get('m'), 'no minutes added')
        print('Several tests')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1']),t2('B',11,['u0','u1'],SCI)],'local':base}); c=R['pcards']
        ok(len(c)==1 and 'min a night until' in c[0] and 'both needed more time' in c[0], f'one note: {c[:1]}')
        ok(all(t['mins']>0 for t in R['cal']['tests']), f'both tests get time tonight {[t["mins"] for t in R["cal"]["tests"]]}')
        print('Behind class')
        R=await scen(pg,{'tests':[],'inClass':{MATH:'u2'},'local':base}); c=R['pcards']; da=await local(pg,'dayAdd')
        ok(da and da.get('m')==15, f'15 min for 2 weeks added {da}')
        ok(any('15 min a night for 2 weeks' in z and '2 chapters behind class in Maths' in z for z in c), f'note: {c}')
        t0=await pg.evaluate("(()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()})()")
        print('Finishes early')
        md={str(t0-k*DAY):[3,3] for k in range(1,5)}; ss=[{'t':t0-k*DAY+3600e3,'min':8,'b':MATH,'k':'practice'} for k in range(1,5)]
        R=await scen(pg,{'tests':[],'local':{**base,'dayMin':30,'mdone':md,'sess':ss}}); c=R['pcards']
        ok(await local(pg,'dayMin')==40 and any('Buddy added 10 min a night' in z for z in c), f'+10 and told: {c}')
        print('Rarely finishes')
        md={str(t0-k*DAY):[1,3] for k in range(1,5)}; ss=[{'t':t0-k*DAY+3600e3,'min':10,'b':MATH,'k':'practice'} for k in range(1,5)]
        R=await scen(pg,{'tests':[],'local':{**base,'dayMin':30,'mdone':md,'sess':ss}}); c=R['pcards']
        ok(await local(pg,'dayMin')==20 and any('plans about 20 min' in z and 'stops after about 10 minutes' in z for z in c), f'shorter plan and why: {c}')
        await parent(pg); await tap(pg,'Undo'); ok(await local(pg,'dayMin')==30, 'Undo puts 30 back')
        print('Child screen')
        R=await scen(pg,{'tests':FAR,'local':base}); await pg.evaluate("location.hash='#/home'"); await pg.wait_for_timeout(800)
        body=await pg.evaluate("document.body.innerText"); ok('raise to' not in body and 'Buddy added' not in body, 'nothing for parents on the child screen')
        ok(not errs, f'no errors {errs[:3]}')
        await b.close()
    print(f'\n{len(fails)} failed'); sys.exit(1 if fails else 0)
if __name__ == "__main__": asyncio.run(main())
