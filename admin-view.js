const normalized = value => String(value ?? '').normalize('NFKC').trim().toLowerCase()
  .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

function removeButton(label, prompt, remove, disabled) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'danger';
  button.textContent = label;
  button.disabled = disabled;
  button.onclick = () => {
    if (!confirm(prompt)) return;
    remove();
  };
  return button;
}

export function renderCatalog(catalog, shows, search, {onRemoveEpisode, onRemoveShow, busy}) {
  const expanded = new Set(Array.from(catalog.querySelectorAll('details[open]'), item => item.show));
  const query = normalized(search);
  catalog.replaceChildren();

  for (const show of shows) {
    const title = show.title || show.animeUrl;
    const episodes = Array.isArray(show.episodes) ? show.episodes : [];
    const matchesShow = normalized(title + ' ' + (show.animeUrl || '')).includes(query);
    const matches = matchesShow ? episodes : episodes.filter(episode =>
      normalized((episode.title || '') + ' ' + episode.number).includes(query));
    if (!matchesShow && !matches.length) continue;

    const row = document.createElement('article');
    row.className = 'anime-row';
    const details = document.createElement('details');
    details.show = show;
    details.open = Boolean(query) || expanded.has(show);
    const summary = document.createElement('summary');
    summary.textContent = title + ' (' + episodes.length + ' حلقة)';
    details.append(summary);
    if (!episodes.length) {
      const empty = document.createElement('p');
      empty.textContent = 'لا توجد حلقات بعد.';
      details.append(empty);
    }
    for (const episode of matches) {
      const episodeRow = document.createElement('div');
      episodeRow.className = 'episode-row';
      const name = document.createElement('span');
      name.textContent = episode.title || 'الحلقة ' + episode.number;
      episodeRow.append(name);
      if (onRemoveEpisode) episodeRow.append(removeButton('حذف الحلقة', 'حذف ' + name.textContent + ' من ' + title + '؟', () => {
        onRemoveEpisode(show, episode);
      }, busy));
      details.append(episodeRow);
    }
    row.append(details);
    if (onRemoveShow) row.append(removeButton('حذف الأنمي', 'حذف ' + title + ' وكل حلقاته؟', () => {
      onRemoveShow(show);
    }, busy));
    catalog.append(row);
  }
  if (!catalog.childElementCount) catalog.textContent = query ? 'لا توجد نتائج للبحث.' : 'المكتبة فارغة.';
}
