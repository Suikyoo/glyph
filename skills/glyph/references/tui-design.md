# tui-design

Goal: an installer that looks like it belongs to this product, and that someone who rarely opens a terminal can use without help. The
flows and components exist already; this action decides how they read and look. Most of it is `cli/src/theme.js`, plus labels in
`product.js` and `features/`.

## 1. Who uses it, and how often

| | Guide | Control panel |
|---|---|---|
| Used | once per device or site, often standing at the device | again and again on one computer |
| Opens with | the one main action, then a question at a time | live status, addresses to copy, a grouped menu |
| Strength | cannot get lost: each answer stays in view, Esc goes back one | everything is one key away |
| Fits | flashers, one-time setup | apps with services, several tools in one |

The template does both: the trail of answers (`Flash a board › v1.2.0 › Main board`) is the guide, and status rows and menu groups are the panel.
Decide which one leads. For a guide, keep the menu to about five lines and put the main action first. For a panel, group the menu by what
the user is thinking about (the app, the devices, the configuration), not by how the code is divided.

## 2. Words first

Words are most of a terminal interface.

- Name things as they are printed on the device or said on site. No repo names, chip names alone, or internal codes.
- Titles are questions or plain statements; choices start with a verb. A hint says what happens to the user's things: "keeps its data and settings".
- Say which choice is normal, and put it first. Put the harmless choice first when the other one destroys something.
- Errors say what happened, then what to do. Success says what to do next, such as pressing RESET.

## 3. Colour from the product

Look for colours the product already has: CSS variables, a theme file, a logo, the device's own screen. Take the accent from there and set both
palettes in `theme.js`, so the installer and the product look related. If there is nothing to take, keep the named colours, which follow the
user's own terminal theme, and change only the accent.

- One accent, for the pointer, the title and progress. `ok`, `warn` and `err` are for states only.
- Hex colours need a palette for dark and one for light. Keep a contrast of at least 4.5:1 for text, `muted` included, against `#000` to `#1e1e1e` and
  `#fff` to `#f5f5f5`. If one accent cannot do both, make the light one darker.
- Colour never carries meaning alone: every state also has a mark (●/○, ✔/✖) and a word.

## 4. A signature, if the product has one

One small drawing under the title that could belong only to this product: a mains-power monitor can show three waves, each a third of a turn apart; a
greenhouse, a temperature curve; a label printer, a label coming out line by line. Ask what the product *does* and draw that, in one to four lines.

`signature({ columns, t, progress })` in `theme.js` returns the lines, and `braille(columns, rows, lit)` draws with 2 × 4 dots per character:

```js
export const signature = ({ columns, t }) => ['#f3a877', '#73d4ab', '#98b9ff'].map((color, phase) => ({ color, text:
  braille(Math.min(columns, 40), 1, (x, y) => y === Math.round(1.5 + 1.5 * Math.sin(x / 6 + phase * 2 * Math.PI / 3 + t * 2)))[0] }));
```

- `t` runs from 0 to 1 once at the start, then stops. Movement that never ends distracts and makes text hard to select.
- `progress` lets it take part in the work, such as filling up during a download. Use it only if it stays readable next to the real progress bar.
- Always return the same number of lines, or the screen jumps.
- It disappears below 60 columns or 24 rows, and when the menu needs its space. Never put information in it.

Leave `signature` as `null` if nothing fits. The product's name in large letters is what every other tool does, and a plain, well-worded menu is better. The one exception is the rain below.

## 5. The rain: the name in runes

A stronger effect for a product that suits it: characters fall as in `cmatrix`, the product's name stands among them in small runes of the same
colour, and a wave of light passes through it rune by rune, with a few white sparks at its front.

In the installer, switch it on in `theme.js`:

```js
import { rain } from './rain.js';
export const banner = rain('ACME', '#4fe07f', { light });
```

It then plays for under four seconds when the menu opens, and any key skips it. It returns above installing and flashing, where the wave stands as far
through the name as the work is done. The menu itself stays still. It takes the place of `signature` during that work, so the two can be used together.

- Use the product's own colour, as an exact hex value; the shades are made from it. It need not be green.
- Keep the name short: about 9 letters fit in 80 columns. A-Z, 0-9, "-" and spaces exist. If the name does not fit the window, it is simply not shown.
- It suits technical products, and tools people open now and then. For something opened many times a day, or with a calm or formal brand, leave it out.
- Terminals without runes get ordinary characters. `NO_COLOR` and `<PREFIX>_NO_ANIM` turn it off.

For the README of the project, the same picture as an animated SVG, which GitHub plays:

```bash
node <skill>/scripts/readme-banner.mjs --word ACME --color "#4fe07f" --out assets --readme README.md
```

It prints the line to add the first time, and replaces the picture after that. Offer it; do not add it to someone's README unasked. After a push, look at
the page on GitHub in a browser: a cached copy can make an old picture look current.

## 6. Rules that keep it working

- Every mark is one column wide in all terminals: no emoji, and check any new character in Windows' older console as well.
- Movement only while something is happening, apart from an opening that any key skips: a spinner when progress is unknown, a bar when it is known. `NO_COLOR`, `<PREFIX>_NO_ANIM` and
  `TERM=dumb` must still give a complete interface; `theme.js` handles this.
- Addresses and paths the user copies stand on a line without decoration around them and are never cut off.
- Secrets show a mask of fixed length.
- Borders: one box at most. Use space and `muted` text to separate the rest.

## 7. Look at it

```bash
npm run preview                               # 100, 80 and 50 columns
npm run preview -- --columns 80 --plain       # without colour
```

Read each screen as the person who will use it. Check that the main action is obvious within a second, nothing important is cut off at 50 columns,
no screen is marked TOO TALL, and every state is still clear with `--plain`. Change it and look again. Then run `npm test`, since the tests walk
through the real menu.

The preview cannot show how the colours look on the user's screen. Ask them to run `node bin/cli.js` once and tell you.
