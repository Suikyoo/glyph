import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import product from './product.js';
import { binDir, env, exe, mkdirp } from './paths.js';
import { getJson, download } from './github.js';
import { run } from './run.js';

// Pure: which (offset, data) pieces to write. `region` is where the board keeps its settings (NVS).
// Skipping it is what makes an update keep them; putting `nvs` in the same write means that no moment exists
// where the new firmware could boot without its settings.
export function planWrites(image, { region, mode = 'keep', nvs }) {
  if (!region || mode === 'erase') return [{ offset: 0, data: image }];
  const end = region.offset + region.size;
  if (image.length <= end) throw new Error(`The image is too small (${image.length} bytes) to be a full merged image.`);
  if (mode === 'apply' && nvs?.length !== region.size) throw new Error(`The settings image must be ${region.size} bytes.`);
  return [
    { offset: 0, data: image.subarray(0, region.offset) },
    ...(mode === 'apply' ? [{ offset: region.offset, data: nvs }] : []),
    { offset: end, data: image.subarray(end) },
  ];
}

// Turns esptool's output into one fraction over all pieces, weighted by size; null for other lines.
export function progressParser(writes) {
  const total = writes.reduce((n, w) => n + w.data.length, 0);
  let piece = 0, done = 0, last = 0;
  return (line) => {
    if (/Hash of data verified/i.test(line)) { done += writes[piece++]?.data.length ?? 0; return (last = Math.max(last, Math.min(1, done / total))); }
    const pct = /Writing at 0x[0-9a-f]+.*?(\d{1,3}(?:\.\d+)?)\s*%/i.exec(line)?.[1];
    if (pct === undefined) return null;
    return (last = Math.max(last, Math.min(1, (done + (pct / 100) * (writes[piece]?.data.length ?? 0)) / total)));
  };
}

export async function writeFlash(writes, { target, flashSize, port, onLine = () => {}, onProgress }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${product.command}-flash-`));
  try {
    const args = ['--chip', target, ...(port ? ['--port', port] : []), 'write-flash', '--flash-size', flashSize];
    writes.forEach((w, i) => {
      const f = path.join(tmp, `part${i}.bin`);
      fs.writeFileSync(f, w.data, { mode: 0o600 });
      args.push(`0x${w.offset.toString(16)}`, f);
    });
    const parse = progressParser(writes);
    let error = '';
    const feed = (l) => {
      onLine(l);
      if (/error|denied|failed/i.test(l)) error ||= l.trim();
      const f = parse(l);
      if (f !== null) onProgress?.(f);
    };
    onProgress?.(0);
    const tool = esptoolPath();
    const code = tool.endsWith('.js') ? await run(process.execPath, [tool, ...args], { onLine: feed }) : await run(tool, args, { onLine: feed });
    if (code !== 0) throw new Error(`Writing to the board failed: ${error || `esptool exit code ${code}`}. ${hint(error)}`.trim());
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
function hint(e) {
  if (/could not open|denied|busy/i.test(e)) return 'Check that the board is on this port, close any serial monitor using it, and try again.';
  if (/failed to connect|no serial data/i.test(e)) return 'Hold BOOT, tap RESET, release BOOT, then try again.';
  return '';
}

// Pure, so every platform can be tested from any machine.
export function esptoolAsset(tag, platform = process.platform, arch = process.arch) {
  const o = { win32: 'windows', darwin: 'macos' }[platform] ?? 'linux';
  const a = o === 'windows' ? 'amd64' : arch === 'arm64' ? (o === 'macos' ? 'arm64' : 'aarch64') : arch === 'arm' ? 'armv7' : 'amd64';
  return `esptool-${tag}-${o}-${a}.${o === 'windows' ? 'zip' : 'tar.gz'}`;
}

const tag = product.firmware.esptool;
export const esptoolPath = () => env('ESPTOOL') || path.join(binDir, exe(`esptool-${tag}`));     // <PREFIX>_ESPTOOL: stub in tests

// Espressif's standalone build, so users need neither Python nor PlatformIO. The repository is public: our
// token is not sent.
export async function ensureEsptool({ onLine = () => {}, onProgress } = {}) {
  const dest = esptoolPath();
  if (fs.existsSync(dest)) return dest;
  const want = esptoolAsset(tag);
  const asset = (await getJson(`/repos/espressif/esptool/releases/tags/${tag}`)).assets.find((a) => a.name === want);
  if (!asset) throw new Error(`esptool ${tag} has no build for ${process.platform}/${process.arch}.`);
  onLine(`Downloading esptool ${tag} (first use only; can take a few minutes)…`);
  let shown = 0;
  onProgress ??= (f) => { if (f - shown >= 0.25) { shown = f; onLine(`  ${Math.round(f * 100)}%`); } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${product.command}-dl-`));
  try {
    const archive = path.join(tmp, want), out = path.join(tmp, 'x');
    await download(asset.url, archive, { name: want, onProgress });
    const digest = `sha256:${createHash('sha256').update(fs.readFileSync(archive)).digest('hex')}`;
    if (asset.digest && asset.digest !== digest) throw new Error(`${want} does not match the checksum GitHub lists for it.`);
    mkdirp(out);
    // Windows' own bsdtar reads .zip too; Git Bash's GNU tar, often first on PATH, takes "C:" for a host name.
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    if (await run(tar, ['-xf', archive, '-C', out], { onLine })) throw new Error(`Could not unpack ${want}.`);
    const found = fs.readdirSync(out, { recursive: true }).find((f) => path.basename(f) === exe('esptool'));
    if (!found) throw new Error(`${want} does not contain esptool.`);
    mkdirp(binDir);
    const part = `${dest}.part`;
    fs.copyFileSync(path.join(out, found), part);
    fs.chmodSync(part, 0o755);
    fs.renameSync(part, dest);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return dest;
}
