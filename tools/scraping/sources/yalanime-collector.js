import { DOMParser } from 'linkedom';

export async function collectEpisodes(document, location, fetch, isUploaded, runDeadline = Infinity) {
  const collected = await parseEpisodes(document, location, fetch, isUploaded, runDeadline);
  return { ...collected, action: 'syncAnimeLibrary' };
}

async function parseEpisodes(document, location, fetch, isUploaded, runDeadline) {
  const MAX_EPISODES = 300;
  const REQUEST_DELAY_MS = 350;
  const TIMEOUT_MS = 20000;
  const deadline = Math.min(runDeadline, Date.now() + 10 * 60 * 1000);
  const origin = location.origin;
  const animeTitle = document.title
    .split(/\s+[—–|]\s*/)[0]
    .replace(/^[اأإ]نمي\s+/, '')
    .replace(/\s+\d{4}\s+مترجم.*$/, '')
    .trim();
  const absolute = (value, base) => {
    try {
      const u = new URL(value, base);
      return /^https?:$/.test(u.protocol) ? u.href : null;
    } catch {
      return null;
    }
  };
  const clean = (value) => (value || '').replace(/\s+/g, ' ').trim();
  const numberOf = (value) => {
    const normalized = value.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
    const m = normalized.match(/(?:الحلقة|حلقة|episode|\bep\b)[\s:_-]*(\d+)/i);
    return m ? Number(m[1]) : null;
  };
  const candidates = new Map();
  const paginationErrors = [];
  let pagesRead = 1;
  const GRID =
    '#epsGrid, .show-info__episodes-grid, .epsGrid, #show-episodes, .show-episodes, .episodes-list, .episode-list';
  function collectCandidates(root, base, scoped = false) {
    const grid = root.querySelector(GRID);
    for (const a of (grid || root).querySelectorAll('a[href]')) {
      const url = absolute(a.getAttribute('href'), base);
      if (!url || new URL(url).origin !== origin) continue;
      let decoded = url;
      try {
        decoded = decodeURIComponent(url);
      } catch {}
      const text = clean(a.textContent || a.getAttribute('aria-label'));
      const ep = a.closest('.show-info__ep[data-ep]');
      const explicit = ep?.getAttribute('data-ep');
      const number =
        explicit && /^\d+$/.test(explicit) ? Number(explicit) : (numberOf(text) ?? numberOf(decoded));
      if (!grid && !scoped && number === null) continue;
      if (number === null || !Number.isSafeInteger(number) || number < 1) continue;
      if (/الحلقة التالية|الحلقة السابقة|تفاصيل الحلقة/.test(text)) continue;
      const u = new URL(url);
      u.hash = '';
      const watch = /\/watch\/?(?:\?|$)/.test(u.href);
      const old = candidates.get(number);
      if (!old || (watch && !old.watch)) {
        candidates.set(number, { number, title: 'الحلقة ' + number, url: u.href, watch });
      }
    }
  }
  collectCandidates(document, location.href);
  const chunks = document.querySelector('.show-info__episodes-chunks[data-anime-id]');
  if (chunks) {
    const animeId = chunks.getAttribute('data-anime-id');
    const buttons = [...chunks.querySelectorAll('.show-info__episodes-chunk-btn[data-paged]')];
    const pageNumbers = [
      ...new Set(
        buttons
          .filter((btn) => !btn.classList.contains('active'))
          .map((btn) => btn.getAttribute('data-paged')),
      ),
    ]
      .filter((page) => /^\d+$/.test(page) && Number(page) > 0)
      .sort((a, b) => Number(a) - Number(b));
    let config;
    for (const script of document.querySelectorAll('script:not([src])')) {
      const match = script.textContent.match(/(?:var\s+)?animeProAjax\s*=\s*(\{[^\r\n;]*\})\s*;/);
      if (match) {
        try {
          config = JSON.parse(match[1]);
          break;
        } catch {}
      }
    }
    const ajaxUrl = config?.ajaxurl && absolute(config.ajaxurl, location.href);
    if (
      pageNumbers.length &&
      (!/^\d+$/.test(animeId) ||
        !ajaxUrl ||
        new URL(ajaxUrl).origin !== origin ||
        new URL(ajaxUrl).pathname !== '/wp-admin/admin-ajax.php')
    ) {
      paginationErrors.push('Episode pagination configuration missing or invalid');
    } else {
      for (const page of pageNumbers) {
        if (candidates.size >= MAX_EPISODES || Date.now() >= deadline) {
          paginationErrors.push('Episode pagination stopped at collection limit');
          break;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(TIMEOUT_MS, deadline - Date.now()));
        try {
          const body = new URLSearchParams({
            action: 'anime_pro_get_episodes_chunk',
            anime_id: animeId,
            paged: page,
          });
          if (typeof config.nonce === 'string' && config.nonce) body.set('nonce', config.nonce);
          const response = await fetch(ajaxUrl, {
            method: 'POST',
            body,
            credentials: 'same-origin',
            signal: controller.signal,
          });
          if (!response.ok) throw new Error('HTTP ' + response.status);
          if (response.url && new URL(response.url).origin !== origin)
            throw new Error('Unexpected redirect outside site');
          const json = await response.json();
          if (json?.success !== true || typeof json.data?.html !== 'string' || !json.data.html.trim())
            throw new Error('Invalid episode range response');
          const fragment = new DOMParser().parseFromString(json.data.html, 'text/html');
          const before = candidates.size;
          collectCandidates(fragment, location.href, true);
          if (candidates.size === before) throw new Error('No new episodes in requested range');
          pagesRead++;
        } catch (error) {
          paginationErrors.push('Episode range ' + page + ': ' + String(error.message || error));
        } finally {
          clearTimeout(timer);
        }
        if (page !== pageNumbers[pageNumbers.length - 1] && Date.now() + REQUEST_DELAY_MS < deadline)
          await new Promise((resolve) => setTimeout(resolve, REQUEST_DELAY_MS));
      }
    }
  }
  let episodes = [...candidates.values()].map(({ watch, ...episode }) => episode);
  episodes.sort((a, b) => a.number - b.number);
  const discovered = episodes.length;
  episodes = episodes.slice(0, MAX_EPISODES);
  if (!episodes.length)
    return {
      page: location.href,
      error:
        'لم أجد روابط حلقات واضحة. افتح صفحة الأنمي أو قائمة حلقاته. قد يحتاج هذا الموقع محددات خاصة.',
      episodes: [],
    };
  function extract(doc, base) {
    const found = new Map();
    const add = (raw, label, type) => {
      const url = absolute(raw, base);
      if (!url) return;
      const key = url;
      const old = found.get(key);
      const rank = { player: 4, media: 3, iframe: 2, 'host-link': 1 };
      if (!old || rank[type] > rank[old.type]) {
        const title = clean(label) || old?.label || new URL(url).hostname;
        found.set(key, {
          label: title,
          type,
          url,
          quality: title.match(/\b(?:FHD|HD|SD|4K|1080p|720p|480p)\b/i)?.[0] || old?.quality || '',
        });
      }
    };
    for (const el of doc.querySelectorAll(
      '[data-server], [data-embed], [data-video], [data-src], iframe[src], video[src], video source[src], a[href]',
    )) {
      const label = el.textContent || el.getAttribute('title') || el.getAttribute('aria-label') || '';
      for (const attr of ['data-server', 'data-embed', 'data-video']) {
        if (el.hasAttribute(attr)) add(el.getAttribute(attr), label, 'player');
      }
      if (el.tagName === 'IFRAME')
        add(el.getAttribute('src') || el.getAttribute('data-src'), label, 'iframe');
      if (el.tagName === 'VIDEO' || el.tagName === 'SOURCE') add(el.getAttribute('src'), label, 'media');
      if (el.tagName === 'A') {
        const raw = el.getAttribute('href') || '';
        if (
          /dood|d000|uqload|mega\.nz|morencius|vidara|streamtape|filemoon|streamwish|mixdrop|\.m3u8(?:\?|$)|\.mp4(?:\?|$)/i.test(
            raw,
          )
        ) {
          add(raw, label, /\.m3u8(?:\?|$)|\.mp4(?:\?|$)/i.test(raw) ? 'media' : 'host-link');
        }
      }
    }
    return [...found.values()];
  }
  const results = [];
  function findCover(doc, base) {
    const candidates = [
      ...Array.from(
        doc.querySelectorAll('.anime-poster img, .poster img, .post-thumbnail img, .anime-image img'),
      ).map((el) => el.getAttribute('data-src') || el.getAttribute('src')),
      ...Array.from(doc.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')).map(
        (el) => el.content,
      ),
      ...Array.from(doc.querySelectorAll('img[alt]'))
        .filter((el) => animeTitle && el.alt.toLowerCase().includes(animeTitle.toLowerCase()))
        .map((el) => el.getAttribute('data-src') || el.getAttribute('src')),
    ];
    return (
      candidates
        .map((raw) => (raw ? absolute(raw, base) : null))
        .find((url) => url && !/logo|grey\.gif|placeholder|avatar/i.test(url)) || null
    );
  }
  let image = findCover(document, location.href);
  let coverAttempted = false;
  for (const episode of episodes) {
    if (Date.now() >= deadline) break;
    if (typeof isUploaded === 'function' && isUploaded(episode.number)) {
      results.push({ ...episode, alreadyUploaded: true, links: [] });
      continue;
    }
    try {
      let doc;
      let base = episode.url;
      const current = new URL(location.href);
      current.hash = '';
      if (episode.url === current.href) doc = document;
      else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(TIMEOUT_MS, deadline - Date.now()));
        try {
          const response = await fetch(episode.url, {
            credentials: 'same-origin',
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          if (new URL(response.url).origin !== origin)
            throw new Error('Unexpected redirect outside site');
          base = response.url;
          const html = await response.text();
          doc = new DOMParser().parseFromString(html, 'text/html');
        } finally {
          clearTimeout(timer);
        }
      }
      if (!image) image = findCover(doc, base);
      if (!image && !coverAttempted) {
        const details = Array.from(doc.querySelectorAll('a[href]')).find((a) =>
          /تفاصيل الحلقة/.test(a.textContent),
        );
        const detailsUrl = details && absolute(details.getAttribute('href'), base);
        if (detailsUrl && new URL(detailsUrl).origin === origin) {
          coverAttempted = true;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
          try {
            const response = await fetch(detailsUrl, {
              credentials: 'same-origin',
              signal: controller.signal,
            });
            if (response.ok && new URL(response.url).origin === origin) {
              const detailsDoc = new DOMParser().parseFromString(await response.text(), 'text/html');
              if (!image) image = findCover(detailsDoc, response.url);
            }
          } catch {
          } finally {
            clearTimeout(timer);
          }
        }
      }
      const links = extract(doc, base);
      results.push({
        ...episode,
        links,
        ...(links.length
          ? {}
          : { warning: 'لا توجد روابط ظاهرة في HTML؛ قد تتطلب الصفحة JavaScript أو تسجيل دخول.' }),
      });
    } catch (error) {
      results.push({ ...episode, links: [], error: String(error.message || error) });
    }
    if (episode !== episodes[episodes.length - 1])
      await new Promise((resolve) => setTimeout(resolve, REQUEST_DELAY_MS));
  }
  return {
    title: animeTitle,
    ...(image ? { image } : {}),
    page: location.href,
    discovered,
    processed: results.length,
    truncated: discovered > results.length || paginationErrors.length > 0,
    pagesRead,
    paginationErrors,
    note: 'روابط السيرفرات مستخرجة فقط ولم يتم التحقق من تشغيلها. يتابع نطاقات الحلقات المتاحة ويبلّغ عن أي نطاق تعذّر تحميله.',
    episodes: results,
  };
}
