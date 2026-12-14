# Stage 4: parent cards with buttons. Each check: the card shows when it should, its buttons do what they say, and it goes away.
import asyncio, sys, json, datetime
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from h import *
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
async def tap(pg, i, v, pin=True):
    await pg.locator(f'[data-pc4="{i}|{v}"]').click(); await pg.wait_for_timeout(300)
    if pin and await pg.locator('#pn-in').count(): await pg.fill('#pn-in','1234'); await pg.click('#pn-ok')
    await pg.wait_for_timeout(1200)
L = lambda pg, k: pg.evaluate(f"JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>/^prepbuddy\\.(local|kid)/.test(k)&&localStorage.getItem(k).includes('sched')))||'{{}}')['{k}']")
async def local(pg, k):
    return await pg.evaluate("k => window.__pbLocal ? window.__pbLocal(k) : null", k)
def t2(tid, left, u, book=MATH): t=test(tid,'unit',left,book); t['u']=u; return t
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx,pg,errs=await child(b,now=NOW)
        base={'pin':'1234'}
        print('Far behind (minutes help)')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1'])],'local':base}); c=R['pcards']
        ok(len(c)==1 and 'needs more time for Maths' in c[0] and 'more minutes a night' in c[0], f'card shows: {c[:1]}')
        ok(c and 'at weekends' in c[0] and 'Keep as is' in c[0], 'three buttons')
        before=[t for t in R['cal']['tests']][0]['mins']
        await parent(pg); await tap(pg,0,'add')
        ta=await local(pg,'tAdd'); x=(ta or {}).get('A',{}).get('m',0)
        ok(x>=10, f'Add sets extra minutes for that test ({x})')
        c2=await pg.evaluate("[...document.querySelectorAll('.pc4')].map(z=>z.innerText)")
        ok(not any('Add '+str(x) in z for z in c2), 'card gone after the tap')
        R2=await scen(pg,{'tests':[t2('A',10,['u0','u1'])],'local':{**base,'tAdd':ta}}); T=R2['cal']['tests'][0]
        ok(T['limit']==90+x and T['status']!='far', f'night limit now {T["limit"]}, status {T["status"]}')
        ok(sum(s.get('mins') or 0 for s in R2['steps']) > sum(s.get('mins') or 0 for s in R['steps']) - 1, 'tonight has the extra time')
        print('Weekend sessions')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1'])],'local':base}); await parent(pg); await tap(pg,0,'wk')
        ta=await local(pg,'tAdd'); ok((ta or {}).get('A',{}).get('wk',0)>0 and not (ta or {}).get('A',{}).get('m'), f'weekend minutes set {ta}')
        print('Keep as is')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1'])],'local':base}); await parent(pg); await tap(pg,0,'keep',pin=False)
        c2=await pg.evaluate("[...document.querySelectorAll('.pc4')].length"); ok(c2==0,'card gone, no PIN needed')
        txt=await pg.evaluate("document.body.innerText"); ok('target may not be reached' in txt, 'parent tests row says the target may not be reached')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1'])],'local':{**base,'tAdd':await local(pg,'tAdd'),'pcard':await local(pg,'pcard')}}); ok(not R['pcards'], 'stays gone next time')
        print('Too few nights (minutes don’t help)')
        R=await scen(pg,{'tests':[t2('A',5,['u0','u1','u2'])],'local':base}); c=R['pcards']
        ok(len(c)==1 and 'enough nights' in c[0] and 'OK, got it' in c[0] and 'Add' not in c[0], f'honest card, one button: {c[:1]}')
        print('Several tests (M6)')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1']),t2('B',11,['u0','u1'],SCI)],'local':base}); c=R['pcards']
        cal=R['cal']; print('    over', cal.get('over'), [ (t['status'],t['mins'],t.get('extra')) for t in cal['tests']])
        ok(len(c)==1 and 'both need more time' in c[0] and 'cover both' in c[0] and 'Science' in c[0], f'one combined card: {c[:1]}')
        if c:
            await parent(pg); await tap(pg,0,'add'); ta=await local(pg,'tAdd') or {}
            ok(sum(v.get('m',0) for v in ta.values())>0, f'minutes added {ta}')
            R=await scen(pg,{'tests':[t2('A',10,['u0','u1']),t2('B',11,['u0','u1'],SCI)],'local':{**base,'tAdd':ta}})
            ok(all(t['mins']>0 for t in R['cal']['tests']), f'both tests get time tonight {[t["mins"] for t in R["cal"]["tests"]]}')
        print('Behind class (S3)')
        R=await scen(pg,{'tests':[],'inClass':{MATH:'u2'},'local':base}); c=R['pcards']
        ok(any('2 chapters behind class in Maths' in z for z in c), f'card: {c}')
        if any('behind class' in z for z in c):
            i=[k for k,z in enumerate(c) if 'behind class' in z][0]; await parent(pg); await tap(pg,i,'add')
            da=await local(pg,'dayAdd'); ok(da and da.get('m')==15 and abs(da['until']-(int(NOW.timestamp()*1000)) - 14*DAY) < 2*DAY, f'15 min for 2 weeks {da}')
            ok(not any('behind class' in z for z in await pg.evaluate("[...document.querySelectorAll('.pc4')].map(z=>z.innerText)")), 'card gone')
        t0=await pg.evaluate("(()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()})()")
        print('Finishes early (H4)')
        md={str(t0-k*DAY):[3,3] for k in range(1,5)}; ss=[{'t':t0-k*DAY+3600e3,'min':8,'b':MATH,'k':'practice'} for k in range(1,5)]
        R=await scen(pg,{'tests':[],'local':{**base,'mdone':md,'sess':ss}}); c=R['pcards']
        ok(any('finishes early most nights' in z and 'Add 10 min a night' in z for z in c), f'card: {c}')
        bm=await local(pg,'dayMin'); await parent(pg); i=[k for k,z in enumerate(c) if 'early' in z]
        if i: await tap(pg,i[0],'add'); ok((await local(pg,'dayMin') or 0)==(bm or 30)+10, 'daily time +10')
        print('Rarely finishes (H5)')
        md={str(t0-k*DAY):[1,3] for k in range(1,5)}; ss=[{'t':t0-k*DAY+3600e3,'min':10,'b':MATH,'k':'practice'} for k in range(1,5)]
        R=await scen(pg,{'tests':[],'local':{**base,'dayMin':30,'mdone':md,'sess':ss}}); c=R['pcards']
        ok(any('rarely finishes' in z and 'stops after about 10 minutes' in z and 'Fewer tasks a night' in z for z in c), f'card: {c}')
        await parent(pg); i=[k for k,z in enumerate(c) if 'rarely' in z]
        if i: await tap(pg,i[0],'fewer'); ok(await local(pg,'dayMin')==20, 'fewer tasks: plan 20 min')
        print('Child screen')
        R=await scen(pg,{'tests':[t2('A',10,['u0','u1'])],'local':base}); await pg.evaluate("location.hash='#/home'"); await pg.wait_for_timeout(800)
        ok('raise to' not in (await pg.evaluate("document.body.innerText")), 'no "Parents: raise" button on the child screen')
        await parent(pg); await pg.screenshot(path='shots/p4far.png', full_page=False)
        ok(not errs, f'no errors {errs[:3]}')
        await b.close()
    print(f'\n{len(fails)} failed'); sys.exit(1 if fails else 0)
if __name__ == "__main__": asyncio.run(main())
