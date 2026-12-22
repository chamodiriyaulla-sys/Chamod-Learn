import { existsSync, writeFileSync } from 'node:fs';

mkdirSync('netlify/functions', { recursive: true });

if (!existsSync('routes.js')) {
  writeFileSync('routes.js', `
export function route(req, assistant = false) {
  const url = new URL(req.url);
  const target = assistant
    ? '/assistant'
    : url.searchParams.get('route') || url.pathname;

  if (!assistant && !/^\\/(?:catalog|firebase-config|firebase-session|my-comments|admin\\/(?:stats|archive|save|moderate)|(?:view|answers|pdf|comments|rate|previewed)\\/\\d+)$/.test(target)) {
    return null;
  }

  url.pathname = target;
  url.searchParams.delete('route');

  return new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    duplex: 'half'
  });
}
`);
}

if (!existsSync('netlify/functions/api.js')) {
  writeFileSync('netlify/functions/api.js', `
import { run } from '../../storage.js';
import { route } from '../../routes.js';

export default async function api(req) {
  const mapped = route(req);
  return mapped
    ? run(mapped)
    : Response.json({error:'Unknown route'}, {status:404});
}
`);
}

if (!existsSync('netlify/functions/gemini.js')) {
  writeFileSync('netlify/functions/gemini.js', `
import { run } from '../../storage.js';
import { route } from '../../routes.js';

export const config = {
  rateLimit: {
    windowSize: 60,
    windowLimit: 12,
    aggregateBy: ['ip']
  }
};

export default async function gemini(req) {
  return run(route(req, true));
}
`);
}
