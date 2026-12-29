"""Шкільна тестова збірка LABBoard: офлайн, без онлайн-функцій, Функціонал+ увімкнено.
   python3 tools/build_school.py ШЛЯХ/LABBoard-DEV.html ВИХІДНА_ПАПКА [--name "назва закладу"]"""
import sys, os, json, shutil, argparse
ap=argparse.ArgumentParser(); ap.add_argument('dev'); ap.add_argument('out'); ap.add_argument('--name',default='вчителів ліцею «Обдарованість»'); ap.add_argument('--mark',default='Тестова версія · ліцей «Обдарованість» · не для поширення',help='підпис на екрані й у експорті'); ap.add_argument('--expires',default='2026-12-24',help='останній день роботи (РРРР-ММ-ДД), до 23:59 за Києвом')
a=ap.parse_args(); h=open(a.dev,encoding='utf-8').read(); root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def rep(old,new):
    global h
    if h.count(old)!=1: sys.exit(f'Не знайшов рівно один раз: {old[:70]}')
    h=h.replace(old,new)
rep('<title>LABBoard · DEV — повний доступ</title>','<title>LABBoard · шкільна версія</title>')
rep("const PLUS={active:true,name:'Розробник · повний доступ',dev:true};  // DEV-збірка: усе відкрито",f"const PLUS={{active:true,name:{json.dumps('Тестова версія для '+a.name)},dev:true}};")
exp=(a.expires+'T23:59:59+02:00') if a.expires else ''
rep('<meta name="theme-color" content="#14281f">','<meta name="theme-color" content="#17223f">\n<script>window.LAB_EDITION=\'school\';'+(f"window.LAB_EXPIRES='{exp}';" if exp else '')+(f"window.LAB_WATERMARK={json.dumps(a.mark,ensure_ascii=False)};" if a.mark else '')+'</script>')
os.makedirs(os.path.join(a.out,'vendor'),exist_ok=True)
open(os.path.join(a.out,'index.html'),'w',encoding='utf-8').write(h)
pub=os.path.join(root,'public')
for f in ['icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png','fonts-pdf.json']: shutil.copy(os.path.join(pub,f),os.path.join(a.out,f))
for f in ['pdf.min.mjs','pdf.worker.min.mjs','PDFJS-LICENSE.txt']: shutil.copy(os.path.join(pub,'vendor',f),os.path.join(a.out,'vendor',f))
m=json.load(open(os.path.join(pub,'manifest.webmanifest'),encoding='utf-8')); m['name']='LABBoard — шкільна версія'; m['short_name']='LABBoard'; m['id']='labboard-school'
json.dump(m,open(os.path.join(a.out,'manifest.webmanifest'),'w',encoding='utf-8'),ensure_ascii=False,indent=2)
open(os.path.join(a.out,'sw.js'),'w',encoding='utf-8').write("""/* LABBoard (шкільна версія): усе для роботи без інтернету зберігається на пристрої */
const CACHE = 'labboard-school-2.9.2';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable.png', './apple-touch-icon.png', './fonts-pdf.json', './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('.html')) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))); return; }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return res; })));
});
""")
print('Готово:',a.out)
