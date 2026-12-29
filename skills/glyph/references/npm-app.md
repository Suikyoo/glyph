# npm applications

## The package

The CLI runs `npm install <file>.tgz` in a folder of its own, so what you ship must be a package that installs on a clean machine:

- **Already built.** `dist/`, frontend files. Dependencies come from the npm registry, so the user needs internet access.
- **Exact dependency versions**, taken from the lockfile. The lockfile itself is not used, and a range can bring in an untested version.
- **Nothing from a workspace.** Bundle shared code (esbuild, tsup) or copy it in. The publisher refuses `workspace:`, `file:`, `link:` and `*`.
- **`files` lists everything needed at run time.** Check the staged `.tgz` with `tar -tf`.
- **`engines.node`** is honest.

For a monorepo, use a small build script that assembles a `runtime/` folder: a generated `package.json` with pinned versions, the
server's `dist`, the web build as `public`. Point `dir` at it and add the script to `build`.

Native modules (`better-sqlite3`) need their install script, which npm 12+ blocks unless listed:
`allowScripts: { 'better-sqlite3@11.10.0': true }`. Prefer versions with prebuilt binaries for the users' Node version and OS;
otherwise the machine needs a compiler.

Shipping a package without the repo does not hide its code: built JavaScript stays readable, even minified. If the user is
relying on that, tell them.

## Services

Each `services` entry in `product.js` is one background process:

```js
{ id: 'app', label: 'Dashboard', entry: 'server.js', port: 'httpPort',
  url: (s, host) => `http://${host}:${s.httpPort}`,
  env: (s, { dataDir, packageDir }) => ({ PORT: String(s.httpPort), DB_PATH: path.join(dataDir, 'app.db') }) }
```

- Order matters: a broker before the app that connects to it. They stop in reverse.
- `entry` is a path inside the package. It may be a plain script that listens and handles `SIGTERM`, or export
  `start()` returning an async stop function. Both get a clean shutdown on Windows too, where signals do not exist.
- **All data goes in `dataDir`.** The package folder is replaced on update. The working directory is `dataDir`.
- `port` names an app setting. Start checks that it is free and waits until something listens on it.
- `appSettings` with `secret: true` are generated on first use, e.g. a password shared by two services.
- Services stay on after the CLI exits but do not return after a reboot. If that is needed, document a scheduled task or
  systemd unit that runs `acme start`; installing one silently would surprise people.
- LAN visitors may need a firewall rule; Windows asks the first time.

With no services, users start the app with `acme run -- args`.

## Updates

Versions are installed side by side and the new one becomes current only when npm has succeeded. The previous one is kept, so
`acme install --release v1.0.0` goes back quickly. Data is shared by all versions: if a release changes the database
format, going back may fail, so say so in its notes.
