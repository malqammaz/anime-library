const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const search = $('input[type=search]');
const status = $('output');
let data, selected, episode, busy = false;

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
    item.innerHTML = '<div><b dir="auto"></b><small></small></div><div class="actions"><select aria-label="رقم الحلقة"></select><button class="single">حذف الحلقة</button><button class="whole">حذف الأنمي كاملًا</button></div>';
    item.querySelector('b').textContent = row.title;
    const info = row.episodes + ' حلقة · ' + row.files + ' ملف فيديو مرتبط';
    item.querySelector('small').textContent = info + ' · #' + row.id;
    const picker = item.querySelector('select');
    picker.add(new Option('اختر الحلقة', ''));
    for (const n of row.numbers) picker.add(new Option('الحلقة ' + n, n));
    const single = item.querySelector('.single');
    single.disabled = true;
    picker.disabled = !row.numbers.length;
    picker.onchange = () => { single.disabled = !picker.value; };
    single.onclick = () => { if (picker.value) openDialog(picker.value); };
    item.querySelector('.whole').onclick = () => openDialog(null);
    function openDialog(number) {
      if (busy) return;
      selected = row;
      episode = number;
      $('#option').hidden = number === null;
      $('#skip').checked = true;
      $('#name').textContent = row.title;
      $('#impact').textContent = number !== null
        ? 'ستُحذف الحلقة ' + number + ' وحدها وملفاتها من GitHub Releases. سيبقى الأنمي وبقية حلقاته.'
        : 'سيُحذف الأنمي مع ' + info + ' من المكتبة وGitHub Releases.';
      $('strong').textContent = number !== null ? 'حذف الحلقة ' + number : 'حذف ' + row.id;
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
    : 'يتم الحذف من المكتبة فورًا وتحذف المزامنة التالية الملفات من GitHub.';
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
    const message = path === '/delete-episode' ? 'حُذفت الحلقة من المكتبة. ' : body ? 'حُذف الأنمي من المكتبة. ' : '';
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
  execute(episode === null ? '/delete-anime' : '/delete-episode', {
    ...(episode === null ? {} : { number: episode, skipSync: $('#skip').checked }),
    id: selected.id, confirmation: $('#phrase').value.trim(), revision: data.revision,
  });
};
$('#retry').onclick = () => execute('/retry-cleanup');
search.oninput = () => { if (data) render(); };
refresh().catch(error => { $('#mode').textContent = error.message; });
