import { projectUrl, publishableKey, callRpc } from '../supabase-client.js';

const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const search = $('input[type=search]');
let token, data, selection, locked = false, expiry;
if (window.top !== window.self) {
  document.body.replaceChildren();
  throw Error('Open the admin page directly');
}

function notice(message) {
  $('output').textContent = message;
  if (message) $('output').scrollIntoView({ block: 'nearest' });
}
function endSession() {
  clearTimeout(expiry);
  const current = token;
  token = data = selection = null;
  dialog.close();
  $('#login').reset();
  $('#login').hidden = false;
  $('#library').hidden = $('#logout').hidden = true;
  $('#list').replaceChildren();
  search.value = '';
  notice('');
  if (current) fetch(projectUrl + '/auth/v1/logout?scope=local', {
    method: 'POST', headers: { apikey: publishableKey, Authorization: 'Bearer ' + current },
  }).catch(() => {});
}
$('#logout').onclick = endSession;
window.addEventListener('pagehide', endSession);

async function run(task) {
  if (locked) return;
  locked = true;
  $('#library').inert = $('#login').inert = $('#logout').disabled = true;
  notice('جارٍ تنفيذ الطلب…');
  try {
    await task();
  } catch (error) {
    if ([401, 403].includes(error.status)) {
      endSession();
      notice('تحقّق من بيانات دخول حساب المدير أو سجّل الدخول مجددًا.');
    } else {
      notice('تعذّر التحقق من النتيجة. حدّث القائمة قبل تكرار الطلب.');
    }
  } finally {
    locked = $('#library').inert = $('#login').inert = $('#logout').disabled = false;
  }
}

$('#login').onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const password = $('#password').value;
    $('#password').value = '';
    const response = await fetch(projectUrl + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('#email').value.trim(), password }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Object.assign(Error(), { status: 401 });
    const session = await response.json();
    token = session.access_token;
    expiry = setTimeout(endSession, session.expires_in * 1000);
    try { await refresh(); } catch (error) { endSession(); throw error; }
  });
};

async function refresh(message = '') {
  const current = token;
  const result = await callRpc('library_admin_list', {}, { token });
  if (!current || current !== token) return;
  data = result;
  $('#login').hidden = true;
  $('#library').hidden = $('#logout').hidden = false;
  $('#stats').textContent = data.anime.length + ' أنمي · ' +
    data.anime.reduce((sum, row) => sum + row.numbers.length, 0) + ' حلقة · ' +
    data.pending + ' ملف بانتظار الحذف';
  render();
  notice(message);
}
$('#refresh').onclick = () => run(() => refresh());

function render() {
  const list = $('#list');
  list.replaceChildren();
  for (const row of data.anime) {
    if (!row.title.toLowerCase().includes(search.value.trim().toLowerCase())) continue;
    const card = document.createElement('article');
    card.innerHTML = '<div><b dir="auto"></b><p></p></div><div class="bar"><select aria-label="رقم الحلقة"></select><button disabled>حذف الحلقة</button><button class="danger">حذف الأنمي كاملًا</button></div>';
    card.querySelector('b').textContent = row.title;
    card.querySelector('p').textContent = row.numbers.length + ' حلقة · #' + row.id;
    const picker = card.querySelector('select');
    picker.add(new Option('اختر الحلقة', ''));
    for (const number of row.numbers) picker.add(new Option('الحلقة ' + number, number));
    picker.disabled = !row.numbers.length;
    const single = card.querySelector('button');
    picker.onchange = () => { single.disabled = !picker.value; };
    single.onclick = () => { if (picker.value) ask(row, picker.value); };
    card.querySelector('.danger').onclick = () => ask(row, null);
    list.append(card);
  }
  if (!list.childElementCount) list.textContent = data.anime.length ? 'لا توجد نتائج.' : 'المكتبة فارغة.';
}
search.oninput = () => { if (data) render(); };

function ask(row, number) {
  selection = { id: row.id, number, revision: data.revision };
  $('#title').textContent = row.title;
  $('#impact').textContent = number === null
    ? 'سيُحذف الأنمي وجميع حلقاته (' + row.numbers.length + ') نهائيًا من المكتبة.'
    : 'ستُحذف الحلقة ' + number + ' فقط. قد تعيد المزامنة تنزيلها إذا توفرت في المصدر.';
  $('strong').textContent = number === null ? 'حذف ' + row.id : 'حذف الحلقة ' + number;
  $('#phrase').value = '';
  $('#confirm').disabled = true;
  dialog.showModal();
}
$('#phrase').oninput = () => {
  $('#confirm').disabled = $('#phrase').value.trim() !== $('strong').textContent;
};
$('#cancel').onclick = () => dialog.close();
$('#confirm').onclick = () => {
  if (!selection || $('#phrase').value.trim() !== $('strong').textContent) return;
  const { id, number, revision } = selection;
  selection = null;
  dialog.close();
  run(async () => {
    const args = { target_id: id, expected_revision: revision };
    if (number !== null) args.target_number = number;
    const next = await callRpc(number === null ? 'admin_delete_anime' : 'admin_delete_episode', args, { token });
    $('#list').replaceChildren();
    data = null;
    await refresh(next === null ? 'تغيّرت المكتبة. لم يتم الحذف، راجع القائمة الجديدة.'
      : 'تم الحذف من المكتبة. ستُعالج الملفات عند المزامنة التالية.');
  });
};
