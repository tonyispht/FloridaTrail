#!/usr/bin/env python3
"""Step 0: downloads the public Florida Trail layers (Florida Trail Association / USFS, ArcGIS). Usage: python3 -I tools/ft/fetch.py CACHE_DIR"""
import json,os,urllib.request,urllib.parse,sys
os.makedirs(sys.argv[1],exist_ok=True);os.chdir(sys.argv[1])
A='https://services9.arcgis.com/soy9dtLUh5hYXg8U/arcgis/rest/services/'
def j(u): return json.load(urllib.request.urlopen(u.replace(' ','%20'),timeout=120))
r=j(A+'?f=json')
print([s['name'] for s in r['services']])
def get(p):
    out=[];off=0
    while True:
        d=j(p+f'/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultOffset={off}&resultRecordCount=1000')
        if 'features' not in d: print(d);break
        out+=d['features'];off+=len(d['features'])
        if not d['features'] or not(d.get('exceededTransferLimit') or d.get('properties',{}).get('exceededTransferLimit')):break
    return out
for s in ['FNST Master','FT_Campsites','Gateway_Communities','FT_Gateway_Communities','Managed_Conservation_Areas','Gateway_Community_Businesses_WFL1_view','Florida_National_Scenic_Trail_WFL1','MyMapService']:
    try:
        m=j(A+s+'/FeatureServer?f=json')
        for l in m.get('layers',[]):
            f=get(A+s+f"/FeatureServer/{l['id']}")
            fn=f"{s.replace(' ','_')}-{l['id']}.json";json.dump(f,open(fn,'w'))
            print('##',s,l['id'],l['name'],len(f),json.dumps(f[0]['properties'])[:900] if f else '')
    except Exception as e: print(s,e)
