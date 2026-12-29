---
name: glyph
license: MIT
metadata:
  version: 0.3.0
  repository: https://github.com/Suikyoo/glyph
description: Makes a project installable by other people through an interactive terminal (TUI) installer that downloads prebuilt files from private GitHub Releases, with a read-only GitHub token (PAT) as the only login. Covers npm/Node apps and services, and ESP32/Arduino/PlatformIO firmware flashing with Wi-Fi/MQTT site settings. Teaches the whole flow and when to run each action - plan-install (decide how to split the project into installable pieces), setup (publish script using gh), create-tui (the TUI in ./cli), tui-design (its layout, wording, colours, signature drawing and an animated rune header for the installer or a README), contribute (offer to report a problem or new use case to this skill's repo). Use this whenever the user wants an installer, setup wizard, updater, flasher or deployment CLI, wants technicians or customers to install or flash something without source code or a toolchain, wants to ship private binaries through GitHub Releases, asks to add another app or board to such a CLI, or wants one to look better or match their product, even if they don't say "TUI" or name this skill.
---

# Glyph

Glyph turns a project into a small Node CLI that people run with `npx` or `npm i -g`. It asks once for a GitHub token, lists the
releases of a private repository, and installs or flashes what they pick.

```
source repo ──release.mjs──> private releases repo (binaries + manifest.json) ──PAT──> CLI: install / flash
```

Three decisions make this work, and everything else follows from them:

- **Releases live in their own private repo with no source in it.** GitHub does the authentication, and a token limited
  to that repo cannot expose the code. That is why there is no login server to build.
- **`manifest.json` is the contract.** The publish script writes it and the CLI reads it. The CLI trusts a file only if its
  size and SHA-256 match.
- **The user's machine never compiles.** It needs Node and internet access; esptool is fetched automatically.

## The flow

There are four actions that build the installer, plus `contribute`, and **you** choose and run them. Users describe a goal ("let the
technicians install this"); do not ask them to pick an action or expect them to know the names. If they do name one, start there.

Look at the project first, then enter the flow at the first row that applies:

| What you find | Run |
|---|---|
| No installer yet, no `docs/install-plan.md`, and it is not obvious how the project divides (several apps or boards, Docker, compiled-in settings) | `plan-install` |
| No installer yet, but only one app or one board with a working build | skip the plan file (boards that share one sketch count as one): state the plan in a few lines, then `setup` |
| No `cli/release.config.mjs`, or it still has the sample artifacts | `setup` |
| No `cli/src/product.js`, or it still has the sample services, dimensions or fields | `create-tui` |
| The installer works, but `cli/src/theme.js` is as scaffolded, or the user dislikes how it looks or reads | `tui-design` |
| All in place, and a piece is new or changed | update the plan, then only the parts of `setup` and `create-tui` it affects |
| All in place, and something fails | find the failing step; do not scaffold again |

`contribute` is not a step in this table. Consider it once, when the work is finished; see below.

Go from one action to the next without being told to. Stop for the user only at these points:

- **After `plan-install`, if it left a decision only they can make**, such as replacing a Docker service or changing firmware to
  read its settings from NVS. Without such a decision, summarize the plan and continue.
- **Before anything visible outside this machine**: creating the releases repo, publishing a release, posting an issue.
- **For things only they have**: a token, a board, the name of the releases repo if it cannot be inferred.

`setup` normally comes first, because a staged release gives `create-tui` something real to install. They also work in the other
order. Both start from the same scaffold, since the publisher and the CLI share the manifest and settings-layout code. If
`./cli` does not exist, whichever runs first creates it:

```bash
node <skill>/scripts/scaffold.mjs --out ./cli --command acme --title "Acme" --repo owner/acme-releases --with npm,firmware
```

`--with` takes `npm`, `firmware` or both. If `./cli` already holds something else, do not use `--force`: look at it,
then either adapt it or agree on another folder with the user.

### plan-install

Read `references/plan-install.md` and follow it: survey the project, match each piece to a pattern that already works, and
write the plan. Change nothing else in this action.

Done when every piece has a pattern or is listed as left out, and each blocker has a recommendation.

### setup

1. Read `references/releases.md`. Scaffold if needed.
2. Fill in `cli/release.config.mjs`: the build commands that already work in this project, and one artifact per piece.
   For an npm app read `references/npm-app.md`; for firmware read `references/firmware.md`.
3. Set the repo and, for firmware, `firmware.settings.region` in `cli/src/product.js`; the publisher checks images against it.
4. Prove it locally: `npm run release -- 0.1.0 --stage-only` in `cli/`, then look at the staged `manifest.json`.
5. Check `gh auth status`. Creating the releases repo and publishing are visible outside this machine, so show the exact
   commands and get a yes before running them.

Done when a staged release exists with every planned artifact in its manifest. Publishing may still be waiting for the user.

### create-tui

1. Scaffold if needed. Fill in `cli/src/product.js`; it is the one file meant to be product-specific.
2. For an npm app read `references/npm-app.md`; for firmware read `references/firmware.md`.
3. If the product needs a flow the template lacks, read `references/tui.md` and add it as a feature.
4. `npm install && npm test` in `cli/`. The tests adapt to `product.js` and run the real CLI against a fake GitHub and
   a stub esptool, so they check your configuration as well.
5. With a staged release available, try it for real: `node bin/cli.js install --path release-out/v0.1.0`. Set
   `<PREFIX>_HOME` to a temporary folder so that the user's own installation is not touched.
6. Write `cli/README.md` for the person installing: how to get the CLI and a token, the first run, common problems.
7. Run `tui-design`, then stage again. The CLI is packed into every release, so the one staged by `setup` still holds the unfinished CLI.

Done when the tests pass and the real CLI has installed the staged release, or listed its images for firmware.

### tui-design

Read `references/tui-design.md` and follow it: decide whether the installer is a guide or a control panel, fix the wording, take colours from
the product, and add a signature drawing only if the product suggests one. It also has the rain, the product's name in runes among falling
characters, for the installer's opening and long jobs and as an animated README header; use it when the user asks for something striking or the product suits it. It works on an installer that already runs; for an existing CLI not made
from this template, apply the same decisions to its own code instead of replacing it.

Done when you have looked at every `npm run preview` screen at 100, 80 and 50 columns and without colour, and the tests still pass.

### contribute

When the user's own work is done, ask yourself whether this session showed something the next user of this skill would benefit from:

- **A problem with the skill**: an instruction was wrong or missing, or the template had a bug you had to fix or work around.
- **A new use case**: you made a kind of project installable that `references/plan-install.md` does not list, or had to leave a piece out
  because nothing here covers it.

If so, read `references/contribute.md` and offer the user to report it. If not, say nothing: a mistake in the user's project, a missing
tool or an expired token is not a problem with the skill. Offer once per session, never in the middle of their work, and post nothing without a yes.

## Working on the template

- Change `product.js`, `theme.js`, `release.config.mjs` and `features/` freely. Change the rest only for a reason: much of it handles
  a failure that is hard to notice, and the comments say which.
- Every menu action also exists as a command, so support can say "run this" and scripts can use it. Keep both calling
  the same function.
- Never put a token in the package, the repo, a command-line option or a log.

## Report honestly

Say what was run and what was not. Tests use a stub flasher and a fake GitHub. Only a real board shows that an image boots
and reads its settings, and only a real token shows that its permissions are right. List those as steps left for the user.
