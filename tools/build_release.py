"""Робить публічну збірку дошки: public/index.html з DEV-файлу.
   python3 tools/build_release.py ШЛЯХ/LABBoard-DEV.html --repo https://github.com/ЛОГІН/labboard
Що змінюється: Функціонал+ закрито (відкривається ключем), посилання на покупку й кнопку Deploy.
   --owner-host АДРЕСА  — на цій адресі (і лише на ній) відкрито все: авторська копія на вашому Cloudflare.
                          Можна кілька разів: --owner-host labboard.xxx.workers.dev --owner-host board.my.site
   --owner              — повністю відкрита збірка (не викладайте її в публічний репозиторій!)."""
import sys, json, argparse, os
ap=argparse.ArgumentParser(); ap.add_argument('dev'); ap.add_argument('--repo',default=''); ap.add_argument('--buy',default='https://t.me/zavydovsky_lab_bot?start=lb_buy'); ap.add_argument('--out',default='public/index.html'); ap.add_argument('--owner-host',action='append',default=[]); ap.add_argument('--owner',action='store_true')
a=ap.parse_args(); h=open(a.dev,encoding='utf-8').read()
def rep(old,new):
    global h
    if h.count(old)!=1: sys.exit(f'Не знайшов рівно один раз: {old[:70]}')
    h=h.replace(old,new)
rep('<title>LABBoard · DEV — повний доступ</title>','<title>LABBoard — дошка, на якій хочеться пояснювати</title>')
OLD="const PLUS={active:true,name:'Розробник · повний доступ',dev:true};  // DEV-збірка: усе відкрито"
if a.owner: rep(OLD,"const PLUS={active:true,name:'Автор · повний доступ',dev:true};")
elif a.owner_host:
    hosts=[x.strip().lower().replace('https://','').replace('http://','').strip('/') for x in a.owner_host]
    rep(OLD,f"const PLUS=({json.dumps(hosts)}).includes(location.hostname.toLowerCase())?{{active:true,name:'Автор · повний доступ',dev:true}}:{{active:false,name:'',dev:false}};")
else: rep(OLD,"const PLUS={active:false,name:'',dev:false};")
rep("const BUY_URL='';",f"const BUY_URL={json.dumps(a.buy)};")
rep("const DEPLOY_REPO='';",f"const DEPLOY_REPO={json.dumps(a.repo)};")
os.makedirs(os.path.dirname(a.out),exist_ok=True); open(a.out,'w',encoding='utf-8').write(h)
print('Готово:',a.out,round(len(h)/1024),'KB','| repo:',a.repo or '(не вказано)','| автор:',('усе відкрито' if a.owner else ', '.join(a.owner_host) or '—'))
