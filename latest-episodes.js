const pageSize = 5;
const endpoint = new URL('/rest/v1/episodes', 'https://kkeccyhbpwevqfxpvuek.supabase.co');
const status = document.getElementById('status');
const list = document.getElementById('episodes');
const more = document.getElementById('more');
let cursor;
let loading = false;

function episodeItem(episode) {
  const item = document.createElement('li');
  const cover = document.createElement('div');
  cover.className = 'latest-episode-artwork';
  cover.setAttribute('aria-hidden', 'true');
  cover.textContent = '▤';

  const imageUrl = episode.animes?.image_url;
  if (/^https?:\/\//i.test(imageUrl ?? '')) {
    const image = document.createElement('img');
    image.src = imageUrl;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove());
    cover.append(image);
  }

  const details = document.createElement('div');
  details.className = 'latest-details';
  const title = document.createElement('strong');
  title.dir = 'auto';
  title.textContent = episode.animes?.title || 'أنمي';
  const number = document.createElement('span');
  number.className = 'meta';
  number.textContent = 'الحلقة ' + episode.number;
  details.append(title, number);
  const episodeLink = document.createElement('a');
  const animeId = encodeURIComponent(String(episode.anime_id));
  const episodeNumber = encodeURIComponent(String(episode.number));
  episodeLink.href = `./index.html?v=episode-links#anime-id/${animeId}/episode/${episodeNumber}`;
  episodeLink.append(cover, details);
  item.append(episodeLink);
  return item;
}

function quoted(value) {
  return '"' + String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
}

async function loadMore() {
  if (loading) return;
  loading = true;
  more.disabled = true;
  try {
    const query = new URL(endpoint);
    query.search = new URLSearchParams({
      select: 'anime_id,number,added_at,position,animes(title,image_url)',
      added_at: 'not.is.null',
      order: 'added_at.desc,anime_id.desc,position.desc,number.desc',
      limit: String(pageSize + 1),
    });
    if (cursor) {
      const time = quoted(cursor.added_at);
      const anime = Number(cursor.anime_id);
      const position = Number(cursor.position);
      const sameAnime = `added_at.eq.${time},anime_id.eq.${anime}`;
      query.searchParams.set('or', [
        `(added_at.lt.${time}`,
        `and(added_at.eq.${time},anime_id.lt.${anime})`,
        `and(${sameAnime},position.lt.${position})`,
        `and(${sameAnime},position.eq.${position},number.lt.${quoted(cursor.number)}))`,
      ].join(','));
    }
    const response = await fetch(query, {
      headers: {apikey: 'sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu'},
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Could not load episodes');
    const rows = await response.json();
    const page = rows.slice(0, pageSize);
    list.append(...page.map(episodeItem));
    cursor = page.at(-1) ?? cursor;
    status.hidden = Boolean(cursor);
    status.textContent = cursor ? '' : 'لا توجد حلقات مسجّل لها تاريخ إضافة بعد.';
    more.hidden = rows.length <= pageSize;
    more.textContent = 'عرض المزيد';
  } catch {
    status.hidden = false;
    status.textContent = 'تعذّر تحميل الحلقات.';
    more.textContent = 'إعادة المحاولة';
    more.hidden = false;
  } finally {
    loading = false;
    more.disabled = false;
  }
}

async function showLastCheck() {
  const url = 'https://api.github.com/repos/malqammaz/anime-library/actions/workflows/sync-library.yml/runs?branch=main&status=success&per_page=1';
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(8000)});
    if (!response.ok) return;
    const [run] = (await response.json()).workflow_runs;
    if (!run?.updated_at) return;
    const checked = document.getElementById('checked');
    checked.textContent = 'آخر مزامنة ناجحة: ' + new Intl.DateTimeFormat('ar', {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(run.updated_at));
    checked.hidden = false;
  } catch {
    // Episodes remain available when GitHub is unreachable or rate-limited.
  }
}

more.addEventListener('click', loadMore);
loadMore();
showLastCheck();
