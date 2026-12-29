import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import mqtt from 'mqtt';
import { TOPIC, parse } from '@gh/shared';

const DB = path.join(import.meta.dirname, '../data/readings.jsonl');
fs.mkdirSync(path.dirname(DB), { recursive: true });
const PUBLIC = path.join(import.meta.dirname, '../../web/dist');
const client = mqtt.connect(process.env.MQTT_URL ?? 'mqtt://localhost:1883');
client.on('connect', () => client.subscribe(TOPIC));
client.on('message', (_t, b) => fs.appendFileSync(DB, JSON.stringify(parse(b)) + '\n'));

http.createServer((req, res) => {
  if (req.url === '/api/readings') {
    const rows = fs.existsSync(DB) ? fs.readFileSync(DB, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(rows.slice(-200)));
  }
  res.writeHead(200, { 'content-type': 'text/html' }).end(fs.readFileSync(path.join(PUBLIC, 'index.html')));
}).listen(Number(process.env.PORT ?? 3000));
