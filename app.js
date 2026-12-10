import {createCatalogDatabase} from './catalog-database.js';
import {normalizeLibrary, parseLibraryRoute} from './library-data.js?v=episode-links';
import {createWatchHistory, episodeKey} from './watch-history.js';

(() => {
  'use strict';
  const KEY = 'anime-library-v1';
  const $ = id => document.getElementById(id);
  const videoAsset = /^https:\/\/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/(episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi))$/;
  const sample = { anime: [{ title: 'The Vermilion Mask', episodes: [
    { number: 1, title: 'الحلقة 1', links: [{label:'Dood',quality:'FHD',url:'https://dood.to/e/n0suxtoym77y'}] },
    { number: 2, title: 'الحلقة 2', links: [{label:'Dood',quality:'FHD',url:'https://dood.to/e/nclsplww5sid'}] },
    { number: 3, title: 'الحلقة 3', links: [{label:'Dood',quality:'FHD',url:'https://dood.to/e/ojsvdvetmz5u'},{label:'Uqload',quality:'FHD',url:'https://uqload.vc/embed-mqgjo0ipz3nm.html'}] }
  ] }] };
  let library = location.protocol === 'file:' ? sample : {anime: []};
  let catalogLoading = location.protocol !== 'file:';
  let listView = false;
  try { listView = localStorage.getItem('anime-library-list-view') === 'true'; } catch {}
  try { const stored = localStorage.getItem(KEY); if (stored) library=normalizeLibrary(JSON.parse(stored)); } catch {}
  const notify = text => { $('message').textContent=text; $('message').hidden=false; };
  const watchHistory = createWatchHistory();
  let sharedHistory;
  let watchBusy = false;
  let watchReady = false;

  async function syncWatchHistory(key, watched = key && !watchHistory.has(key)) {
    if (watchBusy) return false;
    watchBusy = true;
    render();
    try {
      if (!sharedHistory) {
        const {createSharedWatchHistory} = await import('./shared-watch-history.js?v=20261130-public');
        sharedHistory = createSharedWatchHistory();
      }
      if (key) await sharedHistory.set(key, watched);
      watchHistory.replace(await sharedHistory.load());
      watchReady = true;
      $('watch-status').textContent = 'سجل المشاهدة مشترك بين جميع الزوار.';
      return true;
    } catch {
      watchReady = false;
      $('watch-status').textContent = 'تعذّر تحديث سجل المشاهدة. أعد تحميل الصفحة للتحقق.';
      return false;
    } finally {
      watchBusy = false;
      render();
    }
  }

  let nextPlayback;
  let playbackHash;
  function setNextPlayback(anime, animeIndex, episodeIndex) {
    const next = anime.episodes[episodeIndex + 1];
    nextPlayback = next ? {
      anime, animeIndex, episodeIndex: episodeIndex + 1,
      key: episodeKey(anime, anime.episodes[episodeIndex]),
      href: `#anime/${animeIndex}/episode/${episodeIndex + 1}`,
      asset: next.links.map(link => videoAsset.exec(link.url)?.[1]).find(Boolean),
    } : null;
  }
  const route = () => parseLibraryRoute(location.hash, library);

  function crumb(text,href) { const el=document.createElement(href === undefined?'span':'a');el.textContent=text;if(href!==undefined)el.href=href;$('breadcrumbs').append(el); }
  function renderLatestEpisodes(isHome) {
    const section = $('latest-episodes');
    const items = $('latest-episode-items');
    if (!isHome) {
      section.hidden = true;
      return;
    }

    const latest = library.anime.flatMap((anime, animeIndex) => anime.episodes
      .map((episode, episodeIndex) => ({anime, animeIndex, episode, episodeIndex}))
      .filter(({episode}) => episode.addedOrder))
      .sort((first, second) => second.episode.addedOrder - first.episode.addedOrder)
      .slice(0, 5);

    section.hidden = latest.length === 0;
    items.replaceChildren();
    for (const {anime, animeIndex, episode, episodeIndex} of latest) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#anime/${animeIndex}/episode/${episodeIndex}`;

      const artwork = document.createElement('span');
      artwork.className = 'latest-episode-artwork';
      artwork.setAttribute('aria-hidden', 'true');
      artwork.textContent = '▤';
      if (anime.image) {
        const image = document.createElement('img');
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => image.remove());
        image.src = anime.image;
        artwork.append(image);
      }

      const title = document.createElement('strong');
      title.dir = 'auto';
      title.textContent = anime.title;
      const number = document.createElement('span');
      number.className = 'meta';
      number.textContent = `الحلقة ${episode.number}`;
      const details = document.createElement('span');
      details.className = 'latest-details';
      details.append(title, number);
      link.append(artwork, details);
      item.append(link);
      items.append(item);
    }
  }

  function render() {
    const {ai,ei,missingEpisode}=route(),a=library.anime[ai];
    const e = missingEpisode ? {title:'الحلقة',links:[]} : a?.episodes[ei];
    const isHome = !a && !e;
    renderLatestEpisodes(isHome);
    $('title').textContent=e?.title || a?.title || 'مكتبة الأنمي';
    $('title').dir=a?'auto':'rtl';
    const primary = e?.links.find(link => videoAsset.test(link.url));
    const watch = $('episode-watch');
    watch.hidden = !primary;
    watch.onclick = null;
    if (primary) {
      const asset = videoAsset.exec(primary.url)[1];
      watch.onclick = event => {
          setNextPlayback(a, ai, ei);
          $('video-dialog').classList.remove('controls-idle');
          $('video-dialog').showModal();
          $('video-frame').src = `video-player.html?v=centered-player&next=${nextPlayback ? 1 : 0}&asset=${encodeURIComponent(asset)}`;

      };
    }
    const navigation = $('episode-navigation');
    navigation.replaceChildren();
    if (e && a && !missingEpisode) {
      for (const [offset, label] of [[-1, 'الحلقة السابقة'], [1, 'الحلقة التالية']]) {
        if (!a.episodes[ei + offset]) continue;
        const link = document.createElement('a');
        link.href = `#anime/${ai}/episode/${ei + offset}`;
        link.textContent = label;
        navigation.append(link);
      }
    }
    navigation.hidden = !navigation.childElementCount;
    $('title').closest('.intro').classList.toggle('episode-intro', Boolean(e));
    $('subtitle').dir = e ? 'auto' : 'rtl';
    $('subtitle').textContent=missingEpisode?'':e?(a?.title ?? ''):a?'اختر حلقة لعرض مصادر المشاهدة.':'ابحث عن أنمي لعرض حلقاته ومصادر المشاهدة.';
    $('collection-heading').textContent=e?(primary?'مصادر بديلة':'مصادر المشاهدة'):a?'الحلقات':'جميع الأنميات';
    const searchLabel=e?'ابحث عن سيرفر أو جودة':a?'ابحث عن حلقة':'ابحث عن أنمي';
    $('search').placeholder=searchLabel+'…';
    $('search').setAttribute('aria-label',searchLabel);
    $('stats').hidden=!isHome || (catalogLoading && !library.anime.length);
    $('stats').replaceChildren();
    const shows = library.anime.length;
    const viewed = library.anime.filter(show => watchHistory.hasWatchedAnime(show)).length;
    for(const [value,label] of [[shows,'أنمي'],[viewed,'تمت مشاهدته']]){
      const stat=document.createElement('div');stat.className='stat';
      const number=document.createElement('strong');number.textContent=value.toLocaleString('ar');
      const name=document.createElement('span');name.textContent=label;stat.append(number,name);$('stats').append(stat);
    }
    $('breadcrumbs').hidden=isHome;
    $('breadcrumbs').replaceChildren();
    if(a || e){
      crumb('المكتبة','#');
      if(a) crumb(a.title,e?`#anime/${ai}`:undefined);
      if(e) crumb(e.title);
      $('breadcrumbs').lastElementChild.setAttribute('aria-current','page');
    }
    const query=$('search').value.trim().toLowerCase();
    const entries=e?e.links.filter(link => !videoAsset.test(link.url)).map(l=>{
      const asset = l.url.match(videoAsset)?.[1];
      return {
        title:asset?'شاهد الآن':l.label,
        meta:l.type==='host-link'?'صفحة الاستضافة':'فتح المشاهدة',
        url:l.url,hostname:new URL(l.url).hostname,badge:l.quality,icon:'▷',asset,
      };
    }):a?a.episodes.map((ep,i)=>({title:ep.title,episodeKey:episodeKey(a,ep),meta:'عرض السيرفرات',number:ep.number,href:`#anime/${ai}/episode/${i}`,icon:String(ep.number).padStart(2,'0')})):library.anime.map((item,i)=>({title:item.title,image:item.image,showViewed:watchHistory.hasWatchedAnime(item),meta:`${item.episodes.length.toLocaleString('ar')} حلقة`,href:`#anime/${i}`,icon:'▤'}));
    const filtered=entries.filter(x=>([x.title,x.meta,x.number,x.hostname,x.badge].join(' ')).toLowerCase().includes(query));
    if($('sort').value==='name')filtered.sort((x,y)=>x.title.localeCompare(y.title,'ar',{numeric:true}));
    const loading = catalogLoading && !library.anime.length;
    $('count').textContent=loading?'':`${filtered.length.toLocaleString('ar')} ${e?'مصدر':a?'حلقة':'أنمي'}`;
    $('items').replaceChildren();
    $('items').className='grid'+(e?' links':a?' episodes':listView?' list':'');
    $('view').hidden=!isHome;
    $('view').setAttribute('aria-pressed',String(listView));
    for(const item of filtered){
      const card=document.createElement('article');card.className='card';
      const link=document.createElement('a');link.className='card-link';link.href=item.url || item.href;card.append(link);
      if (e) {
        link.classList.add('source-row');
        const title = document.createElement('strong');
        title.dir = 'auto';
        title.textContent = item.title;
        const action = document.createElement('span');
        action.className = 'source-action';
        action.textContent = item.meta;
        link.append(title, action);
        $('items').append(card);
        continue;
      }
      const artwork=document.createElement('span');
      artwork.className='artwork';
      artwork.setAttribute('aria-hidden','true');
      artwork.textContent=item.icon;
      link.append(artwork);
      const details=document.createElement('div');
      details.className='card-details';
      link.append(details);
      const add=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;details.append(el);return el;};
      add('h3','',item.title).dir='auto';
      add('span','meta',item.meta);
      if(item.image){const img=document.createElement('img');img.className='cover';img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.src=item.image;img.addEventListener('error',()=>img.remove());artwork.append(img);}
      if(item.badge)add('span','badge',item.badge);if(item.hostname)add('span','url',item.hostname);
      if(item.episodeKey){
        const viewed=watchHistory.has(item.episodeKey);
        const button=document.createElement('button');button.className='watched-toggle'+(viewed?' is-watched':'');
        button.disabled = watchBusy || !watchReady;
        button.type='button';button.textContent=viewed?'✓ تمت المشاهدة':'وضع علامة كمُشاهد';
        button.setAttribute('aria-pressed',String(viewed));
        button.setAttribute('aria-label',`${viewed?'إلغاء علامة المشاهدة عن':'وضع علامة كمُشاهد على'} ${item.title}`);
        button.dataset.episodeKey=item.episodeKey;
        button.addEventListener('click',async()=>{await syncWatchHistory(item.episodeKey);[...document.querySelectorAll('.watched-toggle')].find(b=>b.dataset.episodeKey===item.episodeKey)?.focus();});
        card.append(button);
      }
      if(item.showViewed){
        const badge=document.createElement('span');badge.className='watched-label';badge.textContent='✓ تمت المشاهدة';card.append(badge);
      }
      $('items').append(card);
    }
    if(!filtered.length){
      const empty=document.createElement('div');
      empty.className='empty';
      const summary=document.createElement('p');
      summary.textContent=missingEpisode
        ? catalogLoading?'جارٍ تحميل الحلقة…':'تعذّر العثور على الحلقة.'
        : loading?'جارٍ تحميل المكتبة…':query?'لا توجد نتائج مطابقة.':e?(primary?'لا توجد مصادر بديلة لهذه الحلقة.':'لا توجد مصادر مشاهدة لهذه الحلقة.'):a?'لا توجد حلقات لهذا الأنمي.':'لا توجد أنميات لعرضها.';
      empty.append(summary);
      if(query && !loading){
        const clear=document.createElement('button');
        clear.type='button';
        clear.textContent='مسح البحث';
        clear.addEventListener('click',()=>{
          $('search').value='';
          render();
          $('search').focus();
        });
        empty.append(clear);
      }
      $('items').append(empty);
    }
  }
  $('close-player').addEventListener('focus', () => {
    $('video-frame').contentWindow?.postMessage({type: 'show-player-controls'}, location.origin);
  });
  $('close-player').addEventListener('click', () => $('video-dialog').close());
  $('video-dialog').addEventListener('close', () => {
    if ($('video-dialog').open) return;
    nextPlayback = null;
    $('video-frame').removeAttribute('src');
  });
  window.addEventListener('message', async event => {
    if (event.origin !== location.origin || event.source !== $('video-frame').contentWindow) return;
    if (event.data?.type === 'player-controls-active' || event.data?.type === 'player-controls-idle') {
      $('video-dialog').classList.toggle('controls-idle', event.data.type === 'player-controls-idle');
      return;
    }
    if (event.data?.type !== 'next-episode-request' || !nextPlayback || !$('video-dialog').open) return;
    const current = nextPlayback;
    const saved = !watchBusy && (watchHistory.has(current.key) || await syncWatchHistory(current.key, true));
    if (nextPlayback !== current || !$('video-dialog').open) return;
    if (!saved) {
      event.source.postMessage({type: 'next-episode-error'}, location.origin);
      return;
    }
    if (current.asset) {
      setNextPlayback(current.anime, current.animeIndex, current.episodeIndex);

      playbackHash = current.href;
      location.hash = playbackHash;
      event.source.postMessage({type: 'play-next-episode', asset: current.asset, next: Boolean(nextPlayback)}, location.origin);
      return;
    }
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    if (nextPlayback !== current || !$('video-dialog').open) return;
    $('video-dialog').close();
    location.hash = current.href;
  });
  $('search').addEventListener('input',render);
  $('skip-content').addEventListener('click',event=>{
    event.preventDefault();
    $('main').focus();
  });
  $('sort').addEventListener('change',render);
  $('view').addEventListener('click',()=>{listView=!listView;try{localStorage.setItem('anime-library-list-view',String(listView));}catch{}render();});
  window.addEventListener('hashchange',()=>{
    const continuedPlayback = playbackHash === location.hash;
    playbackHash = undefined;
    if ($('video-dialog').open && !continuedPlayback) $('video-dialog').close();
    $('search').value='';
    render();
    if (!continuedPlayback) $('title').focus();
  });
  render();
  void syncWatchHistory();
  window.addEventListener('focus', () => void syncWatchHistory());
  if (location.protocol !== 'file:') {
    createCatalogDatabase().load().then(record => {
      if (!record) throw new Error('Catalog has not been initialized.');
      library = normalizeLibrary(record.document);
      try { localStorage.setItem(KEY, JSON.stringify(library)); } catch {}
    }).catch(() => notify('تعذّر تحميل أحدث نسخة من المكتبة من قاعدة البيانات.')).finally(() => {
      catalogLoading = false;
      render();
    });
  }
})();
