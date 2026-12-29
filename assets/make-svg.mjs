// Draws glyph.svg, the animation in the README: node assets/make-svg.mjs
// It acts out a session with an installer made from the template, using the template's own wording.
import fs from 'node:fs';

const T = 13.5;                                 // seconds per loop
const W = 880, CH = 8.7, LH = 21, X = 34;      // width, character width, line height, left margin
const C = { bg: '#0a0f0c', text: '#dfeae2', muted: '#86988c', accent: '#4fe07f', ok: '#4fe07f', line: '#26352b', rain: '#1f9d4d', head: '#eafff0', cell: '#0f2a19' };
const css = [], body = [];
const pct = (s) => `${+(Math.min(Math.max(s / T, 0), 1) * 100).toFixed(3)}%`;
const n = (v) => +v.toFixed(2);
let ids = 0;

// Visible during the given [from, to] spans only. `first` marks what a still picture shows.
function during(spans, first = false) {
  const id = `v${ids++}`;
  const at = [[0, spans.some(([a]) => a === 0) ? 1 : 0]];
  for (const [a, b] of spans) { if (a > 0) at.push([a, 1]); if (b < T) at.push([b, 0]); }
  css.push(`@keyframes ${id}{${at.map(([s, o]) => `${pct(s)}{opacity:${o}}`).join('')}${`100%{opacity:${at.at(-1)[1]}}`}}.${id}{opacity:${first ? 1 : 0};animation:${id} ${T}s step-end infinite}`);
  return id;
}

// textLength pins the width, so every machine's monospace font lines up the same way.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const text = (col, y, s, color = C.text, bold = false) =>
  `<text x="${n(X + col * CH)}" y="${n(y)}" fill="${color}"${bold ? ' font-weight="700"' : ''} textLength="${n(s.length * CH)}" lengthAdjust="spacingAndGlyphs">${esc(s)}</text>`;
const pointer = (y) => `<path d="M${X + 1} ${y - 10}l5 5.2l-5 5.2" fill="none" stroke="${C.accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;

// ---- the word, in dots ----
const FONT = { G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'] };
const P = 11.6, COLS = 74, TOP = 38, LEFT = X + 6 - 2 * P;
const FULL = 520, ROWS = Math.ceil(FULL / P), R0 = 2;                 // rows of rain; the word starts at row R0
const cellX = (c) => LEFT + c * P, cellY = (row) => TOP + (row - R0) * P;     // centres
const GO = 4.9, START = 5.3, END = 9.8;       // confirmed, progress starts, progress ends

// Same picture on every run: a fixed sequence instead of Math.random.
let seed = 11; const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (set) => set[Math.floor(rand() * set.length)];
const word = new Map();
[...'GLYPH'].forEach((ch, i) => FONT[ch].forEach((bits, y) => [...bits].forEach((on, x) => on === '1' && word.set(`${2 + i * 7 + x},${R0 + y}`, 0))));
// Plain ASCII, as cmatrix does: every machine has it at the same width. The word gets the heavier characters.
const grid = Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => pick(word.has(`${x},${y}`) ? '#@%8BMWRQ' : '0123456789abcdefhkmnrstuvxzABCDEFGHJKLNPRSTUVXYZ+*=?!$%#:;/|{}[]')));

// Rain as cmatrix draws it: the characters stand still and the light moves. Each column has a cover with a gap in it, stepping down one
// row at a time; the gap fades out upwards and has a bright character at its lower end.
const TAIL = 15 * P, FAR = ROWS * P + 20;
const rain = grid.map((row, y) => `<text x="${n(cellX(0) - P / 2)}" y="${n(cellY(y) + 4.4)}" textLength="${n(COLS * P)}" fill="${C.rain}">${row.join('')}</text>`);
css.push('.r text,.w text{font-size:13px;font-weight:700}.w text{text-anchor:middle}');
const hits = [];                               // per column: when the light reaches the word's rows, pass by pass
for (let x = 0; x < COLS; x++) {
  const steps = ROWS + 18, passes = [];
  // Speeds and starts differ widely, or the streams bunch up into waves.
  for (let at = GO + rand() * 1.3, dur; at < END - 0.3; at += dur + 0.02 + rand() * 0.3) passes.push([at, dur = 0.9 + rand() * 1.1]);
  hits.push((row) => passes.map(([at, dur]) => at + ((row + 3) / steps) * dur));
  const y0 = cellY(-3), end = n(steps * P);
  css.push(`@keyframes c${x}{0%{transform:none}${passes.map(([at, dur]) => `${pct(at)}{transform:none;animation-timing-function:steps(${steps})}${pct(at + dur)}{transform:translateY(${end}px);animation-timing-function:step-end}${pct(at + dur + 0.01)}{transform:none}`).join('')}100%{transform:none}}.c${x}{animation:c${x} ${T}s linear infinite}`);
  const left = n(cellX(x) - P / 2 - 0.3), w = n(P + 0.6);
  rain.push(`<g class="c${x}"><path d="M${left} ${n(y0 - TAIL - FAR)}h${w}v${n(FAR + 0.5)}h-${w}zM${left} ${n(y0 - P / 2)}h${w}v${n(FAR + P)}h-${w}z" fill="${C.bg}"/><rect x="${left}" y="${n(y0 - TAIL)}" width="${w}" height="${n(TAIL - P / 2)}" fill="url(#f)"/><text x="${n(cellX(x))}" y="${n(y0 + 4.4)}" text-anchor="middle" fill="${C.head}">${pick('0123456789ABCDEFHKNRSTXZ#$%*+')}</text></g>`);
}
body.push(`<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg}"/><stop offset="1" stop-color="${C.bg}" stop-opacity="0"/></linearGradient>
<g class="r ${during([[GO, END + 1.9]])}">${rain.join('')}</g>`);

// The word: washed away by the first pass over each column, then caught again one character at a time, roughly from left to right.
const cells = [];
let id = 0;
for (const key of word.keys()) {
  const [x, y] = key.split(',').map(Number);
  const due = START + (END - START) * (0.25 + ((x - 2) / 32) * 0.6 + rand() * 0.3), lights = hits[x](y);
  const off = lights[0], on = lights.findLast((t, k) => k > 0 && t <= due) ?? lights[1], name = `w${id++}`;
  css.push(`@keyframes ${name}{0%,${pct(off)}{opacity:1;fill:${C.accent}}${pct(off + 0.01)},${pct(on)}{opacity:0;fill:${C.head}}${pct(on + 0.01)},${pct(on + 0.12)}{opacity:1;fill:${C.head}}${pct(on + 0.6)},100%{opacity:1;fill:${C.accent}}}.${name}{animation:${name} ${T}s linear infinite}`);
  cells.push(`<g class="${name}" fill="${C.accent}"><rect x="${n(cellX(x) - P / 2)}" y="${n(cellY(y) - P / 2)}" width="${P}" height="${P}" fill="${C.cell}"/><text x="${n(cellX(x))}" y="${n(cellY(y) + 4.4)}">${grid[y][x]}</text></g>`);
}
body.push(`<g class="w">${cells.join('')}</g>`);
const plate = (x, y, w, h, o = 1) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="3" fill="${C.bg}" fill-opacity="${o}"/>`;

// ---- the installer ----
const HEAD = TOP + 7 * P + 26;
const right = 'acme/acme-releases · CLI 0.1.0';
body.push(plate(X - 6, HEAD - 16, 4 * CH + 12, 23), plate(W - X - right.length * CH - 6, HEAD - 16, right.length * CH + 12, 23), `<path d="M${X} ${n(HEAD + 12)}H${W - X}" stroke="${C.line}"/>`, text(0, HEAD, 'Acme', C.accent, true));
body.push(text((W - 2 * X) / CH - right.length, HEAD, right, C.muted));
const line = (i) => HEAD + 40 + i * LH;
const scene = (spans, first, parts) => body.push(`<g class="${during(spans, first)}">${parts.join('')}</g>`);
const FOOT = line(13.9);
const keys = (s) => text(0, FOOT, s, C.muted);

// options: [label, hint]; steps: [[time, index], ...] moves of the pointer
function choices(top, options, steps, until, headings = {}) {
  const out = [];
  let row = top;
  const rows = options.map((o, i) => { if (headings[i]) { if (i) row += 0.35; out.push(text(0, line(row), headings[i], C.muted)); row++; } return row++; });
  options.forEach(([label, hint], i) => {
    const y = line(rows[i]), words = `${i + 1}. ${label}`;
    out.push(text(2, y, words), hint ? text(4 + words.length, y, hint, C.muted) : '');
    const spans = steps.flatMap(([at, idx], k) => (idx === i ? [[at, steps[k + 1]?.[0] ?? until]] : []));
    if (spans.length) out.push(`<g class="${during(spans, steps[0][0] === 0 && steps[0][1] === i)}">${pointer(y)}<rect x="${n(X + 2 * CH - 2)}" y="${y - 15}" width="${n(words.length * CH + 4)}" height="20" fill="${C.bg}"/>${text(2, y, words, C.accent, true)}</g>`);
  });
  return out;
}
const SELECT = '↑↓ move · Enter choose · Esc back · Ctrl+C quit';
const MENU = [['Install or update the application', 'keeps its data and settings'], ['Change settings', 'dashboard port'], ['Flash a board'], ['Write site settings to a board', 'firmware untouched'], ['Serial console'], ['Change GitHub token'], ['Quit']];
const heads = { 0: 'Application', 2: 'Boards', 5: 'Installer' };
const DONE = 10.2;
// The closing menu is the opening one, so the loop has no visible seam.
scene([[0, 1.8], [DONE, T]], true, [plate(X - 8, line(0) - 18, 68 * CH + 16, FOOT - line(0) + 26, 0.93), text(0, line(1.4), 'What do you want to do?', C.text, true), keys(SELECT)]);
scene([[0, 1.8], [DONE, T]], true, choices(2.5, MENU, [[0, 0], [0.9, 1], [1.15, 2], [1.8, -1], [DONE, 0]], T, heads));
scene([[DONE, T - 0.4]], false, [`<path d="M${X + 1} ${line(0) - 5}l3.4 3.6l6-8" fill="none" stroke="${C.ok}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  text(2, line(0), 'Flashed. Press RESET if the board does not restart by itself.', C.ok)]);
const ask = (a, b, trail, title, options, steps) => scene([[a, b]], false, [text(0, line(0), trail, C.muted), text(0, line(1.5), title, C.text, true), ...choices(2.6, options, steps, b), keys(SELECT)]);
ask(1.8, 2.9, 'Flash a board › v1.2.0', 'Which device?', [['Main board'], ['Sensor board']], [[1.8, 0], [2.4, 1]]);
ask(2.9, 3.9, 'Flash a board › v1.2.0 › Sensor board', 'Settings saved on the board', [['Keep them', 'for updates; a new board has none yet'], ['Replace with site settings', 'for a new or moved board'], ['Erase', 'back to firmware defaults']], [[2.9, 0]]);
ask(3.9, GO, 'Flash a board › v1.2.0 › Sensor board › Keep them › COM7', 'Flash Sensor board from v1.2.0 to COM7, keep saved settings?', [['Go'], ['Cancel']], [[3.9, 0]]);

const BAR = 44 * CH;
css.push(`@keyframes bar{0%,${pct(START)}{transform:scaleX(0)}${pct(END)},100%{transform:scaleX(1)}}.bar{transform-origin:${X}px 0;animation:bar ${T}s linear infinite}`);
const y = line(2.7), work = [plate(X - 8, line(0) - 18, 57 * CH + 16, 10.2 * LH, 0.93), plate(X - 8, FOOT - 17, 25 * CH + 16, 25, 0.93), text(0, line(0), 'Flash a board › v1.2.0 › Sensor board › Keep them › COM7', C.muted), text(0, line(1.5), 'Flashing: do not unplug the board', C.text, true),
  `<path d="M${X} ${y - 5}h${n(BAR)}" stroke="${C.line}" stroke-width="1.5"/><rect class="bar" x="${X}" y="${y - 7}" width="${n(BAR)}" height="4" fill="${C.accent}"/>`];
for (let p = 0; p <= 100; p += 5) {
  const at = (v) => START + (v / 100) * (END - START);
  work.push(`<g class="${during([[p ? at(p) : GO, p === 100 ? DONE : at(p + 5)]])}">${text(46, y, `${p}%`)}</g>`);
}
[[5.1, 'Sensor board from v1.2.0'], [5.4, 'Connected to ESP32-C3 on COM7'], [5.8, 'Writing at 0x00000000'], [6.8, 'Hash of data verified.'], [7.1, 'Writing at 0x0000e000'], [9.8, 'Hash of data verified.']]
  .forEach(([at, s], i) => work.push(`<g class="${during([[at, DONE]])}">${text(0, line(4 + i), s, C.muted)}</g>`));
work.push(keys('Please wait · Ctrl+C quit'));
scene([[GO, DONE]], false, work);

const H = Math.round(FOOT + 26);
fs.writeFileSync(new URL('./glyph.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="An installer made with Glyph flashes a board while the word GLYPH forms in falling characters">
<style>text{font:14.4px ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace;white-space:pre}
${css.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<clipPath id="k"><rect width="${W}" height="${H}" rx="12"/></clipPath>
<g clip-path="url(#k)"><rect width="${W}" height="${H}" fill="${C.bg}"/>
${body.join('\n')}</g>
</svg>
`);
console.log(`glyph.svg: ${W} x ${H}, ${(fs.statSync(new URL('./glyph.svg', import.meta.url)).size / 1024).toFixed(0)} KB`);
