# Adding to the TUI

A feature in `src/features/` exports:

```js
export default {
  options: { port: { type: 'string' } },               // node:util parseArgs options
  help: [['backup --port P', 'save a copy of the board']],
  commands: { async backup({ args, values, open, log }) { … } },   // open() → the chosen release
  status: async () => [{ label, on, detail }],         // optional rows above the menu
  menu: () => [{ label, hint, async run(ui) { … return 'Saved.'; } }],
};
```

Add it to `features/index.js`. A thrown error is shown in red and returns to the menu, and a returned string is shown in green, so
flows need no error handling of their own. Write errors as what happened and what to do next.

`run` is a plain async function using `ui`:

| Call | Returns |
|---|---|
| `ui.select({ title, note, options: [{ label, value, hint }] })` | the value, or `ui.BACK` |
| `ui.input({ title, initial, secret, check })` | the text, or `ui.BACK`; `check` returns an error message or `''` |
| `ui.confirm(title, { risky })` | `true`, or `ui.BACK`; risky puts Cancel first |
| `ui.wizard([{ id, when, ask }])` | the answers, or `undefined`; Esc goes back one question |
| `ui.task(title, async ({ onLine, onProgress }) => …)` | what the function returns; shows the log and progress |
| `ui.release()` | an opened release, or `undefined` |
| `ui.console(title, open)` | when closed; a live two-way text stream |

Use `ui.wizard` for anything with more than one question. Let the last question before a write be a confirmation that names the
target and what is lost.

## A new artifact kind

1. `scripts/release.mjs`: a `pack…` function that puts the file in the stage folder and returns its metadata.
2. A feature that picks it with `ofKind(release.manifest, 'kind')`, gets a verified file from `fetchArtifact(release, artifact, onProgress)`,
   and does the work with `run()`.
3. A test that stages a release and runs the real CLI against `startFake`, as `test/npm.test.js` does.

Older CLIs ignore kinds they do not know.

## Look

Everything visual is in `src/ui.js`: `ACCENT`, the header, and the status rows. Use the product's own words and one accent colour.
Keep state readable without colour (●/○, ✔/✖) and check it in an 80-column terminal.
