# Builds docs/bug-tracker.html from docs/tracker/bugs.json and the page template.
# Edit bugs.json (status: open | wip | fixed, fixedIn: version) and run: python3 docs/tracker/build.py
import json, os
here = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(here, 'bugs.json')))
ids = {f['id'] for f in data['features']}
bad = [b['id'] for b in data['bugs'] if b['feature'] not in ids]
assert not bad, 'bugs pointing at unknown features: %s' % bad
page = open(os.path.join(here, 'template.html')).read()
blob = json.dumps(data, ensure_ascii=False).replace('<', '\\u003c')
open(os.path.join(here, '..', 'bug-tracker.html'), 'w').write(page.replace('__DATA__', blob))
o = sum(b['status'] == 'open' for b in data['bugs']); f = sum(b['status'] == 'fixed' for b in data['bugs'])
print('features', len(data['features']), '| bugs', len(data['bugs']), '| open', o, '| fixed', f)
