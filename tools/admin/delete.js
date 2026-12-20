const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const search = $('input[type=search]');
const status = $('output');
let data, selected, busy = false;

async function post(path, body = {}) {
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (response.status === 409) throw Error('تغيّرت المكتبة أو توجد مزامنة جارية. حدّث الصفحة وحاول مجددًا.');
  if (!response.ok) throw Error('تعذّر التحقق من النتيجة. حدّث الصفحة قبل إعادة المحاولة.');
  return response.json();
}

function render() {
  const list = $('main');
  list.replaceChildren();
  for (const row of data.anime) {
    if (!row.title.toLowerCase().includes(search.value.trim().toLowerCase())) continue;
    const item = document.createElement('article');
    item.innerHTML = '<div><b dir="auto"></b><small></small></div><button>حذف</button>';
    item.querySelector('b').textContent = row.title;
    const info = row.episodes + ' حلقة · ' + row.files + ' ملف فيديو مرتبط';
    item.querySelector('small').textContent = info + ' · #' + row.id;
    item.querySelector('button').onclick = () => {
      if (busy) return;
      selected = row;
      $('#name').textContent = row.title;
      $('#impact').textContent = 'سيُحذف الأنمي مع ' + info + ' من المكتبة وGitHub Releases.';
      $('strong').textContent = 'حذف ' + row.id;
      $('#phrase').value = '';
      $('#confirm').disabled = true;
      dialog.showModal();
    };
    list.append(item);
  }
  if (!list.childElementCount) list.textContent = data.anime.length ? 'لا توجد نتائج.' : 'المكتبة فارغة.';
}

async function refresh() {
  data = await post('/delete-list');
  $('#mode').textContent = data.immediate
    ? 'يبدأ حذف ملفات GitHub بعد تأكيد الحذف مباشرة.'
    : 'يُحذف الأنمي من المكتبة فورًا وتحذف المزامنة التالية ملفاته من GitHub.';
  $('#pending').textContent = data.pending ? 'ملفات بانتظار الحذف من GitHub — ' + data.pending : '';
  $('#retry').hidden = !data.pending || !data.immediate;
  render();
}

async function execute(path, body) {
  if (busy) return;
  busy = true;
  $('main').inert = $('#retry').disabled = true;
  status.textContent = 'جارٍ تنفيذ الطلب…';
  try {
    const { pending } = await post(path, body);
    const message = body ? 'حُذف الأنمي من المكتبة. ' : '';
    status.textContent = message + (pending === 0 ? 'اكتمل تنظيف الملفات.' :
      'بقيت ملفات قيد الانتظار. ستُعاد المحاولة عند المزامنة.');
    try { await refresh(); }
    catch { $('main').replaceChildren(); status.textContent += ' حدّث الصفحة لعرض القائمة.'; }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = $('main').inert = $('#retry').disabled = false;
    status.scrollIntoView({ block: 'nearest' });
  }
}

$('#phrase').oninput = () => {
  $('#confirm').disabled = $('#phrase').value.trim() !== $('strong').textContent;
};
$('#cancel').onclick = () => dialog.close();
$('#confirm').onclick = () => {
  dialog.close();
  execute('/delete-anime', {
    id: selected.id, confirmation: $('#phrase').value.trim(), revision: data.revision,
  });
};
$('#retry').onclick = () => execute('/retry-cleanup');
search.oninput = () => { if (data) render(); };
refresh().catch(error => { $('#mode').textContent = error.message; });
