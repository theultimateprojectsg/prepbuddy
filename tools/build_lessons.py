"""Admin tool: write each library chapter's lesson once and save it with the book (library/<book>/lessons.json).

    python3 tools/build_lessons.py --book pb-p4-english              # one book, every chapter
    python3 tools/build_lessons.py --book starters --chapters 3      # the three P4 books, first 3 chapters
    python3 tools/build_lessons.py --book all --dry-run              # just show what's missing

It asks the live site to write each lesson (the same writer the app uses), so a saved lesson looks exactly like one
written on a phone. Every family then gets the same lesson, straight away and at no cost, and tutors can check it
first (each lesson is saved with "checked": false; set it to true once a tutor has read it). Chapters that already
have a lesson are skipped, so the tool can be stopped and run again. --redo rewrites the chosen chapters.

A review file with every new lesson in plain text is written to /tmp/prepbuddy-lessons-review-<book>.md.
If ADMIN_PASSWORD is in the environment it is sent along (never printed); the lesson writer doesn't need it.
"""
import argparse, json, os, sys, time, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STARTERS = ['pb-p4-science', 'pb-p4-maths', 'pb-p4-english']
LESSON_V = 6  # matches the app (js/app.js getLesson): topic headings with short examples

ap = argparse.ArgumentParser()
ap.add_argument('--book', required=True, help="a library book id, 'starters' or 'all'")
ap.add_argument('--chapters', type=int, default=0, help="only each book's first N chapters (0 = all)")
ap.add_argument('--redo', action='store_true', help='write the chosen chapters again')
ap.add_argument('--fill', action='store_true', help="add the third explanation ('again2') to lessons already written, keeping the rest")
ap.add_argument('--dry-run', action='store_true')
ap.add_argument('--site', default='https://prepbuddy.givingtree.sg')
a = ap.parse_args()

pw = os.environ.get('ADMIN_PASSWORD', '')
catalog = json.load(open(os.path.join(ROOT, 'library', 'catalog.json'), encoding='utf-8'))
ids = [b['id'] for b in catalog] if a.book == 'all' else STARTERS if a.book == 'starters' else [a.book]
books = [b for b in catalog if b['id'] in ids]
if not books:
    sys.exit(f"No book '{a.book}' in library/catalog.json")


def post(path, body):
    headers = {'content-type': 'application/json'}
    if pw:
        headers['x-admin-password'] = pw
    req = urllib.request.Request(a.site.rstrip('/') + path, data=json.dumps(body).encode('utf-8'), headers=headers)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.loads(r.read().decode('utf-8'))
        except urllib.error.HTTPError as e:
            msg = e.read().decode('utf-8', 'replace')[:200]
            if e.code == 429 or e.code >= 500:
                time.sleep(10 * (attempt + 1)); continue
            print(f'   ! {path} {e.code}: {msg}'); return None
        except Exception:
            time.sleep(10 * (attempt + 1))
    print(f'   ! {path} failed after retries'); return None


for b in books:
    folder = os.path.join(ROOT, 'library', b['id'])
    path = os.path.join(folder, 'lessons.json')
    saved = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    units = b['units'][:a.chapters] if a.chapters else b['units']
    if a.fill:  # 11 Dec 2026: add 'again2' to each step of lessons already written (and maybe already checked)
        for u in units:
            l = saved.get(u['id']) or {}
            if not l.get('steps') or all(s.get('again2') for s in l['steps']):
                continue
            tp = os.path.join(folder, f"{u['id']}.txt")
            if not os.path.exists(tp):
                continue
            r = post('/api/learn', {'title': u['title'], 'text': open(tp, encoding='utf-8').read(), 'lang': l.get('lang') or b.get('lang') or 'en', 'fill': 'again2', 'lesson': l})
            got = (r or {}).get('again2') or []
            for s, x in zip(l['steps'], got):
                if x:
                    s['again2'] = x
            l['at'] = int(time.time() * 1000)
            json.dump(saved, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            print(f"   {u['id']}: again2 for {sum(1 for s in l['steps'] if s.get('again2'))} of {len(l['steps'])} steps")
        continue
    todo = [u for u in units if a.redo or not (saved.get(u['id']) or {}).get('steps')]
    print(f"{b['id']}: {len(units) - len(todo)} of {len(units)} chapters have a lesson; writing {len(todo)}")
    if a.dry_run or not todo:
        continue
    review = [f"# Lessons to check: {b['title']}\n"]
    for u in todo:
        tp = os.path.join(folder, f"{u['id']}.txt")
        if not os.path.exists(tp):
            print(f"   ! {u['id']}: no chapter text"); continue
        text = open(tp, encoding='utf-8').read()
        lang = b.get('lang') or 'en'
        l = post('/api/learn', {'title': u['title'], 'text': text, 'kind': b.get('kind') or 'science', 'lang': lang})
        if not l or not isinstance(l.get('steps'), list) or not l['steps']:
            print(f"   ! {u['id']}: no lesson"); continue
        l.pop('usage', None)
        l.update({'v': LESSON_V, 'lang': lang, 'at': int(time.time() * 1000), 'checked': False, 'from': 'library'})
        saved[u['id']] = l
        json.dump(saved, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)  # after each chapter
        print(f"   {u['id']}: {len(l['steps'])} steps")
        review.append(f"\n## {u['title']}\n\n{l.get('intro', '')}\n")
        for i, s in enumerate(l['steps'], 1):
            review.append(f"\n### {i}. {s.get('heading', '')}  ({', '.join(s.get('examples') or [])})\n\n{s.get('explain', '')}\n")
            if s.get('example'):
                review.append(f"\nExample: {s['example']}\n")
            c = s.get('check') or {}
            if c.get('question'):
                opts = c.get('options') or []
                ans = opts[c['answer']] if isinstance(c.get('answer'), int) and 0 <= c['answer'] < len(opts) else '?'
                review.append(f"\nCheck: {c['question']} / options: {' | '.join(opts)} / answer: {ans}\n")
            if s.get('again'):
                review.append(f"\nIf wrong, another way: {s['again']}\n")
            if s.get('again2'):
                review.append(f"\nIf wrong again, a third way: {s['again2']}\n")
            c2 = s.get('check2') or {}
            if c2.get('question'):
                o2 = c2.get('options') or []
                a2 = o2[c2['answer']] if isinstance(c2.get('answer'), int) and 0 <= c2['answer'] < len(o2) else '?'
                review.append(f"\nSecond check: {c2['question']} / options: {' | '.join(o2)} / answer: {a2}\n")
    open(f"/tmp/prepbuddy-lessons-review-{b['id']}.md", 'w', encoding='utf-8').write(''.join(review))
