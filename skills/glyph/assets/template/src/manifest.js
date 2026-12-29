// manifest.json is the contract between scripts/release.mjs and every CLI already in the field.
// Add optional fields freely; raise SCHEMA only for changes an older CLI must refuse.
export const SCHEMA = 1;

// Names become file names on the user's disk, so no separators and no leading dots.
export const safeName = (n) => typeof n === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n);

export function validateManifest(m) {
  if (!m || typeof m !== 'object') throw new Error('The release manifest is not valid.');
  if (m.schema !== SCHEMA) throw new Error(`This release uses manifest format ${m.schema}; this CLI understands ${SCHEMA}. Install the newer CLI.`);
  if (typeof m.version !== 'string' || !Array.isArray(m.artifacts)) throw new Error('The release manifest is incomplete.');
  const seen = new Set();
  for (const a of m.artifacts) {
    const bad = !safeName(a?.id) ? 'id' : seen.has(a.id) ? 'id (duplicate)' : !safeName(a.file) ? 'file'
      : !(Number.isSafeInteger(a.bytes) && a.bytes > 0) ? 'bytes' : !/^[a-f0-9]{64}$/.test(a.sha256) ? 'sha256' : '';
    if (bad) throw new Error(`The release manifest has an invalid ${bad} for "${a?.id}". Ask the maintainer to republish it.`);
    seen.add(a.id);
  }
  return m;
}

// Kinds this CLI does not know are ignored, so new ones can ship without breaking old CLIs.
export const ofKind = (manifest, kind) => manifest.artifacts.filter((a) => a.kind === kind);

const semver = (v) => /^v?(\d+)\.(\d+)\.(\d+)/.exec(v)?.slice(1).map(Number);
export function isNewer(a, b) {
  const x = semver(a), y = semver(b);
  if (!x || !y) return false;
  const i = [0, 1, 2].find((n) => x[n] !== y[n]);
  return i !== undefined && x[i] > y[i];
}
