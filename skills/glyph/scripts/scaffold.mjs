#!/usr/bin/env node
// Creates an installer CLI from assets/template.
//   node scaffold.mjs --out ./cli --command acme --title "Acme" --repo owner/acme-releases [--with npm,firmware] [--force]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const { values: o } = parseArgs({ options: {
  out: { type: 'string' }, command: { type: 'string' }, title: { type: 'string' }, repo: { type: 'string' },
  with: { type: 'string', default: 'npm,firmware' }, force: { type: 'boolean' } } });
const fail = (m) => { console.error(m); process.exit(1); };
if (!o.out || !o.command || !o.repo) fail('Needed: --out FOLDER --command NAME --repo OWNER/NAME [--title TEXT] [--with npm,firmware]');
if (!/^[a-z][a-z0-9-]*$/.test(o.command)) fail('--command: lowercase letters, digits and "-".');
if (!/^[\w.-]+\/[\w.-]+$/.test(o.repo)) fail('--repo: OWNER/NAME.');
const features = o.with.split(',').map((s) => s.trim()).filter(Boolean);
if (!features.length || features.some((f) => !['npm', 'firmware'].includes(f))) fail('--with: npm, firmware, or both.');
const out = path.resolve(o.out);
if (fs.existsSync(out) && fs.readdirSync(out).length && !o.force) fail(`${out} is not empty. Choose another folder, or pass --force to overwrite files there.`);

const template = fileURLToPath(new URL('../assets/template/', import.meta.url));
// Files only one feature needs.
const only = {
  npm: ['src/features/npm.js', 'src/services.js', 'src/service-host.js', 'test/npm.test.js'],
  firmware: ['src/features/firmware.js', 'src/flash.js', 'src/nvs.js', 'src/ports.js', 'src/settings.js', 'test/firmware.test.js', 'test/fixtures', 'test/support/stub-esptool.js'],
};
const dropped = Object.keys(only).filter((f) => !features.includes(f));
const skip = new Set(['node_modules', 'release-out', 'package-lock.json', ...dropped.flatMap((f) => only[f])]);
fs.cpSync(template, out, { recursive: true, filter: (src) => !skip.has(path.relative(template, src).replaceAll('\\', '/')) });
fs.renameSync(path.join(out, 'gitignore'), path.join(out, '.gitignore'));

const title = o.title ?? o.command;
const env = o.command.toUpperCase().replaceAll('-', '_');
const edit = (file, f) => { const p = path.join(out, file); fs.writeFileSync(p, f(fs.readFileSync(p, 'utf8'))); };
const js = (s) => `'${s.replace(/[\\']/g, '\\$&')}'`;
// Drops a "--- feature" section of product.js: from its heading to the next one, or the end of the object.
const cut = (s, feature) => s.replace(new RegExp(`\\n  // --- [^\\n]*\\(features/${feature}\\.js\\) ---\\n[^]*?(?=\\n  // --- |\\n};)`), '');

edit('src/product.js', (s) => dropped.reduce(cut, s)
  .replace("command: 'acme', ", `command: ${js(o.command)}, `).replace("title: 'Acme'", () => `title: ${js(title)}`)
  .replace("'acme/acme-releases'", js(o.repo)).replace("env: 'ACME', ", `env: ${js(env)}, `).replace('ACME_TOKEN, ACME_REPO, ACME_HOME', `${env}_TOKEN, ${env}_REPO, ${env}_HOME`)
  .replace('`acme run`', `\`${o.command} run\``)
  // release.mjs reads services even for firmware-only products.
  .replace(/\n};\n$/, features.includes('npm') ? '\n};\n' : '\n  services: [],\n};\n'));
edit('release.config.mjs', (s) => s.replace("'acme/acme-releases'", js(o.repo)));
edit('src/features/index.js', () => `// Each feature adds commands, options, menu items and status rows.\n${features.map((f) => `import ${f} from './${f}.js';`).join('\n')}\n\nexport default [${features.join(', ')}];\n`);
edit('package.json', (s) => {
  const p = JSON.parse(s);
  p.name = `${o.command}-cli`;
  p.description = `Installs and updates ${title} from GitHub Releases`;
  p.bin = { [o.command]: 'bin/cli.js' };
  if (!features.includes('firmware')) delete p.dependencies.serialport;
  return `${JSON.stringify(p, null, 2)}\n`;
});
console.log(`Created ${out} (${features.join(' + ')}).
Next:
  1. src/product.js        describe the product
  2. release.config.mjs    describe what a release contains
  3. npm install && npm test`);
