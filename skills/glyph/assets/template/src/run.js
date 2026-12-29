import { spawn } from 'node:child_process';

const running = new Set();
process.on('exit', () => running.forEach((p) => p.kill()));   // an aborted CLI must not leave esptool or npm behind

// Run a program and stream each output line (stdout and stderr; \r progress counts as lines) to onLine.
export function run(cmd, args, { onLine = () => {}, env = process.env, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    running.add(p);
    let buf = '';
    const feed = (d) => {
      buf += d;
      const parts = buf.split(/\r\n|\n|\r/);
      buf = parts.pop();
      parts.filter(Boolean).forEach((l) => onLine(l));
    };
    for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', feed);
    p.on('error', (e) => { running.delete(p); reject(e); });
    p.on('close', (code) => { running.delete(p); if (buf) onLine(buf); resolve(code ?? 1); });
  });
}
