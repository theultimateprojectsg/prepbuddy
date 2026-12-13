import asyncio, json, datetime, sys
sys.path.insert(0, __import__('os').path.dirname(__file__)); from h import *
NOW=datetime.datetime(2026,12,14,19,0)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); allerr=[]
        for left in (12,3,1):
            t={'id':'T1','kind':'test','tt':'unit','name':'Maths test','date':ymd(NOW+datetime.timedelta(days=left)),'subj':'math','b':'lib-pb-p4-maths','u':['u0','u1'],'at':1}
            ctx,pg,errs = await child(b, seed={'sched':[t]}, now=NOW)
            for r in ['books','practice','progress','settings','home']:
                await pg.evaluate(f"location.hash='#/{r}'"); await pg.wait_for_timeout(2500)
                if r=='settings' and await pg.locator('#sparent').count():
                    await pg.click('#sparent'); await pg.wait_for_timeout(3000); await pg.screenshot(path=f'shots/parent_{left}.png', full_page=True)
            # open the test's full plan sheet and the add-test wizard, then start the first task
            for sel in ['[data-tplan2]','#addTest2, [data-addtest]']:
                el=pg.locator(sel).first
                if await el.count(): await el.click(); await pg.wait_for_timeout(1500); await pg.keyboard.press('Escape'); await pg.evaluate("document.querySelectorAll('.cdlg-wrap,.sheet-wrap').forEach(x=>x.remove())")
            st=pg.locator('.tq-path button:visible:has-text(\"Start\")').first
            if await st.count(): await st.click(); await pg.wait_for_timeout(3000); await pg.screenshot(path=f'shots/start_{left}.png')
            allerr+= [f'{left}: {e}' for e in errs]; await ctx.close()
        print('ALL ERRORS', allerr); await b.close()
asyncio.run(main())
