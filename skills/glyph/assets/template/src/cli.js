import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import product from './product.js';
import features from './features/index.js';
import { loadConfig, saveConfig, configPath } from './config.js';
import { verifyToken } from './github.js';
import { loadCatalog, openRelease, fetchArtifact } from './release.js';
import { isNewer } from './manifest.js';
import { readJson } from './paths.js';

export const cliVersion = readJson(new URL('../package.json', import.meta.url)).version;
const log = (l) => console.log(l);
const note = (l) => l && console.error(l);     // notices go to stderr so scripts can read stdout

export async function login(token) {
  await verifyToken(loadConfig().repo, token);
  saveConfig({ token });
}

// Every command gets { args, values, open, catalog, log }; open() resolves --release / --path to a release.
const core = {
  options: {
    help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
    release: { type: 'string' }, path: { type: 'string' },
  },
  help: [
    ['login', 'store a GitHub token (reads it from stdin when piped)'],
    ['logout', 'forget the stored token'],
    ['list', 'releases, and what the latest one contains'],
    ['download ID', 'save one file of a release to the current folder'],
  ],
  commands: {
    async login() {
      if (process.stdin.isTTY) return tui({ loginOnly: true });
      // Not an option such as --token: that would put the secret in shell history and process lists.
      let text = '';
      for await (const c of process.stdin) text += c;
      await login(text.trim());
      log('Token verified and saved.');
    },
    async logout() { saveConfig({ token: undefined }); log(`Token removed from ${configPath}.`); },
    async list({ values, open, catalog }) {
      if (!values.path) {
        const { releases } = await catalog();
        releases.forEach((r) => log(r.tag + (r.prerelease ? ' (pre-release)' : '')));
      }
      const r = await open();
      log(`Contents of ${r.tag}:`);
      r.manifest.artifacts.forEach((a) => log(`  ${a.id.padEnd(24)} ${a.kind.padEnd(10)} ${(a.bytes / 1e6).toFixed(1)} MB  ${a.label ?? ''}`));
    },
    async download({ args: [id], open }) {
      const r = await open();
      const a = r.manifest.artifacts.find((x) => x.id === id);
      if (!a) throw new Error(`Choose one of: ${r.manifest.artifacts.map((x) => x.id).join(', ')}.`);
      const out = path.resolve(a.file);
      fs.copyFileSync(await fetchArtifact(r, a), out);
      log(`Saved ${out}`);
    },
  },
};

export function cliNotice(manifest) {
  const cli = manifest.artifacts.find((a) => a.kind === 'cli');
  return cli && isNewer(cli.version, cliVersion)
    ? `A newer ${product.command} CLI (${cli.version}) is in this release. Get it with "${product.command} download ${cli.id}", then npm i -g ./${cli.file}` : '';
}

async function tui(props) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return log(help());
  const { startTui } = await import('./ui.js');
  return startTui(props);
}

function help() {
  const rows = [['', 'interactive menu'], ...[core, ...features].flatMap((f) => f.help)];
  return [`${product.title} ${cliVersion}`, '',
    ...rows.map(([c, d]) => `  ${`${product.command} ${c}`.padEnd(44)} ${d}`), '',
    '  --release TAG   use this release instead of the latest stable one',
    '  --path FOLDER   use release files from a folder instead of GitHub', '',
    `  ${product.env}_TOKEN overrides the stored token.`].join('\n');
}

export async function main(argv) {
  const all = [core, ...features];
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: Object.assign({}, ...all.map((f) => f.options)) });
  const [name, ...args] = positionals;
  if (values.version) return log(cliVersion);
  if (values.help || name === 'help') return log(help());
  if (!name) return tui({ folder: values.path });
  const command = all.map((f) => f.commands).find((c) => Object.hasOwn(c, name))?.[name];
  if (!command) throw new Error(`Unknown command "${name}". See ${product.command} --help.`);
  let loaded;
  const catalog = async () => {
    if (!loaded) { loaded = await loadCatalog(); note(loaded.notice); }
    return loaded;
  };
  const open = async () => {
    const r = await openRelease({ tag: values.release, folder: values.path, catalog: values.path ? undefined : await catalog() });
    note(cliNotice(r.manifest));
    return r;
  };
  return command({ args, values, open, catalog, log });
}
