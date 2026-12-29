// Finds releases, remembers them for offline use, and returns verified asset files.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import product from './product.js';
import { cacheDir, mkdirp, readJson, writeJson } from './paths.js';
import { loadConfig } from './config.js';
import { listReleases, download } from './github.js';
import { validateManifest } from './manifest.js';

const indexFile = path.join(cacheDir, 'index.json');
// Keyed by release id: tags may contain "/" and can be deleted and reused.
const dirOf = (release) => path.join(cacheDir, String(release.id));

const slim = (r) => ({
  id: r.id, tag: r.tag_name, prerelease: !!r.prerelease, published: r.published_at,
  assets: r.assets.map((a) => ({ name: a.name, url: a.url })),
});

export const latestStable = (releases) => releases.find((r) => !r.prerelease);

function prune(releases) {
  const keep = new Set(releases.slice(0, product.keepReleases).map((r) => String(r.id)));
  for (const e of fs.readdirSync(cacheDir, { withFileTypes: true }))
    if (e.isDirectory() && !keep.has(e.name)) fs.rmSync(path.join(cacheDir, e.name), { recursive: true, force: true });
}

// { releases, offline, checkedAt, notice }. The notice appears once per new stable release.
export async function loadCatalog() {
  const { repo, token } = loadConfig();
  if (!token) throw new Error(`No GitHub token. Run "${product.command} login".`);
  const saved = readJson(indexFile, null);
  const prev = saved?.repo === repo ? saved : null;
  let releases;
  try {
    releases = (await listReleases(repo, token)).filter((r) => !r.draft && r.assets.some((a) => a.name === 'manifest.json')).map(slim);
  } catch (e) {
    if (!e.offline || !prev?.releases.length) throw e;
    return { releases: prev.releases, offline: true, checkedAt: prev.checkedAt,
      notice: `Offline: showing releases as of ${prev.checkedAt.slice(0, 16).replace('T', ' ')} UTC. Only already downloaded files are usable.` };
  }
  if (!releases.length) throw new Error(`${repo} has no releases with a manifest.json yet.`);
  const checkedAt = new Date().toISOString();
  const seen = latestStable(releases)?.tag ?? prev?.seen;
  writeJson(indexFile, { repo, checkedAt, seen, releases });
  prune(releases);
  return { releases, offline: false, checkedAt, notice: prev?.seen && seen !== prev.seen ? `New release ${seen} (last seen: ${prev.seen}).` : '' };
}

// Opens one release: from GitHub (default: latest stable) or from a local folder of release files.
export async function openRelease({ tag, folder, catalog } = {}) {
  if (folder) {
    const dir = path.resolve(folder);
    return { dir, tag: 'local', local: true, manifest: validateManifest(readJson(path.join(dir, 'manifest.json'))) };
  }
  const { releases } = catalog ?? await loadCatalog();
  const release = tag ? releases.find((r) => r.tag === tag) : latestStable(releases);
  if (!release) throw new Error(tag
    ? `Release ${tag} not found. Available: ${releases.map((r) => r.tag).join(', ')}.`
    : `There is no stable release yet. Choose a pre-release with --release: ${releases.map((r) => r.tag).join(', ')}.`);
  const dir = dirOf(release), file = path.join(dir, 'manifest.json'), part = `${file}.part`;
  mkdirp(dir);
  let manifest;
  try {
    await download(release.assets.find((a) => a.name === 'manifest.json').url, part, { token: loadConfig().token, name: `${release.tag} manifest` });
    manifest = validateManifest(readJson(part));
    fs.renameSync(part, file);
  } catch (e) {
    if (!e.offline || !fs.existsSync(file)) throw e;
    manifest = validateManifest(readJson(file));
  } finally { fs.rmSync(part, { force: true }); }
  return { dir, tag: release.tag, manifest, assets: release.assets };
}

const matches = (file, a) => fs.existsSync(file) && fs.statSync(file).size === a.bytes &&
  createHash('sha256').update(fs.readFileSync(file)).digest('hex') === a.sha256;

// Path of a file whose size and SHA-256 equal the manifest's. Cached copies are rechecked on every use,
// and downloads are renamed into place only after passing, so a bad file is never installed or flashed.
export async function fetchArtifact(release, artifact, onProgress) {
  const file = path.join(release.dir, artifact.file);
  if (matches(file, artifact)) return file;
  if (release.local) throw new Error(`${artifact.file} is missing from ${release.dir} or does not match its manifest.`);
  const asset = release.assets.find((a) => a.name === artifact.file);
  if (!asset) throw new Error(`Release ${release.tag} lists ${artifact.file} but does not contain it. Ask the maintainer to republish it, or pick another release.`);
  const part = `${file}.part`;
  try {
    await download(asset.url, part, { token: loadConfig().token, name: artifact.file, onProgress });
    if (!matches(part, artifact)) throw new Error(`${artifact.file} does not match the release manifest (size or SHA-256). Try again; if it repeats, the release is broken.`);
    fs.renameSync(part, file);
  } finally { fs.rmSync(part, { force: true }); }
  return file;
}
