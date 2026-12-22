#!/usr/bin/env python3
"""Step 2: reads mile points out of the text of the Florida Trail Data Book (pdftotext -layout db24.pdf db24.txt) and pins them to the route.
Usage: python3 -I tools/ft/databook.py CACHE_DIR
The Data Book itself (floridatrail.org) is not in this repository; only the numbers derived from it are used."""
import sys,re,json,pickle,math,difflib
import numpy as np
from scipy.spatial import cKDTree
C=sys.argv[1].rstrip('/')+'/'
S=pickle.load(open(C+'samples.pkl','rb'));lon,lat,sa=S['lon'],S['lat'],S['sa'];MI=1609.344
T=cKDTree(np.c_[lon*math.cos(math.radians(28.8))*111320,lat*110950])
def snap(x,y):
    d,i=T.query([x*math.cos(math.radians(28.8))*111320,y*110950]);return round(float(sa[i]/MI),2),round(float(d))
OFF={'1':0,'2W':94.2,'3':149.7,'4E':263.5,'5':467.5,'6':688.8,'7':880.8,'8S':1056.3}
reg=None;ent=[];cur=None
for l in open(C+'db24.txt'):
    m=re.match(r'\s+Region (\w+) ',l)
    if m: reg=m.group(1);cur=None;continue
    if reg not in OFF or 'Databook Table' in l or re.match(r'^0000',l) or not l.strip() or 'Description' in l: continue
    m=re.match(r'^\s{2,}(.*?)\s{2,}(?:(\d+\.\d)\s+)?(\d+\.\d)\s+(?:(\S+-\d+)\s+)?(\d+\.\d)\s*$',l)
    if m: cur=[round(OFF[reg]+float(m.group(3)),1),m.group(1).strip()];ent.append(cur)
    elif cur is not None and l.startswith('      '): cur[1]+=' '+l.strip()
json.dump(ent,open(C+'db.json','w'));print('databook entries',len(ent),ent[0],ent[-1])
camps=[]
for f in json.load(open(C+'FT_Campsites-0.json')):
    p=f['properties'];g=f['geometry']
    if not g: continue
    m,d=snap(*g['coordinates'][:2])
    if d<1700: camps.append([m,d,(p['Campsite_Name'] or '').strip(),p['Campsite_Type'],p['Picnic_Tables']=='Yes',p['FireRing']=='Yes',(p['Comments'] or '').strip(),g['coordinates'][0],g['coordinates'][1]])
camps.sort();print(len(camps))
W=lambda s:re.sub(r'\b(camp|campsite|campground|designated|rec|area|state|park|recreation|the|cg|c|w|pt|fg)\b','',re.sub(r'[^a-z ]','',s.lower())).split()
an=[]
for m,d,n,*r in camps:
    w=W(n)
    if not w: continue
    c=[e for e in ent if abs(e[0]-m)<16 and all(x in re.sub(r'[^a-z ]','',e[1].lower()).split() for x in w) and re.search(r'\bC\b|CG|amp',e[1])]
    if c: e=min(c,key=lambda e:abs(e[0]-m));an.append((e[0],m,n))
for a in an: print(a[0],a[1],round(a[1]-a[0],1),a[2])
json.dump(camps,open(C+'camps.json','w'));json.dump(an,open(C+'anchors.json','w'))
