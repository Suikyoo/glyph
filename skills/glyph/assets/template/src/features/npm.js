// Installs a release's npm package (artifact kind "npm") and runs it.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import product from '../product.js';
import { dataDir, mkdirp, readJson, writeJson } from '../paths.js';
import { fetchArtifact } from '../release.js';
import { ofKind } from '../manifest.js';
import { npmCommand, cleanEnv } from '../npm-bin.js';
import { run } from '../run.js';
import * as services from '../services.js';

const versionsDir = path.join(dataDir, 'versions');
const installedFile = path.join(dataDir, 'installed.json');
export const installed = () => readJson(installedFile, null);
export const packageDir = () => {
  const i = installed();
  if (!i) throw new Error(`Nothing is installed yet. Run "${product.command} install".`);
  return path.join(versionsDir, i.dir, 'node_modules', i.package);
};

// Each version gets its own folder and becomes current only once npm succeeded, so a failed update leaves the
// working version in place, and going back to the previous one needs no download.
export async function install(release, { onLine = () => {}, onProgress } = {}) {
  const [artifact] = ofKind(release.manifest, 'npm');
  if (!artifact) throw new Error(`Release ${release.tag} contains no application.`);
  await services.requireStopped('installing');
  const { version } = release.manifest;
  const dir = `${version}-${artifact.sha256.slice(0, 12)}`;
  const prefix = path.join(versionsDir, dir), done = path.join(prefix, '.complete');
  if (!fs.existsSync(done)) {
    const archive = await fetchArtifact(release, artifact, onProgress);
    onProgress?.(null);
    fs.rmSync(prefix, { recursive: true, force: true });
    mkdirp(prefix);
    // npm 12+ runs dependency install scripts only when listed here (native modules need theirs).
    writeJson(path.join(prefix, 'package.json'), { name: 'installation', private: true, allowScripts: artifact.allowScripts ?? {} });
    onLine(`Installing ${version} with npm…`);
    const [cmd, ...first] = npmCommand();
    const log = [];
    const code = await run(cmd, [...first, 'install', '--omit=dev', '--no-audit', '--no-fund', archive],
      { cwd: prefix, env: cleanEnv(product.env), onLine: (l) => { log.push(l); onLine(l); } });
    if (code !== 0) {
      const file = path.join(dataDir, 'install.log');
      fs.writeFileSync(file, log.join('\n'));
      throw new Error(`npm install failed (${log.find((l) => /npm (error|ERR!)/.test(l)) ?? `exit ${code}`}). Log: ${file}`);
    }
    fs.writeFileSync(done, '');
  }
  const previous = installed();
  writeJson(installedFile, { version, dir, package: artifact.package, entry: artifact.entry });
  for (const old of fs.readdirSync(versionsDir))
    if (old !== dir && old !== previous?.dir) fs.rmSync(path.join(versionsDir, old), { recursive: true, force: true });
  return version;
}

const start = (id) => services.start(id, packageDir());
const startAll = async () => { for (const s of product.services) await start(s.id); };
const stopAll = async () => { for (const s of product.services.toReversed()) await services.stop(s.id); };
const status = () => Promise.all(product.services.map(async (s) => ({ label: s.label, on: await services.isRunning(s.id), detail: services.url(s) })));
const editable = Object.entries(product.appSettings).filter(([, d]) => !d.secret);
const has = product.services.length > 0;

const serviceCommands = {
  async start({ args: [id], log }) { await (id ? start(id) : startAll()); await serviceCommands.status({ log }); },
  async stop({ args: [id], log }) { await (id ? services.stop(id) : stopAll()); await serviceCommands.status({ log }); },
  async status({ log }) {
    log(`Installed: ${installed()?.version ?? 'nothing'}`);
    (await status()).forEach((s) => log(`${s.label}: ${s.on ? 'online' : 'offline'}  ${s.detail}`));
  },
  async configure({ args, log }) {
    if (args.length) await services.configure(Object.fromEntries(args.map((a) => a.split(/=(.*)/s, 2))));
    const cfg = services.settings();
    editable.forEach(([k, d]) => log(`${k}=${cfg[k]}  (${d.label})`));
  },
};

export default {
  options: {},
  help: [
    ['install', 'install or update the application'],
    ...(has ? [['start|stop [SERVICE]', 'control the background services'], ['status', 'what is installed and running'],
      ['configure [KEY=VALUE...]', 'show or change settings']]
      : [['run [-- ARGS]', 'run the application']]),
  ],
  commands: {
    async install({ open, log }) { log(`Installed ${await install(await open(), { onLine: log })}`); },
    ...(has ? serviceCommands : {
      run({ args }) {
        const i = installed();
        const child = spawn(process.execPath, [path.join(packageDir(), i.entry), ...args], { stdio: 'inherit', env: cleanEnv(product.env) });
        return new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', (c) => { process.exitCode = c ?? 1; resolve(); }); });
      },
    }),
  },
  async status() {
    return [{ label: 'Application', on: Boolean(installed()), detail: installed()?.version ?? 'not installed' }, ...await status()];
  },
  menu: () => [
    {
      label: 'Install or update the application', hint: 'keeps its data and settings',
      async run(ui) {
        const release = await ui.release();
        return release && ui.task(`Installing ${release.manifest.version}`, async (t) => `Installed ${await install(release, t)}.`);
      },
    },
    ...(has && installed() ? [
      { label: 'Start services', run: (ui) => ui.task('Starting', async () => { await startAll(); return 'Services are running and stay on after you quit.'; }) },
      { label: 'Stop services', run: (ui) => ui.task('Stopping', async () => { await stopAll(); return 'Services stopped.'; }) },
    ] : []),
    ...(has && editable.length ? [{
      label: 'Change settings', hint: editable.map(([, d]) => d.label.toLowerCase()).join(', '),
      async run(ui) {
        const cfg = services.settings();
        const a = await ui.wizard(editable.map(([k, d]) => ({ id: k, ask: () => ui.input({ title: d.label, initial: String(cfg[k]) }) })));
        return a && ui.task('Saving', async () => { await services.configure(a); return 'Saved.'; });
      },
    }] : []),
  ].map((m) => ({ group: 'Application', ...m })),
};
