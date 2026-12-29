import os from 'node:os';

// A LAN address other machines can use; virtual adapters (WSL, Docker, VPN) are the last resort.
export function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    list.filter((i) => !i.internal && i.family === 'IPv4').map((i) => ({ name, address: i.address })));
  return (all.find((i) => /^(wi-?fi|wlan|wl|ethernet|eth\d|en[opsx\d])/i.test(i.name)) ?? all[0])?.address ?? '127.0.0.1';
}
