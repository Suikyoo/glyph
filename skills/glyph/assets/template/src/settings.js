// Site settings: validated against product.firmware.settings, saved as named profiles, turned into an NVS image.
import fs from 'node:fs';
import path from 'node:path';
import product from './product.js';
import { configDir, dataDir, readJson, writeJson } from './paths.js';
import { lanAddress } from './lan.js';
import { buildNvs } from './nvs.js';

const schema = product.firmware?.settings;
const dir = path.join(configDir, 'profiles');

export function checkField(f, v) {
  if (f.type === 'bool') return typeof v === 'boolean' ? '' : 'must be true or false';
  if (typeof v !== 'string' || v.includes('\0')) return 'must be text';
  if (f.required && !v) return 'is required';
  if (Buffer.byteLength(v) > f.max) return `is too long (${Buffer.byteLength(v)} bytes; the board holds ${f.max})`;
  return f.check?.(v) ?? '';
}

// Reports every problem at once, and rejects unknown keys, since a typo would otherwise be silently ignored.
// Fields left out get their default here, or the firmware's own default when none is listed.
export function parse(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Site settings must be a JSON object.');
  const problems = Object.keys(obj).filter((k) => !schema.fields.some((f) => f.key === k)).map((k) => `unknown setting "${k}"`);
  const items = [];
  for (const f of schema.fields) {
    const v = obj[f.key] ?? f.default;
    if (v === undefined && !f.required) continue;
    const error = checkField(f, v ?? (f.type === 'bool' ? undefined : ''));
    if (error) problems.push(`"${f.key}" ${error}`);
    else items.push(f.type === 'bool' ? { key: f.key, type: 'u8', value: v ? 1 : 0 } : { key: f.key, type: 'string', value: v });
  }
  if (problems.length) throw new Error(`Invalid site settings:\n  - ${problems.join('\n  - ')}`);
  return items;
}
export const suggest = (f) => f.suggest?.({ address: lanAddress(), settings: readJson(path.join(dataDir, 'settings.json'), {}) }) ?? '';
export const nvsImage = (items) => buildNvs(schema.namespace, items, schema.region.size);
export const template = () => Object.fromEntries(schema.fields.map((f) => [f.key, f.example ?? f.default ?? '']));

export const checkName = (n) => (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n) ? '' : 'Use letters, digits, ".", "_" or "-".');
const fileOf = (n) => { const e = checkName(n); if (e) throw new Error(`Profile name "${n}": ${e}`); return path.join(dir, `${n}.json`); };
export const listProfiles = () => { try { return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(); } catch { return []; } };
export function saveProfile(name, obj) { parse(obj); const f = fileOf(name); writeJson(f, obj); return f; }
export function deleteProfile(name) { if (!listProfiles().includes(name)) throw new Error(`No profile named "${name}".`); fs.rmSync(fileOf(name)); }

// A path or a profile name. Only something that looks like a path is read as one, so "production" can never
// silently pick up ./production.
export function read(ref) {
  const isPath = /[\\/]/.test(ref) || /\.json$/i.test(ref);
  const file = isPath ? path.resolve(ref) : fileOf(ref);
  if (!fs.existsSync(file)) throw new Error(isPath ? `${file} does not exist.` : `No profile named "${ref}". Saved: ${listProfiles().join(', ') || 'none'}.`);
  try { return readJson(file); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
}
export const load = (ref) => parse(read(ref));
