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
import { C, G, BORDER, motion, signature, banner } from './theme.js';

const html = htm.bind(React.createElement);
export const BACK = Symbol('back');

// Redraws only while something moves; a still screen costs nothing.
function useTicks(active, ms = 90) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(timer);
  }, [active]);
  return n;
}

const OPENING = 16;       // ticks
function Signature({ columns, progress, still }) {
  const [opening, setOpening] = useState(motion && !still);
  const n = useTicks(opening);
  useEffect(() => { if (n >= OPENING) setOpening(false); }, [n]);
  const t = opening ? n / OPENING : 1;
  return html`<${Box} flexDirection="column" paddingX=${1}>
    ${signature({ columns, t, progress }).map((l, i) => html`<${Text} key=${i} color=${l.color} wrap="truncate-end">${l.text}<//>`)}
  <//>`;
}

// The name in the rain. `seconds` ends it by itself; any key ends it sooner.
export function Rain({ name = banner, columns, rows, progress = null, still, onDone, seconds = Infinity }) {
  const n = useTicks(!still, 80), time = still ? 1.6 : n * 0.08;
  useInput(() => onDone?.(), { isActive: Boolean(onDone) });
  useEffect(() => { if (time >= seconds) onDone?.(); }, [n]);
  return html`<${Box} flexDirection="column">
    ${name.frame({ columns, rows, time, progress }).map((parts, i) => html`<${Text} key=${i} wrap="truncate-end">${parts.map((p, k) => html`<${Text} key=${k} color=${p.color}>${p.text}<//>`)}<//>`)}
  <//>`;
}
const RAIN_ROWS = 9;
const canRain = (columns, rows, least) => Boolean(banner) && !process.env.NO_COLOR && columns >= banner.width + 4 && rows >= least;

const groupsOf = (options) => new Set(options.map((o) => o.group)).size;
// Lines left for choices: 12 go to the header, title, notices, arrows and key help; each extra group takes a heading and a gap.
const roomFor = (options, rows, reserve) => (rows || 30) - 12 - reserve - (groupsOf(options) > 1 ? groupsOf(options) * 2 - 1 : 0);

function Select({ options, initial = 0, reserve = 0, onDone }) {
  const [i, setI] = useState(initial);
  const { stdout } = useStdout();
  useInput((input, key) => {
    if (key.escape || key.leftArrow) return onDone(BACK);
    if (key.upArrow || input === 'k') setI((x) => (x + options.length - 1) % options.length);
    if (key.downArrow || input === 'j') setI((x) => (x + 1) % options.length);
    if (key.return) onDone(options[i].value);
    if (/^[1-9]$/.test(input) && options[input - 1]) onDone(options[input - 1].value);
  });
  const grouped = groupsOf(options) > 1;
  const rows = Math.max(4, roomFor(options, stdout.rows, reserve));
  const from = Math.max(0, Math.min(i - Math.floor(rows / 2), options.length - rows));
  return html`<${Box} flexDirection="column">
    ${from > 0 && html`<${Text} color=${C.muted}>  ↑ more<//>`}
    ${options.slice(from, from + rows).map((o, n) => {
      const at = from + n, on = at === i;
      const heading = grouped && (n === 0 || o.group !== options[at - 1].group) && o.group;
      return html`<${Box} key=${at} flexDirection="column" marginTop=${heading && n ? 1 : 0}>
        ${heading && html`<${Text} color=${C.muted}>${heading}<//>`}
        <${Text} wrap="truncate-end"><${Text} color=${on ? C.accent : undefined} bold=${on}>${on ? G.pointer : ' '} ${at < 9 ? `${at + 1}. ` : '   '}${o.label}<//>${o.hint ? html`<${Text} color=${C.muted}>  ${o.hint}<//>` : ''}<//>
      <//>`;
    })}
    ${from + rows < options.length && html`<${Text} color=${C.muted}>  ↓ more<//>`}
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
  const shown = secret ? (value.current ? G.mask.repeat(8) : '') : value.current;
  return html`<${Box} flexDirection="column">
    <${Text}>${shown}<${Text} color=${C.accent}>${G.cursor}<//><//>
    ${error && html`<${Text} color=${C.err}>${error}<//>`}
  <//>`;
}

function Task({ progress, lines, reserve = 0 }) {
  const n = useTicks(motion && progress == null);
  const { stdout } = useStdout();
  const rows = Math.max(4, (stdout.rows || 30) - 14 - reserve);
  const cells = 30, on = Math.round((progress ?? 0) * cells);
  return html`<${Box} flexDirection="column">
    ${progress == null
      ? html`<${Text} color=${C.accent}>${motion ? G.spinner[n % G.spinner.length] : G.still} Working…<//>`
      : html`<${Text}><${Text} color=${C.accent}>${G.fill.repeat(on)}<//><${Text} color=${C.line}>${G.rail.repeat(cells - on)}<//> ${Math.round(progress * 100)}%<//>`}
    ${lines.slice(-rows).map((l, i) => html`<${Text} key=${i} color=${C.muted} wrap="truncate-end">${l}<//>`)}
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
    <${Text} color=${C.accent}>${G.pointer} ${input}${G.cursor}<//>
  <//>`;
}

const KEYS = {
  select: '↑↓ move · Enter choose · Esc back', input: 'Enter accept · Ctrl+U clear · Esc back',
  console: 'Enter send · Esc close', task: 'Please wait',
};

// Everything visible, from plain values: scripts/preview.mjs draws the same thing with sample data.
export function Screen({ view, status = [], notice, message, armed, repo, still }) {
  const { stdout } = useStdout();
  const columns = stdout.columns || 80;
  const { onDone, trail = [] } = view;
  const busy = view.type === 'task';
  // The first thing to go when space is short: the drawing is never needed to use the menu.
  const width = Math.min(columns, 100) - 4;
  const other = (trail.length ? 1 : 0) + (view.home ? status.length : 0) + Math.ceil((view.note?.length ?? 0) / (columns - 2));
  // Only above long work: a menu has to hold still to be read. Quick lookups set guard to false.
  const raining = busy && view.guard && canRain(columns, stdout.rows || 30, 28) && (motion || still);
  const lines = signature ? signature({ columns: width, t: 1, progress: null }).length : 0;
  const drawn = signature && !raining && columns >= 60 && (stdout.rows || 30) >= 24
    && (view.type !== 'select' || view.options.length <= roomFor(view.options, stdout.rows, other + lines));
  const reserve = other + (raining ? RAIN_ROWS : drawn ? lines : 0);
  return html`<${Box} flexDirection="column">
    <${Box} borderStyle=${BORDER} borderColor=${C.accent} paddingX=${1} justifyContent="space-between">
      <${Text} bold color=${C.accent}>${product.title}<//><${Text} color=${C.muted} wrap="truncate-end">${columns >= 60 ? `${repo} · ` : ''}CLI ${cliVersion}<//>
    <//>
    ${raining && html`<${Rain} columns=${Math.min(columns, 100)} rows=${RAIN_ROWS} progress=${view.progress} still=${still} />`}
    ${drawn && html`<${Signature} columns=${width} progress=${busy ? view.progress : null} still=${still} />`}
    <${Box} flexDirection="column" paddingX=${1}>
      ${view.home && status.map((s) => html`<${Text} key=${s.label} wrap="truncate-end"><${Text} color=${s.on ? C.ok : C.muted}>${s.on ? G.on : G.off} <//>${s.label.padEnd(16)}${s.detail}<//>`)}
      ${notice && html`<${Text} color=${C.warn}>${notice}<//>`}
      ${message && html`<${Text} color=${message.ok ? C.ok : C.err}>${message.ok ? G.ok : G.err} ${message.text}<//>`}
      ${trail.length > 0 && html`<${Text} color=${C.muted} wrap="truncate-start">${trail.join(` ${G.trail} `)}<//>`}
      <${Box} marginTop=${1}><${Text} bold>${view.title}<//><//>
      ${view.note && html`<${Text} color=${C.muted}>${view.note}<//>`}
      ${view.type === 'select' && html`<${Select} key=${view.id} options=${view.options} initial=${view.initial} reserve=${reserve} onDone=${onDone} />`}
      ${view.type === 'input' && html`<${Input} key=${view.id} initial=${view.initial} secret=${view.secret} check=${view.check} onDone=${onDone} />`}
      ${view.type === 'console' && html`<${Console} key=${view.id} open=${view.open} onDone=${onDone} />`}
      ${busy && html`<${Task} progress=${view.progress} lines=${view.lines} reserve=${reserve} />`}
      <${Box} marginTop=${1}><${Text} color=${C.muted}>${armed && busy ? 'Stopping now can leave a half-finished result. Press Ctrl+C again to stop anyway.' : `${KEYS[view.type]} · Ctrl+C quit`}<//><//>
    <//>
  <//>`;
}

export function App({ loginOnly = false, folder }) {
  const { exit } = useApp();
  const [view, setView] = useState({ type: 'task', title: 'Starting', lines: [], progress: null });
  const [message, setMessage] = useState(null);       // { ok, text }
  const [status, setStatus] = useState([]);
  const [notice, setNotice] = useState('');
  const [armed, setArmed] = useState(false);
  const { stdout } = useStdout();
  const [opening, setOpening] = useState(motion && !loginOnly && canRain(stdout.columns || 80, stdout.rows || 30, 16));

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
    let trail = [], answer = '';       // what was chosen so far, and the words for the last choice
    const show = (v) => new Promise((resolve) => setView({ ...v, trail, id: ++id, onDone: resolve }));
    const ui = {
      BACK,
      async select(o) {
        const v = await show({ type: 'select', ...o });
        answer = o.options.find((x) => x.value === v)?.label ?? '';
        return v;
      },
      async input(o) {
        const v = await show({ type: 'input', ...o });
        answer = o.secret ? G.mask.repeat(4) : v === BACK ? '' : v;
        return v;
      },
      begin(label) { trail = label ? [label] : []; },
      async console(title, open) { const r = await show({ type: 'console', title, open }); if (r instanceof Error) throw r; },
      // Resolves to true, or BACK. A risky action lists Cancel first, so a stray Enter is harmless.
      async confirm(title, { risky = false, note = '' } = {}) {
        const go = { label: risky ? 'Yes, erase' : 'Go', value: true }, no = { label: 'Cancel', value: BACK };
        return ui.select({ title, note, options: risky ? [no, go] : [go, no] });
      },
      // Asks steps in order; Esc returns to the previous question. `when(answers)` skips a step.
      // Returns the answers, or undefined when the user backs out of the first one.
      async wizard(steps) {
        const answers = {}, asked = [], trails = [], start = trail;
        for (let i = 0; i < steps.length;) {
          const step = steps[i];
          if (step.when && !step.when(answers)) { i++; continue; }
          const before = trail;
          const v = await step.ask(answers);
          if (v !== BACK) {
            answers[step.id] = v; asked.push(i++); trails.push(before);
            trail = v === true || v === false || !answer ? before : [...before, answer];
            continue;
          }
          if (!asked.length) { trail = start; return undefined; }
          i = asked.pop(); trail = trails.pop();
          for (const s of steps.slice(i)) delete answers[s.id];
        }
        trail = start;       // a wizard inside another one leaves a single entry: its own answer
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
        trail = [...trail, tag];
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
        ui.begin();
        const items = [...features.flatMap((f) => f.menu()),
          { group: 'Installer', label: 'Change GitHub token', run: ui.login }, { group: 'Installer', label: 'Quit', run: null }];
        const item = await ui.select({ title: 'What do you want to do?', home: true, options: items.map((m) => ({ label: m.label, hint: m.hint, group: m.group, value: m })) });
        if (item === BACK) continue;
        if (!item.run) return exit();
        setMessage(null);
        ui.begin(item.label);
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

  if (opening) return html`<${Rain} columns=${stdout.columns || 80} rows=${(stdout.rows || 30) - 1} seconds=${3.6} onDone=${() => setOpening(false)} />`;
  return html`<${Screen} view=${view} status=${status} notice=${notice} message=${message} armed=${armed} repo=${folder ? 'local files' : loadConfig().repo} />`;
}

export async function startTui(props) {
  const out = process.stdout;
  out.write('\x1b[?1049h\x1b[H');                       // alternate screen: the user's scrollback is left untouched
  const restore = () => out.write('\x1b[?1049l\x1b[?25h');
  process.once('exit', restore);
  try { await render(html`<${App} ...${props} />`, { exitOnCtrlC: false }).waitUntilExit(); }
  finally { process.off('exit', restore); restore(); }
}
