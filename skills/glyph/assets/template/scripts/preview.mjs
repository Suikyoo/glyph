// Prints the installer's main screens with sample data, so its look can be judged without a release, a token or a board.
//   npm run preview -- [--columns 100,80,50] [--rows 30] [--plain]
import { EventEmitter } from 'node:events';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { columns: { type: 'string', default: '100,80,50' }, rows: { type: 'string', default: '30' }, plain: { type: 'boolean' } } });
if (values.plain) process.env.NO_COLOR = '1'; else process.env.FORCE_COLOR ??= '3';
const { default: React } = await import('react');
const { render } = await import('ink');
const { Screen, Rain } = await import('../src/ui.js');
const { banner } = await import('../src/theme.js');
const { default: features } = await import('../src/features/index.js');
const { default: product } = await import('../src/product.js');

const menu = features.flatMap((f) => f.menu()).map((m) => ({ label: m.label, hint: m.hint, group: m.group }));
const status = (await Promise.all(features.map((f) => f.status?.() ?? []))).flat();
const trail = [menu[0].label, 'v1.2.0'];
const screens = {
  ...(banner && !values.plain && { opening: null }),
  'main menu': { view: { type: 'select', home: true, title: 'What do you want to do?', options: [...menu, { group: 'Installer', label: 'Change GitHub token' }, { group: 'Installer', label: 'Quit' }] }, status, notice: 'New release v1.2.0 (last seen: v1.1.0).' },
  question: { view: { type: 'select', trail, title: 'Which one?', note: 'A line of explanation, when the question needs one.', options: [{ label: 'First choice', hint: 'recommended' }, { label: 'Second choice' }] } },
  'text input': { view: { type: 'input', trail, title: 'Wi-Fi name', initial: 'ExampleWiFi' } },
  working: { view: { type: 'task', guard: true, trail, title: `Installing ${product.title}`, progress: 0.4, lines: ['Downloading…', 'A line of output from the tool that is running'] } },
  failed: { view: { type: 'select', home: true, title: 'What do you want to do?', options: menu }, status, message: { ok: false, text: 'What happened, and what to do about it.' } },
};

class Out extends EventEmitter { frame = ''; constructor(c, r) { super(); this.columns = c; this.rows = r; } write(s) { this.frame = s; } }
class In extends EventEmitter { isTTY = true; setRawMode() {} setEncoding() {} resume() {} pause() {} ref() {} unref() {} read() { return null; } }
for (const columns of values.columns.split(',').map(Number)) for (const [name, props] of Object.entries(screens)) {
  const stdout = new Out(columns, Number(values.rows));
  if (!props && columns < banner.width + 4) continue;
  const element = props ? React.createElement(Screen, { ...props, still: true, repo: product.repo }) : React.createElement(Rain, { still: true, columns, rows: Number(values.rows) - 1 });
  const app = render(element, { stdout, stdin: new In(), debug: true, patchConsole: false, exitOnCtrlC: false });
  await new Promise((r) => setTimeout(r, 30));
  const { frame } = stdout;
  app.unmount();
  const lines = frame.trimEnd().split('\n').length;
  console.log(`\n=== ${name}, ${columns} columns, ${lines} lines${lines > Number(values.rows) ? `  TOO TALL for ${values.rows} rows` : ''}\n${frame.trimEnd()}`);
}
process.exit(0);
