import path from 'node:path';
import product from './product.js';
import { configDir, env, readJson, writeJson } from './paths.js';

export const configPath = path.join(configDir, 'config.json');
const stored = () => readJson(configPath, {});

// The environment wins over the stored values but is never written to disk.
export function loadConfig() {
  const c = { repo: product.repo, ...stored() };
  if (env('REPO')) c.repo = env('REPO');
  if (env('TOKEN')) c.token = env('TOKEN');
  return c;
}

export function saveConfig(patch) {
  writeJson(configPath, { ...stored(), ...patch });
  return loadConfig();
}
