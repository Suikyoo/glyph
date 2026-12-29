import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import { using, setup, ROOT } from './support/harness.js';
import { release, releaseOf } from './support/fake-github.js';
import product from '../src/product.js';
import { esptoolAsset, planWrites, progressParser } from '../src/flash.js';
import { tidyPorts } from '../src/ports.js';
import { buildNvs } from '../src/nvs.js';
import { template } from '../src/settings.js';

const fw = product.firmware, S = fw.settings;
const region = S?.region ?? { offset: 0x9000, size: 0x5000 }, end = region.offset + region.size;
const raw = Buffer.from(Array.from({ length: end + 0x8000 }, (_, i) => (i * 7) & 0xff));
const select = Object.fromEntries(fw.dimensions.map((d) => [d.id, Object.keys(d.labels ?? { x: 1 })[0]]));
const flags = Object.entries(select).flatMap(([k, v]) => [`--${k}`, v]);
const image = (o = {}) => ({ id: 'main', kind: 'firmware', target: 'esp32c3', flashSize: '4MB', select, file: 'main.bin.gz', body: zlib.gzipSync(raw), ...(S && { settingsRegion: region }), ...o });
const plain = image({ id: 'plain', file: 'plain.bin.gz', select: Object.fromEntries(Object.keys(select).map((k) => [k, 'other'])), settingsRegion: undefined });
const bytes = (w) => Buffer.from(w.data, 'base64');

test('flash by selection passes chip, port and flash size', using([release('v1.0.0', [image(), plain])], async (t) => {
  const r = await t.cli(['flash', ...(flags.length ? flags : ['--image', 'main']), '--port', 'COM9']);
  assert.equal(r.code, 0, r.all);
  assert.deepEqual(t.flashes()[0].args.slice(0, 7), ['--chip', 'esp32c3', '--port', 'COM9', 'write-flash', '--flash-size', '4MB']);
}));

test('an image without settings is written whole', using([release('v1.0.0', [image(), plain])], async (t) => {
  const r = await t.cli(['flash', '--image', 'plain']);
  const [{ writes, args }] = t.flashes();
  assert.equal(r.code, 0, r.all);
  assert.ok(!args.includes('--port'));
  assert.equal(writes.length, 1);
  assert.ok(bytes(writes[0]).equals(raw));
}));

test('no match and several matches list the images', using([release('v1.0.0', [image(), plain])], async (t) => {
  assert.match((await t.cli(['flash'])).all, /Several images match[^]*main[^]*plain/);
  assert.match((await t.cli(['flash', '--image', 'nope'])).all, /no such image[^]*main/);
}));

test('a failed write is an error that says what to do', using([release('v1.0.0', [image({ link: { name: 'bus', version: 2 } })])], async (t) => {
  const r = await t.cli(['flash', '--image', 'main'], { env: { STUB_FAIL: 'Could not open COM9, the port is busy' } });
  assert.equal(r.code, 1);
  assert.match(r.all, /close any serial monitor/);
  assert.ok(!fs.existsSync(path.join(t.home, 'config/config.json')), 'a failed flash is not remembered as the last link version');
}));

test('warns when a linked board was flashed with another protocol version', using(
  [release('v2.0.0', [image({ link: { name: 'bus', version: 3 } })]), release('v1.0.0', [image({ link: { name: 'bus', version: 2 } })])], async (t) => {
    assert.doesNotMatch((await t.cli(['flash', '--image', 'main', '--release', 'v1.0.0'])).all, /WARNING/);
    assert.match((await t.cli(['flash', '--image', 'main'])).all, /WARNING.*version 3.*speaks 2/);
    assert.doesNotMatch((await t.cli(['flash', '--image', 'main'])).all, /WARNING/);
  }));

if (S) {
  test('an update skips the settings region', using([release('v1.0.0', [image()])], async (t) => {
    await t.cli(['flash', '--image', 'main']);
    const [{ writes }] = t.flashes();
    assert.deepEqual(writes.map((w) => [w.offset, bytes(w).length]), [[0, region.offset], [end, raw.length - end]]);
    assert.ok(bytes(writes[1]).equals(raw.subarray(end)));
  }));

  test('settings from a profile go into the same write; provision writes only the region', using([release('v1.0.0', [image()])], async (t) => {
    const file = path.join(t.home, 'site.json');
    fs.writeFileSync(file, (await t.cli(['profile', 'template'])).out);
    assert.equal((await t.cli(['profile', 'save', 'site-1', file])).code, 0);
    let r = await t.cli(['flash', '--image', 'main', '--site', 'site-1']);
    assert.equal(r.code, 0, r.all);
    r = await t.cli(['provision', '--site', 'site-1']);
    assert.equal(r.code, 0, r.all);
    const [a, b] = t.flashes();
    assert.deepEqual(a.writes.map((w) => w.offset), [0, region.offset, end]);
    assert.deepEqual(b.writes.map((w) => w.offset), [region.offset]);
    assert.equal(a.writes[1].data, b.writes[0].data);
    assert.ok(bytes(b.writes[0]).includes(S.namespace));
  }));

  test('bad settings are all reported, before anything is downloaded', using([release('v1.0.0', [image()])], async (t) => {
    const f = S.fields.find((x) => x.type === 'string');
    fs.writeFileSync(path.join(t.home, 'bad.json'), JSON.stringify({ ...template(), typo: 1, [f.key]: 'é'.repeat(f.max) }));
    const r = await t.cli(['flash', '--image', 'main', '--site', './bad.json']);
    assert.match(r.all, /unknown setting "typo"[^]*too long/);
    assert.equal(t.fake.state.downloads.length, 0);
  }));

  test('an image with another settings layout is refused', using([release('v1.0.0', [image({ settingsRegion: { offset: 0xa000, size: 0x5000 } })])], async (t) => {
    assert.match((await t.cli(['flash', '--image', 'main'])).all, /different address/);
    assert.equal(t.flashes().length, 0);
  }));
}

test('a cut-off image is refused rather than half written', () => {
  assert.throws(() => planWrites(raw.subarray(0, 100), { region }), /too small/);
});

test('progress is weighted by size and never goes back', () => {
  const p = progressParser([{ data: Buffer.alloc(100) }, { data: Buffer.alloc(300) }]);
  assert.equal(p('Writing at 0x00001000 [====>     ]  50.0% 50/100 bytes...'), 0.125);
  assert.equal(p('Hash of data verified.'), 0.25);
  assert.equal(p('Writing at 0x0000e000... (100 %)'), 1);
  assert.equal(p('Connecting...'), null);
});

test('esptool build per platform', () => {
  assert.equal(esptoolAsset('v5', 'win32', 'x64'), 'esptool-v5-windows-amd64.zip');
  assert.equal(esptoolAsset('v5', 'darwin', 'arm64'), 'esptool-v5-macos-arm64.tar.gz');
  assert.equal(esptoolAsset('v5', 'linux', 'arm64'), 'esptool-v5-linux-aarch64.tar.gz');
});

test('ports: likely boards first; macOS twins shown once, as cu', () => {
  assert.deepEqual(tidyPorts([{ path: 'COM3' }, { path: 'COM10', vendorId: '10C4' }], 'win32').map((p) => p.path), ['COM10', 'COM3']);
  const mac = tidyPorts([{ path: '/dev/tty.usbmodem1' }, { path: '/dev/cu.usbmodem1', vendorId: '303a' }], 'darwin');
  assert.deepEqual(mac.map((p) => [p.path, p.likely]), [['/dev/cu.usbmodem1', true]]);
});

test('NVS image is byte-identical to the one from Espressif\'s nvs_partition_gen.py', () => {
  const golden = fs.readFileSync(new URL('./fixtures/nvs-golden.bin', import.meta.url));      // made from nvs-golden.csv
  assert.ok(buildNvs('site-cfg', [{ key: 'ssid', type: 'string', value: 'ExampleWiFi' }, { key: 'password', type: 'string', value: 'example-password' },
    { key: 'broker', type: 'string', value: 'a-broker-name-longer-than-32-bytes.example:1883' }, { key: 'flag', type: 'u8', value: 1 }]).equals(golden));
});

test('release.mjs merges build parts, checks the settings partition, and the CLI flashes the result', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'release-test-'));
  const row = (type, sub, offset, size) => { const b = Buffer.alloc(32); b.writeUInt16LE(0x50aa, 0); b[2] = type; b[3] = sub; b.writeUInt32LE(offset, 4); b.writeUInt32LE(size, 8); return b; };
  const appAt = Math.max(0x10000, Math.ceil(end / 0x10000) * 0x10000);
  // The smallest valid ESP32-C3 app image: header, one segment, checksum.
  const program = (size, data) => {
    const b = Buffer.alloc(size, 2);
    b.set([0xe9, 1], 0); b.writeUInt16LE(5, 12); b.writeUInt32LE(data, 28);
    b[Math.ceil((32 + data + 1) / 16) * 16 - 1] = 0xef;      // an even number of equal bytes cancels out
    return b;
  };
  const app = program(0x2000, 0x1000), boot = program(0x100, 0x40);
  const stage = (version, nvsAt, parts = [[appAt, 'app.bin'], [0, 'boot.bin'], [0x8000, 'parts.bin']]) => {
    fs.writeFileSync(path.join(work, 'boot.bin'), boot);
    fs.writeFileSync(path.join(work, 'parts.bin'), Buffer.concat([row(1, 2, nvsAt, region.size), row(0, 0x10, appAt, 0x100000)]));
    fs.writeFileSync(path.join(work, 'app.bin'), app);
    const config = path.join(work, `${version}.mjs`);
    fs.writeFileSync(config, `export default ${JSON.stringify({ repo: 'x/y', artifacts: [{ kind: 'firmware', id: 'main', target: 'esp32c3', flashSize: '4MB', select, settings: Boolean(S), parts }] })}`);
    return spawnSync(process.execPath, [path.join(ROOT, 'scripts/release.mjs'), version, '--stage-only', '--config', config, '--out', work], { encoding: 'utf8' });
  };
  try {
    if (S) assert.match(stage('0.0.1', region.offset + 0x1000).stderr, /nvs partition is/);
    assert.match(stage('0.0.2', region.offset, [[0, 'app.bin'], [0x1000, 'boot.bin']]).stderr, /overlaps/);
    app[12] = 9;
    assert.match(stage('0.0.3', region.offset).stderr, /built for esp32s3/);
    app[12] = 5; app[100] ^= 1;
    assert.match(stage('0.0.4', region.offset).stderr, /damaged/);
    app[100] ^= 1; boot[0] = 0xff;
    assert.match(stage('0.0.5', region.offset).stderr, /bootloader at 0x0 is missing/);
    boot[0] = 0xe9;
    const ok = stage('1.0.0', region.offset);
    assert.equal(ok.status, 0, ok.stderr);
    const dir = path.join(work, 'v1.0.0');
    const t = await setup([releaseOf('v1.0.0', fs.readdirSync(dir).map((name) => ({ name, body: fs.readFileSync(path.join(dir, name)) })))]);
    try {
      const r = await t.cli(['flash', '--image', 'main', '--erase'].slice(0, S ? 4 : 3));
      assert.equal(r.code, 0, r.all);
      const image = bytes(t.flashes()[0].writes[0]);
      assert.equal(image.length, appAt + 0x2000);
      assert.deepEqual([image[0], image[0x100], image[appAt]], [0xe9, 0xff, 0xe9]);
    } finally { t.close(); }
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
});
