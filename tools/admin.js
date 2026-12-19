const form = document.querySelector('form');
const select = form.querySelector('select');
const title = form.querySelector('#title');
const button = form.querySelector('button');
const status = form.querySelector('output');
const inputs = new Map();

async function load() {
  const response = await fetch('/sources');
  if (!response.ok) throw Error();
  const {revision, anime, names} = await response.json();
  select.replaceChildren(new Option('إضافة أنمي', ''));
  for (const row of anime) select.add(new Option('#' + row.catalogId + ' ' + (row.title || ''), row.catalogId));
  for (const name of names) {
    const label = document.createElement('label');
    label.textContent = name;
    const input = document.createElement('input');
    input.type = 'url';
    input.dir = 'ltr';
    inputs.set(name, input);
    label.append(input);
    form.querySelector('div').append(label);
  }
  select.onchange = () => {
    const row = anime.find(a => String(a.catalogId) === select.value);
    title.hidden = !!row;
    for (const [name,input] of inputs) input.value = row?.source_urls?.[name] || '';
    status.value = '';
  };
  button.disabled = false;
  form.onsubmit = async event => {
    event.preventDefault();
    button.disabled = true;
    const urls = Object.fromEntries([...inputs].map(([name,input]) => [name,input.value]));
    try {
      const result = await fetch('/sources', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:select.value || null, title:title.querySelector('input').value, revision, urls}),
      });
      if (result.ok) return location.replace('/?saved');
      status.value = result.status === 409 ? 'تغيّرت المكتبة. أعد تحميل الصفحة.' :
        result.status === 400 ? 'تحقق من روابط المصادر ' + (await result.json()).error : 'تعذّر الحفظ';
    } catch { status.value = 'تعذّر الاتصال بالخادم'; }
    button.disabled = false;
  };
  if (location.search === '?saved') status.value = 'تم الحفظ';
}
load().catch(() => { status.value = 'تعذّر تحميل المصادر. تحقق من إعداد الخادم وترحيل قاعدة البيانات.'; });
