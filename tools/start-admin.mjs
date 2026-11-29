import {execFile} from 'node:child_process';
import {once} from 'node:events';

if (Number(process.versions.node.split('.')[0]) < 22) {
  console.error('Node.js 22 or newer is required.');
  process.exit(1);
}

process.env.GITHUB_CLIENT_ID ||= 'Iv23liIMbkk4wJR8sLR7';
process.env.PORT ||= '0';
const {server} = await import('./admin-server.mjs');

try {
  if (!server.listening) await once(server, 'listening');
} catch (error) {
  console.error('Could not start the admin server: ' + error.message);
  process.exit(1);
}

const url = 'http://127.0.0.1:' + server.address().port;
const [command, args] = {
  win32: ['powershell.exe', ['-NoProfile', '-Command', "Start-Process '" + url + "'"]],
  darwin: ['open', [url]],
}[process.platform] || ['xdg-open', [url]];

execFile(command, args, error => {
  if (error) console.error('Open this address in your browser: ' + url);
});
