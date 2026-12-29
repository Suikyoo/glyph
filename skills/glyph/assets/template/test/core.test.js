import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { using } from './support/harness.js';
import { release, TOKEN } from './support/fake-github.js';
import product from '../src/product.js';
import { validateManifest, isNewer } from '../src/manifest.js';

const file = (id, text = id) => ({ id, kind: 'file', file: `${id}.bin`, body: Buffer.from(text.repeat(50)) });
const noToken = { [`${product.env}_TOKEN`]: '' };

test('login verifies the token, stores it, and later commands use it', using([release('v1.0.0', [file('a')])], async (t) => {
  assert.match((await t.cli(['list'], { env: noToken })).all, /No GitHub token/);
  const r = await t.cli(['login'], { env: noToken, input: `${TOKEN}\n` });
  assert.equal(r.code, 0, r.all);
  assert.equal(t.config().token, TOKEN);
  assert.equal((await t.cli(['list'], { env: noToken })).code, 0);
}));

test('a rejected token and one without access get different messages; neither is stored', using([release('v1.0.0', [file('a')])], async (t) => {
  assert.match((await t.cli(['login'], { env: noToken, input: 'bad' })).all, /rejected the token/);
  assert.match((await t.cli(['login'], { env: noToken, input: 'no-access' })).all, /cannot see this repository/);
  assert.ok(!fs.existsSync(path.join(t.home, 'config/config.json')));
}));

test('the token from the environment is never written to disk', using([release('v1.0.0', [file('a')])], async (t) => {
  await t.cli(['list']);
  const all = fs.readdirSync(t.home, { recursive: true }).map((f) => path.join(t.home, f)).filter((f) => fs.statSync(f).isFile());
  assert.ok(all.length);
  for (const f of all) assert.ok(!fs.readFileSync(f, 'utf8').includes(TOKEN), f);
}));

test('the default is the latest stable release; --release picks any', using(
  [release('v2.0.0-rc.1', [file('a', 'rc')], { prerelease: true }), release('v1.0.0', [file('a', 'one')])], async (t) => {
    await t.cli(['download', 'a']);
    assert.match(fs.readFileSync(path.join(t.home, 'a.bin'), 'utf8'), /^one/);
    await t.cli(['download', 'a', '--release', 'v2.0.0-rc.1']);
    assert.match(fs.readFileSync(path.join(t.home, 'a.bin'), 'utf8'), /^rc/);
    assert.match((await t.cli(['download', 'a', '--release', 'v9'])).all, /v9 not found. Available: v2/);
    assert.equal(t.fake.state.leaked, false, 'token must not reach the storage host');
  }));

test('a verified file is cached and keeps working offline', using([release('v1.0.0', [file('a'), file('b')])], async (t) => {
  await t.cli(['download', 'a']);
  t.fake.state.offline = true;
  const r = await t.cli(['download', 'a']);
  assert.equal(r.code, 0, r.all);
  assert.match(r.err, /Offline/);
  assert.match((await t.cli(['download', 'b'])).all, /cannot reach GitHub/);
}));

test('a file that does not match the manifest is refused and not kept', using([release('v1.0.0', [file('a')], { corrupt: 'a' })], async (t) => {
  const r = await t.cli(['download', 'a']);
  assert.equal(r.code, 1);
  assert.match(r.all, /does not match the release manifest/);
  assert.ok(!fs.readdirSync(t.home, { recursive: true }).some((f) => /a\.bin/.test(f)));
}));

test('a new stable release is announced once', using([release('v1.0.0', [file('a')])], async (t) => {
  assert.doesNotMatch((await t.cli(['list'])).err, /New release/);
  t.fake.state.releases.unshift(release('v1.1.0', [file('a')]));
  assert.match((await t.cli(['list'])).err, /New release v1\.1\.0/);
  assert.doesNotMatch((await t.cli(['list'])).err, /New release/);
}));

test('manifest rules', () => {
  const a = { id: 'a', kind: 'x', file: 'a.bin', bytes: 1, sha256: '0'.repeat(64) };
  const m = (o) => ({ schema: 1, version: '1.0.0', artifacts: [{ ...a, ...o }] });
  validateManifest(m({}));      // unknown kinds are allowed
  for (const bad of [{ file: '../x' }, { file: 'a/b' }, { file: '.x' }, { bytes: 0 }, { sha256: 'x' }]) assert.throws(() => validateManifest(m(bad)));
  assert.throws(() => validateManifest({ ...m({}), schema: 2 }), /newer CLI/);
  assert.ok(isNewer('1.10.0', '1.9.0') && !isNewer('1.0.0', '1.0.0') && !isNewer('0.9.0', '1.0.0'));
});
