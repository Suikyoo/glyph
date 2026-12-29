// Draws glyph.svg, the animation in the README: node assets/make-svg.mjs
// It acts out a session with an installer made from the template, using the template's own wording.
import fs from 'node:fs';

const T = 13.5;                                 // seconds per loop
const W = 880, CH = 8.7, LH = 21, X = 34;      // width, character width, line height, left margin
const C = { bg: '#0a0f0c', text: '#dfeae2', muted: '#86988c', accent: '#4fe07f', ok: '#4fe07f', line: '#26352b', rain: '#167a3b', head: '#d5ffe2', band: '#060a08' };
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

// ---- the header: the word, with slow rain behind it ----
const GO = 4.9, START = 5.3, END = 9.8;       // confirmed, progress starts, progress ends
const BAND = 231;                              // height of the header

// Same picture on every run: a fixed sequence instead of Math.random.
let seed = 11; const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (set) => set[Math.floor(rand() * set.length)];

// Elder Futhark, as strokes on a 10 x 18 grid: few computers have a font for it.
const RUNES = { G: 'M0 1L10 17M10 1L0 17', L: 'M2 18V0L9 7', Y: 'M6 0L1 5.5L6 11M4 7L9 12.5L4 18', P: 'M9 5V0L5 4.5L1 0V18L5 13.5L9 18V13', H: 'M1 0V18M9 0V18M1 6L9 12',
  F: 'M2 18V0M2 8L9 2M2 14L9 8', U: 'M1 18V0L9 6V18', TH: 'M2 0V18M2 4L8 9L2 14', A: 'M2 18V0L9 5M2 7L9 12', R: 'M2 18V0L8 4.5L2 9L9 18', K: 'M8 2L2 9L8 16', T: 'M5 18V0M0 5L5 0L10 5',
  B: 'M2 0V18L8 13.5L2 9L8 4.5L2 0', NG: 'M5 3L10 9L5 15L0 9Z', O: 'M0 18L8 7L5 2L2 7L10 18', Z: 'M5 0V18M0 1L5 8L10 1', S: 'M8 0L2 6L8 11L2 18', D: 'M0 16V2L10 16V2L0 16' };
const rune = (name, x, y, k) => RUNES[name].replace(/([MLVH])([\d.]+)(?: ([\d.]+))?/g, (_, c, a, b) => (c === 'V' ? `V${n(y + a * k)}` : `${c}${n(x + a * k)} ${n(y + b * k)}`));

// Rain as cmatrix draws it: the characters stand still and the light moves. Each column has a cover with a gap in it, stepping down one
// row at a time; the gap fades out upwards and has a bright rune at its lower end.
const P = 9, RH = 11, COLS = Math.ceil(W / P), ROWS = Math.ceil(BAND / RH);
const rain = Array.from({ length: ROWS }, (_, y) => `<text x="0" y="${y * RH + 9}" textLength="${COLS * P}" fill="${C.rain}">${Array.from({ length: COLS }, () => pick('0123456789abcdefhkmnrstuvxzABCDEFGHJKLNPRSTUVXYZ+*=?!$%#:;/|{}[]')).join('')}</text>`);
css.push('.r text{font-size:10.5px;font-weight:700}');
for (let x = 0; x < COLS; x++) {
  const tail = 8 + Math.floor(rand() * 9), steps = ROWS + tail + 1 + Math.floor(rand() * 9), secs = steps * (0.17 + rand() * 0.2);
  const cover = (steps + ROWS) * RH, left = x * P - 0.3, w = P + 0.6;
  // The transform outside the animation is what a still picture shows.
  css.push(`@keyframes c${x}{from{transform:none}to{transform:translateY(${steps * RH}px)}}.c${x}{transform:translateY(${Math.floor(rand() * steps) * RH}px);animation:c${x} ${n(secs)}s steps(${steps}) infinite -${n(rand() * secs)}s}`);
  rain.push(`<g class="c${x}"><path d="M${n(left)} ${-(tail + 1) * RH - cover}h${n(w)}v${cover + 0.5}h-${n(w)}zM${n(left)} 0h${n(w)}v${cover}h-${n(w)}z" fill="${C.band}"/><rect x="${n(left)}" y="${-(tail + 1) * RH}" width="${n(w)}" height="${tail * RH}" fill="url(#f)"/><path d="${rune(pick(Object.keys(RUNES)), x * P + 2, -10, 0.5)}" fill="none" stroke="${C.head}" stroke-width="1.3"/></g>`);
}

// The word in letters cut like runes: diagonals only, meeting in sharp points. Each line of corners is one bent stroke, and each
// stroke is a row of small tiles with a rune on each.
const LETTERS = {
  G: [[[35, 1], [4, 31], [23, 67], [41, 47], [24, 31]]],
  L: [[[17, 0], [4, 47], [35, 67]]],
  Y: [[[39, 0], [9, 68]], [[2, 2], [22, 32]]],
  P: [[[4, 68], [15, 1], [40, 22], [10, 39]]],
  H: [[[3, 0], [9, 34], [3, 68]], [[42, 0], [36, 34], [42, 68]], [[9, 24], [36, 44]]],
};
const HALF = 5.7;                              // half the width of a stroke
// The cut across a stroke at corner k, as half of the cutting edge: along the bisector in a bend, slanted or upright at an end.
function cutAt(line, k) {
  const side = (i) => { const dx = line[i + 1][0] - line[i][0], dy = line[i + 1][1] - line[i][1], len = Math.hypot(dx, dy); return [-dy / len, dx / len]; };
  if (k > 0 && k < line.length - 1) {
    const [a, b] = [side(k - 1), side(k)], x = a[0] + b[0], y = a[1] + b[1], f = 2 * HALF / (x * x + y * y);
    return [x * f, y * f];
  }
  const [x, y] = side(k ? k - 1 : 0);
  if (Math.abs(x) <= Math.abs(y)) return [0, HALF / y];
  const f = HALF / (x - 0.6 * y);
  return [f, -0.6 * f];
}
const GAP = 58, WH = 68, WW = 4 * GAP + 44, WX = Math.round((W - WW) / 2), WY = Math.round((BAND - WH) / 2), TILE = 10.2;
const FLICKER = 5, tiles = [];
[...'GLYPH'].forEach((ch, i) => LETTERS[ch].forEach((line) => line.slice(1).forEach(([x2, y2], j) => {
  const [x1, y1] = line[j], c1 = cutAt(line, j), c2 = cutAt(line, j + 1), ox = WX + i * GAP, oy = WY;
  const count = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / TILE));
  const at = (t) => [ox + x1 + (x2 - x1) * t, oy + y1 + (y2 - y1) * t, c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t];
  for (let k = 0; k < count; k++) {
    const [ax, ay, acx, acy] = at(k / count), [bx, by, bcx, bcy] = at((k + 1) / count), mx = (ax + bx) / 2, my = (ay + by) / 2;
    const draw = () => rune(pick(Object.keys(RUNES)), mx - 2.4, my - 4.3, 0.48);
    // Some tiles change to another rune now and then.
    const crowded = tiles.some((t) => t.rune && Math.abs(t.x + WX - mx) < 6.2 && Math.abs(t.y - my) < 9);       // where strokes meet
    const g = rand() < 0.3 ? Math.floor(rand() * FLICKER) : -1;
    tiles.push({ x: mx - WX, y: my, d: `M${n(ax - acx)} ${n(ay - acy)}L${n(ax + acx)} ${n(ay + acy)}L${n(bx + bcx)} ${n(by + bcy)}L${n(bx - bcx)} ${n(by - bcy)}z`,
      rune: crowded ? '' : g < 0 ? `<path d="${draw()}"/>` : `<path class="a${g}" d="${draw()}"/><path class="b${g}" d="${draw()}"/>` });
  }
})));
css.push('@keyframes on{0%{opacity:1}50%,100%{opacity:0}}@keyframes off{0%{opacity:0}50%,100%{opacity:1}}');
for (let i = 0; i < FLICKER; i++) { const t = n(2.1 + i * 0.7); css.push(`.a${i}{animation:on ${t}s step-end infinite}.b${i}{opacity:0;animation:off ${t}s step-end infinite}`); }
const outline = tiles.map((t) => t.d).join('');
// While the board is being flashed the word goes dark, and its tiles light up one by one together with the progress bar.
const lit = tiles.map((t, i) => {
  const on = Math.min(END, START + 0.1 + (t.x / WW) * (END - START - 0.35) + rand() * 0.35), out = GO + rand() * 0.3;
  css.push(`@keyframes l${i}{0%{opacity:1}${pct(out)}{opacity:0}${pct(on)},100%{opacity:1}}.l${i}{animation:l${i} ${T}s step-end infinite}`);
  return [`<path class="l${i}" d="${t.d}"/>`, t.rune && `<g class="l${i}">${t.rune}</g>`];
});
body.push(`<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.band}"/><stop offset="1" stop-color="${C.band}" stop-opacity="0"/></linearGradient>
<linearGradient id="m" gradientUnits="userSpaceOnUse" x1="0" y1="${WY}" x2="0" y2="${WY + WH}"><stop offset="0" stop-color="${C.head}"/><stop offset=".6" stop-color="#8bf5ae"/><stop offset="1" stop-color="#3fd673"/></linearGradient>
<clipPath id="b"><rect width="${W}" height="${BAND}"/></clipPath>
<g clip-path="url(#b)"><rect width="${W}" height="${BAND}" fill="${C.band}"/><g class="r">${rain.join('')}</g></g>
<path d="${outline}" fill="${C.band}" stroke="${C.band}" stroke-width="22" stroke-linejoin="round"/>
<g fill="none" stroke="#24764a" stroke-width="1.3"><path d="${outline}" fill="#0b2215" stroke="none"/>${tiles.map((t) => t.rune).join('')}</g>
<g fill="none" stroke="url(#m)" stroke-width="1.5"><g fill="#1a6b38" stroke="#1a6b38" stroke-width=".5">${lit.map((l) => l[0]).join('')}</g>${lit.map((l) => l[1]).join('')}</g>
<path d="M0 ${BAND}H${W}" stroke="${C.line}"/>`);

// ---- the installer ----
const HEAD = BAND + 28;
const right = 'acme/acme-releases · CLI 0.1.0';
body.push(`<path d="M${X} ${n(HEAD + 12)}H${W - X}" stroke="${C.line}"/>`, text(0, HEAD, 'Acme', C.accent, true));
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
scene([[0, 1.8], [DONE, T]], true, [text(0, line(1.4), 'What do you want to do?', C.text, true), keys(SELECT)]);
scene([[0, 1.8], [DONE, T]], true, choices(2.5, MENU, [[0, 0], [0.9, 1], [1.15, 2], [1.8, -1], [DONE, 0]], T, heads));
scene([[DONE, T - 0.4]], false, [`<path d="M${X + 1} ${line(0) - 5}l3.4 3.6l6-8" fill="none" stroke="${C.ok}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  text(2, line(0), 'Flashed. Press RESET if the board does not restart by itself.', C.ok)]);
const ask = (a, b, trail, title, options, steps) => scene([[a, b]], false, [text(0, line(0), trail, C.muted), text(0, line(1.5), title, C.text, true), ...choices(2.6, options, steps, b), keys(SELECT)]);
ask(1.8, 2.9, 'Flash a board › v1.2.0', 'Which device?', [['Main board'], ['Sensor board']], [[1.8, 0], [2.4, 1]]);
ask(2.9, 3.9, 'Flash a board › v1.2.0 › Sensor board', 'Settings saved on the board', [['Keep them', 'for updates; a new board has none yet'], ['Replace with site settings', 'for a new or moved board'], ['Erase', 'back to firmware defaults']], [[2.9, 0]]);
ask(3.9, GO, 'Flash a board › v1.2.0 › Sensor board › Keep them › COM7', 'Flash Sensor board from v1.2.0 to COM7, keep saved settings?', [['Go'], ['Cancel']], [[3.9, 0]]);

const BAR = 44 * CH;
css.push(`@keyframes bar{0%,${pct(START)}{transform:scaleX(0)}${pct(END)},100%{transform:scaleX(1)}}.bar{transform-origin:${X}px 0;animation:bar ${T}s linear infinite}`);
const y = line(2.7), work = [text(0, line(0), 'Flash a board › v1.2.0 › Sensor board › Keep them › COM7', C.muted), text(0, line(1.5), 'Flashing: do not unplug the board', C.text, true),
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
fs.writeFileSync(new URL('./glyph.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="An installer made with Glyph flashes a board under the word glyph built from small runes, with characters raining slowly behind it">
<style>text{font:14.4px ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace;white-space:pre}
${css.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<clipPath id="k"><rect width="${W}" height="${H}" rx="12"/></clipPath>
<g clip-path="url(#k)"><rect width="${W}" height="${H}" fill="${C.bg}"/>
${body.join('\n')}</g>
</svg>
`);
console.log(`glyph.svg: ${W} x ${H}, ${(fs.statSync(new URL('./glyph.svg', import.meta.url)).size / 1024).toFixed(0)} KB`);
