// The product's name written in runes, hidden in falling characters of the same colour, and shown by a wave of light passing through it.
// theme.js switches it on. Nothing here knows about Ink: frame() returns lines of coloured parts for any moment in time.

// 7 rows each; letters lean to the right when laid out.
const FONT = Object.fromEntries(`
A .####. ##..## ##..## ###### ##..## ##..## ##..##
B #####. ##..## ##..## #####. ##..## ##..## #####.
C .##### ##.... ##.... ##.... ##.... ##.... .#####
D ####.. ##.##. ##..## ##..## ##..## ##.##. ####..
E ###### ##.... ##.... #####. ##.... ##.... ######
F ###### ##.... ##.... #####. ##.... ##.... ##....
G .##### ##.... ##.... ##.### ##..## ##..## .####.
H ##..## ##..## ##..## ###### ##..## ##..## ##..##
I ## ## ## ## ## ## ##
J ....## ....## ....## ....## ##..## ##..## .####.
K ##..## ##.##. ####.. ###... ####.. ##.##. ##..##
L ##.... ##.... ##.... ##.... ##.... ##.... ######
M ##....## ###..### ######## ##.##.## ##....## ##....## ##....##
N ##...## ###..## ####.## ##.#### ##..### ##...## ##...##
O .####. ##..## ##..## ##..## ##..## ##..## .####.
P #####. ##..## ##..## #####. ##.... ##.... ##....
Q .####. ##..## ##..## ##..## ##.### .##### ....##
R #####. ##..## ##..## #####. ####.. ##.##. ##..##
S .##### ##.... ##.... .####. ....## ....## #####.
T ###### ..##.. ..##.. ..##.. ..##.. ..##.. ..##..
U ##..## ##..## ##..## ##..## ##..## ##..## .####.
V ##..## ##..## ##..## ##..## ##..## .####. ..##..
W ##....## ##....## ##....## ##.##.## ######## ###..### ##....##
X ##..## ##..## .####. ..##.. .####. ##..## ##..##
Y ##..## ##..## .####. ..##.. ..##.. ..##.. ..##..
Z ###### ....## ...##. ..##.. .##... ##.... ######
0 .####. ##..## ##.### ##..## ###.## ##..## .####.
1 ..##.. .###.. ..##.. ..##.. ..##.. ..##.. ######
2 .####. ##..## ....## ...##. ..##.. .##... ######
3 #####. ....## ....## ..###. ....## ....## #####.
4 ##..## ##..## ##..## ###### ....## ....## ....##
5 ###### ##.... ##.... #####. ....## ....## #####.
6 .####. ##.... ##.... #####. ##..## ##..## .####.
7 ###### ....## ...##. ..##.. ..##.. ..##.. ..##..
8 .####. ##..## ##..## .####. ##..## ##..## .####.
9 .####. ##..## ##..## .##### ....## ....## .####.
- .... .... .... #### .... .... ....`.trim().split('\n').map((l) => { const [ch, ...rows] = l.split(' '); return [ch, rows]; }));
const LEAN = [2, 2, 1, 1, 1, 0, 0];
export const HEIGHT = LEAN.length;

// { width, cells: [[column, row], …] }: every cell holds one character.
export function layout(word) {
  const cells = [];
  let left = 0;
  for (const ch of word.toUpperCase()) {
    const rows = FONT[ch] ?? (ch === ' ' ? null : undefined);
    if (rows === undefined) throw new Error(`rain.js has no letter for "${ch}": use A-Z, 0-9, "-" and spaces.`);
    rows?.forEach((l, y) => [...l].forEach((c, x) => c === '#' && cells.push([left + x + LEAN[y], y])));
    left += (rows ? rows[0].length : 2) + 2;
  }
  return { width: left, cells };
}

// Shades from the colour of the rain (0) to the front of the wave (6), then the spark (7). They fade towards the terminal's background.
export function shadesOf(hex, light = false) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('The rain needs an exact colour such as #4fe07f.');
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (to, amount) => `#${rgb(hex).map((v, i) => Math.round(v + (rgb(to)[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
  const [back, front] = light ? ['#ffffff', '#000000'] : ['#050805', '#ffffff'];
  return [mix(back, 0.5), mix(back, 0.4), mix(back, 0.28), mix(back, 0.14), mix(front, 0), mix(front, 0.18), mix(front, 0.45), mix(front, 0.96)];
}

const RUNES = [...'ᚠᚢᚦᚨᚱᚷᚺᛈᛉᛊᛒᛞᛟ'], PLAIN = [...'#%@&8BMWRQKHX'], ASCII = [...'0123456789abcdefhkmnrstuvxzABCDEFGHJKLNPRSTUVXYZ+*=?!$%#:;/|{}[]'];
// The old Windows console and the Linux text console have no runes.
const canRune = process.platform === 'win32' ? Boolean(process.env.WT_SESSION || process.env.TERM_PROGRAM) : process.env.TERM !== 'linux';
// A fixed "random" number from 0 to 1 for any place, so that a frame depends on the time alone.
const noise = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v); };

export const WAVE = 4.5;             // seconds from one wave to the next
const FADE = 20;                     // how many columns the light trails behind its front

export function rain(word, color, { light = false, runes = canRune } = {}) {
  const { width, cells } = layout(word), shades = shadesOf(color, light), full = runes ? RUNES : PLAIN;
  const faint = shadesOf(shades[0], light);
  // time in seconds. progress from 0 to 1 moves the wave along with the work; null lets it pass every few seconds.
  function frame({ columns, rows, time, progress = null }) {
    const grid = Array.from({ length: rows }, () => Array(columns).fill(null));
    for (let x = 0; x < columns; x++) {
      const tail = 5 + Math.floor(noise(x, 1) * 8), cycle = rows + tail + 2 + Math.floor(noise(x, 2) * 10);
      const head = Math.floor(time * (3 + noise(x, 3) * 4) + noise(x, 4) * cycle) % cycle;
      for (let y = Math.max(0, head - tail); y <= Math.min(rows - 1, head); y++) {
        const back = (head - y) / tail;
        grid[y][x] = back === 0 ? [full[Math.floor(noise(x, y) * full.length)], shades[6]]
          : [ASCII[Math.floor(noise(x, y + 99) * ASCII.length)], back < 0.45 ? shades[0] : back < 0.75 ? faint[1] : faint[0]];
      }
    }
    const left = Math.floor((columns - width) / 2), top = Math.floor((rows - HEIGHT) / 2);
    if (left < 1 || top < 0) return pack(grid);
    // The rain is kept out of the word and the cells around it.
    for (const [x, y] of cells) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (grid[top + y + dy]) grid[top + y + dy][left + x + dx] = null;
    const front = progress == null ? ((time % WAVE) / WAVE) * (width + FADE) : progress * (width + 2);
    cells.forEach(([x, y], i) => {
      const behind = front - x - noise(i, 5) * 2;
      const shade = behind < 0 ? 0 : behind < 1.5 && noise(i, 6) < 0.16 ? 7 : Math.max(0, 6 - Math.floor((behind / FADE) * 7));
      const turn = noise(i, 7) < 0.3 ? Math.floor(time / (1 + noise(i, 8) * 2)) : 0;        // some change to another rune now and then
      grid[top + y][left + x] = [full[Math.floor(noise(i, 9 + turn) * full.length)], shades[shade]];
    });
    return pack(grid);
  }
  return { width, height: HEIGHT, frame };
}

// Joins neighbours of one colour: a line is [{ text, color }, …].
const pack = (grid) => grid.map((row) => row.reduce((parts, cell) => {
  const last = parts.at(-1), text = cell?.[0] ?? ' ', color = cell?.[1] ?? last?.color;
  if (last && last.color === color) last.text += text; else parts.push({ text, color });
  return parts;
}, []));
