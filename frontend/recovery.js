import { projectUrl, publishableKey } from '../supabase-client.js';

const $ = selector => document.querySelector(selector);
const login = $('#login'), recover = $('#recover'), reset = $('#reset');
const key = 'anime-library.recovery.v1';
const callback = location.origin + (location.pathname==='/anime-library/admin/' ? '/anime-library/admin.html' : location.pathname);
let access, timer, busy = false;
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

function show(form, message = '') {
  for (const entry of [login, recover, reset]) {
    entry.hidden = entry !== form;
    if (entry.hidden) entry.reset();
  }
  $('output').textContent = message;
}
async function auth(path, body, bearer) {
  const response = await fetch(projectUrl + '/auth/v1/' + path, {
    method: path === 'user' ? 'PUT' : 'POST',
    headers: { apikey: publishableKey, 'Content-Type': 'application/json',
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw Object.assign(Error(), { status: response.status });
  return response;
}
function finish(message) {
  clearTimeout(timer);
  if (access) auth('logout?scope=local', {}, access).catch(() => {});
  access = undefined;
  show(login, message);
}
async function submit(action, failure) {
  if (busy) return;
  busy = true;
  login.inert = recover.inert = reset.inert = true;
  $('output').textContent = 'جارٍ تنفيذ الطلب…';
  try { await action(); }
  catch (error) {
    if (error.status === 429) $('output').textContent = 'طلبات كثيرة. انتظر قليلًا ثم حاول مجددًا.';
    else failure(error);
  } finally {
    busy = login.inert = recover.inert = reset.inert = false;
  }
}
$('#forgot').onclick = () => {
  $('#address').value = $('#email').value;
  show(recover);
  $('#address').focus();
};
for (const button of document.querySelectorAll('.back')) button.onclick = () => finish('');
recover.onsubmit = event => {
  event.preventDefault();
  submit(async () => {
    const verifier = encode(crypto.getRandomValues(new Uint8Array(48)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const entry = JSON.stringify({ verifier, time: Date.now() });
    const previous = localStorage.getItem(key);
    localStorage.setItem(key, entry);
    try { await auth('recover?redirect_to=' + encodeURIComponent(callback), {
      email: $('#address').value.trim(), code_challenge: encode(new Uint8Array(digest)),
      code_challenge_method: 's256',
    }); } catch (error) {
      if (localStorage.getItem(key) === entry) {
        if (previous) localStorage.setItem(key, previous);
        else localStorage.removeItem(key);
      }
      throw error;
    }
    $('output').textContent = 'إذا كان البريد مسجّلًا، فستصلك رسالة. افتح أحدث رابط في هذا المتصفح وتحقّق من مجلد الرسائل غير المرغوب فيها.';
  }, () => { $('output').textContent = 'تعذر طلب الرابط. تأكد من الاتصال والسماح بتخزين بيانات الموقع.'; });
};
reset.onsubmit = event => {
  event.preventDefault();
  const password = $('#newPass').value;
  if (password !== $('#repeatPass').value) {
    $('output').textContent = 'كلمتا المرور غير متطابقتين.';
    return;
  }
  if (!access) return finish('اطلب رابط استعادة جديدًا.');
  submit(async () => {
    await auth('user', { password }, access);
    finish('تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.');
  }, error => {
    if ([401,403].includes(error.status)) finish('انتهت صلاحية الرابط. اطلب رابطًا جديدًا.');
    else $('output').textContent = 'تعذر الحفظ. اختر كلمة مرور قوية ومختلفة عن السابقة وحاول مجددًا.';
  });
};
const query = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
if (query.has('code') || query.has('error') || fragment.has('error')) {
  history.replaceState(null, '', location.pathname);
  const invalid = 'تعذر فتح رابط الاستعادة. اطلب رابطًا جديدًا وافتحه في المتصفح نفسه على الجهاز نفسه.';
  submit(async () => {
    const pending = JSON.parse(localStorage.getItem(key) || 'null');
    if (!pending?.verifier || Date.now() - pending.time > 3600000 || !query.get('code')) return finish(invalid);
    const response = await auth('token?grant_type=pkce', {
      auth_code: query.get('code'), code_verifier: pending.verifier,
    });
    const session = await response.json();
    if (!session.access_token) return finish(invalid);
    access = session.access_token;
    localStorage.removeItem(key);
    timer = setTimeout(() => finish(invalid), 10 * 60 * 1000);
    show(reset);
    $('#newPass').focus();
  }, () => finish(invalid));
}
window.addEventListener('pagehide', () => { if (access) finish(''); });
