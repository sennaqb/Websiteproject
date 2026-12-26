"""Pack each customer's pictures into one text file for hosts that limit the number of files.
usage: python3 packs.py <models/people> <out dir>"""
import base64, collections, glob, json, os, re, sys
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
got = collections.defaultdict(dict)
for f in sorted(glob.glob(src + '/*.webp')):
    name, k = re.match(r'(.+?)-((?:body|head|hair)(?:-[nr])?)\.webp$', os.path.basename(f)).groups()
    got[name][k] = base64.b64encode(open(f, 'rb').read()).decode()
for name, d in got.items():
    json.dump(d, open(f'{out}/{name}.pack.txt', 'w'), separators=(',', ':'))
print(len(got), 'packs')
