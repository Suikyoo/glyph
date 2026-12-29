// Background services of the installed npm app. They keep running after the CLI exits, not across a reboot.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import product from './product.js';
import { dataDir, mkdirp, readJson, writeJson } from './paths.js';
import { cleanEnv } from './npm-bin.js';
import { lanAddress } from './lan.js';

const HOST = fileURLToPath(new URL('./service-host.js', import.meta.url));
const settingsFile = path.join(dataDir, 'settings.json');
export const appDataDir = path.join(dataDir, 'app-data');      // outside versions/, so updates keep it
const stateFile = (id) => path.join(dataDir, 'services', `${id}.json`);
export const logFile = (id) => path.join(dataDir, 'services', `${id}.log`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function service(id) {
  const s = product.services.find((x) => x.id === id);
  if (!s) throw new Error(`Choose one of: ${product.services.map((x) => x.id).join(', ')}.`);
  return s;
}

export function settings() {
  const saved = readJson(settingsFile, {});
  const value = { ...saved };
  for (const [k, def] of Object.entries(product.appSettings))
    value[k] ??= def.secret ? randomBytes(18).toString('base64url') : def.default;
  if (Object.keys(value).some((k) => !(k in saved))) writeJson(settingsFile, value);
  return value;
}

export async function configure(patch) {
  await requireStopped('changing settings');
  const next = settings();
  for (const [k, raw] of Object.entries(patch)) {
    const def = product.appSettings[k];
    if (!def || def.secret) throw new Error(`Unknown setting "${k}".`);
    if (def.type === 'port' && !(/^\d+$/.test(raw) && raw >= 1 && raw <= 65535)) throw new Error(`${def.label}: enter a port from 1 to 65535.`);
    next[k] = def.type === 'port' ? Number(raw) : raw;
  }
  const ports = Object.keys(product.appSettings).filter((k) => product.appSettings[k].type === 'port').map((k) => next[k]);
  if (new Set(ports).size !== ports.length) throw new Error('Each port must be different.');
  writeJson(settingsFile, next);
}

export const url = (s) => s.url?.(settings(), lanAddress()) ?? '';

async function ask(id, method, route) {
  const state = readJson(stateFile(id), null);
  if (!state) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${state.port}${route}`, { method, headers: { Authorization: `Bearer ${state.key}` }, signal: AbortSignal.timeout(1000) });
    return res.ok ? state : null;     // the random key proves it is our process, not a reused pid or port
  } catch { return null; }
}
export const isRunning = async (id) => Boolean(await ask(id, 'GET', '/status'));

export async function requireStopped(action) {
  for (const s of product.services) if (await isRunning(s.id)) throw new Error(`Stop the running services before ${action}.`);
}

const portOpen = (port) => new Promise((resolve) => {
  const c = net.connect({ port, host: '127.0.0.1' });
  c.setTimeout(500, () => { c.destroy(); resolve(false); });
  c.once('connect', () => { c.destroy(); resolve(true); });
  c.once('error', () => resolve(false));
});

function lock(id) {
  const file = `${stateFile(id)}.lock`;
  // A lock left by a killed CLI expires, or the service could never be started again.
  try { if (Date.now() - fs.statSync(file).mtimeMs > 60_000) fs.rmSync(file, { force: true }); } catch {}
  try { fs.closeSync(fs.openSync(file, 'wx')); } catch (e) { throw e.code === 'EEXIST' ? new Error(`${id} is already being started.`) : e; }
  return () => fs.rmSync(file, { force: true });
}

export async function start(id, packageDir) {
  const s = service(id);
  mkdirp(path.dirname(stateFile(id)));
  mkdirp(appDataDir);
  if (await isRunning(id)) return;
  const unlock = lock(id);
  let child;
  try {
    const cfg = settings();
    const port = s.port && cfg[s.port];
    if (port && await portOpen(port)) throw new Error(`${s.label}: port ${port} is in use by another program. Change it with "${product.command} configure ${s.port}=PORT".`);
    fs.rmSync(stateFile(id), { force: true });
    const fd = fs.openSync(logFile(id), 'w');
    try {
      child = spawn(process.execPath, [HOST, stateFile(id), path.join(packageDir, s.entry)], {
        cwd: appDataDir, detached: true, windowsHide: true, stdio: ['ignore', fd, fd],
        // The key travels in the environment: command lines are visible to other users.
        env: { ...cleanEnv(product.env), ...s.env?.(cfg, { dataDir: appDataDir, packageDir }), SERVICE_KEY: randomBytes(32).toString('hex') },
      });
    } finally { fs.closeSync(fd); }
    let failed;
    child.once('error', (e) => { failed = e; });
    child.unref();
    for (let i = 0; i < 200; i++) {
      if (failed) throw failed;
      if (child.exitCode !== null) throw new Error(`${s.label} stopped right after starting: ${lastLine(id)}. Log: ${logFile(id)}`);
      if (await isRunning(id) && (!port || await portOpen(port))) return;
      await sleep(100);
    }
    throw new Error(`${s.label} did not become ready. Log: ${logFile(id)}`);
  } catch (e) {
    if (child?.pid && child.exitCode === null) child.kill();
    throw e;
  } finally { unlock(); }
}
const lastLine = (id) => fs.readFileSync(logFile(id), 'utf8').split('\n').filter((l) => /error/i.test(l))[0]?.trim() || 'see the log';

export async function stop(id) {
  const state = await ask(service(id).id, 'POST', '/stop');
  if (!state) return;
  for (let i = 0; i < 100; i++) {
    try { process.kill(state.pid, 0); } catch { fs.rmSync(stateFile(id), { force: true }); return; }
    await sleep(100);
  }
  throw new Error(`${service(id).label} did not stop. Log: ${logFile(id)}`);
}
