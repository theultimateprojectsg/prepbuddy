# PrepBuddy test harness: seeded child, mocked "today", screenshots, page errors.
import asyncio, json, datetime
from playwright.async_api import async_playwright
BASE='http://localhost:8766/'
import subprocess, socket, time
def ensure_server():
    try: socket.create_connection(('localhost',8766),1).close(); return
    except OSError: pass
    subprocess.Popen(['python3','-m','http.server','8766'],cwd='/home/claude/prepbuddy',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True); time.sleep(1.5)
ensure_server()
def ymd(d): return d.strftime('%Y-%m-%d')
async def child(b, seed=None, grade='P4', now=None):
    ctx = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2)
    pg = await ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console: '+m.text) if m.type=='error' and 'Failed to load resource' not in m.text and '/api/' not in m.text else None)
    if now: await pg.clock.install(time=now)
    base={'consent':{'v':2,'t':1},'learner':{'grade':grade,'at':1797000000000,'country':'sg'},'toured':True,'name':'Keppel','marksAsked':1}
    base.update(seed or {})
    await pg.add_init_script("(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded','1'); localStorage.clear(); localStorage.setItem('pb.dev','1'); localStorage.setItem('pb.modeDev','full'); localStorage.setItem('prepbuddy.v2', %s); })()" % json.dumps(json.dumps(base)))
    await pg.goto(BASE+'?dev=1#/home'); await pg.wait_for_timeout(7000)
    return ctx, pg, errs
