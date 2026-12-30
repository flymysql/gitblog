#!/usr/bin/env python3
"""Generate aggregate-only seed from the known stale snapshot; NEVER copy comments."""
import json, pathlib, re, sys
root=pathlib.Path(__file__).resolve().parents[2]
backup=json.loads((root/'data/cloudbase-backup/latest.json').read_text())
index=json.loads((root/'data/posts.json').read_text())['posts']
posts={str(p['urlKey']):p for p in index if not p.get('draft')}
slugs={str(p['slug']):str(p['urlKey']) for p in index if not p.get('draft')}
pages={}
for row in backup['pageviews']['pages']:
    old_path=str(row['path']).rstrip('/') or '/'
    path=old_path
    if path.startswith('/post/'):
        key=path.removeprefix('/post/')
        key=key if key in posts else slugs.get(str(row.get('slug','')),slugs.get(key))
        if not key:
            raise ValueError('unmatched historical page: '+path)
        path='/post/'+key
    pv=int(row['pv'])
    if pv<0:raise ValueError('bad page count')
    item={'path':path,'pv':pv,'slug':str(row.get('slug') or ''),'title':str(row.get('title') or ''),'lastAt':int(row.get('lastAt') or 0)}
    # If legacy/canonical alias rows coexist, never double count duplicated snapshots.
    if path not in pages or pv>pages[path]['pv']:pages[path]=item
site=backup['pageviews']['site']
seed={'baselineAt':backup['generatedAt'],'site':{'pv':int(site['pv']),'uv':int(site['uv'])},'pages':list(sorted(pages.values(), key=lambda p:p['path']))}
assert seed['site']=={'pv':5351,'uv':223}, 'unexpected baseline; explicitly review'
assert len(seed['pages'])==86, 'unexpected duplicate/missing pages; explicitly review'
(root/'data/stats-baseline.json').write_text(json.dumps(seed,ensure_ascii=False,indent=2)+'\n')
def q(s):return "'"+str(s).replace("'","''")+"'"
sql=[f"INSERT OR IGNORE INTO metadata(id,baseline_at) VALUES(1,{q(seed['baselineAt'])});",f"INSERT OR IGNORE INTO site(id,pv,uv) VALUES(1,{seed['site']['pv']},{seed['site']['uv']});"]
for p in seed['pages']:
    sql.append("INSERT OR IGNORE INTO pages(path,slug,title,pv,last_at,historical) VALUES(%s,%s,%s,%d,%d,1);"%(q(p['path']),q(p['slug']),q(p['title']),p['pv'],p['lastAt']))
(root/'cloudflare/stats/baseline.sql').write_text('\n'.join(sql)+'\n')
print(f"Aggregate baseline only: {len(seed['pages'])} pages; site PV {seed['site']['pv']}, UV {seed['site']['uv']}; {seed['baselineAt']}")
