#!/usr/bin/env python3
"""Test run as a child (1 Jan 2027, after Ka Ho's run found problems the question checks can't see).

Plays a book on the child app the way a student would: adds it by its ISBN, does chapter 1's lesson, one practice set
and a chapter test on the last chapter, getting about a third wrong on purpose. Reports what a child would trip over:
page errors, explanations that contradict the answer, the same idea asked again and again in one set, books offered
for the wrong grade, answers the marker couldn't mark. Screenshots go to /tmp/kidrun/.

Usage: python3 tools/kid_run.py <book-id> [grade, e.g. S4]   (a local server on :8766 serving this repo)
The AI marker isn't reachable locally, so written answers show "Not marked": that part needs a live check.
"""
import asyncio, json, os, random, re, sys
from playwright.async_api import async_playwright

BASE = 'http://localhost:8766/'
BOOK = sys.argv[1]
GRADE = sys.argv[2] if len(sys.argv) > 2 else 'S4'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = '/tmp/kidrun'; os.makedirs(OUT, exist_ok=True)
random.seed(3)
cat = json.load(open(f'{ROOT}/library/catalog.json'))
book = next(b for b in cat if b['id'] == BOOK)
bank = json.load(open(f'{ROOT}/library/{BOOK}/questions.json'))
found, log = [], []
def problem(t):
  if t not in found: found.append(t)
def key(t): return re.sub(r'\W+', '', (t or '')[:80]).lower()
BY = {key(q.get('stem')): q for u, l in bank.items() if isinstance(l, list) and not u.startswith('_') for q in l}

async def btns(pg): return await pg.evaluate("[...document.querySelectorAll('button')].filter(e=>e.offsetParent!==null).map(e=>e.innerText.trim())")
async def click(pg, label, exact=True, last=False):
  # a pop-up (results, welcome back…) in the way: close it, unless the button is in it
  for _ in range(3):
    dl = pg.locator('.cdlg-wrap')
    if not await dl.count() or await dl.last.get_by_text(label, exact=exact).count(): break
    x = dl.last.locator('button', has_text='✕')
    if await x.count(): await x.first.click()
    else: await pg.keyboard.press('Escape')
    await pg.wait_for_timeout(800)
  loc = pg.get_by_text(label, exact=exact); loc = loc.last if last else loc.first
  await loc.click(); await pg.wait_for_timeout(2500)
async def shot(pg, name): await pg.screenshot(path=f'{OUT}/{name}.png')

async def answer_mcq(pg, opts, n, q, wrong):
  # options may be shuffled: find the right one by its text
  right_text = (q or {}).get('options', [None] * 4)['ABCD'.index(q['correct_option'])] if q and q.get('correct_option') in list('ABCD') else None
  texts = [(await opts.nth(i).inner_text()).split('\n')[-1].strip() for i in range(n)]
  r = next((i for i, t in enumerate(texts) if right_text and t == right_text.strip()), None)
  k = random.choice([i for i in range(n) if i != r]) if (wrong or r is None) else r
  await opts.nth(k).click(); await pg.wait_for_timeout(800)
  return k, r

async def play_set(pg, label, exam=False, steps=40):
  seen = []
  for step in range(steps):
    await pg.wait_for_timeout(900)
    b = await btns(pg)
    if not exam and 'Next question' in b: await click(pg, 'Next question'); continue
    if any(x in b for x in ('See results', 'Finish and review')) and not await pg.locator('main button.opt').count() and not await pg.locator('main textarea').count(): break
    stem = await pg.evaluate("(()=>{const m=document.querySelector('main.qpaper'); if(!m) return ''; const t=m.innerText; const i=t.indexOf('mark'); return t.slice(i+5, i+400)})()")
    q = next((v for k, v in BY.items() if k[:40] and k[:40] == key(stem.strip())[:40]), None)
    words = set(w for w in re.findall(r'[a-z]{7,}', stem.lower()))
    for s0 in seen:
      if len(words & s0) >= max(5, 0.75 * min(len(words), len(s0))): problem(f'{label}: two questions in one set ask nearly the same thing ("{" ".join(re.sub(r"^[0-9.\s%()°A-Za-z]{0,3}\n", "", stem).split())[:70]}…")'); break
    seen.append(words)
    opts = pg.locator('main button.opt'); n = await opts.count(); wrong = random.random() < 0.35
    if n and await opts.first.is_disabled() and not exam:
      if 'Next question' in await btns(pg): await click(pg, 'Next question')
      continue
    if n:
      k, r = await answer_mcq(pg, opts, n, q, wrong)
      if not exam:
        b2 = await btns(pg)
        for c in ('Check my answer', 'Check'):
          if c in b2: await click(pg, c)
        await check_explanation(pg, label, k, r)
    else:
      tas = pg.locator('main textarea, main input[type=text]')
      for i in range(await tas.count()): await tas.nth(i).fill(random.choice(['idk', 'the enzyme changes shape', 'it gets bigger', 'because of water']))
      b2 = await btns(pg)
      if 'Mark my answer' in b2: await click(pg, 'Mark my answer'); await pg.wait_for_timeout(4000)
    log.append(f'{label} {step + 1}: {(q or {}).get("id")} {"MCQ" if n else "written"} {"wrong on purpose" if wrong else ""}')
    b = await btns(pg)
    nx = [x for x in ('Next question', 'See results', 'Finish and review') if x in b]
    if not nx: break
    await click(pg, nx[0], last=True)
    if nx[0] != 'Next question': break
  await shot(pg, f'{label}-end')

async def check_explanation(pg, label, k, r):
  t = await pg.evaluate('document.body.innerText')
  picked = 'ABCD'[k]
  ok = k == r
  if ok and re.search(rf'\bOption {picked} is (wrong|incorrect)', t): problem(f'{label}: the explanation calls the picked (right) answer {picked} wrong')
  if not ok and r is not None and re.search(rf'\bOption {"ABCD"[r]} is (wrong|incorrect)', t): problem(f'{label}: the explanation calls the right answer {"ABCD"[r]} wrong')

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(); ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    seed = {'consent': {'v': 2, 't': 1}, 'learner': {'grade': GRADE, 'at': 1797000000000, 'country': book.get('country', 'hk')}, 'toured': True, 'name': 'Test Kid', 'marksAsked': 1}
    await pg.add_init_script("(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded','1'); localStorage.clear(); localStorage.setItem('pb.dev','1'); localStorage.setItem('prepbuddy.v2', %s); })()" % json.dumps(json.dumps(seed)))
    await pg.goto(BASE + '?dev=1#/home'); await pg.wait_for_timeout(7000); await shot(pg, '01-home')
    home = await pg.evaluate('document.body.innerText')
    g = re.match(r'[PS]\d', GRADE)
    offered = set(re.findall(r'\b([PS]\d)\b', home))
    if g and offered and GRADE[:2] not in offered and any(o[0] != GRADE[0] or abs(int(o[1]) - int(GRADE[1])) > 1 for o in offered): problem(f'Home screen offers books for {", ".join(sorted(offered))} to a {GRADE} student')
    # add the book the way a child would: type what's on the back cover
    await click(pg, 'Books'); await click(pg, 'Add a textbook', exact=False)
    code = (book.get('isbn') or [book.get('code')])[0]
    await pg.locator('input').first.fill(book.get('code', '')); await click(pg, 'Find')
    if 'Found it' not in await pg.evaluate('document.body.innerText'): problem(f'The book code {book.get("code")} isn\'t found in "type the ISBN"')
    await pg.locator('input').first.fill(code); await click(pg, 'Find')
    await click(pg, 'Add to my books', exact=False); await click(pg, 'Done')
    await click(pg, book['title'], exact=False); await shot(pg, '02-book')
    # chapter 1: lesson, then a practice set
    await click(pg, 'Start →')
    if 'Start the lesson →' in await btns(pg):
      await click(pg, 'Start the lesson →')
      for _ in range(14):
        opts = pg.locator('button.opt'); n = await opts.count()
        if n: await opts.nth(random.randrange(n)).click(); await pg.wait_for_timeout(1200)
        b2 = await btns(pg)
        if 'Try one more check' in b2:
          await click(pg, 'Try one more check'); n = await opts.count()
          if n: await opts.nth(0).click(); await pg.wait_for_timeout(1200)
        b2 = await btns(pg)
        nx = [x for x in b2 if x in ('Next step', 'Next: Practice →')]
        if not nx: break
        await click(pg, nx[0])
        if nx[0] == 'Next: Practice →': break
    if 'Start →' in await btns(pg): await click(pg, 'Start →', last=True)
    await play_set(pg, 'Practice')
    b2 = await btns(pg)
    for x in ('See results',):
      if x in b2: await click(pg, x)
    res = await pg.evaluate('document.body.innerText'); await shot(pg, '03-results')
    if re.search(r'\b0 ?/ ?\d+ marks', res) and 'marker is not available' in res: problem('An answer the marker couldn\'t mark shows as 0 marks')
    # last chapter: a chapter test straight away
    await pg.goto(BASE + '?dev=1#/books'); await pg.reload(); await pg.wait_for_timeout(6000)
    if await pg.get_by_text('Books', exact=True).count(): await click(pg, 'Books')
    await click(pg, book['title'], exact=False)
    await click(pg, book['units'][-1]['title'], exact=False)
    await click(pg, 'Chapter test', last=True); await click(pg, 'Start', last=True)
    await play_set(pg, 'Chapter test', exam=True)
    if 'Finish and review' in await btns(pg):
      await click(pg, 'Finish and review', last=True)
      # review: check each explanation against the answer picked
      for i in range(40):
        t = await pg.evaluate('document.body.innerText')
        m = re.search(r'Your answer\s*\n?\s*([A-D])\b', t)
        if m and re.search(r'\bCorrect\b', t[:t.find('Your answer')]) and re.search(rf'\bOption {m.group(1)} is (wrong|incorrect)', t): problem(f'Chapter test review: the explanation calls the picked (right) answer {m.group(1)} wrong')
        if 'Next question' not in await btns(pg): break
        await click(pg, 'Next question')
    for e in errs: problem('Page error: ' + e[:160])
    await b.close()
  print('\n'.join(log[-60:]))
  print('\n=== WHAT A CHILD WOULD TRIP OVER ===')
  print('\n'.join(f'- {f}' for f in found) if found else 'Nothing found.')
  print(f'\nScreenshots: {OUT}/  (written answers can\'t be marked locally: check marking on the live site)')

asyncio.run(main())
