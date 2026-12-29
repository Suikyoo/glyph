import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import product from './product.js';

const home = os.homedir();
const win = process.platform === 'win32';
const name = `${product.command}-cli`;

export const env = (key) => process.env[`${product.env}_${key}`];

// <PREFIX>_HOME isolates everything the CLI writes (tests, or a portable install).
const override = env('HOME');

// Config (token, profiles) and data (cache, tools, installed app) both live outside the npm package,
// so replacing or npx-running another CLI version never loses them.
export const configDir = override ? path.join(override, 'config') : win
  ? path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), name)
  : path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), name);

export const dataDir = override ? path.join(override, 'data') : win
  ? path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), name)
  : process.platform === 'darwin'
    ? path.join(home, 'Library', 'Application Support', name)
    : path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), name);

export const binDir = path.join(dataDir, 'bin');
export const cacheDir = path.join(dataDir, 'cache');

export const mkdirp = (d) => fs.mkdirSync(d, { recursive: true });
export const exe = (n) => (win ? `${n}.exe` : n);

// PowerShell 5.1 and Notepad save UTF-16 or a BOM; accept both.
export function readText(file) {
  const b = fs.readFileSync(file);
  return b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString('utf16le') : b.toString('utf8').replace(/^\uFEFF/, '');
}
export function readJson(file, fallback) {
  try { return JSON.parse(readText(file)); } catch (e) { if (fallback !== undefined) return fallback; throw e; }
}
// Write-then-rename: an interrupted run never leaves half a file. Owner-only, as most of these hold secrets.
export function writeJson(file, value) {
  mkdirp(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
