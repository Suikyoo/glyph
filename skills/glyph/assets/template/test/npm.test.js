// Publishes a real package with scripts/release.mjs and installs it with the real CLI, so the two cannot drift apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { using, ROOT } from './support/harness.js';
import { releaseOf } from './support/fake-github.js';
import product from '../src/product.js';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'release-test-'));
test.after(() => fs.rmSync(work, { recursive: true, force: true }));

const SERVER = (version) => `
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const port = Object.entries(process.env).find(([k]) => /PORT$/.test(k) && !/COM_?PORT/.test(k) && k !== '${product.env}_PORT')?.[1];
fs.appendFileSync(path.join(process.cwd(), 'starts.txt'), '${version}\\n');
const secret = process.env['${product.env}_TOKEN'] ?? 'none';
const s = http.createServer((q, r) => r.end(JSON.stringify({ version: '${version}', secret }))).listen(process.env.TEST_PORT ?? port);
process.on('SIGTERM', () => { fs.writeFileSync('stopped-cleanly', ''); s.close(); s.closeAllConnections(); process.exit(0); });
`;

function publish(version, pkg = {}) {
  const dir = path.join(work, `src-${version}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'test-app', version, type: 'module', ...pkg }));
  const entries = new Set(['main.js', ...product.services.map((s) => s.entry)]);
  for (const e of entries) { fs.mkdirSync(path.dirname(path.join(dir, e)), { recursive: true }); fs.writeFileSync(path.join(dir, e), e === 'main.js' ? 'console.log("args", process.argv.slice(2).join())' : SERVER(version)); }
  const config = path.join(work, `config-${version}.mjs`);
  fs.writeFileSync(config, `export default ${JSON.stringify({ repo: 'x/y', artifacts: [{ kind: 'npm', id: 'app', dir, entry: 'main.js' }] })}`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/release.mjs'), version, '--stage-only', '--config', config, '--out', work], { encoding: 'utf8' });
  const stage = path.join(work, `v${version}`);
  return { ...r, stage, release: () => releaseOf(`v${version}`, fs.readdirSync(stage).map((name) => ({ name, body: fs.readFileSync(path.join(stage, name)) }))) };
}

const v1 = publish('1.0.0'), v2 = publish('1.1.0');
assert.equal(v1.status, 0, v1.stderr);

test('release.mjs refuses dependencies that only exist on the maintainer machine', () => {
  const r = publish('3.0.0', { dependencies: { shared: 'workspace:*' } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Bundle it/);
});

test('installs, updates, and goes back to an older version', using([v2.release(), v1.release()], async (t) => {
  let r = await t.cli(['install', '--release', 'v1.0.0']);
  assert.equal(r.code, 0, r.all);
  r = await t.cli(['install']);
  assert.match(r.out, /Installed 1\.1\.0/, r.all);
  const n = t.fake.state.downloads.length;
  r = await t.cli(['install', '--release', 'v1.0.0']);
  assert.match(r.out, /Installed 1\.0\.0/, r.all);
  assert.ok(!t.fake.state.downloads.slice(n).some((f) => f.startsWith('test-app')), 'kept version needs no download');
}));

test('installs from a folder without GitHub or a token', using([], async (t) => {
  const r = await t.cli(['install', '--path', v1.stage], { env: { [`${product.env}_TOKEN`]: '' } });
  assert.match(r.out, /Installed 1\.0\.0/, r.all);
}));

test('a failed update leaves the working version current', using([v2.release(), v1.release()], async (t) => {
  await t.cli(['install', '--release', 'v1.0.0']);
  const app = t.fake.state.releases[0].files.find((f) => f.name.startsWith('test-app'));
  app.body = Buffer.alloc(app.body.length);
  assert.equal((await t.cli(['install'])).code, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(t.home, 'data/installed.json'), 'utf8')).version, '1.0.0');
}));

if (!product.services.length) test('run starts the entry with the given arguments', using([v1.release()], async (t) => {
  await t.cli(['install']);
  assert.match((await t.cli(['run', '--', 'a', '--b'])).out, /args a,--b/);
}));

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => r(port)); }); });
const [first] = product.services.filter((s) => s.port);
if (first) test('services start, survive the CLI, block updates, and stop cleanly', using([v1.release()], async (t) => {
  const ports = Object.keys(product.appSettings).filter((k) => product.appSettings[k].type === 'port');
  const values = Object.fromEntries(await Promise.all(ports.map(async (k) => [k, await freePort()])));
  const TEST = { env: { TEST_PORT: String(values[first.port]) } };
  await t.cli(['install']);
  let r = await t.cli(['configure', ...Object.entries(values).map(([k, v]) => `${k}=${v}`)]);
  assert.equal(r.code, 0, r.all);
  try {
    r = await t.cli(['start', first.id], TEST);
    assert.equal(r.code, 0, r.all);
    assert.match(r.out, /online/);
    const answer = await (await fetch(`http://127.0.0.1:${values[first.port]}`)).json();
    assert.deepEqual(answer, { version: '1.0.0', secret: 'none' }, 'the app must not receive the token');
    assert.match((await t.cli(['install'])).all, /Stop the running services/);
  } finally { r = await t.cli(['stop']); }
  assert.doesNotMatch(r.out, /online/);
  assert.ok(fs.existsSync(path.join(t.home, 'data/app-data/stopped-cleanly')), 'the SIGTERM handler ran');

  const blocker = net.createServer().listen(values[first.port], '127.0.0.1');
  try { assert.match((await t.cli(['start', first.id], TEST)).all, /in use by another program/); } finally { blocker.close(); }
}));
