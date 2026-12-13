import asyncio, sys, datetime
sys.path.insert(0, __import__('os').path.dirname(__file__)); from h import *
NOW=datetime.datetime(2026,12,14,19,0)
KEYS=sys.argv[1:] or ['u-final','s-slight','s-ready']
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx,pg,errs=await child(b,now=NOW)
        for k in KEYS:
            await pg.click('#devFab'); await pg.wait_for_timeout(400); await pg.click('[data-dv="scen"]'); await pg.wait_for_timeout(600)
            if k==KEYS[0]: await pg.screenshot(path='shots/scen_panel.png')
            await pg.click(f'[data-scen="{k}"]'); await pg.wait_for_timeout(4000)
            L=await pg.evaluate("JSON.parse(localStorage.getItem('prepbuddy.v2'))")
            card=await pg.evaluate("(document.querySelector('.tqc-t small')||{}).innerText||''")
            print('==',k,'|',card,'|',[ (s['t'][:24], s['s'].split(' · ',1)[-1][:26], s.get('mins')) for s in L['mission']['steps']])
            await pg.screenshot(path=f'shots/scen_{k}.png')
        await pg.click('#devFab'); await pg.wait_for_timeout(400); await pg.click('[data-dv="scen"]'); await pg.wait_for_timeout(600)
        r=pg.locator('#scenback'); print('restore btn', await r.count())
        if await r.count(): await r.click(); await pg.wait_for_timeout(2500); print('sched after restore', await pg.evaluate("JSON.parse(localStorage.getItem('prepbuddy.v2')).sched"))
        print('ERR',errs); await b.close()
asyncio.run(main())
