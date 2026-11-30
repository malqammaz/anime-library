import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const client = process.env.GITHUB_CLIENT_ID;
const port = Number(process.env.PORT || 4317);
const endpoint = 'https://api.github.com/repos/malqammaz/anime-library/contents/library.json';
const sessions = new Map();
const assets = new Map([['/', ['admin.html', 'text/html']], ['/admin.html', ['admin.html', 'text/html']], ['/admin.js', ['admin.js', 'text/javascript']], ['/catalog-config.js', ['catalog-config.js', 'text/javascript']], ['/supabase-catalog.js', ['supabase-catalog.js', 'text/javascript']], ['/library.json', ['library.json', 'application/json']]]);
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
async function github(url, options) {
  const r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(25000) });
  if (!r.ok) fail(r.status, r.status === 409 ? 'تغيّرت المكتبة على GitHub. أعد تحميل النسخة الحديثة ثم كرّر تعديلاتك.' : 'رفض GitHub الطلب (' + r.status + '). تحقق من صلاحية الحساب والتطبيق على المستودع.');
  return r;
}
async function oauth(path, form) {
  return (await github('https://github.com/login/' + path, { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ client_id: client, ...form }) })).json();
}
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) fail(413, 'حجم الملف أكبر من حدّ المحرر (16 MiB).');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'صيغة JSON غير صحيحة.'); }
}
setInterval(() => {
  for (const [id, s] of sessions) if (s.until < Date.now()) sessions.delete(id);
}, 60000).unref();

export const server = http.createServer(async (req, res) => {
  const origin = 'http://127.0.0.1:' + server.address().port;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://kkeccyhbpwevqfxpvuek.supabase.co; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const json = value => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(value)); };
  try {
    if (req.headers.host !== new URL(origin).host) fail(403, 'عنوان محلي غير صالح.');
    if (req.method === 'POST' && req.headers.origin !== origin) fail(403, 'مصدر الطلب غير صالح.');
    const path = req.url;
    if (req.method === 'GET' && assets.has(path)) {
      const [file, type] = assets.get(path);
      res.setHeader('Content-Type', type + '; charset=utf-8');
      return res.end(await readFile(new URL('../' + file, import.meta.url)));
    }
    const id = /(?:^|;\s*)admin=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    const s = sessions.get(id);
    if (req.method === 'POST' && path === '/api/login') {
      if (!client) fail(503, 'حدّد GITHUB_CLIENT_ID ثم أعد تشغيل الخادم.');
      const d = await oauth('device/code', {});
      if (!d.device_code || !d.user_code) fail(400, 'تحقق من Client ID وفعّل Device Flow في GitHub App.');
      const key = randomBytes(32).toString('hex');
      sessions.delete(id);
      sessions.set(key, { device: d.device_code, interval: (d.interval || 5) * 1000, next: 0, until: Date.now() + d.expires_in * 1000 });
      res.setHeader('Set-Cookie', 'admin=' + key + '; HttpOnly; SameSite=Strict; Path=/');
      return json({ code: d.user_code, interval: d.interval || 5 });
    }
    if (req.method === 'POST' && path === '/api/logout') {
      sessions.delete(id);
      res.setHeader('Set-Cookie', 'admin=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/');
      return json({});
    }
    if (!s || Date.now() >= s.until) fail(401, 'سجّل الدخول عبر GitHub.');
    if (req.method === 'POST' && path === '/api/poll' && s.device) {
      if (Date.now() < s.next) return json({ wait: Math.ceil((s.next - Date.now()) / 1000) });
      s.next = Date.now() + s.interval;
      const d = await oauth('oauth/access_token', { device_code: s.device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
      if (d.error === 'slow_down') s.interval += 5000;
      if (['authorization_pending','slow_down'].includes(d.error)) return json({ wait: s.interval / 1000 });
      if (!d.access_token) { sessions.delete(id); fail(401, 'انتهت محاولة الدخول أو رُفضت. ابدأ من جديد.'); }
      delete s.device;
      s.token = d.access_token;
      s.until = Date.now() + Math.min(d.expires_in || 3600, 3600) * 1000;
      return json({ ready: true });
    }
    if (!s.token) fail(401, 'أكمل تسجيل الدخول.');
    const headers = { Authorization: 'Bearer ' + s.token, Accept: 'application/vnd.github+json' };
    if (path === '/api/library' && req.method === 'GET') {
      const r = await github(endpoint + '?ref=main', { headers: { ...headers, Accept: 'application/vnd.github.raw+json' } });
      const bytes = Buffer.from(await r.arrayBuffer());
      const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
      return json({ sha, content: bytes.toString('utf8') });
    }
    if (path === '/api/library' && req.method === 'POST') {
      const { sha, content } = await readBody(req);
      if (!/^[0-9a-f]{40}$/.test(sha) || typeof content !== 'string') fail(400, 'طلب حفظ غير صالح.');
      let library;
      try { library = JSON.parse(content); } catch { fail(400, 'صحّح صيغة JSON قبل الحفظ.'); }
      if (!Array.isArray(library?.anime) || library.anime.some(a => !a || typeof a !== 'object' || Array.isArray(a) || !(typeof a.title === 'string' && a.title.trim() || typeof a.animeUrl === 'string' && a.animeUrl.trim()))) fail(400, 'يحتاج كل سجل في anime إلى عنوان أو animeUrl.');
      const r = await github(endpoint, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ sha, branch: 'main', message: 'Update anime library from admin page', content: Buffer.from(content).toString('base64') }) });
      return json({ sha: (await r.json()).content.sha });
    }
    fail(404, 'الصفحة غير موجودة.');
  } catch (e) {
    res.statusCode = e.status || 502;
    json({ error: e.status ? e.message : 'تعذر الاتصال بـ GitHub. حاول مجددًا.' });
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Anime library admin: http://127.0.0.1:' + server.address().port);
});
