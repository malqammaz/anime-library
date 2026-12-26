// Verified AniList season IDs and episode totals for finished seasons.
// A missing count is intentional: a planned season length is not a release count.
const known = {
  2: [195604],
  3: [195571],
  4: [191788, 12],
  5: [178083, 13],
  6: [180136, 26],
  8: [103303, 13],
  9: [212888, 12],
  10: [207329, 12],
  14: [9253, 24],
  15: [195600, 24],
  16: [139587, 12],
  17: [159042, 12],
  18: [204011],
  19: [17265, 25],
  20: [5114, 64],
  21: [121, 51],
  31: [174576, 12],
  32: [108241, 13],
  33: [21234, 12],
  35: [141014, 12],
  36: [128893, 13],
  39: [101347, 24],
  47: [114862, 12],
  49: [166613, 12],
  54: [155783, 13],
  55: [137667, 13],
  56: [209499, 12],
};
const key = (value) => value?.toLowerCase().replace(/[^\p{L}\d]/gu, '');
const quarter = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
// Fetch public charts, never send the visitor's catalog or watch history.
export async function charts(signal) {
  const now = new Date();
  const current = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3);
  const query =
    'query { ' +
    [current, current - 1]
      .map(
        (q, i) =>
          's' +
          i +
          ':Page(perPage:50){media(type:ANIME,isAdult:false,seasonYear:' +
          Math.floor(q / 4) +
          ',season:' +
          quarter[q % 4] +
          ',sort:POPULARITY_DESC){id title{romaji english} status episodes nextAiringEpisode{episode airingAt}}}',
      )
      .join(' ') +
    ' }';
  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!response.ok) throw Error('Schedule unavailable');
  const { data } = await response.json();
  return [...data.s0.media, ...data.s1.media];
}
export function seasonRow(show, media, now) {
  const [id, finished] = known[show.catalogId] || [];
  const candidates = media.filter((m) =>
    id
      ? m.id === id
      : [m.title.romaji, m.title.english].some((t) => t && key(t) === key(show.title)),
  );
  const item = candidates.length === 1 ? candidates[0] : null;
  const done = item ? item.status === 'FINISHED' : Boolean(finished);
  const next = done ? null : item?.nextAiringEpisode;
  const time = done ? 0 : next?.airingAt * 1000 || Date.parse(show.next_episode_at) || 0;
  const expected = done
    ? item?.episodes || finished
    : next
      ? next.episode - (time > now ? 1 : 0)
      : null;
  const nums = new Set(
    show.episodes
      .filter((e) => e.links.some((l) => l.url))
      .map((e) => Number(e.number))
      .filter((n) => Number.isInteger(n) && n > 0),
  );
  const highest = Math.max(0, ...nums);
  const end = Math.max(
    expected || 0,
    highest,
    ...show.episodes.map((e) => Number(e.number)).filter((n) => Number.isInteger(n) && n > 0),
  );
  const gaps = [];
  for (let n = 1; n <= Math.min(10000, end); n++) if (!nums.has(n)) gaps.push(n);
  const messages = new Set();
  const reasons = new Map([
    ['denied','رفض أحد المصادر الوصول. ستُجرّب المزامنة المصادر الأخرى.'],
    ['unsupported','لا يتوفر مشغّل مدعوم في المصدر.'],
    ['timeout','انتهت مهلة الاتصال بالمصدر.'],
    ['mismatch','تعذّر التأكد من رقم الحلقة.'],
    ['missing_file','ملف الحلقة غير متاح على GitHub.'],
    ['source','تعذّر فحص أحد المصادر.'],
    ['video','تعذّر جلب الفيديو أو التحقق منه.'],
  ]);
  for (const issue of show.sync_issues || []) {
    if (issue.episode && !gaps.includes(issue.episode)) continue;
    const reason = reasons.get(issue.code);
    if (reason) messages.add((issue.episode ? 'الحلقة ' + issue.episode + ' · ' : '') + reason);
  }
  return {
    messages:[...messages],
    show,
    done,
    expected,
    highest,
    available: nums.size,
    gaps,
    total: item?.episodes || finished,
    upcoming: time > now ? time : 0,
    number: next?.episode,
    anilist: id || item?.id,
  };
}
