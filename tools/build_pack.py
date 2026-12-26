#!/usr/bin/env python3
"""Готує installer/pack — файли дошки для встановлювача «однією кнопкою». Запускати після кожної зміни public/."""
import os, json, base64, hashlib, shutil
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P=os.path.join(R,'public'); O=os.path.join(R,'installer','pack')
T={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.txt':'text/plain; charset=utf-8'}
shutil.rmtree(O,ignore_errors=True); os.makedirs(O); files=[]
for d,_,fs in os.walk(P):
    for f in sorted(fs):
        p=os.path.join(d,f); b=open(p,'rb').read(); e=os.path.splitext(f)[1]; h=hashlib.sha256(b+e.encode()).hexdigest()[:32]; t=base64.b64encode(b)
        open(os.path.join(O,h+'.b64'),'wb').write(t); files.append({'path':'/'+os.path.relpath(p,P).replace(os.sep,'/'),'hash':h,'size':len(b),'b64':len(t),'type':T[e]})
LIVE='https://raw.githubusercontent.com/bzavydovskyi-spec/labboard/main/public/index.html'
json.dump({'files':sorted(files,key=lambda x:x['path']),'assets':{'run_worker_first':['/','/index.html']},'metadata':{'main_module':'worker.js','compatibility_date':'2025-11-01',
 'bindings':[{'type':'durable_object_namespace','name':'ROOMS','class_name':'Room'},{'type':'assets','name':'ASSETS'},{'type':'plain_text','name':'LIVE','text':LIVE}],
 'migrations':{'new_tag':'v1','steps':[{'new_sqlite_classes':['Room']}]}}},open(os.path.join(O,'pack.json'),'w'),ensure_ascii=False,indent=1)
print('Готово:',len(files),'файлів,',sum(f['b64'] for f in files)//1024,'КБ')
