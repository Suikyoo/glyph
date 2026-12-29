// A small GitHub releases API. It copies the behaviours that bite: the asset url returns metadata unless asked for
// octet-stream, downloads redirect to another host, and a private repository answers 404 to a token without access.
import http from 'node:http';
import { createHash } from 'node:crypto';

export const REPO = 'acme/test-releases';
export const TOKEN = 'good-token';

// artifacts: [{ id, kind, file, body, ...meta }]
export function release(tag, artifacts, { prerelease = false, corrupt, omit } = {}) {
  const manifest = { schema: 1, version: tag.replace(/^v/, ''), commit: 'abc1234', artifacts: artifacts.map(({ body, ...a }) => (
    { ...a, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') })) };
  const files = artifacts.filter((a) => a.id !== omit).map((a) => ({ name: a.file, body: a.id === corrupt ? Buffer.alloc(a.body.length) : a.body }));
  return releaseOf(tag, [{ name: 'manifest.json', body: Buffer.from(JSON.stringify(manifest)) }, ...files], { prerelease });
}
export const releaseOf = (tag, files, { prerelease = false } = {}) => ({ tag, files, prerelease });

const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

export async function startFake(releases) {
  const state = { offline: false, downloads: [], releases, leaked: false };
  const file = (id) => { const [r, f] = id.split('-').map(Number); return state.releases[r].files[f]; };
  const storage = http.createServer((req, res) => {
    if (req.headers.authorization) state.leaked = true;
    const f = file(req.url.slice(1));
    state.downloads.push(f.name);
    res.writeHead(200, { 'content-length': f.body.length }).end(f.body);
  });
  const storageUrl = await listen(storage);
  let url;
  const api = http.createServer((req, res) => {
    if (state.offline) return req.socket.destroy();
    const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const auth = req.headers.authorization;
    if (auth === 'Bearer no-access') return send(404, { message: 'Not Found' });
    if (auth !== `Bearer ${TOKEN}`) return send(401, { message: 'Bad credentials' });
    if (req.url.startsWith(`/repos/${REPO}/releases`)) return send(200, state.releases.map((r, ri) => ({
      id: 100 + ri, tag_name: r.tag, draft: false, prerelease: r.prerelease, published_at: '2026-01-01T00:00:00Z',
      assets: r.files.map((f, fi) => ({ name: f.name, url: `${url}/assets/${ri}-${fi}` })) })));
    const id = /^\/assets\/(\d+-\d+)$/.exec(req.url)?.[1];
    if (!id) return send(404, { message: 'Not Found' });
    if (req.headers.accept !== 'application/octet-stream') return send(200, { id });
    res.writeHead(302, { location: `${storageUrl}/${id}` }).end();
  });
  url = await listen(api);
  return { url, state, close: () => [api, storage].forEach((s) => { s.closeAllConnections(); s.close(); }) };
}
