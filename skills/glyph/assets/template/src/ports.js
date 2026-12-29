import product from './product.js';
import { env } from './paths.js';

// Espressif native USB (303a) and the usual USB-UART bridges: CP210x, CH340, FTDI. Listed first; everything is offered.
const LIKELY = new Set(['303a', '10c4', '1a86', '0403']);

export const permissionHint = (platform = process.platform) => platform === 'linux'
  ? 'If a connected board is missing, add yourself to the serial group and log in again: sudo usermod -aG dialout $USER (uucp on Arch).'
  : 'Plug the board in with a data cable; some cables only charge.';

// macOS lists each device as /dev/tty.* and /dev/cu.*. The tty one can block on open, so show the cu one, once.
export function tidyPorts(all, platform = process.platform) {
  const byPath = new Map();
  for (const p of all) {
    const at = platform === 'darwin' ? p.path.replace(/^\/dev\/tty\./, '/dev/cu.') : p.path;
    const known = Object.fromEntries(Object.entries(p).filter(([, v]) => v));
    byPath.set(at, { ...known, ...byPath.get(at), path: at });
  }
  return [...byPath.values()].map((p) => ({
    path: p.path,
    label: [p.path, p.manufacturer, p.vendorId && `${p.vendorId}:${p.productId}`].filter(Boolean).join('  '),
    likely: LIKELY.has((p.vendorId ?? '').toLowerCase()),
  })).sort((a, b) => b.likely - a.likely || a.path.localeCompare(b.path, undefined, { numeric: true }));
}

// serialport is a native module: loading it only when needed keeps every other command working without it.
const serialport = async () => (await import('serialport')).SerialPort;

export async function listPorts() {
  const fake = env('PORTS_JSON');      // tests
  return tidyPorts(fake ? JSON.parse(fake) : await (await serialport()).list());
}

export async function openSerial(path, { onData, onError }) {
  const SerialPort = await serialport();
  const port = new SerialPort({ path, baudRate: product.firmware.baudRate, autoOpen: false });
  await new Promise((ok, no) => port.open((e) => (e ? no(e) : ok())));
  port.setEncoding('utf8');
  port.on('data', onData);
  port.on('error', onError);
  port.on('close', (e) => e?.disconnected && onError(new Error('The board was disconnected.')));
  return { write: (s) => port.write(s), close: () => port.isOpen && port.close() };
}
