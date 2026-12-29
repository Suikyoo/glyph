#!/usr/bin/env node
// Draws a product's name in runes, hidden in falling characters and shown by a passing wave, as an animated SVG for a README.
//   node readme-banner.mjs --word ACME [--color #4fe07f] [--out ./assets] [--readme ./README.md]
// It is the picture that src/rain.js draws in the terminal. With --readme, a banner this script made earlier is replaced there.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { layout, shadesOf, HEIGHT, WAVE } from '../assets/template/src/rain.js';

const { values: o } = parseArgs({ options: { word: { type: 'string' }, color: { type: 'string', default: '#4fe07f' }, out: { type: 'string', default: 'assets' }, readme: { type: 'string' } } });
const fail = (m) => { console.error(m); process.exit(1); };
if (!o.word?.trim()) fail('Needed: --word NAME [--color #rrggbb] [--out FOLDER] [--readme FILE]');
const W = 880, H = 231, P = 8, RH = 10, COLS = W / P, ROWS = Math.ceil(H / RH), BG = '#060a08';
let art, shades;
try { art = layout(o.word.trim()); shades = shadesOf(o.color); } catch (e) { fail(e.message); }
if (art.width > COLS - 8) fail(`"${o.word}" is too long: about 12 letters fit. Use a short form of the name.`);

const n = (v) => +v.toFixed(2), css = [];
let seed = 11;       // the same picture on every run
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = (set) => set[Math.floor(rand() * set.length)];

// Elder Futhark as strokes on a 10 x 18 grid, as few computers have a font for it. Thin ones leave holes in a letter, so they stay out.
const RUNES = ['M0 1L10 17M10 1L0 17', 'M9 5V0L5 4.5L1 0V18L5 13.5L9 18V13', 'M1 0V18M9 0V18M1 6L9 12', 'M2 18V0M2 8L9 2M2 14L9 8', 'M1 18V0L9 6V18', 'M2 0V18M2 4L8 9L2 14',
  'M2 18V0L9 5M2 7L9 12', 'M2 18V0L8 4.5L2 9L9 18', 'M2 0V18L8 13.5L2 9L8 4.5L2 0', 'M0 18L8 7L5 2L2 7L10 18', 'M5 0V18M0 1L5 8L10 1', 'M8 0L2 6L8 11L2 18', 'M0 16V2L10 16V2L0 16'];
const rune = (x, y, k) => pick(RUNES).replace(/([MLV])([\d.]+)(?: ([\d.]+))?/g, (_, c, a, b) => (c === 'V' ? `V${n(y + a * k)}` : `${c}${n(x + a * k)} ${n(y + b * k)}`));

// The characters stand still and the light moves: each column has a cover with a gap in it, stepping down one row at a time.
const rain = Array.from({ length: ROWS }, (_, y) => `<text x="0" y="${y * RH + 8}" textLength="${W}" fill="${shades[0]}">${Array.from({ length: COLS }, () => pick('0123456789abcdefhkmnrstuvxzABCDEFGHJKLNPRSTUVXYZ+*=?!$%#:;/|{}[]')).join('')}</text>`);
for (let x = 0; x < COLS; x++) {
  const tail = 8 + Math.floor(rand() * 9), steps = ROWS + tail + 1 + Math.floor(rand() * 9), secs = steps * (0.17 + rand() * 0.2);
  const cover = (steps + ROWS) * RH, left = n(x * P - 0.3), w = P + 0.6;
  css.push(`@keyframes c${x}{to{transform:translateY(${steps * RH}px)}}.c${x}{animation:c${x} ${n(secs)}s steps(${steps}) infinite -${n(rand() * secs)}s}`);
  // The attribute is the still picture for people who turned motion off; the animation overrides it.
  rain.push(`<g class="c${x}" transform="translate(0 ${Math.floor(rand() * steps) * RH})"><path d="M${left} ${-(tail + 1) * RH - cover}h${w}v${cover + 0.5}h-${w}zM${left} 0h${w}v${cover}h-${w}z" fill="${BG}"/><rect x="${left}" y="${-(tail + 1) * RH}" width="${w}" height="${tail * RH}" fill="url(#f)"/><path d="${rune(x * P + 1.7, -9.2, 0.46)}" fill="none" stroke="${shades[6]}" stroke-width="1.3"/></g>`);
}

const WX = Math.round((COLS - art.width) / 2) * P, WY = Math.round((ROWS - HEIGHT) / 2) * RH;
const steps = [[2.5, 6], [6, 5], [12, 4], [27, 3], [36, 2], [46, 0], [95, 2], [97.5, 3]].map(([at, s]) => `${at}%{stroke:${shades[s]}}`).join('');
for (const [name, front] of [['wave', 6], ['spark', 7]]) css.push(`@keyframes ${name}{0%,100%{stroke:${shades[front]}}${steps}}`);
css.push('@keyframes on{50%,100%{opacity:0}}@keyframes off{50%,100%{opacity:1}}');
for (let i = 0; i < 5; i++) { const t = n(2.1 + i * 0.7); css.push(`.a${i}{animation:on ${t}s step-end infinite}.b${i}{opacity:0;animation:off ${t}s step-end infinite}`); }
let clear = '';
const word = art.cells.map(([cx, cy], i) => {
  const x = WX + cx * P, y = WY + cy * RH, draw = (c) => `<path${c} d="${rune(x + 1.6, y + 0.9, 0.47)}"/>`, turns = rand() < 0.3 ? Math.floor(rand() * 5) : -1;
  clear += `M${x - P} ${y - RH}h${3 * P}v${3 * RH}h-${3 * P}z`;
  css.push(`.l${i}{animation:${rand() < 0.16 ? 'spark' : 'wave'} ${WAVE}s step-end infinite -${n(2 * WAVE - (cx / art.width) * (WAVE - 0.3) - rand() * 0.22)}s}`);
  return `<g class="l${i}">${turns < 0 ? draw('') : draw(` class="a${turns}"`) + draw(` class="b${turns}"`)}</g>`;
}).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${o.word}">
<style>text{font:700 9.5px ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace;white-space:pre}
${css.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BG}"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></linearGradient>
<clipPath id="k"><rect width="${W}" height="${H}" rx="12"/></clipPath>
<g clip-path="url(#k)"><rect width="${W}" height="${H}" fill="${BG}"/>${rain.join('\n')}
<path d="${clear}" fill="${BG}"/><g fill="none" stroke="${shades[4]}" stroke-width="1.7" stroke-miterlimit="1.5">${word}</g></g>
</svg>
`;

// GitHub serves an old image under the same address for minutes, so every drawing gets its own file name. The one before it is kept,
// because the old page is still served for a moment too.
const name = `banner-${createHash('sha256').update(svg).digest('hex').slice(0, 8)}.svg`, ours = /banner-[0-9a-f]{8}\.svg/;
fs.mkdirSync(o.out, { recursive: true });
fs.writeFileSync(path.join(o.out, name), svg);
console.log(`${path.join(o.out, name)}: ${(svg.length / 1024).toFixed(0)} KB`);
const link = o.readme ? path.relative(path.dirname(path.resolve(o.readme)), path.resolve(o.out, name)).replaceAll('\\', '/') : `${o.out.replaceAll('\\', '/')}/${name}`;
const page = o.readme ? fs.readFileSync(o.readme, 'utf8') : '', shown = page.match(ours)?.[0];
if (shown) {
  fs.writeFileSync(o.readme, page.replace(new RegExp(`[^"(\\s]*${shown.replace('.', '\\.')}`), link));
  for (const f of fs.readdirSync(o.out)) if (new RegExp(`^${ours.source}$`).test(f) && f !== name && f !== shown) fs.rmSync(path.join(o.out, f));
  console.log(`${o.readme} now shows it.`);
} else console.log(`Put this in the README:\n<p align="center"><img src="${link}" width="820" alt="${o.word}"></p>`);
