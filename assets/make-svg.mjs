// Draws glyph.svg, the animation in the README: node assets/make-svg.mjs
// It acts out a session with an installer made from the template, using the template's own wording.
import fs from 'node:fs';

const T = 15;                                  // seconds per loop
const W = 880, CH = 8.7, LH = 21, X = 34;      // width, character width, line height, left margin
const C = { bg: '#15181a', dot: '#2b3033', text: '#ece7db', muted: '#8f9793', accent: '#ffb454', ok: '#9fd18b', line: '#3a4043' };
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
const P = 11.6, COLS = 70, TOP = 38;
const dotX = (c) => X + 6 + c * P, dotY = (r) => TOP + r * P;
body.push(`<pattern id="g" x="${X + 6 - P / 2}" y="${TOP - P / 2}" width="${P}" height="${P}" patternUnits="userSpaceOnUse"><circle cx="${P / 2}" cy="${P / 2}" r="1.7" fill="${C.dot}"/></pattern>
<rect x="${X + 6 - P / 2}" y="${TOP - P / 2}" width="${n(COLS * P)}" height="${n(7 * P)}" fill="url(#g)"/>`);

const GO = 6.9, START = 7.4, END = 11.4;       // confirmed, first dot lands, last dot lands
const lit = [];
[...'GLYPH'].forEach((ch, i) => FONT[ch].forEach((row, r) => [...row].forEach((on, c) => on === '1' && lit.push({ c: i * 7 + c, r }))));
// Same picture on every run: a fixed sequence instead of Math.random.
let seed = 11; const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
lit.sort((a, b) => a.c + rand() * 5 - (b.c + rand() * 5)).forEach((d, i) => {
  const land = START + ((i + 1) / lit.length) * (END - START);
  const from = (COLS - 1 - d.c) * P, leave = GO - 0.1 + d.c * 0.009;
  // Keyframes must stay in order: a dot cannot set off before its old self has faded.
  const fly = Math.min(0.35 + (from / P) * 0.012, land - leave - 0.25), glow = END + 0.15 + d.c * 0.016;
  const id = `d${i}`;
  // Fades out in place; enters at the right edge, slides along its own row, lands; then one glint passes over the finished word.
  css.push(`@keyframes ${id}{0%,${pct(leave)}{opacity:1;transform:none;fill:${C.accent}}${pct(leave + 0.2)}{opacity:0;transform:none}${pct(land - fly - 0.01)}{opacity:0;transform:translateX(${n(from)}px)}${pct(land - fly)}{opacity:.9;transform:translateX(${n(from)}px);animation-timing-function:cubic-bezier(.2,.7,.2,1)}${pct(land)},${pct(glow)}{opacity:1;transform:none;fill:${C.accent}}${pct(glow + 0.12)}{fill:#fff3dc}${pct(glow + 0.45)},100%{opacity:1;transform:none;fill:${C.accent}}}.${id}{animation:${id} ${T}s linear infinite}`);
  body.push(`<circle class="${id}" cx="${n(dotX(d.c))}" cy="${n(dotY(d.r))}" r="4.3" fill="${C.accent}"/>`);
});

// ---- the installer ----
const HEAD = TOP + 7 * P + 26;
body.push(`<path d="M${X} ${n(HEAD + 12)}H${W - X}" stroke="${C.line}"/>`, text(0, HEAD, 'Acme', C.accent, true));
const right = 'acme/acme-releases · CLI 0.1.0';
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
const DONE = 11.7;
// The closing menu is the opening one, so the loop has no visible seam.
scene([[0, 2.6], [DONE, T]], true, [text(0, line(1.4), 'What do you want to do?', C.text, true), keys(SELECT)]);
scene([[0, 2.6], [DONE, T]], true, choices(2.5, MENU, [[0, 0], [1.2, 1], [1.5, 2], [2.6, -1], [DONE, 0]], T, heads));
scene([[DONE, T - 0.4]], false, [`<path d="M${X + 1} ${line(0) - 5}l3.4 3.6l6-8" fill="none" stroke="${C.ok}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  text(2, line(0), 'Flashed. Press RESET if the board does not restart by itself.', C.ok)]);
const ask = (a, b, trail, title, options, steps) => scene([[a, b]], false, [text(0, line(0), trail, C.muted), text(0, line(1.5), title, C.text, true), ...choices(2.6, options, steps, b), keys(SELECT)]);
ask(2.6, 4.1, 'Flash a board › v1.2.0', 'Which device?', [['Main board'], ['Sensor board']], [[2.6, 0], [3.4, 1]]);
ask(4.1, 5.5, 'Flash a board › v1.2.0 › Sensor board', 'Settings saved on the board', [['Keep them', 'for updates; a new board has none yet'], ['Replace with site settings', 'for a new or moved board'], ['Erase', 'back to firmware defaults']], [[4.1, 0]]);
ask(5.5, GO, 'Flash a board › v1.2.0 › Sensor board › Keep them › COM7', 'Flash Sensor board from v1.2.0 to COM7, keep saved settings?', [['Go'], ['Cancel']], [[5.5, 0]]);

const BAR = 44 * CH;
css.push(`@keyframes bar{0%,${pct(START)}{transform:scaleX(0)}${pct(END)},100%{transform:scaleX(1)}}.bar{transform-origin:${X}px 0;animation:bar ${T}s linear infinite}`);
const y = line(2.7), work = [text(0, line(0), 'Flash a board › v1.2.0 › Sensor board › Keep them › COM7', C.muted), text(0, line(1.5), 'Flashing: do not unplug the board', C.text, true),
  `<path d="M${X} ${y - 5}h${n(BAR)}" stroke="${C.line}" stroke-width="1.5"/><rect class="bar" x="${X}" y="${y - 7}" width="${n(BAR)}" height="4" fill="${C.accent}"/>`];
for (let p = 0; p <= 100; p += 5) {
  const at = (v) => START + (v / 100) * (END - START);
  work.push(`<g class="${during([[p ? at(p) : GO, p === 100 ? DONE : at(p + 5)]])}">${text(46, y, `${p}%`)}</g>`);
}
[[7.2, 'Sensor board from v1.2.0'], [7.5, 'Connected to ESP32-C3 on COM7'], [7.9, 'Writing at 0x00000000'], [8.8, 'Hash of data verified.'], [9.1, 'Writing at 0x0000e000'], [11.4, 'Hash of data verified.']]
  .forEach(([at, s], i) => work.push(`<g class="${during([[at, DONE]])}">${text(0, line(4 + i), s, C.muted)}</g>`));
work.push(keys('Please wait · Ctrl+C quit'));
scene([[GO, DONE]], false, work);

const H = Math.round(FOOT + 26);
fs.writeFileSync(new URL('./glyph.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="An installer made with Glyph flashes a board while the word GLYPH assembles from dots">
<style>text{font:14.4px ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace;white-space:pre}
${css.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<rect width="${W}" height="${H}" rx="12" fill="${C.bg}"/>
${body.join('\n')}
</svg>
`);
console.log(`glyph.svg: ${W} x ${H}, ${(fs.statSync(new URL('./glyph.svg', import.meta.url)).size / 1024).toFixed(0)} KB`);
