// Full-screen menu. Features describe their flows as plain async functions over the `ui` object made in App;
// only this file knows about React and Ink.
import React, { useEffect, useRef, useState } from 'react';
import { render, Box, Text, useApp, useInput, useStdout } from 'ink';
import htm from 'htm';
import product from './product.js';
import features from './features/index.js';
import { loadConfig } from './config.js';
import { loadCatalog, openRelease, latestStable } from './release.js';
import { login, cliNotice, cliVersion } from './cli.js';

const html = htm.bind(React.createElement);
const ACCENT = 'cyan';
export const BACK = Symbol('back');

function Select({ options, initial = 0, onDone }) {
  const [i, setI] = useState(initial);
  const { stdout } = useStdout();
  useInput((input, key) => {
    if (key.escape || key.leftArrow) return onDone(BACK);
    if (key.upArrow || input === 'k') setI((x) => (x + options.length - 1) % options.length);
    if (key.downArrow || input === 'j') setI((x) => (x + 1) % options.length);
    if (key.return) onDone(options[i].value);
    if (/^[1-9]$/.test(input) && options[input - 1]) onDone(options[input - 1].value);
  });
  const rows = Math.max(4, (stdout.rows || 30) - 16);
  const from = Math.max(0, Math.min(i - Math.floor(rows / 2), options.length - rows));
  return html`<${Box} flexDirection="column">
    ${from > 0 && html`<${Text} dimColor>  ↑ more<//>`}
    ${options.slice(from, from + rows).map((o, n) => {
      const at = from + n, on = at === i;
      return html`<${Text} key=${at} wrap="truncate-end"><${Text} color=${on ? ACCENT : undefined} bold=${on}>${on ? '❯' : ' '} ${at < 9 ? `${at + 1}. ` : '   '}${o.label}<//>${o.hint ? html`<${Text} dimColor>  ${o.hint}<//>` : ''}<//>`;
    })}
    ${from + rows < options.length && html`<${Text} dimColor>  ↓ more<//>`}
  <//>`;
}

function Input({ initial = '', secret, check, onDone }) {
  const value = useRef(initial);       // a ref, as a paste and Enter can arrive before React re-renders
  const [, redraw] = useState(0);
  const [error, setError] = useState('');
  useInput((input, key) => {
    if (key.escape) return onDone(BACK);
    if (key.return) {
      const v = secret ? value.current : value.current.trim();
      const e = check?.(v);
      return e ? setError(e) : onDone(v);
    }
    if (key.backspace || key.delete) value.current = value.current.slice(0, -1);
    else if (key.ctrl && input === 'u') value.current = '';
    else if (input && !key.ctrl && !key.meta) value.current += input.replace(/[\r\n\t]/g, '');
    setError('');
    redraw((n) => n + 1);
  });
  // A fixed-width mask: the length of a secret is not shown either.
  const shown = secret ? (value.current ? '••••••••' : '') : value.current;
  return html`<${Box} flexDirection="column">
    <${Text}>${shown}<${Text} color=${ACCENT}>▌<//><//>
    ${error && html`<${Text} color="red">${error}<//>`}
  <//>`;
}

function Task({ progress, lines }) {
  const { stdout } = useStdout();
  const rows = Math.max(4, (stdout.rows || 30) - 14);
  const cells = 30, on = Math.round((progress ?? 0) * cells);
  return html`<${Box} flexDirection="column">
    <${Text} color=${ACCENT}>${progress == null ? 'Working…' : `${'━'.repeat(on)}${'─'.repeat(cells - on)} ${Math.round(progress * 100)}%`}<//>
    ${lines.slice(-rows).map((l, i) => html`<${Text} key=${i} dimColor wrap="truncate-end">${l}<//>`)}
  <//>`;
}

function Console({ open, onDone }) {
  const [text, setText] = useState('');
  const [input, setInput] = useState('');
  const line = useRef(''), conn = useRef(null);
  const { stdout } = useStdout();
  useEffect(() => {
    let live = true;
    open({ onData: (t) => live && setText((s) => (s + t).slice(-8000)), onError: (e) => live && onDone(e) })
      .then((c) => { if (live) conn.current = c; else c.close(); }, (e) => live && onDone(e));
    return () => { live = false; conn.current?.close(); };
  }, []);
  useInput((ch, key) => {
    if (key.escape) return onDone(BACK);
    if (key.return) { conn.current?.write(`${line.current}\n`); line.current = ''; }
    else if (key.backspace || key.delete) line.current = line.current.slice(0, -1);
    else if (ch && !key.ctrl && !key.meta) line.current += ch;
    setInput(line.current);
  });
  return html`<${Box} flexDirection="column">
    ${text.split(/\r?\n/).slice(-Math.max(6, (stdout.rows || 30) - 14)).map((l, i) => html`<${Text} key=${i} wrap="truncate-end">${l || ' '}<//>`)}
    <${Text} color=${ACCENT}>> ${input}▌<//>
  <//>`;
}

const KEYS = {
  select: '↑↓ move · Enter choose · Esc back', input: 'Enter accept · Ctrl+U clear · Esc back',
  console: 'Enter send · Esc close', task: 'Please wait',
};

export function App({ loginOnly = false, folder }) {
  const { exit } = useApp();
  const [view, setView] = useState({ type: 'task', title: 'Starting', lines: [], progress: null });
  const [message, setMessage] = useState(null);       // { ok, text }
  const [status, setStatus] = useState([]);
  const [notice, setNotice] = useState('');
  const [armed, setArmed] = useState(false);

  const busy = view.type === 'task';
  useInput((input, key) => {
    if (!(key.ctrl && input === 'c')) return;
    if (busy && view.guard && !armed) return setArmed(true);     // half-written flash or npm install: ask once more
    exit();
    if (busy) setImmediate(() => process.exit(130));
  });

  const uiRef = useRef(null);
  uiRef.current ??= (() => {
    let id = 0, catalog;
    const show = (v) => new Promise((resolve) => setView({ ...v, id: ++id, onDone: resolve }));
    const ui = {
      BACK,
      select: (o) => show({ type: 'select', ...o }),
      input: (o) => show({ type: 'input', ...o }),
      async console(title, open) { const r = await show({ type: 'console', title, open }); if (r instanceof Error) throw r; },
      // Resolves to true, or BACK. A risky action lists Cancel first, so a stray Enter is harmless.
      async confirm(title, { risky = false, note = '' } = {}) {
        const go = { label: risky ? 'Yes, erase' : 'Go', value: true }, no = { label: 'Cancel', value: BACK };
        return ui.select({ title, note, options: risky ? [no, go] : [go, no] });
      },
      // Asks steps in order; Esc returns to the previous question. `when(answers)` skips a step.
      // Returns the answers, or undefined when the user backs out of the first one.
      async wizard(steps) {
        const answers = {}, asked = [];
        for (let i = 0; i < steps.length;) {
          const step = steps[i];
          if (step.when && !step.when(answers)) { i++; continue; }
          const v = await step.ask(answers);
          if (v !== BACK) { answers[step.id] = v; asked.push(i++); continue; }
          if (!asked.length) return undefined;
          i = asked.pop();
          for (const s of steps.slice(i)) delete answers[s.id];
        }
        return answers;
      },
      // Runs work with a progress bar and log. fn gets { onLine, onProgress(fraction or null) }.
      async task(title, fn, { guard = true } = {}) {
        const mine = ++id;
        setArmed(false);
        setView({ type: 'task', title, guard, lines: [], progress: null, id: mine });
        const patch = (f) => setView((v) => (v.id === mine ? { ...v, ...f(v) } : v));
        return fn({
          onLine: (l) => patch((v) => ({ lines: [...v.lines.slice(-200), l] })),
          onProgress: (p) => patch(() => ({ progress: p })),
        });
      },
      // Lets the user pick a release and opens it; undefined when they go back.
      async release() {
        if (folder) return openRelease({ folder });
        catalog = await ui.task('Fetching releases', loadCatalog, { guard: false });
        setNotice(catalog.notice);
        const latest = latestStable(catalog.releases);
        const list = [...catalog.releases].sort((a, b) => (b === latest) - (a === latest));
        const tag = await ui.select({ title: 'Which release?', options: list.map((r) => ({ label: r.tag, value: r.tag, hint: r === latest ? 'latest' : r.prerelease ? 'pre-release' : '' })) });
        if (tag === BACK) return undefined;
        const release = await ui.task('Reading release', () => openRelease({ tag, catalog }), { guard: false });
        setNotice(cliNotice(release.manifest));
        return release;
      },
      async login() {
        for (;;) {
          const token = await ui.input({ title: 'GitHub token', secret: true,
            note: `A fine-grained token for ${loadConfig().repo} with "Contents: Read-only". Input is hidden.` });
          if (token === BACK) return undefined;
          try { await ui.task('Checking token', () => login(token.trim()), { guard: false }); setMessage(null); return 'Token verified and saved.'; }
          catch (e) { setMessage({ ok: false, text: e.message }); }
        }
      },
    };
    return ui;
  })();

  useEffect(() => {
    const ui = uiRef.current;
    (async () => {
      if (loginOnly) { await ui.login(); return exit(); }
      if (!loadConfig().token && !folder) await ui.login();
      else if (!folder) loadCatalog().then((c) => setNotice(c.notice), () => {});     // the menu does not wait for it
      for (;;) {
        const items = [...features.flatMap((f) => f.menu()),
          { label: 'Change GitHub token', run: ui.login }, { label: 'Quit', run: null }];
        const item = await ui.select({ title: 'What do you want to do?', home: true, options: items.map((m) => ({ label: m.label, hint: m.hint, value: m })) });
        if (item === BACK) continue;
        if (!item.run) return exit();
        setMessage(null);
        try {
          const text = await item.run(ui);
          if (typeof text === 'string') setMessage({ ok: true, text });
        } catch (e) { setMessage({ ok: false, text: e.message }); }
      }
    })();
  }, []);

  useEffect(() => {
    if (!view.home) return undefined;
    let live = true;
    const refresh = async () => {
      const rows = (await Promise.all(features.map((f) => f.status?.() ?? []))).flat();
      if (live) setStatus(rows);
    };
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => { live = false; clearInterval(timer); };
  }, [view.id]);

  const { onDone } = view;
  return html`<${Box} flexDirection="column">
    <${Box} borderStyle="round" borderColor=${ACCENT} paddingX=${1} justifyContent="space-between">
      <${Text} bold color=${ACCENT}>${product.title}<//><${Text} dimColor>${folder ? 'local files' : loadConfig().repo} · CLI ${cliVersion}<//>
    <//>
    <${Box} flexDirection="column" paddingX=${1}>
      ${view.home && status.map((s) => html`<${Text} key=${s.label}><${Text} color=${s.on ? 'green' : 'gray'}>${s.on ? '●' : '○'} <//>${s.label.padEnd(16)}${s.detail}<//>`)}
      ${notice && html`<${Text} color="yellow">${notice}<//>`}
      ${message && html`<${Text} color=${message.ok ? 'green' : 'red'}>${message.ok ? '✔' : '✖'} ${message.text}<//>`}
      <${Box} marginTop=${1}><${Text} bold>${view.title}<//><//>
      ${view.note && html`<${Text} dimColor>${view.note}<//>`}
      ${view.type === 'select' && html`<${Select} key=${view.id} options=${view.options} initial=${view.initial} onDone=${onDone} />`}
      ${view.type === 'input' && html`<${Input} key=${view.id} initial=${view.initial} secret=${view.secret} check=${view.check} onDone=${onDone} />`}
      ${view.type === 'console' && html`<${Console} key=${view.id} open=${view.open} onDone=${onDone} />`}
      ${busy && html`<${Task} progress=${view.progress} lines=${view.lines} />`}
      <${Box} marginTop=${1}><${Text} dimColor>${armed && busy ? 'Stopping now can leave a half-finished result. Press Ctrl+C again to stop anyway.' : `${KEYS[view.type]} · Ctrl+C quit`}<//><//>
    <//>
  <//>`;
}

export async function startTui(props) {
  const out = process.stdout;
  out.write('\x1b[?1049h\x1b[H');                       // alternate screen: the user's scrollback is left untouched
  const restore = () => out.write('\x1b[?1049l\x1b[?25h');
  process.once('exit', restore);
  try { await render(html`<${App} ...${props} />`, { exitOnCtrlC: false }).waitUntilExit(); }
  finally { process.off('exit', restore); restore(); }
}
