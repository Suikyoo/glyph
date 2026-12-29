// How this installer looks. tui-design (see the skill) fills it in; ui.js only uses what is defined here.
import { env } from './paths.js';

// Names such as 'cyan' follow the user's own terminal theme. Hex colours are exact, so then define both palettes.
const palettes = {
  dark: { accent: 'cyan', muted: 'gray', line: 'gray', ok: 'green', warn: 'yellow', err: 'red' },
  light: { accent: 'blue', muted: 'gray', line: 'gray', ok: 'green', warn: 'magenta', err: 'red' },
};
// Some terminals report their background in COLORFGBG; <PREFIX>_THEME=light|dark decides for the others.
const light = env('THEME') ? env('THEME') === 'light' : ['7', '15'].includes(process.env.COLORFGBG?.split(';').at(-1));
export const C = process.env.NO_COLOR ? {} : palettes[light ? 'light' : 'dark'];

// Each must be one column wide in every common terminal: no emoji.
export const G = { pointer: '❯', on: '●', off: '○', ok: '✔', err: '✖', cursor: '▌', mask: '•', fill: '━', rail: '─', trail: '›', spinner: ['◐', '◓', '◑', '◒'], still: '◌' };
export const BORDER = 'round';          // any Ink borderStyle

export const motion = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR && !env('NO_ANIM') && process.env.TERM !== 'dumb';

// An optional drawing under the title that belongs to this product and no other. Returns lines [{ text, color }], always the
// same number of them. `t` runs from 0 to 1 once at start and then stays at 1; `progress` is 0 to 1 while a task reports it, else null.
//   export const signature = ({ columns, t, progress }) => braille(columns, 2, (x, y) => …).map((text) => ({ text, color: C.accent }));
export const signature = null;

// Or the product's name in runes, appearing out of falling characters (rain.js): as a short opening that any key skips, and above
// installing and flashing, where a wave of light through the name follows the progress. About 9 letters fit in 80 columns.
//   import { rain } from './rain.js';
//   export const banner = rain('ACME', '#4fe07f', { light });
export const banner = null;

// Draws with dots: every character holds 2 × 4 of them. lit(x, y) gets dot coordinates.
export function braille(columns, rows, lit) {
  const bits = [[1, 8], [2, 16], [4, 32], [64, 128]];
  return Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => {
    let code = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) if (lit(c * 2 + x, r * 4 + y)) code |= bits[y][x];
    return String.fromCharCode(0x2800 + code);
  }).join(''));
}
