import {api} from './admin-api.js';
import {renderCatalog} from './admin-view.js';

const el = id => document.getElementById(id);
let sha, original, library, pendingUrl;
let editorBusy = false;
const serialize = () => JSON.stringify(library, null, 2) + '\n';
const dirty = () => original !== undefined && serialize() !== original;
const message = text => { el('status').textContent = text; };

function animeUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) ||
        !['yalanime.com', 'www.yalanime.com'].includes(url.hostname) ||
        url.username || url.password || url.port || !/^\/anime\/[^/]+\/?$/.test(url.pathname)) return null;
    return 'https://yalanime.com' + url.pathname.replace(/\/$/, '') + '/';
  } catch {
    return null;
  }
}

function render() {
  renderCatalog(el('catalog'), library.anime, el('search').value, {
    busy: editorBusy,
    onRemoveEpisode: sha ? removeEpisode : undefined,
    onRemoveShow: sha ? removeShow : undefined,
  });
}

function removeEpisode(show, episode) {
  show.episodes = show.episodes.filter(item => item !== episode);
  updateDraft();
}

function removeShow(show) {
  library.anime = library.anime.filter(item => item !== show);
  updateDraft();
}

function updateDraft() {
  render();
  el('save').disabled = !dirty();
  message(dirty() ? 'توجد تعديلات محلية. احفظها لتحديث المكتبة على GitHub.' : 'لا توجد تعديلات للحفظ.');
}
async function load() {
  const file = await api('library');
  library = JSON.parse(file.content);
  original = serialize();
  sha = file.sha;
  render();
  el('save').disabled = true;
  el('editor').hidden = false;
  el('auth').hidden = true;
  el('logout').hidden = false;
  el('reload').hidden = false;
  message('تم تحميل أحدث نسخة من main.');
  if (pendingUrl) {
    const url = pendingUrl;
    pendingUrl = undefined;
    addToDraft(url);
  }
}
function action(id, run) {
  el(id).onclick = async () => {
    const buttons = Array.from(document.querySelectorAll('button:not(:disabled)'));
    const lockEditor = id !== 'login';
    editorBusy = lockEditor;
    const locked = lockEditor ? buttons : [el('login')];
    locked.forEach(button => { button.disabled = true; });
    el('anime-url').readOnly = lockEditor;
    el('add-form').inert = lockEditor;
    try { await run(); } catch (e) { message(e.message); }
    finally {
      editorBusy = false;
      locked.forEach(button => { button.disabled = false; });
      el('anime-url').readOnly = false;
      el('add-form').inert = false;
      el('save').disabled = !dirty();
      if (library) render();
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
  if (!confirm('حفظ التعديلات في library.json على فرع main؟')) return;
  const content = serialize();
  const result = await api('library', {sha, content});
  sha = result.sha;
  original = content;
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
el('search').oninput = render;
function addToDraft(url) {
  if (library.anime.some(show => animeUrl(show.animeUrl) === url)) return message('هذا الأنمي موجود في المكتبة.');
  library.anime.push({animeUrl: url});
  el('anime-url').value = '';
  el('search').value = '';
  updateDraft();
}
el('add-form').onsubmit = event => {
  event.preventDefault();
  const url = animeUrl(el('anime-url').value.trim());
  if (!url) return message('أدخل رابط صفحة أنمي من Yalanime، ويجب أن يبدأ بـ https://.');
  if (!sha) {
    pendingUrl = url;
    return message('تم تجهيز الرابط. سجّل الدخول لإضافته إلى مسودة المكتبة.');
  }
  addToDraft(url);
};
window.addEventListener('beforeunload', event => {
  if (dirty()) { event.preventDefault(); event.returnValue = ''; }
});
load().catch(async error => {
  try {
    const response = await fetch('/library.json');
    if (!response.ok) throw new Error();
    const snapshot = await response.json();
    if (sha) return;
    library = snapshot;
    render();
    el('editor').hidden = false;
    el('logout').hidden = true;
    el('reload').hidden = true;
    message(error.status === 401 ? 'تُعرض نسخة المكتبة المحلية. سجّل الدخول لحفظ التعديلات على GitHub.' : error.message);
  } catch {
    if (error.status !== 401) message(error.message);
  }
});
