import {createCatalogDatabase} from './catalog-database.js';
import {normalizeLibrary, parseLibraryRoute} from './library-data.js?v=20261130-en';
import {createWatchHistory, episodeKey} from './watch-history.js';

(() => {
  'use strict';
  const KEY = 'anime-library-v1';
  const $ = id => document.getElementById(id);
  const titleOrder = new Intl.Collator('en', {numeric: true, sensitivity: 'base'});
  const countLabel = (count, singular, plural = singular + 's') =>
    `${count.toLocaleString('en')} ${count === 1 ? singular : plural}`;
  const videoAsset = /^https:\/\/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/(episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi))$/;
  const sample = { anime: [{ title: 'The Vermilion Mask', episodes: [
    { number: 1, title: 'Episode 1', links: [{label:'Dood',quality:'FHD',url:'https://dood.to/e/n0suxtoym77y'}] },
    { number: 2, title: 'Episode 2', links: [{label:'Dood',quality:'FHD',url:'https://dood.to/e/nclsplww5sid'}] },
    { number: 3, title: 'Episode 3', links: [{label:'Dood',quality:'FHD',url:'https://dood.to/e/ojsvdvetmz5u'},{label:'Uqload',quality:'FHD',url:'https://uqload.vc/embed-mqgjo0ipz3nm.html'}] }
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
      $('watch-status').textContent = 'Watch history is shared with all visitors.';
    } catch {
      watchReady = false;
      $('watch-status').textContent = 'Could not update watch history. Reload the page to try again.';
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
      title.dir = 'auto';
      title.textContent = anime.title;
      const number = document.createElement('span');
      number.className = 'meta';
      number.textContent = `Episode ${episode.number}`;
      const details = document.createElement('span');
      details.className = 'latest-details';
      details.append(title, number);
      link.append(artwork, details);
      item.append(link);
      items.append(item);
    }
  }

  function render() {
    const {ai,ei}=route(),a=library.anime[ai],e=a?.episodes[ei];
    const isHome = !a;
    renderLatestEpisodes(ai === undefined);
    $('title').textContent=e?.title || a?.title || 'Anime Library';
    $('title').dir=a?'auto':'ltr';
    $('subtitle').textContent=e?'Choose a source to watch this episode.':a?'Choose an episode to see where to watch it.':'Browse the catalog and find episodes to watch.';
    $('collection-heading').textContent=e?'Viewing sources':a?'Episodes':'All anime';
    const searchLabel=e?'Search sources or video quality':a?'Search episodes':'Search anime';
    $('search').placeholder=searchLabel+'…';
    $('search').setAttribute('aria-label',searchLabel);
    $('stats').hidden=!isHome || (catalogLoading && !library.anime.length);
    $('stats').replaceChildren();
    const shows = library.anime.length;
    const viewed = library.anime.filter(show => watchHistory.hasWatchedAnime(show)).length;
    for(const [value,label] of [[shows,'Anime'],[viewed,'Watched']]){
      const stat=document.createElement('div');stat.className='stat';
      const number=document.createElement('strong');number.textContent=value.toLocaleString('en');
      const name=document.createElement('span');name.textContent=label;stat.append(number,name);$('stats').append(stat);
    }
    $('breadcrumbs').hidden=isHome;
    $('breadcrumbs').replaceChildren();
    if(a){
      crumb('Library','#');
      crumb(a.title,e?`#anime/${ai}`:undefined);
      if(e) crumb(e.title);
      $('breadcrumbs').lastElementChild.setAttribute('aria-current','page');
    }
    const query=$('search').value.trim().toLowerCase();
    const entries=e?e.links.map(l=>{
      const asset = l.url.match(videoAsset)?.[1];
      return {
        title:asset?'Watch now':l.label,
        meta:asset?'Play in the library':l.type==='host-link'?'Hosting page':'External player',
        url:l.url,hostname:new URL(l.url).hostname,badge:l.quality,icon:'▷',asset,
      };
    }):a?a.episodes.map((ep,i)=>({title:ep.title,episodeKey:episodeKey(a,ep),meta:'View sources',number:ep.number,href:`#anime/${ai}/episode/${i}`,icon:String(ep.number).padStart(2,'0')})):library.anime.map((item,i)=>({title:item.title,image:item.image,showViewed:watchHistory.hasWatchedAnime(item),meta:countLabel(item.episodes.length,'episode'),href:`#anime/${i}`,icon:'▤'}));
    const filtered=entries.filter(item=>[item.title,item.number,item.hostname,item.badge].some(value=>
      value != null && String(value).toLowerCase().includes(query)
    ));
    if($('sort').value==='name')filtered.sort((x,y)=>titleOrder.compare(x.title,y.title));
    const loading = catalogLoading && !library.anime.length;
    $('count').textContent=loading?'':e?countLabel(filtered.length,'source'):a?countLabel(filtered.length,'episode'):countLabel(filtered.length,'anime','anime');
    $('items').replaceChildren();
    $('items').className='grid'+(e?' links':a?' episodes':listView?' list':'');
    $('view').hidden=ai!==undefined;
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
        button.type='button';button.textContent=viewed?'✓ Watched':'Mark as watched';
        button.setAttribute('aria-pressed',String(viewed));
        button.setAttribute('aria-label',`${viewed?'Mark as unwatched':'Mark as watched'} ${item.title}`);
        button.dataset.episodeKey=item.episodeKey;
        button.addEventListener('click',async()=>{await syncWatchHistory(item.episodeKey);[...document.querySelectorAll('.watched-toggle')].find(b=>b.dataset.episodeKey===item.episodeKey)?.focus();});
        card.append(button);
      }
      if(item.showViewed){
        const badge=document.createElement('span');badge.className='watched-label';badge.textContent='✓ Watched';card.append(badge);
      }
      $('items').append(card);
    }
    if(!filtered.length){
      const empty=document.createElement('div');
      empty.className='empty';
      const summary=document.createElement('p');
      summary.textContent=loading?'Loading the library…':query?'No results match your search.':e?'This episode has no viewing sources yet.':a?'This anime has no episodes yet.':'The catalog is empty.';
      empty.append(summary);
      if(query && !loading){
        const clear=document.createElement('button');
        clear.type='button';
        clear.textContent='Clear search';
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
  $('close-player').addEventListener('click', () => $('video-dialog').close());
  $('video-dialog').addEventListener('close', () => $('video-frame').removeAttribute('src'));
  $('search').addEventListener('input',render);
  $('skip-content').addEventListener('click',event=>{
    event.preventDefault();
    $('main').focus();
  });
  $('sort').addEventListener('change',render);
  $('view').addEventListener('click',()=>{listView=!listView;try{localStorage.setItem('anime-library-list-view',String(listView));}catch{}render();});
  window.addEventListener('hashchange',()=>{
    if ($('video-dialog').open) $('video-dialog').close();
    $('search').value='';
    render();
    $('title').focus();
  });
  render();
  void syncWatchHistory();
  window.addEventListener('focus', () => void syncWatchHistory());
  if (location.protocol !== 'file:') {
    createCatalogDatabase().load().then(record => {
      if (!record) throw new Error('Catalog has not been initialized.');
      library = normalizeLibrary(record.document);
      try { localStorage.setItem(KEY, JSON.stringify(library)); } catch {}
    }).catch(() => notify('Could not load the latest catalog. Reload the page to try again.')).finally(() => {
      catalogLoading = false;
      render();
    });
  }
})();
