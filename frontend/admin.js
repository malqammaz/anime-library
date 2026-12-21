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
  $('#editor').close();
  $('#edit').reset();
  $('#reports').replaceChildren();
  $('#backups').replaceChildren();
  $('#stats').textContent = '';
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
    } else if (error.status === 409) {
      notice('تعارض مع عملية جارية أو رابط مصدر مكرّر. تحقّق من الروابط، أو أعد محاولة الاستعادة بعد دقيقتين.');
    } else if (error.status === 400) {
      notice('تحقّق من اسم الأنمي وصيغة روابط المصادر وعدم تكرارها.');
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
    data.pending + ' ملف بانتظار الحذف · ' + data.requests + ' طلب مزامنة معلّق';
  renderOperations();
  render();
  notice(message);
}
$('#refresh').onclick = () => run(() => refresh());

const states = {ongoing:'مستمر', completed:'مكتمل', paused:'متوقف مؤقتًا'};
function render() {
  const list = $('#list');
  list.replaceChildren();
  for (const row of data.anime) {
    if (!(row.title + ' ' + (row.series || '')).toLowerCase().includes(search.value.trim().toLowerCase())) continue;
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
    const controls = card.querySelector('.bar');
    controls.prepend(button('تعديل', () => edit(row)), button('مزامنة', () => queue(row.id)),
      button('إعادة جلب حلقة', () => {
        const input = prompt('رقم الحلقة المطلوب جلبها من المصدر', picker.value);
        if (input === null) return;
        const episode = input.trim().replace(/[٠-٩]/g, n => '٠١٢٣٤٥٦٧٨٩'.indexOf(n));
        if (!/^\d{1,5}(?:\.\d{1,3})?$/.test(episode)) return notice('أدخل رقم حلقة صحيحًا.');
        queue(row.id, episode);
      }));
    const removal = document.createElement('details');
    removal.className = 'removal';
    removal.innerHTML = '<summary>خيارات الحذف</summary><div class="delete-actions"></div>';
    removal.lastElementChild.append(single, card.querySelector('.danger'));
    picker.addEventListener('change', () => {
      single.textContent = picker.value ? 'حذف الحلقة ' + picker.value : 'حذف الحلقة';
    });
    card.append(removal);
    const existing = new Set(row.numbers.map(Number));
    const end = Math.min(10000, Math.max(0, row.status === 'completed' ? Number(row.total) || 0 : 0, ...existing));
    const gaps = Array.from({length:end}, (_, i) => i+1).filter(n => !existing.has(n));
    const info = card.querySelector('div');
    line(info, [states[row.status], row.series, row.total && 'الإجمالي ' + row.total,
      row.next && 'القادمة ' + date(row.next)].filter(Boolean).join(' · '));
    if (row.synced) line(info, 'آخر نجاح · ' + date(row.synced));
    if (row.error) line(info, row.error);
    if (gaps.length) line(info, 'حلقات ناقصة · ' + gaps.join('، '));
    if (row.unmirrored?.length) line(info, 'بلا نسخة GitHub · ' + row.unmirrored.join('، '));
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

const date = time => new Date(time).toLocaleString('ar-JO');
function button(label, action) {
  const el = document.createElement('button');
  el.textContent = label;
  el.onclick = action;
  return el;
}
function line(parent, message) {
  const p = document.createElement('p');
  p.textContent = message;
  parent.append(p);
}
function operate(operation, payload, message) {
  if (!data || !token) return;
  const expected_revision = data.revision;
  run(async () => {
    const next = await callRpc('library_admin_action', {operation, payload, expected_revision}, {token});
    if (token) await refresh(next === null ? 'تغيّرت المكتبة. راجع القائمة ثم أعد المحاولة.' : message);
  });
}
function queue(id = null, episode = null) {
  operate('sync', {id, episode}, 'تم تسجيل الطلب للمزامنة التالية.');
}
$('#sync').onclick = () => queue();
$('#backup').onclick = () => operate('backup', {}, 'تم حفظ نسخة من بيانات المكتبة.');
$('#create').onclick = () => edit();
$('#dismiss').onclick = () => $('#editor').close();
function edit(row) {
  $('#heading').textContent = row ? 'تعديل الأنمي' : 'إضافة أنمي';
  $('#editError').textContent = '';
  $('#series').value = row?.series ?? '';
  $('#cover').value = row?.cover ?? '';
  $('#state').value = row?.status || 'ongoing';
  $('#total').value = row?.total ?? '';
  $('#preferred').value = row?.preferred ?? '';
  const next = row?.next ? new Date(row.next) : null;
  $('#nextDate').value = next && Number.isFinite(+next)
    ? new Date(+next - next.getTimezoneOffset()*60000).toISOString().slice(0,16) : '';
  $('#name').value = row?.title ?? '';
  for (const key of ['yalanime','anime_slayer','anime4up']) $('#'+key).value = row?.sources?.[key] ?? '';
  $('#edit').onsubmit = event => {
    event.preventDefault();
    const payload = {id:row?.id ?? null, title:$('#name').value.trim(),
      yalanime:$('#yalanime').value.trim(), anime_slayer:$('#anime_slayer').value.trim(), anime4up:$('#anime4up').value.trim()};
    if (!payload.title || !(payload.yalanime || payload.anime_slayer || payload.anime4up))
      return alert('أدخل اسمًا ورابط مصدر واحدًا على الأقل.');
    const preferred = $('#preferred').value;
    if (preferred && !payload[preferred]) {
      $('#editError').textContent = 'أضف رابط المصدر الأول أو اختر الوضع التلقائي.';
      return;
    }
    payload.settings = {
      series: $('#series').value.trim(), cover: $('#cover').value.trim(),
      status: $('#state').value, total: $('#total').value || null, preferred,
      next: $('#nextDate').value ? new Date($('#nextDate').value).toISOString() : null,
    };
    const expected_revision = data.revision;
    run(async () => {
      $('#edit').inert = true;
      try {
        const result = await callRpc('library_admin_action', {operation:'edit', payload, expected_revision}, {token});
        $('#editor').close();
        if (token) await refresh(result === null ? 'تغيّرت المكتبة. راجع القائمة ثم أعد المحاولة.' : 'تم حفظ الأنمي.');
      } catch (error) {
        if ($('#editor').open && ![401,403].includes(error.status)) {
          $('#editError').textContent = 'تعذّر تأكيد الحفظ. راجع الحقول وتأكد من عدم تكرار روابط المصادر.';
          $('#editError').scrollIntoView({block:'nearest'});
          notice('');
        } else throw error;
      } finally { $('#edit').inert = false; }
    });
  };
  $('#editor').showModal();
  $('#editor').scrollTop = 0;
}
function renderOperations() {
  const reports = $('#reports'), backups = $('#backups');
  reports.replaceChildren();
  backups.replaceChildren();
  if (!data.reports.length) line(reports, 'لا توجد تقارير بعد.');
  if (!data.backups.length) line(backups, 'لا توجد نسخ بعد.');
  for (const {saved_at, report} of data.reports) {
    const state = {success:'اكتملت', partial:'اكتملت جزئيًا', failed:'فشلت'}[report.status];
    const block = document.createElement('section');
    line(block, date(saved_at) + ' · ' + state + ' · حلقات جديدة ' + (report.saved?.addedEpisodes ?? 0));
    const inv = report.inventory;
    if (inv) {
      line(block, inv.files + ' ملف · ' + (inv.bytes / 2**30).toFixed(2) + ' GiB · غير مستخدمة ' +
        inv.unused.length + ' · غير صالحة ' + inv.invalid.length);
      if (inv.missing.length) line(block, 'نسخ ناقصة · ' + inv.missing.map(m =>
        '#' + m.catalogId + ' حلقة ' + m.episode).join('، '));
    }
    for (const item of [...report.failures, ...report.mirrorIssues])
      line(block, [item.title || item.catalogId, item.episode, item.error].filter(x => x != null).join(' · '));
    reports.append(block);
  }
  for (const snap of data.backups) {
    const label = date(snap.at) + ' · ' + snap.count + ' حلقة';
    backups.append(button('استعادة الناقص · ' + label, () => {
      if (confirm('استعادة البيانات الناقصة من نسخة ' + label + '؟'))
        operate('restore_missing', {backup:snap.id}, 'تمت معالجة النسخة. راجع الحلقات والملفات الناقصة.');
    }));
  }
}
