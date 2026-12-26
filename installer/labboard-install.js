/*
  LABBoard — встановлювач сервера «однією кнопкою».  Проєкт LAB Богдана Завидовського.
  Цей файл цілком вставляється в редактор окремого Worker з назвою labboard-install.

  Як працює (офіційний механізм Cloudflare «claim deployments»):
  1. Дошка просить задачу (/challenge) і розв'язує її в браузері вчителя.
  2. /create: створює тимчасовий акаунт Cloudflare, розгортає в ньому LABBoard із публічного репозиторію
     й повертає адресу сервера та посилання «забрати собі». На це вчитель має 60 хвилин.
  Токен тимчасового акаунта лишається тут і ніде не зберігається. Нічого не журналюємо.
*/
const REPO = 'https://raw.githubusercontent.com/bzavydovskyi-spec/labboard/main/';
const CF = 'https://api.cloudflare.com/client/v4';
const HOSTS = [/^https:\/\/labboard\.b-zavydovskyi\.workers\.dev$/, /^https:\/\/([\w-]+\.)*labproject\.com\.ua$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const NAME = 'labboard';

class Stop extends Error { constructor(r, stage, status) { super(r); this.r = r; this.stage = stage; this.status = status; } }

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '', ok = HOSTS.some(h => h.test(origin));
    const head = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'vary': 'Origin', ...(ok ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' } : {}) };
    const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: head });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
    if (url.pathname === '/ok') return out({ ok: true, app: 'labboard-install', v: 1 });
    if (request.method !== 'POST') return out({ ok: false, r: 'method' }, 405);
    if (!ok) return out({ ok: false, r: 'origin' }, 403);
    const api = (env && env.CF_API) || CF, repo = (env && env.REPO) || REPO;
    try {
      if (url.pathname === '/challenge') {
        const c = await call(api + '/provisioning/previews/challenge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, 'challenge');
        return out({ ok: true, challengeToken: c.challengeToken, seed: c.seed, k: c.k, g: c.g });
      }
      if (url.pathname === '/create') {
        if (+(request.headers.get('content-length') || 0) > 4_000_000) throw new Stop('big', 'input');
        const b = await request.json().catch(() => null);
        if (!b || b.accept !== true || typeof b.challengeToken !== 'string' || typeof b.checkpoints !== 'string') throw new Stop('input', 'input');
        return out({ ok: true, ...(await create(api, repo, b)) });
      }
      return out({ ok: false, r: 'path' }, 404);
    } catch (e) {
      return out({ ok: false, r: e instanceof Stop ? e.r : 'fail', stage: e.stage || '', status: e.status || 0 });
    }
  }
};

async function call(url, init, stage) {
  let r; try { r = await fetch(url, init); } catch (_) { throw new Stop('net', stage); }
  const j = await r.json().catch(() => null);
  if (r.status === 429) throw new Stop('busy', stage, 429);
  if (!r.ok || !j || j.success === false) { const e = new Stop('fail', stage, r.status); e.code = j && j.errors && j.errors[0] && j.errors[0].code; throw e; }
  return j.result || {};
}

async function create(api, repo, b) {
  // пакет беремо до створення акаунта: якщо GitHub недоступний, нічого не створюємо даремно
  const [pr, wr] = await Promise.all([fetch(repo + 'installer/pack/pack.json'), fetch(repo + 'src/worker.js')]).catch(() => { throw new Stop('net', 'pack'); });
  if (!pr.ok || !wr.ok) throw new Stop('fail', 'pack', pr.ok ? wr.status : pr.status);
  const pack = await pr.json(), code = await wr.text();

  const made = await call(api + '/provisioning/previews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    termsOfService: 'https://www.cloudflare.com/terms/', privacyPolicy: 'https://www.cloudflare.com/privacypolicy/', acceptTermsOfService: 'yes',
    challengeToken: b.challengeToken, solution: { checkpoints: b.checkpoints } }) }, 'account');
  if (!made.account || !made.account.apiToken || !made.claim || !made.claim.url) throw new Stop('fail', 'account');
  const acc = api + '/accounts/' + made.account.id, auth = { Authorization: 'Bearer ' + made.account.apiToken }, js = { ...auth, 'content-type': 'application/json' };

  // 1. файли дошки
  const manifest = {}, by = {};
  for (const f of pack.files) { manifest[f.path] = { hash: f.hash, size: f.size }; by[f.hash] = f; }
  const ses = await call(acc + `/workers/scripts/${NAME}/assets-upload-session`, { method: 'POST', headers: js, body: JSON.stringify({ manifest }) }, 'files');
  let jwt = (ses.buckets || []).length ? '' : ses.jwt; const up = { Authorization: 'Bearer ' + ses.jwt };
  if (single(ses.jwt)) {
    for (const h of (ses.buckets || []).flat()) { const f = by[h], src = await file(repo + 'public' + f.path);
      const r = await call(acc + '/workers/assets/upload/' + h, { method: 'POST', headers: { ...up, 'content-type': f.type }, body: sized(src.body, f.size) }, 'files'); if (r.jwt) jwt = r.jwt; }
  } else for (const bucket of ses.buckets || []) { const r = await call(acc + '/workers/assets/upload?base64=true', await form(repo, bucket.map(h => by[h]), up), 'files'); if (r.jwt) jwt = r.jwt; }
  if (!jwt) throw new Stop('fail', 'files');

  // 2. сам сервер
  const fd = new FormData();
  fd.append('metadata', new Blob([JSON.stringify({ ...pack.metadata, assets: { jwt, config: pack.assets } })], { type: 'application/json' }));
  fd.append('worker.js', new Blob([code], { type: 'application/javascript+module' }), 'worker.js');
  await call(acc + `/workers/scripts/${NAME}`, { method: 'PUT', headers: auth, body: fd }, 'server');

  // 3. адреса
  let sub = '';
  try { sub = (await call(acc + '/workers/subdomain', { headers: auth }, 'address')).subdomain || ''; } catch (e) { if (e.r === 'busy') throw e; }
  if (!sub) sub = (await call(acc + '/workers/subdomain', { method: 'PUT', headers: js, body: JSON.stringify({ subdomain: 'lab-' + rnd(8) }) }, 'address')).subdomain;
  await call(acc + `/workers/scripts/${NAME}/subdomain`, { method: 'POST', headers: js, body: JSON.stringify({ enabled: true }) }, 'address');

  const exp = Math.min(Date.parse(made.claim.expiresAt) || Infinity, Date.parse(made.account.expiresAt) || Infinity);
  return { server: `https://${NAME}.${sub}.workers.dev`, claim: made.claim.url, expires: isFinite(exp) ? exp : Date.now() + 3600e3 };
}

const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
function single(jwt) { try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).wrangler_single_asset_uploads === true; } catch (_) { return false; } }
async function file(u) { const r = await fetch(u); if (!r.ok || !r.body) throw new Stop('net', 'files', r.status); return r; }
function sized(body, n) { const s = new FixedLengthStream(n); body.pipeTo(s.writable).catch(() => {}); return s.readable; }

/* Форма збирається потоком із готових base64-файлів: Worker нічого не кодує й не тримає в пам'яті */
async function form(repo, files, up) {
  const bnd = '----lab' + rnd(20), enc = new TextEncoder(), end = enc.encode(`--${bnd}--\r\n`), parts = []; let size = end.length;
  for (const f of files) { const h = enc.encode(`--${bnd}\r\nContent-Disposition: form-data; name="${f.hash}"; filename="${f.hash}"\r\nContent-Type: ${f.type}\r\n\r\n`); parts.push([h, f]); size += h.length + f.b64 + 2; }
  const s = new FixedLengthStream(size);
  (async () => { const w = s.writable;
    const put = async d => { const x = w.getWriter(); await x.write(d); x.releaseLock(); };
    try { for (const [h, f] of parts) { await put(h); await (await file(repo + 'installer/pack/' + f.hash + '.b64')).body.pipeTo(w, { preventClose: true }); await put(enc.encode('\r\n')); } await put(end); await w.close(); }
    catch (e) { try { await w.abort(e); } catch (_) {} } })();
  return { method: 'POST', headers: { ...up, 'content-type': 'multipart/form-data; boundary=' + bnd }, body: s.readable };
}
