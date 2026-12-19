import { createWriteStream } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const extensionByMime = new Map([
  ['video/mp4', '.mp4'],
  ['video/x-m4v', '.m4v'],
  ['video/webm', '.webm'],
  ['video/x-matroska', '.mkv'],
  ['video/quicktime', '.mov'],
  ['video/x-msvideo', '.avi'],
]);
export function megaLink(raw) {
  const match = /^https:\/\/(?:www\.)?mega\.nz\/(?:file|embed)\/([\w-]{8})#([\w-]{43})$/.exec(raw);
  return match && `https://mega.nz/#!${match[1]}!${match[2]}`;
}

export async function downloadMega(url, directory, deadline, progress, minutes) {
  const path = join(directory, 'video');
  for (const command of ['megatools', 'megadl']) {
    const timeout = Math.min(minutes * 60_000, deadline - Date.now());
    if (timeout <= 0) throw new Error('Video mirror deadline reached before download');
    const args = ['--no-progress', '--path', '-', url];
    if (command === 'megatools') args.unshift('dl');
    const child = spawn(command, args, {
      env: { PATH: process.env.PATH },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let bytes = 0;
    let diagnostic = '';
    let timedOut = false;
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      diagnostic = (diagnostic + chunk).slice(-4096);
    });
    const ended = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolve({ code, signal }));
    });
    const count = new Transform({
      transform(chunk, encoding, done) {
        if (bytes === 0) progress('First file data received from MEGA');
        bytes += chunk.length;
        if (bytes >= 2 ** 31) return done(new Error('Video exceeds the supported file size'));
        done(null, chunk);
      },
    });
    progress('Waiting for first file bytes');
    const heartbeat = setInterval(() => progress(`Received ${bytes} file bytes`), 30_000);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    const copying = pipeline(child.stdout, count, createWriteStream(path));
    // Stop the producer if the destination fails, then wait for both to finish.
    copying.catch(() => child.kill('SIGKILL'));
    const [exit, copy] = await Promise.allSettled([ended, copying]);
    clearInterval(heartbeat);
    clearTimeout(timer);
    if (exit.status === 'rejected') {
      if (command === 'megatools' && exit.reason.code === 'ENOENT') continue;
      throw new Error(`Could not start ${command}: ${exit.reason.code || 'spawn error'}`);
    }
    const detail = diagnostic
      .replace(/https?:\/\/\S+/gi, '[URL]')
      .replace(/[\w-]{43,}/g, '[redacted]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(-500);
    if (timedOut || exit.value.code !== 0) {
      if (!timedOut && copy.status === 'rejected') throw copy.reason;
      const reason = timedOut ? 'timed out' : `exited with ${exit.value.code ?? exit.value.signal}`;
      throw new Error(
        `MEGA ${reason} after delivering ${bytes} file bytes${detail ? ': ' + detail : ''}`,
      );
    }
    if (copy.status === 'rejected') throw copy.reason;
    if (!bytes) throw new Error('MEGA completed with zero file bytes');
    const { stdout } = await exec('file', ['--brief', '--mime-type', path]);
    const extension = extensionByMime.get(stdout.trim());
    if (!extension) throw new Error(`Unsupported video type: ${stdout.trim()}`);
    return { path, extension };
  }
}
