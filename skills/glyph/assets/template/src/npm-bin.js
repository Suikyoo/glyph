import fs from 'node:fs';
import path from 'node:path';

// How to start npm without a shell: [command, ...first arguments]. On Windows "npm" is a .cmd file, which
// spawn refuses to run directly, so npm's own script is run with the current Node instead.
export function npmCommand() {
  const bin = path.dirname(process.execPath);
  const script = [
    path.basename(process.env.npm_execpath || '') === 'npm-cli.js' && process.env.npm_execpath,   // not pnpm's or yarn's
    path.join(bin, 'node_modules/npm/bin/npm-cli.js'),              // Windows
    path.join(bin, '../lib/node_modules/npm/bin/npm-cli.js'),       // nodejs.org installer, nvm, fnm
  ].find((f) => f && fs.existsSync(f));
  if (script) return [process.execPath, script];
  if (process.platform === 'win32') throw new Error('npm was not found beside Node. Reinstall Node.js from nodejs.org.');
  return ['npm'];
}

// The environment for npm and for the installed app: without our GitHub token (dependencies' install scripts
// and the app have no use for it) and without settings leaking in from the npx/npm that started this CLI.
export function cleanEnv(prefix) {
  const drop = new RegExp(`^(${prefix}_TOKEN|GH_TOKEN|GITHUB_TOKEN|npm_(lifecycle|package|command|execpath|node_execpath).*|npm_config_(global|prefix|local_prefix|global_prefix|package|call|user_agent))$`, 'i');
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !drop.test(k)));
}
