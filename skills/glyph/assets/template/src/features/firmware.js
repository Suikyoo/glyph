// Flashes a release's ESP32 images (artifact kind "firmware") and writes site settings to NVS.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import product from '../product.js';
import { loadConfig, saveConfig } from '../config.js';
import { fetchArtifact } from '../release.js';
import { ofKind } from '../manifest.js';
import { ensureEsptool, planWrites, writeFlash } from '../flash.js';
import { listPorts, openSerial, permissionHint } from '../ports.js';
import * as site from '../settings.js';

const fw = product.firmware;
const dims = fw.dimensions;
const labelOf = (d, v) => d.labels?.[v] ?? v;
const describe = (a) => a.label ?? (dims.map((d) => a.select?.[d.id]).filter(Boolean).join(' / ') || a.id);
const matching = (images, picked) => images.filter((a) => Object.entries(picked).every(([k, v]) => v === undefined || a.select?.[k] === v));

export function pickImage(release, { image, ...picked }) {
  const all = ofKind(release.manifest, 'firmware');
  const found = image ? all.filter((a) => a.id === image) : matching(all, picked);
  if (found.length === 1) return found[0];
  const list = (found.length ? found : all).map((a) => `  ${a.id}  ${describe(a)}`).join('\n');
  throw new Error(found.length ? `Several images match; choose one with --image:\n${list}` : `Release ${release.tag} has no such image. Available:\n${list}`);
}

const usesSettings = (a) => Boolean(fw.settings && a.settingsRegion);

// Boards that talk to each other carry link: { name, version }. What is on the other board cannot be read, so
// this compares with the last image of that link flashed from this computer, and only warns.
export function linkWarning(a, last = loadConfig().links ?? {}) {
  const was = a.link && last[a.link.name];
  return was === undefined || was === a.link?.version || !a.link ? ''
    : `This image speaks ${a.link.name} version ${a.link.version}; the last one flashed here speaks ${was}. Flash both boards from the same release.`;
}

// mode: keep = leave saved settings alone, apply = replace them with `items`, erase = back to firmware defaults.
export async function flash(release, image, { port, mode = 'keep', items, onLine = () => {}, onProgress } = {}) {
  if (mode !== 'keep' && !usesSettings(image)) throw new Error(`${describe(image)} has no site settings.`);
  const region = usesSettings(image) ? fw.settings.region : undefined;
  if (region && (image.settingsRegion.offset !== region.offset || image.settingsRegion.size !== region.size))
    throw new Error('This image keeps its settings at a different address than this CLI expects. Install the CLI that came with this release.');
  const file = await fetchArtifact(release, image, onProgress);
  const raw = fs.readFileSync(file);
  const writes = planWrites(file.endsWith('.gz') ? zlib.gunzipSync(raw) : raw, { region, mode, nvs: mode === 'apply' ? site.nvsImage(items) : undefined });
  await ensureEsptool({ onLine, onProgress });
  const warning = linkWarning(image);
  if (warning) onLine(`WARNING: ${warning}`);
  await writeFlash(writes, { target: image.target, flashSize: image.flashSize, port, onLine, onProgress });
  // Only after success: a failed attempt says nothing about what is on the board.
  if (image.link) saveConfig({ links: { ...loadConfig().links, [image.link.name]: image.link.version } });
  return ['Flashed. Press RESET if the board does not restart by itself.',
    mode === 'erase' && 'Its settings are back to firmware defaults and need to be entered again.', warning].filter(Boolean).join(' ');
}

// Writes only the settings region; the firmware is untouched.
export async function provision({ items, port, onLine, onProgress }) {
  const { target, flashSize, region } = fw.settings;
  await ensureEsptool({ onLine, onProgress });
  await writeFlash([{ offset: region.offset, data: site.nvsImage(items) }], { target, flashSize, port, onLine, onProgress });
  return 'Settings written. Press RESET so the board reads them.';
}

const commands = {
  async flash({ values, open, log }) {
    if (values.site && values.erase) throw new Error('Use either --site or --erase.');
    const items = values.site && site.load(values.site);      // reject a bad file before downloading anything
    const release = await open();
    const image = pickImage(release, { image: values.image, ...Object.fromEntries(dims.map((d) => [d.id, values[d.id]])) });
    log(`${describe(image)} from ${release.tag}`);
    log(await flash(release, image, { port: values.port, mode: items ? 'apply' : values.erase ? 'erase' : 'keep', items, onLine: log }));
  },
  async ports({ log }) {
    const ports = await listPorts();
    ports.forEach((p) => log(p.label));
    if (!ports.length) log(`No serial ports found. ${permissionHint()}`);
  },
  async serial({ values }) {
    if (!values.port) throw new Error(`Give the port: --port (see ${product.command} ports).`);
    const s = await openSerial(values.port, { onData: (t) => process.stdout.write(t), onError: (e) => { console.error(e.message); process.exit(1); } });
    process.stdin.setEncoding('utf8').on('data', (l) => s.write(l));     // the terminal sends whole lines
    process.stdin.on('end', () => s.close());
  },
};
if (fw.settings) Object.assign(commands, {
  async provision({ values, log }) {
    if (!values.site) throw new Error('Give the settings: --site FILE or a saved profile name.');
    log(await provision({ items: site.load(values.site), port: values.port, onLine: log }));
  },
  async profile({ args: [action, name, file], log }) {
    if (action === 'template') return log(JSON.stringify(site.template(), null, 2));
    if (action === 'list') return site.listProfiles().forEach((n) => log(n));
    if (action === 'save' && name && file) return log(`Saved ${site.saveProfile(name, site.read(file))}`);
    if (action === 'delete' && name) { site.deleteProfile(name); return log(`Deleted ${name}.`); }
    throw new Error('Use: profile template | list | save NAME FILE | delete NAME');
  },
});

async function askPort(ui) {
  for (;;) {
    const ports = await listPorts();
    const v = await ui.select({
      title: 'Which serial port?', note: ports.length ? '' : `No serial ports found. ${permissionHint()}`,
      options: [...ports.map((p) => ({ label: p.label, value: p.path })), { label: 'Rescan', value: '\0rescan' },
        { label: 'Let esptool find it', value: '\0auto', hint: 'only with a single board connected' }],
    });
    if (v !== '\0rescan') return v;
  }
}
const portArg = (v) => (v === '\0auto' ? undefined : v);
const portName = (v) => portArg(v) ?? 'auto-detected port';

// Pick a saved profile or fill in a new one. Returns a profile name, or ui.BACK.
async function askSite(ui, edit = false) {
  const names = site.listProfiles();
  const v = names.length ? await ui.select({
    title: edit ? 'Edit which profile?' : 'Which site settings?',
    options: [...names.map((n) => ({ label: n, value: n })), { label: 'New…', value: '\0new' }],
  }) : '\0new';
  if (v === ui.BACK || (v !== '\0new' && !edit)) return v;
  const old = v === '\0new' ? {} : site.read(v);
  const a = await ui.wizard([
    ...fw.settings.fields.map((f) => ({
      id: f.key,
      ask: () => f.type === 'bool'
        ? ui.select({ title: f.label, options: [{ label: 'Yes', value: true }, { label: 'No', value: false }], initial: (old[f.key] ?? f.default) === false ? 1 : 0 })
        : ui.input({ title: f.label, initial: old[f.key] ?? f.default ?? site.suggest(f), secret: f.secret, check: (x) => site.checkField(f, x) }),
    })),
    { id: '\0name', ask: () => ui.input({ title: 'Save these settings as', initial: v === '\0new' ? '' : v, check: (n) => site.checkName(n) || (n !== v && names.includes(n) ? 'That name is taken.' : '') }) },
  ]);
  if (!a) return ui.BACK;
  const { '\0name': name, ...values } = a;
  site.saveProfile(name, values);
  return name;
}

export default {
  options: {
    image: { type: 'string' }, port: { type: 'string' }, site: { type: 'string' }, erase: { type: 'boolean' },
    ...Object.fromEntries(dims.map((d) => [d.id, { type: 'string' }])),
  },
  help: [
    [`flash ${dims.map((d) => `--${d.id} X `).join('')}[--port P]`, 'flash a board; its saved settings are kept'],
    ...(fw.settings ? [['flash ... --site NAME | --erase', 'replace the saved settings, or reset them'],
      ['provision --site NAME [--port P]', 'write site settings only'],
      ['profile template|list|save|delete', 'manage saved site settings']] : []),
    ['ports', 'list serial ports'], ['serial --port P', 'serial console'],
  ],
  commands,
  menu: () => [
    {
      label: 'Flash a board',
      async run(ui) {
        const release = await ui.release();
        if (!release) return;
        const images = ofKind(release.manifest, 'firmware');
        if (!images.length) throw new Error(`Release ${release.tag} contains no firmware.`);
        const chosen = (a) => Object.fromEntries(dims.map((d) => [d.id, a[d.id]]));
        const left = (a) => matching(images, chosen(a));
        const valuesOf = (d, a) => [...new Set(left(a).map((x) => x.select?.[d.id]).filter(Boolean))];
        const image = (a) => left(a).find((x) => x.id === a.image) ?? left(a)[0];
        const modes = { keep: 'keep saved settings', apply: 'REPLACE saved settings', erase: 'ERASE saved settings' };
        const a = await ui.wizard([
          ...dims.map((d) => ({
            id: d.id, when: (x) => valuesOf(d, x).length > 1,
            ask: (x) => ui.select({ title: d.title, options: valuesOf(d, x).map((v) => ({ label: labelOf(d, v), value: v })) }),
          })),
          { id: 'image', when: (x) => left(x).length > 1, ask: (x) => ui.select({ title: 'Which image?', options: left(x).map((i) => ({ label: describe(i), value: i.id })) }) },
          { id: 'mode', when: (x) => usesSettings(image(x)), ask: () => ui.select({
            title: 'Settings saved on the board', options: [
              { label: 'Keep them', value: 'keep', hint: 'for updates; a new board has none yet' },
              { label: 'Replace with site settings', value: 'apply', hint: 'for a new or moved board' },
              { label: 'Erase', value: 'erase', hint: 'back to firmware defaults' }] }) },
          { id: 'site', when: (x) => x.mode === 'apply', ask: () => askSite(ui) },
          { id: 'port', ask: () => askPort(ui) },
          { id: 'go', ask: (x) => ui.confirm(`Flash ${describe(image(x))} from ${release.tag} to ${portName(x.port)}${x.mode ? `, ${modes[x.mode]}${x.site ? ` with ${x.site}` : ''}` : ''}?`,
            { risky: x.mode === 'erase', note: linkWarning(image(x)) }) },
        ]);
        return a && ui.task('Flashing: do not unplug the board', (t) =>
          flash(release, image(a), { port: portArg(a.port), mode: a.mode, items: a.site && site.load(a.site), ...t }));
      },
    },
    ...(fw.settings ? [
      {
        label: 'Write site settings to a board', hint: 'firmware untouched',
        async run(ui) {
          const a = await ui.wizard([
            { id: 'site', ask: () => askSite(ui) }, { id: 'port', ask: () => askPort(ui) },
            { id: 'go', ask: (x) => ui.confirm(`Replace ALL saved settings on ${portName(x.port)} with ${x.site}?`) },
          ]);
          return a && ui.task('Writing settings', (t) => provision({ items: site.load(a.site), port: portArg(a.port), ...t }));
        },
      },
      { label: 'Edit saved site settings', async run(ui) { const n = await askSite(ui, true); return n === ui.BACK ? undefined : `Saved ${n}.`; } },
    ] : []),
    {
      label: 'Serial console',
      async run(ui) {
        const port = await askPort(ui);
        if (port === '\0auto') throw new Error('Choose a port for the console.');
        if (port !== ui.BACK) await ui.console(`Serial console ${port}`, (h) => openSerial(port, h));
      },
    },
  ].map((m) => ({ group: 'Boards', ...m })),
};
