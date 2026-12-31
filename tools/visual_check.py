"""Visual check for a library book (31 Dec 2026, Philip: "a proper checking procedure").
Shows every question that has a drawing on the child's screen (393 px wide, at 1x and 1.3 zoom) and reports:
- text in a drawing that overlaps other text, or sticks out of the drawing
- a drawing that is blank (nothing drawn)
Usage: python3 tools/visual_check.py <book-id>   (needs the site served at http://localhost:8766 and Playwright;
       helper /home/claude/test/h.py logs a test child in). Screenshots of problems go to /tmp/vc/."""
import asyncio, json, sys, os, subprocess
sys.path.insert(0, '/home/claude/test'); from h import *
BOOK = sys.argv[1]
B = json.loads(subprocess.check_output(['git', 'show', f'origin/main:library/{BOOK}/questions.json']))
Q = [q for u, v in B.items() if not u.startswith('_') and isinstance(v, list) for q in v if q.get('diagram') or q.get('option_diagrams') or q.get('figure')]
JS = r"""() => { const out = []; document.querySelectorAll('svg').forEach((svg, si) => {
  const r = svg.getBoundingClientRect(); if (r.width < 40) return;
  const shapes = svg.querySelectorAll('circle,rect,path,line,polygon,polyline,ellipse,text').length; if (shapes < 2) out.push('a drawing looks blank');
  const T = [...svg.querySelectorAll('text')].map(t => ({ s: t.textContent.trim(), b: t.getBoundingClientRect() })).filter(t => t.s && t.b.width);
  for (const t of T) if (t.b.left < r.left - 2 || t.b.right > r.right + 2) out.push(`text "${t.s}" sticks out of the drawing`);
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i].b, b = T[j].b;
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ox > 3 && oy > 3) out.push(`text "${T[i].s}" overlaps "${T[j].s}"`); } }); return [...new Set(out)]; }"""
async def main():
  os.makedirs('/tmp/vc', exist_ok=True); bad = 0
  async with async_playwright() as p:
    b = await p.chromium.launch(); ctx, pg, errs = await child(b, grade='S3')
    await pg.set_viewport_size({'width': 393, 'height': 659})
    for q in Q:
      qq = dict(q); qq['id'] = 'x:u0:' + str(q['id'])
      probs = []
      for z in ('1', '1.3'):
        await pg.evaluate("document.documentElement.style.zoom='1'")
        await pg.evaluate('q=>window.__pbTry([q])', qq); await pg.wait_for_timeout(500)
        await pg.evaluate(f"document.documentElement.style.zoom='{z}'"); await pg.wait_for_timeout(200)
        probs += [f'{x} (zoom {z})' for x in await pg.evaluate(JS)]
        if (probs or q['id'] in os.environ.get('SHOT', '').split(',')) and z == '1': await pg.screenshot(path=f"/tmp/vc/{q['id']}.png", full_page=True)
      if probs: bad += 1; print(q['id'], '|', '; '.join(sorted(set(probs)))[:300], '|', str(q.get('stem', ''))[:70])
    print(f'checked {len(Q)} questions with drawings; {bad} with a problem', '| page errors:', errs[:3])
asyncio.run(main())
