import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
const exec = promisify(execFile);

export async function inspectVideo(path) {
  const { size } = await stat(path);
  const { stdout } = await exec(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name:format=duration',
      '-of',
      'json',
      path,
    ],
    { timeout: 30000 },
  );
  const probe = JSON.parse(stdout);
  if (!probe.streams?.[0]?.codec_name || !(Number(probe.format?.duration) > 0))
    throw Error('Invalid video');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const digest = 'sha256:' + hash.digest('hex');

  return { size, digest };
}
