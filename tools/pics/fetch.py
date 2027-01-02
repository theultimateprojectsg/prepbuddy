# 2 Jan 2027: fetch free-licence picture candidates (CC0 / public domain only) for the words in words.json,
# from Wikimedia Commons and Openverse. Records title, creator, licence and source page for each.
import json, os, sys, time, re, urllib.request, urllib.parse
W = json.load(open('tools/pics/words.json')); out = 'cand'; os.makedirs(out, exist_ok=True)
mp = os.path.join(out, 'meta.json'); meta = {}
only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 and sys.argv[1] else None
UA = {'User-Agent': 'PrepBuddy-pictures/1.0 (https://github.com/theultimateprojectsg/prepbuddy; education app)'}
def get(u, tries=4):
  for i in range(tries):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read()
    except urllib.error.HTTPError as e:
      if e.code == 429 and i < tries - 1: time.sleep(20 * (i + 1)); continue
      raise
PD = re.compile(r'^(cc0|public domain|pd\b|pd-|no restrictions)', re.I)
def commons(q):
  u = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'query', 'format': 'json', 'generator': 'search', 'gsrsearch': q + ' filetype:bitmap', 'gsrnamespace': 6, 'gsrlimit': 25,
      'prop': 'imageinfo', 'iiprop': 'url|extmetadata', 'iiurlwidth': 480})
  pages = sorted(json.loads(get(u)).get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 99))
  for p in pages:
    ii = (p.get('imageinfo') or [{}])[0]; em = ii.get('extmetadata', {}); lic = em.get('LicenseShortName', {}).get('value', '')
    if not PD.match(lic.strip()) or not ii.get('thumburl'): continue
    yield ii['thumburl'], {'title': p.get('title'), 'creator': re.sub('<[^>]+>', '', em.get('Artist', {}).get('value', ''))[:120], 'license': lic, 'source': 'wikimedia commons', 'page': ii.get('descriptionurl')}
def openverse(q):
  res = json.loads(get('https://api.openverse.org/v1/images/?' + urllib.parse.urlencode({'q': q, 'license': 'cc0,pdm', 'page_size': 10, 'mature': 'false'}))).get('results', [])
  for r in res:
    if r.get('source') == 'wikimedia': continue
    yield r.get('url'), {'title': r.get('title'), 'creator': r.get('creator'), 'license': r.get('license'), 'source': r.get('source'), 'page': r.get('foreign_landing_url')}
for unit, words in W.items():
  if only and unit not in only: continue
  for name, q in words.items():
    n = 0
    for src, per in ((commons, 4), (openverse, 3)):
      k = 0
      try:
        for url, m in src(q):
          if k >= per: break
          try: img = get(url)
          except Exception: continue
          try: # make it small (the original may be large)
            from PIL import Image; import io
            im = Image.open(io.BytesIO(img)).convert('RGB'); im.thumbnail((640, 640)); b = io.BytesIO(); im.save(b, 'JPEG', quality=82); img = b.getvalue()
          except Exception: continue
          if len(img) < 4000: continue
          fn = f"{unit}__{name.replace(' ', '_')}__{n}.jpg"; open(os.path.join(out, fn), 'wb').write(img)
          meta[fn] = dict(word=name, unit=unit, **m); n += 1; k += 1
      except Exception as e: print('search fail', src.__name__, name, e)
      time.sleep(9 if src is openverse else 0.5)
    print(name, n)
json.dump(meta, open(mp, 'w'), indent=1)
