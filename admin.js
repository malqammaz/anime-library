import {browserCatalog, useSupabase} from './supabase-catalog.js';

const el = id => document.getElementById(id);
let sha, original, library, pendingUrl;
let adminCatalog;
let editorBusy = false;
const serialize = () => JSON.stringify(library, null, 2) + '\n';
const dirty = () => original !== undefined && serialize() !== original;
const message = text => { el('status').textContent = text; };
const normalized = value => String(value ?? '').normalize('NFKC').trim().toLowerCase()
  .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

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

function removeButton(label, prompt, remove) {
  const button = document.createElement('button');
  button.className = 'danger';
  button.textContent = label;
  button.disabled = editorBusy;
  button.onclick = () => {
    if (!confirm(prompt)) return;
    remove();
    updateDraft();
  };
  return button;
}

function render() {
  const catalog = el('catalog');
  const expanded = new Set(Array.from(catalog.querySelectorAll('details[open]'), item => item.show));
  const query = normalized(el('search').value);
  catalog.replaceChildren();

  for (const show of library.anime) {
    const title = show.title || show.animeUrl;
    const episodes = Array.isArray(show.episodes) ? show.episodes : [];
    const matchesShow = normalized(title + ' ' + (show.animeUrl || '')).includes(query);
    const matches = matchesShow ? episodes : episodes.filter(episode =>
      normalized((episode.title || '') + ' ' + episode.number).includes(query));
    if (!matchesShow && !matches.length) continue;

    const row = document.createElement('article');
    row.className = 'anime-row';
    const details = document.createElement('details');
    details.show = show;
    details.open = Boolean(query) || expanded.has(show);
    const summary = document.createElement('summary');
    summary.textContent = title + ' (' + episodes.length + ' حلقة)';
    details.append(summary);
    if (!episodes.length) {
      const empty = document.createElement('p');
      empty.textContent = 'لا توجد حلقات بعد.';
      details.append(empty);
    }
    for (const episode of matches) {
      const episodeRow = document.createElement('div');
      episodeRow.className = 'episode-row';
      const name = document.createElement('span');
      name.textContent = episode.title || 'الحلقة ' + episode.number;
      episodeRow.append(name);
      if (sha) episodeRow.append(removeButton('حذف الحلقة', 'حذف ' + name.textContent + ' من ' + title + '؟', () => {
        show.episodes = episodes.filter(item => item !== episode);
      }));
      details.append(episodeRow);
    }
    row.append(details);
    if (sha) row.append(removeButton('حذف الأنمي', 'حذف ' + title + ' وكل حلقاته؟', () => {
      library.anime = library.anime.filter(item => item !== show);
    }));
    catalog.append(row);
  }
  if (!catalog.childElementCount) catalog.textContent = query ? 'لا توجد نتائج للبحث.' : 'المكتبة فارغة.';
}

function updateDraft() {
  render();
  el('save').disabled = !dirty();
  message(dirty() ? 'توجد تعديلات محلية. احفظها لتحديث المكتبة.' : 'لا توجد تعديلات للحفظ.');
}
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
  if (useSupabase) {
    const client = adminCatalog;
    const row = await (client || browserCatalog()).load();
    if (client !== adminCatalog) return;
    library = row.document;
    sha = adminCatalog ? String(row.revision) : undefined;
  } else {
    const file = await api('library');
    library = JSON.parse(file.content);
    sha = file.sha;
  }
  original = serialize();
  render();
  el('save').disabled = true;
  el('editor').hidden = false;
  el('auth').hidden = true;
  el('supabase-auth').hidden = !useSupabase || Boolean(adminCatalog);
  el('logout').hidden = !sha;
  el('reload').hidden = !sha;
  message(sha ? 'تم تحميل أحدث نسخة من المكتبة.' : 'سجّل الدخول لحفظ التعديلات.');
  if (pendingUrl && sha) {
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
  if (!confirm('حفظ التعديلات في المكتبة المشتركة؟')) return;
  const content = serialize();
  if (useSupabase) sha = String(await adminCatalog.save(JSON.parse(content), Number(sha)));
  else sha = (await api('library', {sha, content})).sha;
  original = content;
  message('تم حفظ التعديلات في المكتبة.');
});
action('reload', async () => {
  if (!dirty() || confirm('تجاهل التعديلات المحلية وتحميل آخر نسخة؟')) await load();
});
action('logout', async () => {
  if (dirty() && !confirm('تسجيل الخروج وتجاهل التعديلات المحلية؟')) return;
  if (!useSupabase) await api('logout', {});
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
if (useSupabase) {
  el('auth').hidden = true;
  el('supabase-auth').hidden = false;
  el('save').textContent = 'حفظ المكتبة';
  el('admin-login').onsubmit = async event => {
    event.preventDefault();
    const button = el('supabase-login');
    const password = el('admin-password');
    button.disabled = true;
    try {
      const session = await browserCatalog().signIn(el('admin-email').value.trim(), password.value);
      const client = browserCatalog(session.access_token);
      if (!await client.isAdmin()) throw new Error('هذا الحساب لا يملك صلاحية إدارة المكتبة.');
      adminCatalog = client;
      await load();
    } catch (error) {
      adminCatalog = undefined;
      message(error.status === 400 ? 'تعذّر تسجيل الدخول. تحقق من البريد وكلمة المرور.' : error.message);
    } finally {
      password.value = '';
      button.disabled = false;
    }
  };
}
load().catch(async error => {
  if (useSupabase) return message(error.message);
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
