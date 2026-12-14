import asyncio, sys, datetime
sys.path.insert(0, __import__('os').path.dirname(__file__)); from h import *
from matrix import test, NOW, screens
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx,pg,errs=await child(b,now=NOW)
        t=[test('A','unit',6)]
        R=await pg.evaluate('cfg => window.__pbScen(cfg)', {'tests':t,'screens':True})
        print('CARD:',R['cards'][0][:200].replace('\n',' | ')); print('SHEET:',R['sheets']['A'][:200].replace('\n',' | ')); print('PARENT:',R['parent'][:250].replace('\n',' | '))
        # mutation: fake old text
        R['cards'][0]+=' Goal was 19 Dec. Ready by 30 Dec'
        print('mutated ->', screens(t,{'A':('unit','last',None)},R)); await b.close()
asyncio.run(main())
