const el = id => document.getElementById(id);
const content = el('content');
let sha, original;
const dirty = () => original !== undefined && content.value !== original;
const message = text => { el('status').textContent = text; };
async function api(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('شغّل صفحة الإدارة من الخادم المحلي الموضّح في README.');
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), {status: response.status});
  return data;
}
async function load() {
  const file = await api('library');
  content.value = file.content;
  original = content.value;
  sha = file.sha;
  el('save').disabled = true;
  el('editor').hidden = false;
  el('auth').hidden = true;
  message('تم تحميل أحدث نسخة من main.');
}
function action(id, run) {
  el(id).onclick = async () => {
    const buttons = document.querySelectorAll('button');
    buttons.forEach(b => b.disabled = true);
    content.readOnly = true;
    try { await run(); } catch (e) { message(e.message); }
    finally {
      buttons.forEach(b => b.disabled = false);
      content.readOnly = false;
      el('save').disabled = !dirty();
    }
  };
}
action('login', async () => {
  const device = await api('login', {});
  el('code').textContent = device.code;
  el('device').hidden = false;
  message('بانتظار موافقتك في GitHub…');
  let delay = device.interval;
  try {
    while (true) {
      await new Promise(resolve => setTimeout(resolve, delay * 1000));
      const result = await api('poll', {});
      if (result.ready) break;
      delay = result.wait;
    }
    await load();
  } finally { el('device').hidden = true; }
});
action('save', async () => {
  try { JSON.parse(content.value); } catch (e) { throw new Error('خطأ في JSON: ' + e.message); }
  if (!confirm('حفظ التعديلات في library.json على فرع main؟')) return;
  const result = await api('library', {sha, content: content.value});
  sha = result.sha;
  original = content.value;
  message('تم حفظ التعديلات على GitHub.');
});
action('reload', async () => {
  if (!dirty() || confirm('تجاهل التعديلات المحلية وتحميل آخر نسخة؟')) await load();
});
action('logout', async () => {
  if (dirty() && !confirm('تسجيل الخروج وتجاهل التعديلات المحلية؟')) return;
  await api('logout', {});
  original = undefined;
  location.reload();
});
content.oninput = () => { el('save').disabled = !dirty(); };
window.addEventListener('beforeunload', event => {
  if (dirty()) { event.preventDefault(); event.returnValue = ''; }
});
load().catch(e => { if (e.status !== 401) message(e.message); });
