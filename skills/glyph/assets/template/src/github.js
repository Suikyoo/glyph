import fs from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import product from './product.js';
import { env } from './paths.js';

export const API = env('API') || 'https://api.github.com';   // <PREFIX>_API: fake server in tests, or GitHub Enterprise

const headers = (token, accept) => ({
  'User-Agent': `${product.command}-cli`,
  'X-GitHub-Api-Version': '2022-11-28',
  Accept: accept,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

// GitHub's own messages do not say what to do next; these do.
async function failure(res, what) {
  let detail = '';
  try { detail = (await res.json()).message || ''; } catch {}
  if (res.status === 401) return new Error(`${what}: GitHub rejected the token (401): expired, revoked or mistyped. Run "${product.command} login" with a valid one.`);
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0'))
    return new Error(`${what}: GitHub's request limit is used up. Wait a while and try again.`);
  if (res.status === 403) return new Error(`${what}: the token is valid but lacks permission (403 ${detail}). A fine-grained token needs Contents: read-only on this repository.`);
  // GitHub answers 404, not 403, for private repositories a token cannot see.
  if (res.status === 404) return new Error(`${what}: not found (404). Either it does not exist or the token cannot see this repository.`);
  return new Error(`${what}: HTTP ${res.status} ${detail}`);
}

// `offline` lets callers fall back to the cache for network trouble only, never for a refused token.
const offline = (e, what) => Object.assign(
  new Error(`${what}: cannot reach GitHub (${e.cause?.code || e.code || e.message}). Check the internet connection and try again.`), { offline: true });

export async function getJson(route, token) {
  const what = `GET ${route}`;
  const res = await fetch(API + route, { headers: headers(token, 'application/vnd.github+json'), signal: AbortSignal.timeout(30_000) })
    .catch((e) => { throw offline(e, what); });
  if (!res.ok) throw await failure(res, what);
  return res.json().catch((e) => { throw offline(e, what); });
}

export const listReleases = (repo, token) => getJson(`/repos/${repo}/releases?per_page=30`, token);

// Reading releases is exactly what the CLI needs. GET /repos/x would also pass for a token with only
// Metadata permission, and the user would then hit the error later, away from the login screen.
export async function verifyToken(repo, token) {
  if (!token) throw new Error('Enter a GitHub token.');
  await getJson(`/repos/${repo}/releases?per_page=1`, token);
}

// `url` is the asset's API url, not browser_download_url, which does not accept a token for private repositories.
// The octet-stream Accept is what returns the content instead of JSON metadata. fetch drops the
// Authorization header on the redirect to object storage, as it should.
export async function download(url, dest, { token, name = url, onProgress } = {}) {
  const what = `Download ${name}`;
  const res = await fetch(url, { headers: headers(token, 'application/octet-stream') }).catch((e) => { throw offline(e, what); });
  if (!res.ok) throw await failure(res, what);
  const total = Number(res.headers.get('content-length')) || 0;
  let got = 0;
  const body = Readable.fromWeb(res.body);
  body.on('data', (c) => { got += c.length; onProgress?.(total ? got / total : null); });
  await pipeline(body, fs.createWriteStream(dest)).catch((e) => { throw e.code === 'ENOSPC' ? e : offline(e, what); });
}
