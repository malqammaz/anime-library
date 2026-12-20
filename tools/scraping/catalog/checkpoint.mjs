import {isDeepStrictEqual} from 'node:util';

// Keep one snapshot per sync. The server validates its revision inside the transaction.
export function checkpointDatabase(database, initial, commit) {
  let snapshot = initial;
  return {
    async load() {
      return snapshot ??= await database.load();
    },
    async save(document, revision) {
      const previous = new Map(snapshot.document.anime.map(row => [row.catalogId, row]));
      const changes = [];
      for (const row of document.anime) {
        const old = previous.get(row.catalogId);
        if (!old || isDeepStrictEqual(old, row)) continue;
        const {episodes, ...metadata} = row;
        const changed = [];
        for (const [i, episode] of episodes.entries()) {
          if (!isDeepStrictEqual(episode, old.episodes[i]) && episode.links.length)
            changed.push({position: i + 1, episode});
        }
        changes.push({metadata, changed});
      }
      if (!changes.length) return revision;
      snapshot = null;
      const next = await commit({expected_revision: revision, changes});
      if (next === null) throw Object.assign(Error('Catalog revision changed'), {status: 409});
      if (!Number.isSafeInteger(next)) throw Error('Invalid checkpoint response');
      snapshot = {document, revision: next};
      return next;
    }
  };
}
