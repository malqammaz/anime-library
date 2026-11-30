import {deleteAnimeFromRepository} from './github-library.js';
import {normalizeLibrary, parseLibraryRoute} from './library-data.js';
import {createWatchHistory, episodeKey} from './watch-history.js';
import {createSharedWatchHistory, pairingStorageKey} from './shared-watch-history.js';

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
  let libraryVersion = 0;
  let managementToken = '';
  let pendingDelete = null;
  let deleting = false;
  let listView = false;
  try { listView = localStorage.getItem('anime-library-list-view') === 'true'; } catch {}
  try { const stored = localStorage.getItem(KEY); if (stored) library=normalizeLibrary(JSON.parse(stored)); } catch {}
  const notify = text => { $('message').textContent=text; $('message').hidden=false; };
  const localHistory = createWatchHistory(() => localStorage);
  let watchHistory = localHistory;
  let sharedHistory;
  let watchBusy = false;

  async function toggleWatched(key) {
    if (watchBusy) return;
    watchBusy = true;
    try {
      if (sharedHistory) {
        await sharedHistory.set(key, !watchHistory.has(key));
        watchHistory.replace(await sharedHistory.load());
      } else {
        localHistory.toggle(key);
      }
    } catch {
      notify(sharedHistory ? 'تعذّر تأكيد حالة المشاهدة. حدّث الصفحة للتحقق منها.' :
        'تعذر حفظ حالة المشاهدة. تأكد من السماح بالتخزين في المتصفح.');
    } finally {
      watchBusy = false;
      render();
    }
  }

  async function connectWatchHistory(code, remember = false) {
    if (watchBusy) return;
    watchBusy = true;
    $('watch-connect').disabled = true;
    try {
      const client = createSharedWatchHistory(code);
      const keys = await client.load();
      if (remember) localStorage.setItem(pairingStorageKey, code);
      watchHistory = createWatchHistory(() => localStorage);
      watchHistory.replace(keys);
      sharedHistory = client;
      $('watch-pairing').hidden = true;
      $('watch-disconnect').hidden = false;
      $('watch-storage').textContent = 'حالة المشاهدة محفوظة في السجل المشترك';
      $('watch-status').textContent = 'تم ربط الجهاز.';
    } catch (error) {
      $('watch-status').textContent = error.message;
      if (!remember) notify('تعذّر فتح سجل المشاهدة المشترك. حدّث الصفحة لإعادة المحاولة.');
    } finally {
      $('watch-code').value = '';
      $('watch-connect').disabled = false;
      watchBusy = false;
      render();
    }
  }

  $('watch-pairing').addEventListener('submit', event => {
    event.preventDefault();
    void connectWatchHistory($('watch-code').value.trim(), true);
  });
  $('watch-disconnect').addEventListener('click', () => {
    if (watchBusy) return;
    try {
      localStorage.removeItem(pairingStorageKey);
    } catch {
      $('watch-status').textContent = 'تعذّر فصل الجهاز.';
      return;
    }
    sharedHistory = undefined;
    watchHistory = localHistory;
    $('watch-pairing').hidden = false;
    $('watch-disconnect').hidden = true;
    $('watch-storage').textContent = 'حالة المشاهدة محفوظة على جهازك';
    $('watch-status').textContent = 'تم فصل الجهاز.';
    render();
  });

  const route = () => parseLibraryRoute(location.hash, library);

  function crumb(text,href) { const el=document.createElement(href === undefined?'span':'a');el.textContent=text;if(href!==undefined)el.href=href;$('breadcrumbs').append(el); }
  function render() {
    const {ai,ei}=route(),a=library.anime[ai],e=a?.episodes[ei];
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
    $('anime-actions').hidden = ai === undefined || ei !== undefined;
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
        button.type='button';button.textContent=viewed?'✓ تمت المشاهدة':'وضع علامة كمُشاهد';
        button.setAttribute('aria-pressed',String(viewed));
        button.setAttribute('aria-label',`${viewed?'إلغاء علامة المشاهدة عن':'وضع علامة كمُشاهد على'} ${item.title}`);
        button.dataset.episodeKey=item.episodeKey;
        button.addEventListener('click',async()=>{await toggleWatched(item.episodeKey);[...document.querySelectorAll('.watched-toggle')].find(b=>b.dataset.episodeKey===item.episodeKey)?.focus();});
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
  function closeDelete() {
    if (deleting) return;
    $('delete-token').value = '';
    pendingDelete = null;
    $('delete-dialog').close();
  }
  $('delete-anime').addEventListener('click', () => {
    const {ai,ei} = route();
    if (ai === undefined || ei !== undefined) return;
    pendingDelete = {...library.anime[ai]};
    $('delete-name').textContent = pendingDelete.title;
    $('delete-error').hidden = true;
    $('delete-token').value = '';
    $('delete-token-label').hidden = Boolean(managementToken);
    $('delete-token-help').hidden = Boolean(managementToken);
    $('delete-dialog').showModal();
    (managementToken ? $('cancel-delete') : $('delete-token')).focus();
  });
  $('cancel-delete').addEventListener('click', closeDelete);
  $('delete-dialog').addEventListener('cancel', event => { event.preventDefault(); closeDelete(); });
  $('delete-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (deleting || !pendingDelete) return;
    let token = managementToken || $('delete-token').value.trim();
    if (!token) {
      $('delete-error').textContent = 'أدخل GitHub token للحفظ في المكتبة.';
      $('delete-error').hidden = false;
      $('delete-token').focus();
      return;
    }
    deleting = true;
    $('delete-token').value = '';
    $('delete-error').hidden = true;
    $('confirm-delete').disabled = $('cancel-delete').disabled = true;
    $('confirm-delete').textContent = 'جارٍ الحذف…';
    try {
      const result = await deleteAnimeFromRepository({anime: pendingDelete, token});
      managementToken = token;
      library = normalizeLibrary(result.library);
      libraryVersion++;
      try { localStorage.setItem(KEY, JSON.stringify(library)); } catch {}
      deleting = false;
      closeDelete();
      location.hash = '';
      $('search').value = '';
      render();
      notify(result.alreadyDeleted ? 'الأنمي محذوف بالفعل. تم تحديث المكتبة.' : 'تم حذف الأنمي من المكتبة على GitHub.');
      $('title').tabIndex = -1;
      $('title').focus();
    } catch (error) {
      managementToken = '';
      $('delete-token-label').hidden = false;
      $('delete-token-help').hidden = false;
      $('delete-error').textContent = error.name === 'TimeoutError' ? 'انتهت مهلة الاتصال. أعد المحاولة للتحقق من نتيجة الحذف.' : error.message;
      $('delete-error').hidden = false;
    } finally {
      token = '';
      deleting = false;
      $('confirm-delete').disabled = $('cancel-delete').disabled = false;
      $('confirm-delete').textContent = 'حذف من المكتبة';
    }
  });
  $('search').addEventListener('input',render);
  $('sort').addEventListener('change',render);
  $('view').addEventListener('click',()=>{listView=!listView;try{localStorage.setItem('anime-library-list-view',String(listView));}catch{}render();});
  window.addEventListener('hashchange',()=>{
    if ($('video-dialog').open) $('video-dialog').close();
    $('search').value='';
    render();
  });
  render();
  try {
    const code = localStorage.getItem(pairingStorageKey);
    if (code) void connectWatchHistory(code);
  } catch {}
  if(location.protocol!=='file:') {
    const version = libraryVersion;
    fetch(`https://raw.githubusercontent.com/malqammaz/anime-library/main/library.json?v=${Date.now()}`, {cache:'no-store'})
      .then(r=>{if(!r.ok)throw Error();return r.json();})
      .then(data=>{if(version !== libraryVersion)return;library=normalizeLibrary(data);try{localStorage.setItem(KEY,JSON.stringify(library));}catch{}render();})
      .catch(()=>{if(version === libraryVersion)notify('تعذر جلب أحدث مكتبة. تحقق من الاتصال وأعد تحميل الصفحة.');});
  }
})();
