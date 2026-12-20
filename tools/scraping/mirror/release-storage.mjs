import { openAsBlob } from 'node:fs';
const tag = 'episode-videos';
export function releaseStorage(repository, token) {
  const api = `https://api.github.com/repos/${repository}`;
  async function request(
    path,
    { method = 'GET', body, allowMissing = false, upload = false, timeout = 30000 } = {},
  ) {
    const response = await fetch(
      `${upload ? 'https://uploads.github.com/repos/' + repository : api}${path}`,
      {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': upload ? 'application/octet-stream' : 'application/json',
        },
        body: upload || !body ? body : JSON.stringify(body),
      },
    );
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub Releases HTTP ${response.status}`);
    return response.status === 204 ? null : response.json();
  }
  let release;
  let creatingRelease;
  return {
    async list({ required = false } = {}) {
      release = await request(`/releases/tags/${tag}`, { allowMissing: !required });
      if (!release) return [];
      const assets = [];
      for (let page = 1; ; page++) {
        const batch = await request(`/releases/${release.id}/assets?per_page=100&page=${page}`);
        assets.push(...batch);
        if (batch.length < 100) return assets;
      }
    },
    async upload(name, file, deadline) {
      if (!release) {
        creatingRelease ??= request('/releases', {
          method: 'POST',
          body: {
            tag_name: tag,
            target_commitish: 'main',
            name: 'Latest episode videos',
            prerelease: true,
            make_latest: 'false',
          },
        })
          .then((created) => {
            release = created;
          })
          .finally(() => {
            creatingRelease = undefined;
          });
        await creatingRelease;
      }
      const body = await openAsBlob(file);
      return request(`/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
        method: 'POST',
        body,
        upload: true,
        timeout: Math.min(5 * 60 * 1000, Math.max(1, deadline - Date.now())),
      });
    },
    remove(id, { required = false } = {}) {
      return request(`/releases/assets/${id}`, { method: 'DELETE', allowMissing: !required });
    },
  };
}
