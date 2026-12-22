import { projectUrl, publishableKey, callRpc } from '../supabase-client.js';

const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const search = $('input[type=search]');
let token, data, selection, locked = false, expiry;
if (window.top !== window.self) {
  document.body.replaceChildren();
  throw Error('Open the admin page directly');
}

let toast;
function notice(message) {
  clearTimeout(toast);
  $('output').textContent = message;
  if (message && token && !locked) toast=setTimeout(()=>notice(''),4200);
  else if (message && token && !message.startsWith('جارٍ')) toast=setTimeout(()=>notice(''),5200);
}
function page(index) {
  for(const el of document.querySelectorAll('[data-view]')) el.hidden=!el.dataset.view.split(' ').includes(index);
  for(const el of document.querySelectorAll('[data-page]')) {
    if(el.dataset.page===index) el.setAttribute('aria-current','page');
    else el.removeAttribute('aria-current');
  }
  window.scrollTo?.(0,0);
}
for(const el of document.querySelectorAll('[data-page]')) el.onclick=()=>page(el.dataset.page);
function showPanel(name) {
  for(const panel of document.querySelectorAll('[data-panel]')) panel.hidden=panel.id!==name;
  for(const tab of document.querySelectorAll('[data-tab]')) tab.setAttribute('aria-pressed',String(tab.dataset.tab===name));
  $('#editor').scrollTop=0;
}
for(const tab of document.querySelectorAll('[data-tab]')) tab.onclick=()=>showPanel(tab.dataset.tab);
$('#edit').addEventListener('invalid',event=>{
  const first=$('#edit').querySelector(':invalid');
  if(event.target===first) showPanel(first.closest('[data-panel]').id);
},true);
function gapsOf(row) {
  const have=new Set(row.numbers.map(Number));
  const end=Math.min(10000,Math.max(0,row.status==='completed'?Number(row.total)||0:0,...have));
  return Array.from({length:end},(_,i)=>i+1).filter(n=>!have.has(n));
}
function overview(){
  const stats=$('#stats'), issues=$('#issues');
  stats.replaceChildren();
  issues.replaceChildren();
  const needs=data.anime.filter(r=>r.error||r.unmirrored?.length||r.gaps.length);
  for(const [label,value,dest] of [['أنمي',data.anime.length,'1'],['حلقة',data.anime.reduce((n,r)=>n+r.numbers.length,0),'1'],['طلب معلّق',data.requests,'2'],['بانتظار الحذف',data.pending,'2']]){
    const item=button('',()=>page(dest));
    const num=document.createElement('b');
    num.textContent=value;
    item.append(num,label);
    stats.append(item);
  }
  if(!needs.length) line(issues,'لا توجد أخطاء أو حلقات ناقصة مسجلة.');
  for(const row of needs){
    const link=button('',()=>{
      search.value=row.title;
      $('#filter').selectedIndex=0;
      page('1'); render();
    });
    const title=document.createElement('b');
    title.dir='auto';title.textContent=row.title;
    link.append(title);
    line(link,[row.error && 'خطأ في المزامنة',row.gaps.length && 'ناقصة '+row.gaps.length,row.unmirrored?.length && 'بلا نسخة '+row.unmirrored.length].filter(Boolean).join(' · '));
    issues.append(link);
  }
}
function retryEpisode(row,value){
  const box=$('#retry');
  $('#retryName').textContent=row.title;
  $('#retryNumber').value=value||'';
  $('#retryError').textContent='';
  $('#retryCancel').onclick=()=>box.close();
  $('#retryForm').onsubmit=event=>{
    event.preventDefault();
    const episode=$('#retryNumber').value.trim().replace(/[٠-٩]/g,n=>'٠١٢٣٤٥٦٧٨٩'.indexOf(n)).replace('٫','.');
    if(!/^\d{1,5}(?:\.\d{1,3})?$/.test(episode)){
      $('#retryError').textContent='أدخل رقم حلقة صحيحًا.';return;
    }
    box.close();queue(row.id,episode);
  };
  box.showModal();
  $('#retryNumber').focus();
}
const sessionKey = 'anime.admin.session.v1';
let generation = 0;
function storedSession() {
  try { return JSON.parse(localStorage.getItem(sessionKey) || 'null'); } catch { return null; }
}
function adopt(session) {
  clearTimeout(expiry);
  token = session.access_token;
  const until = session.expires_at * 1000;
  expiry = setTimeout(() => session.refresh_token ? renew().catch(()=>{}) : endSession(),
    Math.max(1000,until-Date.now()-(session.refresh_token ? 60000 : 0)));
}
function remember(session) {
  const saved = {access_token:session.access_token,refresh_token:session.refresh_token,
    expires_at:session.expires_at || Date.now()/1000 + session.expires_in};
  if (saved.refresh_token) {
    try { localStorage.setItem(sessionKey,JSON.stringify(saved)); } catch { saved.refresh_token=null; }
  }
  adopt(saved);
}
async function renew() {
  const version = generation;
  async function update() {
    if (version !== generation) return;
    const saved = storedSession();
    if (!saved?.refresh_token) return endSession();
    if (saved.expires_at*1000 > Date.now()+60000) return adopt(saved);
    const response = await fetch(projectUrl+'/auth/v1/token?grant_type=refresh_token',{
      method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},
      body:JSON.stringify({refresh_token:saved.refresh_token}),signal:AbortSignal.timeout(15000)
    });
    if (version !== generation || storedSession()?.refresh_token !== saved.refresh_token) return;
    if ([400,401,403].includes(response.status)) return endSession();
    if (!response.ok) throw Error();
    const session = await response.json();
    if (generation === version && storedSession()?.refresh_token===saved.refresh_token) remember(session);
  }
  try {
    if (globalThis.navigator?.locks) await navigator.locks.request(sessionKey,update);
    else await update();
  } catch {
    if (generation!==version) return;
    clearTimeout(expiry);
    expiry=setTimeout(()=>void restore(),15000);
    throw Error('offline');
  }
}
async function restore() {
  if (!storedSession()?.refresh_token || locked) return;
  await run(async()=>{
    await renew();
    if (!token) return notice('انتهت الجلسة. سجّل الدخول مجددًا.');
    await refresh();
    if (token) void watchJob('latest');
  });
}
window.addEventListener('storage',event=>{
  if (event.key!==sessionKey) return;
  if (!event.newValue) endSession(false);
  else if (token && storedSession()) adopt(storedSession());
});
window.addEventListener('pageshow',event=>{if(event.persisted) {
  if(storedSession()) void restore(); else endSession(false);
}});
window.addEventListener('online',()=>{if(storedSession()) void restore();});
function endSession(revoke=true) {
  generation++;
  stopJob();
  if (revoke) { try { localStorage.removeItem(sessionKey); } catch {} }
  clearTimeout(expiry);
  const current = token;
  token = data = selection = null;
  dialog.close();
  $('#editor').close();
  $('#edit').reset();
  $('#reports').replaceChildren();
  $('#backups').replaceChildren();
  $('#stats').textContent = '';
  $('#issues').replaceChildren(); $('#retry').close(); $('#retryName').textContent=''; $('#count').textContent=''; $('#filter').selectedIndex=0; page('0');
  $('#login').reset();
  $('#login').hidden = false;
  $('#library').hidden = $('#logout').hidden = true;
  $('#list').replaceChildren();
  search.value = '';
  notice('');
  if (revoke && current) fetch(projectUrl + '/auth/v1/logout?scope=local', {
    method: 'POST', headers: { apikey: publishableKey, Authorization: 'Bearer ' + current },
  }).catch(() => {});
}
$('#logout').onclick = endSession;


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
    generation++;
    remember(session);
    await refresh();
    if (token) void watchJob('latest');
  });
};

async function refresh(message = '') {
  const current = token;
  const result = await callRpc('library_admin_list', {}, { token });
  if (!current || current !== token) return;
  data = result;
  $('#login').hidden = true;
  $('#library').hidden = $('#logout').hidden = false;
  for(const row of data.anime) row.gaps=gapsOf(row);
  overview();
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
    const filter=$('#filter').value||'all';
    if(filter!=='all' && !(filter==='missing'?row.gaps.length:filter==='mirror'?row.unmirrored?.length:filter==='error'?row.error:(row.status||'ongoing')===filter)) continue;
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
      button('إعادة جلب حلقة',()=>retryEpisode(row,picker.value)));
    const icons=['M4 20l4-1L21 6l-3-3L5 16zM14 7l3 3','M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5M4 15a8 8 0 0 0 14 3l3-3m0 5v-5h-5','M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'];
    for(const [index,control] of Array.from(controls.querySelectorAll('button')).slice(0,3).entries()){
      const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
      icon.setAttribute('viewBox','0 0 24 24');
      icon.setAttribute('aria-hidden','true');
      const path=document.createElementNS(icon.namespaceURI,'path');
      path.setAttribute('d',icons[index]);
      icon.append(path);
      control.prepend(icon);
    }
    const children = seasonsOf(row.id);
    if (children.length) {
      card.querySelector('.danger').disabled = true;
      line(card, 'افصل المواسم المرتبطة قبل حذف الأنمي الأساسي.');
    }
    if (!row.seasonParent) {
      const add = button('＋ إضافة موسم', () => edit(null, row));
      add.className = 'add-season';
      card.append(add);
    }
    const removal = document.createElement('details');
    removal.className = 'removal';
    removal.innerHTML = '<summary>خيارات الحذف</summary><div class="delete-actions"></div>';
    removal.lastElementChild.append(single, card.querySelector('.danger'));
    picker.addEventListener('change', () => {
      single.textContent = picker.value ? 'حذف الحلقة ' + picker.value : 'حذف الحلقة';
    });
    card.append(removal);
    const gaps=row.gaps;
    const info=card.querySelector('div');
    info.className='show';
    const poster=document.createElement('div');
    poster.className='poster';poster.textContent=row.title.slice(0,1);
    const url=row.cover||row.image;
    if(url?.startsWith('https://')){
      const image=document.createElement('img');
      image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';
      image.onerror=()=>image.remove();image.src=url;poster.append(image);
    }
    const badge=document.createElement('small');
    badge.className='badge '+(row.status||'ongoing');
    badge.textContent=states[row.status]||states.ongoing;
    info.prepend(poster);info.append(badge);
    if (row.seasonParent) {
      const root = data.anime.find(item => item.id === row.seasonParent);
      line(info, (root?.title || '') + ' · الموسم ' + row.seasonNumber);
    } else if (children.length) {
      const count = children.reduce((sum, item) => sum + item.numbers.length, row.numbers.length);
      line(info, (children.length + 1) + ' مواسم · ' + count + ' حلقة عند المشاهدة');
    }
    line(info, [row.series, row.total && 'الإجمالي ' + row.total,
      row.next && 'القادمة ' + date(row.next)].filter(Boolean).join(' · '));
    if (row.synced) line(info, 'آخر نجاح · ' + date(row.synced));
    if (row.error) line(card, row.error);
    if (gaps.length) line(card, 'حلقات ناقصة · ' + gaps.join('، '));
    if (row.unmirrored?.length) line(card, 'بلا نسخة GitHub · ' + row.unmirrored.join('، '));
    list.append(card);
  }
  $('#count').textContent=list.childElementCount+' من '+data.anime.length;
  if (!list.childElementCount) list.textContent = data.anime.length ? 'لا توجد نتائج.' : 'المكتبة فارغة.';
}
search.oninput = () => { if (data) render(); };

$('#filter').onchange=()=>{if(data)render();};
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
function seasonsOf(id) {
  return data.anime.filter(item => item.seasonParent === id);
}

function prepareSeasons(row, root) {
  const parent = $('#seasonParent');
  const number = $('#seasonNumber');
  const hint = $('#seasonHint');
  const hasChildren = row && seasonsOf(row.id).length > 0;
  parent.replaceChildren(new Option(hasChildren ? 'الموسم الأول' : 'مستقل أو موسم أول', ''));
  parent.disabled = Boolean(hasChildren);
  for (const item of data.anime) {
    if (item.id !== row?.id && !item.seasonParent)
      parent.add(new Option(item.title + ' · #' + item.id, item.id));
  }
  parent.value = String(root?.id ?? row?.seasonParent ?? '');
  let suggestedTitle = '';
  function preview(suggest) {
    const id = Number(parent.value);
    number.disabled = $('#seasonField').hidden = !id;
    number.setCustomValidity('');
    if (!id) {
      hint.textContent = hasChildren ? 'افصل المواسم التابعة أولًا لتغيير الربط.'
        : 'اختر الأنمي الأساسي لعرض حلقات الموسم بعد حلقاته في بطاقة واحدة.';
      return;
    }
    const siblings = seasonsOf(id).filter(item => item.id !== row?.id);
    if (suggest) number.value = row?.seasonParent === id ? row.seasonNumber
      : Math.max(1, ...siblings.map(item => item.seasonNumber)) + 1;
    const n = Number(number.value);
    if (siblings.some(item => item.seasonNumber === n)) {
      hint.textContent = 'رقم الموسم مستخدم لهذا الأنمي. اختر رقمًا آخر.';
      number.setCustomValidity(hint.textContent);
      return;
    }
    const first = data.anime.find(item => item.id === id);
    const before = siblings.filter(item => item.seasonNumber < n)
      .reduce((sum, item) => sum + item.numbers.length, first.numbers.length);
    hint.textContent = 'يبدأ حاليًا بالحلقة ' + (before + 1) + ' في المكتبة. تبقى أرقام المصدر كما هي.';
    if (root && id === root.id && Number.isInteger(n) && n >= 2 && $('#name').value === suggestedTitle) {
      suggestedTitle = root.title + ' Season ' + n;
      $('#name').value = suggestedTitle;
    }
  }
  parent.onchange = () => preview(true);
  number.oninput = () => preview(false);
  preview(true);
}

function edit(row, root) {
  showPanel('info');
  $('#heading').textContent = row ? 'تعديل الأنمي' : root ? 'إضافة موسم' : 'إضافة أنمي';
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
  prepareSeasons(row, root);
  for (const key of ['yalanime','anime_slayer','anime4up']) $('#'+key).value = row?.sources?.[key] ?? '';
  $('#edit').onsubmit = event => {
    event.preventDefault();
    const payload = {id:row?.id ?? null, title:$('#name').value.trim(),
      yalanime:$('#yalanime').value.trim(), anime_slayer:$('#anime_slayer').value.trim(), anime4up:$('#anime4up').value.trim()};
    if (!payload.title || !(payload.yalanime || payload.anime_slayer || payload.anime4up))
      { showPanel(payload.title?'sources':'info'); $('#editError').textContent='أدخل اسمًا ورابط مصدر واحدًا على الأقل.';return; }
    const preferred = $('#preferred').value;
    if (preferred && !payload[preferred]) {
      showPanel('sources');
      $('#editError').textContent = 'أضف رابط المصدر الأول أو اختر الوضع التلقائي.';
      return;
    }
    const seasonParent = Number($('#seasonParent').value) || null;
    payload.settings = {
      seasonParent, seasonNumber: seasonParent ? Number($('#seasonNumber').value) : null,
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

let timer, jobVersion=0, tracked;
const workflowUrl='https://github.com/malqammaz/anime-library/actions/workflows/sync-library.yml';
function stopJob() {
  clearTimeout(timer);
  jobVersion++;
  tracked=null;
  $('#jobState').textContent=''; $('#jobState').className=''; $('#timing').textContent='';
  $('#jobLink').href=workflowUrl;
  $('#startJob').disabled=$('#checkJob').disabled=false;
}
async function watchJob(action,id) {
  if (!token) return;
  clearTimeout(timer);
  const version=++jobVersion;
  const state=$('#jobState');
  $('#startJob').disabled=$('#checkJob').disabled=true;
  if (action==='start') state.textContent='جارٍ إرسال طلب التشغيل…';
  try {
    const response=await fetch(projectUrl+'/functions/v1/admin-sync',{
      method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({action,id}),signal:AbortSignal.timeout(25000)
    });
    const job=await response.json();
    if (version!==jobVersion) return;
    if (['setup','permissions'].includes(job.error)) {
      state.textContent=job.error==='setup'?'يلزم إعداد ANIME_SYNC_TOKEN في أسرار Supabase.':'تحقق من صلاحيات رمز GitHub.';
      return;
    }
    if (!response.ok) throw Error();
    if (!job.id) {state.textContent='لا توجد مهمة متاحة.';return;}
    const labels={queued:'في الانتظار',waiting:'في الانتظار',pending:'معلّقة',in_progress:'قيد التنفيذ',
      success:'نجحت',failure:'فشلت',cancelled:'أُلغيت',timed_out:'انتهت المهلة',skipped:'تم تخطيها'};
    const done=job.status==='completed'||Boolean(job.conclusion);
    state.textContent='#'+job.id+' · '+(labels[job.conclusion || job.status] || (done?'انتهت':'بانتظار البدء'));
    $('#jobLink').href='https://github.com/malqammaz/anime-library/actions/runs/'+job.id;
    state.className=done?(job.conclusion==='success'?'success':'failed'):'running';
    const now=Date.now();
    const seconds=Math.max(0,Math.floor(((done?Date.parse(job.updated):now)-Date.parse(job.started))/1000));
    $('#timing').textContent=(Number.isFinite(seconds)?'المدة '+Math.floor(seconds/60)+' د '+seconds%60+' ث · ':'')+
      'آخر تحقق '+new Date(now).toLocaleTimeString('ar-JO');
    tracked=done?null:job.id;
    if (tracked) timer=setTimeout(()=>watchJob('status',job.id),5000);
    else if (action==='status' && !locked && !document.querySelector('dialog[open]')) {
      await refresh().catch(()=>notice('انتهت المهمة. حدّث القائمة لعرض التقرير.'));
    }
  } catch {
    if (version!==jobVersion) return;
    state.textContent=tracked?'تعذّر الاتصال. سنحاول مجددًا.':'تعذّر تأكيد الحالة. تحقّق منها قبل إعادة التشغيل.';
    if (tracked) timer=setTimeout(()=>watchJob('status',tracked),5000);
  } finally {
    if(version===jobVersion){
      $('#startJob').disabled=Boolean(tracked);
      $('#checkJob').disabled=false;
    }
  }
}
$('#startJob').onclick=()=>watchJob('start');
$('#checkJob').onclick=()=>watchJob(tracked?'status':'latest',tracked);
window.addEventListener('pagehide',()=>{stopJob();clearTimeout(expiry);});
if (!/[?#&](code|error|access_token)=/.test(location.href)) void restore();

const adminRoot='/anime-library/admin/';
if (location.hostname==='malqammaz.github.io' && location.pathname==='/anime-library/admin.html'
    && !location.search && !location.hash) {
  location.replace(adminRoot);
}
if (globalThis.navigator?.serviceWorker && location.pathname.startsWith(adminRoot)) {
  navigator.serviceWorker.register(adminRoot+'sw.js',{scope:adminRoot}).catch(()=>{
    $('#installHelp').hidden=false;
  });
}
const install=$('#installAdmin');
let promptEvent;
if (window.matchMedia && !window.matchMedia('(display-mode: standalone)').matches && !window.navigator.standalone) {
  install.hidden=false;
  install.onclick=async()=>{
    if (!promptEvent) {
      $('#installHelp').hidden=!$('#installHelp').hidden;
      return;
    }
    const pending=promptEvent;
    promptEvent=null;
    await pending.prompt();
    if ((await pending.userChoice).outcome==='accepted') install.hidden=true;
  };
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    promptEvent=event;
    install.hidden=false;
    $('#installHelp').hidden=true;
  });
  window.addEventListener('appinstalled',()=>{
    install.hidden=$('#installHelp').hidden=true;
  });
}
