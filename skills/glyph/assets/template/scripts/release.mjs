// Builds, packs and publishes a release that the CLI can install from.
//   node scripts/release.mjs 1.2.0 [--notes TEXT] [--skip-build] [--allow-dirty] [--stage-only] [--allow-public]
//                                  [--config FILE] [--out FOLDER]
// Try the result before publishing: add --stage-only, then run the CLI with --path <staged folder>.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import product from '../src/product.js';
import { SCHEMA, validateManifest } from '../src/manifest.js';
import { npmCommand } from '../src/npm-bin.js';

const { values: opt, positionals: [version] } = parseArgs({ allowPositionals: true, options: {
  notes: { type: 'string' }, config: { type: 'string' }, out: { type: 'string' }, 'skip-build': { type: 'boolean' },
  'allow-dirty': { type: 'boolean' }, 'stage-only': { type: 'boolean' }, 'allow-public': { type: 'boolean' } } });
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version ?? '')) throw new Error('Give a version such as 1.2.0 or 1.2.0-rc.1.');

const cli = fileURLToPath(new URL('..', import.meta.url));
const configFile = path.resolve(opt.config ?? path.join(cli, 'release.config.mjs'));
const base = path.dirname(configFile);
const config = (await import(pathToFileURL(configFile))).default;
const at = (p) => path.resolve(base, p);
const tag = `v${version}`;

const exec = (cmd, args, o = {}) => {
  const r = spawnSync(cmd, args, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...o });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`Failed: ${[cmd, ...args].join(' ')}`);
  return (r.stdout ?? '').trim();
};

// A release should point at one commit, so that a field problem can be traced to its source.
let commit = 'unknown', dirty = true;
try { commit = exec('git', ['rev-parse', '--short', 'HEAD'], { stdio: 'pipe' }); dirty = exec('git', ['status', '--porcelain', '--untracked-files=no']) !== ''; } catch {}
if (dirty && !opt['allow-dirty'] && !opt['stage-only']) throw new Error('Commit your changes first, or pass --allow-dirty to publish a pre-release.');

if (!opt['skip-build']) for (const c of config.build ?? []) { console.log(`> ${c}`); exec(c, [], { shell: true, stdio: 'inherit' }); }

const stage = path.join(path.resolve(opt.out ?? path.join(cli, 'release-out')), tag);
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

function pack(dir) {
  const [cmd, ...first] = npmCommand();
  const before = new Set(fs.readdirSync(stage));
  exec(cmd, [...first, 'pack', '--pack-destination', stage, '--loglevel=error'], { cwd: dir });
  return fs.readdirSync(stage).find((f) => !before.has(f));
}

function packApp(a) {
  const pkg = JSON.parse(fs.readFileSync(path.join(at(a.dir), 'package.json'), 'utf8'));
  // These resolve on the maintainer's machine only; the install would fail at every site.
  for (const [n, v] of Object.entries({ ...pkg.dependencies, ...pkg.optionalDependencies }))
    if (/^(file|link|workspace|portal):|^\*$/.test(v)) throw new Error(`${pkg.name} depends on ${n}@${v}. Bundle it into the package or publish an exact version.`);
  const entries = [a.entry, ...product.services.map((s) => s.entry)].filter(Boolean);
  for (const e of entries) if (!fs.existsSync(path.join(at(a.dir), e))) throw new Error(`${pkg.name} has no ${e}.`);
  const file = pack(at(a.dir));
  if (!file) throw new Error(`npm pack made no file for ${pkg.name}.`);
  return { file, package: pkg.name, entry: a.entry, allowScripts: a.allowScripts };
}

function merge(parts) {
  const pieces = parts.map(([offset, f]) => ({ offset, f, data: fs.readFileSync(at(f)) })).sort((x, y) => x.offset - y.offset);
  pieces.forEach((p, i) => { if (p.offset + p.data.length > (pieces[i + 1]?.offset ?? Infinity)) throw new Error(`${p.f} overlaps ${pieces[i + 1].f}.`); });
  const last = pieces.at(-1);
  const image = Buffer.alloc(last.offset + last.data.length, 0xff);      // 0xff = erased flash
  pieces.forEach((p) => p.data.copy(image, p.offset));
  return image;
}

// The image's own partition table, so mistakes are caught here and not on a customer's board.
function partitions(image) {
  const rows = [];
  for (let i = 0x8000; i + 32 <= Math.min(image.length, 0x8c00) && image.readUInt16LE(i) === 0x50aa; i += 32)
    rows.push({ type: image[i + 2], subtype: image[i + 3], offset: image.readUInt32LE(i + 4), size: image.readUInt32LE(i + 8) });
  return rows;
}

const CHIPS = { 0: 'esp32', 2: 'esp32s2', 5: 'esp32c3', 9: 'esp32s3', 12: 'esp32c2', 13: 'esp32c6', 16: 'esp32h2', 18: 'esp32p4', 20: 'esp32c61', 23: 'esp32c5' };

const BOOTLOADER = { esp32: 0x1000, esp32s2: 0x1000, esp32p4: 0x2000, esp32c5: 0x2000 };      // 0x0 on the others

// Placeholder files, truncated builds and images for another chip flash without an error and then do not boot.
function checkPrograms(id, image, target, table) {
  const app = table.find((p) => p.type === 0);
  if (!app) throw new Error(`${id}: no partition table at 0x8000. Is this a merged image that starts at 0x0?`);
  checkProgram(`${id}: the bootloader`, image, BOOTLOADER[target] ?? 0, target);
  checkProgram(`${id}: the program`, image, app.offset, target);
}
function checkProgram(what, image, start, target) {
  const at = `${what} at 0x${start.toString(16)}`;
  if (image[start] !== 0xe9) throw new Error(`${at} is missing or is not an ESP32 program.`);
  const chip = CHIPS[image.readUInt16LE(start + 12)];
  if (chip && chip !== target) throw new Error(`${at} is built for ${chip}, not ${target}.`);
  let pos = start + 24, sum = 0xef;
  for (let n = image[start + 1]; n > 0; n--) {
    const end = pos + 8 <= image.length ? pos + 8 + image.readUInt32LE(pos + 4) : Infinity;
    if (end >= image.length) throw new Error(`${at} is damaged: it ends too early.`);
    for (let i = pos + 8; i < end; i++) sum ^= image[i];
    pos = end;
  }
  if (image[start + Math.ceil((pos - start + 1) / 16) * 16 - 1] !== sum) throw new Error(`${at} is damaged: its checksum is wrong.`);
}

function packFirmware(a) {
  const image = a.parts ? merge(a.parts) : fs.readFileSync(at(a.image));
  if (image.length > parseInt(a.flashSize) * 1024 * 1024) throw new Error(`${a.id} is larger than its ${a.flashSize} flash.`);
  const { image: _, parts, settings, ...meta } = a;
  const table = partitions(image);
  checkPrograms(a.id, image, a.target, table);
  if (settings) {
    const want = product.firmware.settings.region, found = table.find((p) => p.type === 1 && p.subtype === 2);
    if (found?.offset !== want.offset || found?.size !== want.size)
      throw new Error(`${a.id}: product.js puts settings at ${JSON.stringify(want)}, but the image's nvs partition is ${JSON.stringify(found) ?? 'missing (is this a merged image?)'}.`);
    meta.settingsRegion = want;
  }
  const file = `${product.command}-${a.id}.bin.gz`;
  fs.writeFileSync(path.join(stage, file), zlib.gzipSync(image, { level: 9 }));      // mostly padding: shrinks a lot
  return { ...meta, file };
}

const describeFile = (file) => {
  const b = fs.readFileSync(path.join(stage, file));
  return { file, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') };
};
const artifacts = config.artifacts.map((a) => {
  const made = a.kind === 'npm' ? packApp(a) : a.kind === 'firmware' ? packFirmware(a) : null;
  if (!made) throw new Error(`Unknown artifact kind "${a.kind}".`);
  return { id: a.id, kind: a.kind, label: a.label, ...made, ...describeFile(made.file) };
});
// The CLI travels with every release, so that it can tell users about its own updates.
artifacts.push({ id: 'cli', kind: 'cli', label: 'This installer', version: JSON.parse(fs.readFileSync(path.join(cli, 'package.json'), 'utf8')).version, ...describeFile(pack(cli)) });
const manifest = validateManifest({ schema: SCHEMA, version, commit, artifacts });
fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Staged ${tag} in ${stage}`);

if (!opt['stage-only']) {
  const { repo } = config;
  const visibility = exec('gh', ['repo', 'view', repo, '--json', 'visibility', '--jq', '.visibility']);
  if (visibility === 'PUBLIC' && !opt['allow-public']) throw new Error(`${repo} is public: anyone could download these files. Make it private, or pass --allow-public.`);
  const pre = dirty || version.includes('-');
  // Uploaded as a draft, then made visible: users never see a release with half its files.
  exec('gh', ['release', 'create', tag, '--repo', repo, '--draft', '--title', `${product.title} ${tag}`,
    '--notes', opt.notes ?? `Built from ${commit}${dirty ? ' with uncommitted changes' : ''}.`, ...(pre ? ['--prerelease'] : []),
    ...fs.readdirSync(stage).map((f) => path.join(stage, f))], { stdio: 'inherit' });
  exec('gh', ['release', 'edit', tag, '--repo', repo, '--draft=false'], { stdio: 'inherit' });
  console.log(`Published ${tag} to ${repo}${pre ? ' as a pre-release' : ''}`);
}
