import http from 'node:http';
import {readFile} from 'node:fs/promises';

const port = Number(process.env.PORT || 4317);
const assets = new Map([
  ['/', ['admin.html', 'text/html']],
  ['/admin.html', ['admin.html', 'text/html']],
  ['/admin.css', ['admin.css', 'text/css']],
  ['/admin.js', ['admin.js', 'text/javascript']],
  ['/admin-view.js', ['admin-view.js', 'text/javascript']],
  ['/catalog-database.js', ['catalog-database.js', 'text/javascript']],
]);

export const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://kkeccyhbpwevqfxpvuek.supabase.co; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const host = '127.0.0.1:' + server.address().port;
  if (req.headers.host !== host) {
    res.writeHead(403).end();
    return;
  }
  const asset = req.method === 'GET' && assets.get(new URL(req.url, 'http://' + host).pathname);
  if (!asset) {
    res.writeHead(404).end();
    return;
  }
  const [file, contentType] = asset;
  try {
    const content = await readFile(new URL('../' + file, import.meta.url));
    res.writeHead(200, {'Content-Type': contentType + '; charset=utf-8'}).end(content);
  } catch {
    res.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Anime library admin: http://127.0.0.1:' + server.address().port);
});
