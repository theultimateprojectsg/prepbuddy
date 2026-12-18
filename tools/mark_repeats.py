"""Mark near-duplicate questions in a library book's bank as repeats (18 Dec 2026).
They are not deleted: the admin's Questions page shows them with a red "Repeat" tag and a
"Select all repeats" button, and the admin decides. Usage: python3 tools/mark_repeats.py <book-id>"""
import json, sys, collections
book = sys.argv[1]; path = f'library/{book}/questions.json'
bank = json.load(open(path))
# hand-checked repeats (same idea as an earlier question, only numbers or names changed)
MANUAL = {'j38go304': 'same as “gain is capped” question', 'jmt76k05': 'same as “gain is capped” question',
          'jjnhgc01': 'same as “shares stay exposed to market risk” question', 'jmt76k01': 'same as the paper-loss question before it'}
SKIP = 'Choose the correct statement about gain, loss or risk'  # this type was checked by hand (MANUAL)
n = 0
for uid, l in bank.items():
    if uid.startswith('_'): continue
    seen = collections.Counter()
    for q in l:
        q.pop('repeat', None)
        f = q.get('format') or ''
        if q['id'] in MANUAL: q['repeat'] = MANUAL[q['id']]; n += 1; continue
        if not f or f.startswith(SKIP): continue
        seen[f] += 1
        keep = 1 if 'order' in f.lower() else 2
        if seen[f] > keep:
            q['repeat'] = f'same task as {"an earlier question" if keep == 1 else "2 earlier questions"} ({f[:60]}…)'; n += 1
json.dump(bank, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
print(n, 'marked as repeats')
for uid, l in bank.items():
    if not uid.startswith('_'): print(' ', uid, len(l), 'questions,', sum(1 for q in l if q.get('repeat')), 'repeats')
