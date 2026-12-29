// Runs the real CLI as a child process against the fake GitHub, isolated in a temporary home.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import product from '../../src/product.js';
import { startFake, REPO, TOKEN } from './fake-github.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');

export async function setup(releases) {
  const fake = await startFake(releases);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `${product.command}-test-`));
  const stubLog = path.join(home, 'stub.log');
  const P = product.env;
  const env = (extra = {}) => ({ ...process.env, [`${P}_API`]: fake.url, [`${P}_HOME`]: home, [`${P}_REPO`]: REPO, [`${P}_TOKEN`]: TOKEN,
    [`${P}_ESPTOOL`]: path.join(here, 'stub-esptool.js'), STUB_LOG: stubLog, [`${P}_PORTS_JSON`]: JSON.stringify([
      { path: 'COM3' }, { path: 'COM7', manufacturer: 'Espressif', vendorId: '303A', productId: '1001' }]), ...extra });
  const cli = (args, { env: extra, input = '' } = {}) => new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'bin/cli.js'), ...args], { env: env(extra), cwd: home, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err, all: out + err }));
    p.stdin.end(input);
  });
  const flashes = () => (fs.existsSync(stubLog) ? fs.readFileSync(stubLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  return { fake, home, env, cli, flashes,
    config: () => JSON.parse(fs.readFileSync(path.join(home, 'config/config.json'), 'utf8')),
    close: () => { fake.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } };
}
export const using = (releases, fn) => async () => { const t = await setup(releases); try { await fn(t); } finally { t.close(); } };
