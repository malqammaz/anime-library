import webpush from 'web-push';
import {pathToFileURL} from 'node:url';
import {workflowRpc} from './scraping/catalog/catalog-database.mjs';

const rpc = (op,payload={}) => workflowRpc('episode_push_worker',{op,payload});
const providers = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)?notify\.windows\.com)$/;

export function notification(events) {
  const latest = events[0];
  return {
    title: events.length === 1 ? 'حلقة جديدة في مكتبتك' : 'حلقات جديدة في مكتبتك (' + events.length + ')',
    body: events.slice(0,3).map(e=>e.title + ' · الحلقة ' + e.episode).join('\n'),
    id: String(latest.id),
    anime: String(latest.anime_id),
    episode: String(latest.episode),
    multiple: events.length > 1,
  };
}

export async function deliver(batch, send = webpush.sendNotification.bind(webpush), update = rpc) {
  const queue = [...batch.devices];
  const counts = {sent:0,expired:0,failed:0};
  const worker = async () => {
    while(queue.length){
      const {id,endpoint,keys,events} = queue.shift();
      try {
        const url = new URL(endpoint);
        if (url.protocol !== 'https:' || url.username || url.password || url.port || !providers.test(url.hostname))
          throw Error('Invalid provider');
        await send({endpoint,keys},JSON.stringify(notification(events)),{
          TTL:86400,timeout:12000,urgency:'normal',
          vapidDetails:{subject:'https://malqammaz.github.io/anime-library/',
            publicKey:batch.publicKey,privateKey:batch.privateKey}
        });
        await update('ack',{id,cursor:events[0].id});
        counts.sent++;
      } catch(error) {
        if ([404,410].includes(error.statusCode)) {
          await update('expired',{id});
          counts.expired++;
        } else {
          // Never log endpoints, response bodies, payloads or signing keys.
          console.warn('::warning::Episode push pending; provider status ' + (Number(error.statusCode)||'unavailable'));
          counts.failed++;
        }
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(6,queue.length)},worker));
  return counts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const mode = process.argv[2];
    if (mode === 'setup') await rpc('setup',webpush.generateVAPIDKeys());
    else if (mode === 'send') console.log('Episode alerts',await deliver(await rpc('pending')));
    else throw Error('Unknown mode');
  } catch(error) {
    console.error('Push task failed. Status: ' + (Number(error.status)||'unavailable'));
    process.exitCode=1;
  }
}
