import {createCatalogDatabase} from './catalog-database.js';
import {normalizeLibrary, parseLibraryRoute} from './library-data.js?v=20261130-anime-links';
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
  let listView = false;
  try { listView = localStorage.getItem('anime-library-list-view') === 'true'; } catch {}
  try { const stored = localStorage.getItem(KEY); if (stored) library=normalizeLibrary(JSON.parse(stored)); } catch {}
  const notify = text => { $('message').textContent=text; $('message').hidden=false; };
  const watchHistory = createWatchHistory();
  let sharedHistory;
  let watchBusy = false;
  let watchReady = false;

  async function syncWatchHistory(key) {
    if (watchBusy) return;
    watchBusy = true;
    render();
    try {
      if (!sharedHistory) {
        const {createSharedWatchHistory} = await import('./shared-watch-history.js?v=20261130-public');
        sharedHistory = createSharedWatchHistory();
      }
      if (key) await sharedHistory.set(key, !watchHistory.has(key));
      watchHistory.replace(await sharedHistory.load());
      watchReady = true;
      $('watch-status').textContent = 'سجل المشاهدة مشترك بين جميع الزوار.';
    } catch {
      watchReady = false;
      $('watch-status').textContent = 'تعذّر تحديث سجل المشاهدة. أعد تحميل الصفحة للتحقق.';
    } finally {
      watchBusy = false;
      render();
    }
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
      title.textContent = anime.title;
      const number = document.createElement('span');
      number.className = 'meta';
      number.textContent = `الحلقة ${episode.number}`;
      link.append(artwork, title, number);
      item.append(link);
      items.append(item);
    }
  }

  function render() {
    const {ai,ei}=route(),a=library.anime[ai],e=a?.episodes[ei];
    renderLatestEpisodes(ai === undefined);
    $('title').textContent=e?.title || a?.title || 'مكتبة الأنمي';
    $('subtitle').textContent=e?'اختَر السيرفر لفتح رابط الحلقة.':a?'كل الحلقات، مرتّبة في مجلد واحد.':'تصفّح الأنميات، افتح الحلقات، واختَر رابط المشاهدة.';
    $('search').placeholder=e?'ابحث عن سيرفر أو جودة…':a?'ابحث عن حلقة…':'ابحث عن أنمي…';
    $('stats').replaceChildren();
    const shows = library.anime.length;
    const viewed = library.anime.filter(show => watchHistory.hasWatchedAnime(show)).length;
    for(const [value,label] of [[shows,'أنمي'],[viewed,'تمت مشاهدته']]){
      const stat=document.createElement('div');stat.className='stat';
      const number=document.createElement('strong');number.textContent=value.toLocaleString('ar');
      const name=document.createElement('span');name.textContent=label;stat.append(number,name);$('stats').append(stat);
    }
    $('breadcrumbs').replaceChildren();crumb('المكتبة','#');
    if(a){crumb('／');crumb(a.title,`#anime/${ai}`);}if(e){crumb('／');crumb(e.title);}
    const query=$('search').value.trim().toLowerCase();
    const entries=e?e.links.map(l=>{
      const asset = l.url.match(videoAsset)?.[1];
      return {
        title:asset?'شاهد الآن':l.label,
        meta:asset?'تشغيل الفيديو داخل المكتبة':l.type==='host-link'?'صفحة استضافة · فتح المشاهدة':'رابط مشاهدة · فتح السيرفر',
        url:l.url,badge:l.quality,icon:'▷',asset,
      };
    }):a?a.episodes.map((ep,i)=>({title:ep.title,episodeKey:episodeKey(a,ep),meta:'عرض السيرفرات',href:`#anime/${ai}/episode/${i}`,icon:String(ep.number).padStart(2,'0')})):library.anime.map((item,i)=>({title:item.title,image:item.image,showViewed:watchHistory.hasWatchedAnime(item),meta:'تصفّح الحلقات',href:`#anime/${i}`,icon:'▤'}));
    const filtered=entries.filter(x=>(x.title+' '+x.meta+' '+(x.badge||'')).toLowerCase().includes(query));
    if($('sort').value==='name')filtered.sort((x,y)=>x.title.localeCompare(y.title,'ar',{numeric:true}));
    $('count').textContent=ai===undefined?`${filtered.length} أنمي`:'';$('items').replaceChildren();
    $('items').className='grid'+(e?' links':a?' episodes':listView?' list':'');
    $('view').hidden=ai!==undefined;
    $('view').textContent=listView?'عرض بطاقات':'عرض قائمة';
    $('view').setAttribute('aria-pressed',String(listView));
    for(const item of filtered){
      const card=document.createElement('article');card.className='card';
      const link=document.createElement('a');link.className='card-link';link.href=item.url || item.href;card.append(link);
      if (item.asset) {
        link.setAttribute('aria-haspopup', 'dialog');
        link.addEventListener('click', event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          $('player-heading').textContent = `${a.title} · ${e.title}`;
          $('video-dialog').showModal();
          $('video-frame').src = `video-player.html?asset=${encodeURIComponent(item.asset)}`;
        });
      }
      const add=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;link.append(el);};
      add('span','icon',item.icon);add('span','arrow','←');add('h2','',item.title);add('span','meta',item.meta);
      if(item.image){const img=document.createElement('img');img.className='cover';img.alt=item.title;img.loading='lazy';img.referrerPolicy='no-referrer';img.src=item.image;img.addEventListener('error',()=>{img.remove();card.classList.remove('has-cover');});link.prepend(img);card.classList.add('has-cover');}
      if(item.badge)add('span','badge',item.badge);if(item.url)add('span','url',new URL(item.url).hostname);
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
    if(!filtered.length){const empty=document.createElement('div');empty.className='empty';empty.textContent=query?'لا توجد نتائج مطابقة.':'لا توجد عناصر في هذا المجلد حالياً.';$('items').append(empty);}
  }
  $('close-player').addEventListener('click', () => $('video-dialog').close());
  $('video-dialog').addEventListener('close', () => $('video-frame').removeAttribute('src'));
  $('search').addEventListener('input',render);
  $('sort').addEventListener('change',render);
  $('view').addEventListener('click',()=>{listView=!listView;try{localStorage.setItem('anime-library-list-view',String(listView));}catch{}render();});
  window.addEventListener('hashchange',()=>{
    if ($('video-dialog').open) $('video-dialog').close();
    $('search').value='';
    render();
  });
  render();
  void syncWatchHistory();
  window.addEventListener('focus', () => void syncWatchHistory());
  if (location.protocol !== 'file:') {
    createCatalogDatabase().load().then(record => {
      if (!record) throw new Error('Catalog has not been initialized.');
      library = normalizeLibrary(record.document);
      try { localStorage.setItem(KEY, JSON.stringify(library)); } catch {}
      render();
    }).catch(() => notify('تعذّر تحميل أحدث نسخة من المكتبة من قاعدة البيانات.'));
  }
})();
