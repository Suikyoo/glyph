# Releases, tokens and publishing

## The releases repo

```bash
gh repo create owner/acme-releases --private --add-readme --description "Acme binaries"
```

`--add-readme` matters: GitHub cannot create a release in a repo without a commit. If the source repo is private and
everyone who installs may also read the source, releases can live there instead, but the token then exposes the source.

## The token

Fine-grained PAT: *Settings → Developer settings → Fine-grained tokens*. Resource owner = the owner of the releases repo;
*Only select repositories* = that repo; *Contents: Read-only*. Nothing else.

- A fine-grained token can only reach repos of its resource owner. An outside collaborator on a personal repo cannot make
  one for it, so the owner creates the token and hands it out. An organization may require an admin to approve it.
- One token per person or site: it can then be revoked without cutting off everyone else.
- Tokens expire; put the date in a calendar. Afterwards the CLI reports 401 and asks for a new one, and cached releases do
  not help, because a rejected token is not treated as being offline.
- The token controls who can download. It does not protect a file once downloaded, so firmware and packages must not contain secrets.

It is stored in the per-user config folder (owner-only permissions on macOS and Linux). `<PREFIX>_TOKEN` overrides it.

## release.config.mjs

| Field | For | Meaning |
|---|---|---|
| `kind`, `id`, `label` | all | `id` is permanent: people type it in commands |
| `dir`, `entry`, `allowScripts` | npm | package folder; file started by `run`; native dependencies whose install scripts may run |
| `target`, `flashSize` | firmware | esptool `--chip` value and e.g. `8MB` |
| `image` or `parts` | firmware | one merged image, or `[[offset, file], …]` to merge |
| `select` | firmware | answers to the `dimensions` in `product.js` |
| `settings: true` | firmware | the image keeps site settings in the region from `product.js`; checked against its partition table |
| `link` | firmware | `{ name, version }` for boards that must match |

## Publishing

```bash
npm run release -- 1.2.0 --stage-only     # build and stage in release-out/, publish nothing
node bin/cli.js install --path release-out/v1.2.0
npm run release -- 1.2.0                  # the same, then publish with gh
```

It needs `gh` logged in with write access. It refuses modified tracked files (`--allow-dirty` publishes a pre-release),
refuses a public repo, and uploads to a draft that it then makes visible, so nobody sees half a release. If an upload
fails, delete the draft on GitHub and run it again. `1.2.0-rc.1` becomes a pre-release: only people who choose it get it.

To withdraw a bad release, mark it as a pre-release (`gh release edit v1.2.0 --prerelease`); the previous stable one becomes the default.

## Giving people the CLI

It is inside the private repo too, so the first copy has to be handed over. Send them `acme-cli-x.y.z.tgz` from the
release, together with their token:

```bash
npx ./acme-cli-0.1.0.tgz          # run once
npm i -g ./acme-cli-0.1.0.tgz     # or install the command
```

Recent npm versions warn that the install script of `@serialport/bindings-cpp` was blocked. It is harmless on common platforms,
where a prebuilt binary is used; mention it in the README, because users will see it.

Later releases carry the current CLI, and the CLI says when a newer one is available. Raise the version in
`cli/package.json` whenever the CLI changes.

Behind a company proxy, recent Node versions need `NODE_USE_ENV_PROXY=1` for `HTTPS_PROXY` to apply.

## manifest.json

`{ schema: 1, version, commit, artifacts: [{ id, kind, file, bytes, sha256, … }] }`. CLIs already installed will read
future manifests: adding optional fields and new kinds is safe, while changing or removing a field needs a higher `schema`,
which older CLIs refuse with a request to update. The checksum catches damaged and mismatched files. It is not a signature:
whoever can publish to the repo controls both.
