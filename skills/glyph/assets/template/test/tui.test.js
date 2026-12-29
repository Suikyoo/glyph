// Drives the real menu with keystrokes against the fake GitHub and the stub flasher.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import React from 'react';
import { render } from 'ink';
import { setup } from './support/harness.js';
import { release, TOKEN } from './support/fake-github.js';
import product from '../src/product.js';
import { rain, layout } from '../src/rain.js';

const fw = product.firmware, region = fw?.settings?.region;
const pick = (n) => Object.fromEntries((fw?.dimensions ?? []).map((d) => [d.id, Object.keys(d.labels)[n] ?? Object.keys(d.labels)[0]]));
const image = (id, n) => ({ id, kind: 'firmware', target: 'esp32c3', flashSize: '4MB', select: pick(n), file: `${id}.bin.gz`, body: zlib.gzipSync(Buffer.alloc(0x20000, 1)), settingsRegion: region });
const t = await setup([release('v2.0.0-rc.1', [image('one', 0)], { prerelease: true }), release('v1.0.0', [image('one', 0), image('two', 1)])]);
Object.assign(process.env, t.env({ [`${product.env}_TOKEN`]: '' }));      // read when the app modules load
const { App, Rain } = await import('../src/ui.js');
test.after(() => t.close());

class Out extends EventEmitter { columns = 110; rows = 45; frame = ''; write(s) { this.frame = s; } }
class In extends EventEmitter {
  isTTY = true; q = [];
  setRawMode() {} setEncoding() {} resume() {} pause() {} ref() {} unref() {}
  read() { return this.q.shift() ?? null; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function open(props) {
  const stdout = new Out(), stdin = new In();
  const app = render(React.createElement(App, props), { stdout, stdin, patchConsole: false, exitOnCtrlC: false, debug: true });
  const screen = () => stdout.frame.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  const see = async (re) => {
    for (let i = 0; i < 200; i++) { if (re.test(screen())) { await sleep(60); return screen(); } await sleep(50); }
    assert.fail(`never saw ${re}; the screen was:\n${screen()}`);
  };
  const press = async (s) => { stdin.q.push(s); stdin.emit('readable'); await sleep(80); };
  // Chooses a menu line by its label, so that tests do not depend on numbering.
  const choose = async (label) => { const n = new RegExp(`(\\d)\\. ${label}`).exec(await see(new RegExp(`\\d\\. ${label}`)))[1]; await press(n); };
  return { app, screen, see, press, choose };
}

test('first run asks for a token, refuses a bad one and hides what is typed', async () => {
  const s = open({});
  await s.see(/GitHub token/);
  await s.press('bad-token');
  assert.doesNotMatch(s.screen(), /bad-token/);
  await s.press('\r');
  await s.see(/rejected the token/);
  await s.press(TOKEN);
  await s.press('\r');
  await s.see(/What do you want to do\?/);
  assert.equal(t.config().token, TOKEN);
  s.app.unmount();
});

const plain = (lines) => lines.map((l) => l.map((p) => p.text).join(''));
test('the rain fills its space exactly, shows the name, and follows progress', () => {
  const name = rain('AZ-09', '#4fe07f', { runes: true });
  for (const [columns, rows] of [[80, 24], [100, 9], [10, 5], [80, 3]]) for (const time of [0, 1.7, 1000]) {
    const lines = plain(name.frame({ columns, rows, time }));
    assert.equal(lines.length, rows);
    assert.ok(lines.every((l) => [...l].length === columns), `${columns} x ${rows} at ${time}`);
  }
  const lit = (progress) => name.frame({ columns: 80, rows: 9, time: 1, progress })[1].map((p) => p.color).join();
  assert.notEqual(lit(0), lit(0.5));
  assert.throws(() => layout('ÆON'), /no letter for "Æ"/);
  assert.throws(() => rain('A', 'green'), /exact colour/);
});

test('the opening ends by itself, and sooner at a key', async () => {
  for (const key of ['', 'x']) {
    const stdout = new Out(), stdin = new In();
    let done = 0;
    const app = render(React.createElement(Rain, { name: rain('GO', '#4fe07f'), columns: 60, rows: 12, seconds: key ? 60 : 0.3, onDone: () => { done++; } }), { stdout, stdin, patchConsole: false, debug: true });
    await sleep(100);
    assert.ok(stdout.frame.trim());
    if (key) { stdin.q.push(key); stdin.emit('readable'); }
    await sleep(500);
    assert.ok(done, key ? 'a key skips it' : 'it ends');
    app.unmount();
  }
});

if (fw) test('flashing walks through the questions, Esc goes one back, and settings are kept', async () => {
  const s = open({});
  await s.choose('Flash a board');
  assert.match(await s.see(/Which release\?/), /1\. v1\.0\.0\s+latest[^]*2\. v2\.0\.0-rc\.1\s+pre-release/);
  await s.press('1');
  const asked = fw.dimensions.filter((d) => Object.keys(d.labels).length > 1);
  const steps = asked.map((d) => new RegExp(d.title.replace(/[?]/g, '\\?')));
  for (const [i, re] of steps.entries()) {
    await s.see(re);
    if (i === 1) { await s.press('\x1b'); await s.see(steps[0]); await s.press('1'); await s.see(re); }
    await s.press('1');
    if (/Settings saved|serial port/.test(s.screen())) break;      // already down to one image
  }
  if (!steps.length) { await s.see(/Which image\?/); await s.press('1'); }
  if (region) { await s.see(/Settings saved on the board/); await s.press('1'); }
  const ports = await s.see(/Which serial port\?/);
  assert.ok(ports.indexOf('COM7') < ports.indexOf('COM3'), 'likely board first');
  await s.press('1');
  const confirm = await s.see(/Flash .* to COM7/);
  assert.match(confirm, /1\. Go/);
  assert.match(confirm, /Flash a board › v1\.0\.0 › .*COM7/, 'earlier answers stay in view');
  await s.press('1');
  await s.see(/✔ Flashed/);
  const [f] = t.flashes();
  assert.equal(f.args[f.args.indexOf('--port') + 1], 'COM7');
  assert.equal(f.writes.length, region ? 2 : 1);
  s.app.unmount();
});
