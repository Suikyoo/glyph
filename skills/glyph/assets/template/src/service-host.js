// Runs one installed service in the background and gives the CLI a private way to check and stop it.
//   node service-host.js <state file> <entry module>       (key in SERVICE_KEY)
// The entry may export `start()` returning an async stop function, or simply be a script that handles SIGTERM.
// A control endpoint is used because Windows has no SIGTERM: killing the process there would skip its cleanup.
import http from 'node:http';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const [stateFile, entry] = process.argv.slice(2);
const key = process.env.SERVICE_KEY;
delete process.env.SERVICE_KEY;

const mod = await import(pathToFileURL(entry));
const stop = typeof mod.start === 'function' ? await mod.start() : undefined;

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 9000).unref();       // a hung cleanup must not make the service unstoppable
  if (stop) { try { await stop(); } finally { process.exit(0); } }
  if (!process.emit('SIGTERM')) process.exit(0);         // otherwise the app's own handler ends the process
}
if (stop) { process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown); }

const control = http.createServer((req, res) => {
  if (req.headers.authorization !== `Bearer ${key}`) return res.writeHead(403).end();
  if (req.method === 'POST' && req.url === '/stop') { res.writeHead(202).end(); setImmediate(shutdown); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ pid: process.pid }));
});
control.listen(0, '127.0.0.1', () => {
  fs.writeFileSync(stateFile, JSON.stringify({ key, pid: process.pid, port: control.address().port }), { mode: 0o600 });
  control.unref();                                       // the app, not this endpoint, keeps the process alive
});
