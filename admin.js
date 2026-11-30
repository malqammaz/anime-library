import {createCatalogDatabase} from './catalog-database.js';
import {renderCatalog} from './admin-view.js';

const el = id => document.getElementById(id);
let revision, original, library, pendingUrl, adminDatabase;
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
    onRemoveEpisode: adminDatabase ? removeEpisode : undefined,
    onRemoveShow: adminDatabase ? removeShow : undefined,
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
  message(dirty() ? 'توجد تعديلات محلية. احفظها لتحديث المكتبة.' : 'لا توجد تعديلات للحفظ.');
}
async function load() {
  const client = adminDatabase;
  const record = await (client || createCatalogDatabase()).load();
  if (client !== adminDatabase) return;
  if (!record) throw new Error('لم تُنقل بيانات المكتبة إلى قاعدة البيانات بعد.');
  library = record.document;
  original = serialize();
  revision = record.revision;
  render();
  el('save').disabled = true;
  el('editor').hidden = false;
  el('auth').hidden = Boolean(adminDatabase);
  el('logout').hidden = !adminDatabase;
  el('reload').hidden = !adminDatabase;
  message(adminDatabase ? 'تم تحميل أحدث نسخة من المكتبة.' : 'سجّل الدخول لحفظ التعديلات.');
  if (pendingUrl && adminDatabase) {
    const url = pendingUrl;
    pendingUrl = undefined;
    addToDraft(url);
  }
}
function action(id, run) {
  el(id).onclick = async () => {
    const buttons = Array.from(document.querySelectorAll('button:not(:disabled)'));
    editorBusy = true;
    buttons.forEach(button => { button.disabled = true; });
    el('anime-url').readOnly = true;
    el('add-form').inert = true;
    try { await run(); } catch (e) { message(e.message); }
    finally {
      editorBusy = false;
      buttons.forEach(button => { button.disabled = false; });
      el('anime-url').readOnly = false;
      el('add-form').inert = false;
      el('save').disabled = !dirty();
      if (library) render();
    }
  };
}
el('login-form').onsubmit = async event => {
  event.preventDefault();
  const password = el('admin-password');
  el('login').disabled = true;
  try {
    const session = await createCatalogDatabase().signIn(el('admin-email').value.trim(), password.value);
    const client = createCatalogDatabase({token: session.access_token});
    if (!await client.isAdmin()) throw new Error('هذا الحساب لا يملك صلاحية الإدارة.');
    adminDatabase = client;
    await load();
  } catch (error) {
    adminDatabase = undefined;
    message(error.status === 400 ? 'تحقق من البريد الإلكتروني وكلمة المرور.' : error.message);
  } finally {
    el('login').disabled = false;
    password.value = '';
  }
};
action('save', async () => {
  if (!confirm('حفظ التعديلات في قاعدة بيانات المكتبة؟')) return;
  const content = serialize();
  revision = await adminDatabase.save(JSON.parse(content), revision);
  original = content;
  message('تم حفظ التعديلات في قاعدة البيانات.');
});
action('reload', async () => {
  if (!dirty() || confirm('تجاهل التعديلات المحلية وتحميل آخر نسخة؟')) await load();
});
action('logout', async () => {
  if (dirty() && !confirm('تسجيل الخروج وتجاهل التعديلات المحلية؟')) return;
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
  if (!adminDatabase) {
    pendingUrl = url;
    return message('تم تجهيز الرابط. سجّل الدخول لإضافته إلى مسودة المكتبة.');
  }
  addToDraft(url);
};
window.addEventListener('beforeunload', event => {
  if (dirty()) { event.preventDefault(); event.returnValue = ''; }
});
load().catch(error => { if (!adminDatabase) message(error.message); });
