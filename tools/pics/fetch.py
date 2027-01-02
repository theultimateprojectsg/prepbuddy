# 2 Jan 2027: fetch free-licence picture candidates (CC0 / public domain only, via Openverse) for the words in words.json.
import json, os, sys, time, urllib.request, urllib.parse
W = json.load(open('tools/pics/words.json')); out = 'cand'; os.makedirs(out, exist_ok=True); meta = {}
only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 and sys.argv[1] else None
def get(u):
  r = urllib.request.Request(u, headers={'User-Agent': 'PrepBuddy-pictures/1.0 (education app)'}); return urllib.request.urlopen(r, timeout=30).read()
for unit, words in W.items():
  if only and unit not in only: continue
  for name, q in words.items():
    try: res = json.loads(get('https://api.openverse.org/v1/images/?' + urllib.parse.urlencode({'q': q, 'license': 'cc0,pdm', 'page_size': 8, 'mature': 'false'}))).get('results', [])
    except Exception as e: print('search fail', name, e); continue
    n = 0
    for r in res:
      if n >= 4: break
      try: img = get(f"https://api.openverse.org/v1/images/{r['id']}/thumb/")
      except Exception as e: continue
      if len(img) < 3000: continue
      fn = f"{unit}__{name.replace(' ', '_')}__{n}.jpg"; open(os.path.join(out, fn), 'wb').write(img)
      meta[fn] = {'word': name, 'unit': unit, 'title': r.get('title'), 'creator': r.get('creator'), 'license': r.get('license'), 'license_version': r.get('license_version'), 'source': r.get('source'), 'page': r.get('foreign_landing_url')}
      n += 1
    print(name, n); time.sleep(0.4)
json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'), indent=1)
