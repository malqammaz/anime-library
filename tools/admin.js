const form = document.querySelector('form');
const select = form.querySelector('select');
const title = form.querySelector('#title');
const button = form.querySelector('button');
const status = form.querySelector('output');
const inputs = new Map();

async function load() {
  const response = await fetch('/sources');
  if (!response.ok) throw Error();
  const { revision, anime, names, action, storage, job } = await response.json();
  const $ = (id) => document.getElementById(id);
  const count = (key) => anime.reduce((sum, a) => sum + a[key].length, 0);
  $('summary').textContent =
    anime.length +
    ' أنمي · ' +
    count('gaps') +
    ' حلقة مفقودة · ' +
    count('broken') +
    ' حلقة تحتاج فحصًا · ' +
    count('disabled') +
    ' مصدر غير نشط · مساحة الإصدار ' +
    (storage === null ? 'غير متاحة' : (storage / 2 ** 30).toFixed(2) + ' GB') +
    ' · ';
  if (action) {
    const link = document.createElement('a');
    link.href = action.url;
    link.textContent = 'آخر مزامنة على GitHub: ' + action.state;
    $('summary').append(link);
  } else $('summary').append('حالة GitHub غير متاحة');
  if (job)
    $('summary').append(
      ' · المهمة المحلية #' +
        job.id +
        ' ' +
        (job.running ? 'قيد التنفيذ' : job.ok ? 'اكتملت' : 'تحتاج مراجعة'),
    );
  for (const name of names) {
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.id = name;
    label.append(check, ' ' + name + ' · الأولوية');
    const priority = document.createElement('select');
    priority.id = name + '-priority';
    priority.add(new Option('الأول', '1'));
    priority.add(new Option('الثاني', '2'));
    priority.add(new Option('الثالث', '3'));
    label.append(priority);
    $('providers').append(label);
  }
  async function submit(path, payload) {
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: select.value, revision, ...payload }),
      });
      if (!res.ok) throw Error();
      if (path === '/health') {
        document.getElementById('feedback').textContent = (await res.json()).join(' · ');
        return;
      }
      if (path === '/settings') location.replace('/?saved');
      else $('feedback').textContent = 'بدأت المهمة. حدّث الصفحة لمراجعة النتيجة.';
    } catch {
      $('feedback').textContent = 'تحقق من المدخلات وحالة المهمة ثم حدّث الصفحة.';
    }
  }
  $('health').onclick = () => submit('/health', {});
  $('run').onclick = () =>
    submit('/sync', { episode: $('number').value ? Number($('number').value) : null });
  $('save').onclick = () =>
    submit('/settings', {
      settings: {
        status: $('state').value,
        total_episodes: Number($('total').value) || null,
        next_episode_at: $('date').value ? new Date($('date').value).toISOString() : null,
        series: $('series').value.trim(),
        sync_enabled: $('enabled').checked,
        provider_options: Object.fromEntries(
          names.map((n) => [n, { enabled: $(n).checked, priority: Number($(n + '-priority').value) }]),
        ),
      },
    });
  select.replaceChildren(new Option('إضافة أنمي', ''));
  for (const row of anime)
    select.add(new Option('#' + row.catalogId + ' ' + (row.title || ''), row.catalogId));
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
    const row = anime.find((a) => String(a.catalogId) === select.value);
    title.hidden = !!row;
    for (const [name, input] of inputs) input.value = row?.source_urls?.[name] || '';
    status.value = '';
    $('schedule').hidden = !row;
    if (!row) return;
    $('enabled').checked = row.sync_enabled !== false;
    $('state').value = row.status || 'airing';
    $('total').value = row.total_episodes || '';
    $('series').value = row.series || '';
    $('number').value = '';
    $('feedback').textContent = '';
    const date = new Date(row.next_episode_at);
    $('date').value =
      row.next_episode_at && Number.isFinite(+date)
        ? new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
        : '';
    names.forEach((n, i) => {
      $(n).checked = row.provider_options?.[n]?.enabled !== false;
      $(n + '-priority').value = row.provider_options?.[n]?.priority || i + 1;
    });
    $('issues').textContent = [
      'الحلقات المفقودة: ' + (row.gaps.join(', ') || 'لا يوجد'),
      'روابط تحتاج فحصًا: ' + (row.broken.join(', ') || 'لا يوجد'),
      'مصادر غير نشطة: ' + (row.disabled.join(', ') || 'لا يوجد'),
      'آخر نجاح: ' + (row.last_synced_at || '—'),
      ...(row.sync_log || []).map((e) => e.at + ' ' + (e.error || '✓')),
    ].join('\n');
  };
  button.disabled = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    const urls = Object.fromEntries([...inputs].map(([name, input]) => [name, input.value]));
    try {
      const result = await fetch('/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: select.value || null,
          title: title.querySelector('input').value,
          revision,
          urls,
        }),
      });
      if (result.ok) return location.replace('/?saved');
      status.value =
        result.status === 409
          ? 'تغيّرت المكتبة. أعد تحميل الصفحة.'
          : result.status === 400
            ? 'تحقق من روابط المصادر ' + (await result.json()).error
            : 'تعذّر الحفظ';
    } catch {
      status.value = 'تعذّر الاتصال بالخادم';
    }
    button.disabled = false;
  };
  if (location.search === '?saved') status.value = 'تم الحفظ';
}
load().catch(() => {
  status.value = 'تعذّر تحميل المصادر. تحقق من إعداد الخادم وترحيل قاعدة البيانات.';
});
