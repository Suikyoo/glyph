# Glyph

<p align="center"><img src="assets/glyph-7cbb4269.svg" width="820" alt="The word glyph built from small runes, with characters raining slowly behind it, above an installer made with Glyph: a menu, two questions, and a board being flashed."></p>

Glyph is an agent skill that makes a project installable by other people. It gives them a terminal menu that downloads prebuilt files from
your private GitHub Releases, with a read-only GitHub token as the only login. They need Node, but not your source or your toolchain.

It covers npm apps and background services, and ESP32 firmware with per-site settings such as Wi-Fi.

## Use

Describe what you want: "let my client install this without the source", or "our technicians need to flash these boards". The agent
looks at the project and runs what is needed:

| Action | Result |
|---|---|
| `plan-install` | how to divide the project, and what blocks it |
| `setup` | a publish script using `gh`, and a release staged locally |
| `create-tui` | the installer, in `./cli` |
| `tui-design` | its layout, wording and colours, matched to your product, and an animated header like the one above |
| `contribute` | offers to report a problem or a new use case here; nothing is posted without your approval |

The actions are steps inside one skill, not separate commands.

## Install

**Claude Code**

```
/plugin marketplace add Suikyoo/glyph
/plugin install glyph@glyph
```

**Codex**

```
codex plugin marketplace add Suikyoo/glyph
codex plugin add glyph@glyph
```

**Cursor** and other agents that read skills

```
npx skills add Suikyoo/glyph
```

Or copy `skills/glyph` into your agent's skills folder. A Cursor plugin manifest is included as well.

## Status

The template's tests run against a fake GitHub and a stand-in for esptool. They have been run on Windows only. Check a real board and a
real token before you hand an installer to anyone.

## Working on it

- The skill is in `skills/glyph`. `evals/` has two sample projects and the prompts used to try it.
- Test the template: `node skills/glyph/scripts/scaffold.mjs --out ../try --command try-it --repo me/x`, then `npm install && npm test` there.
- For a release, set the same version in `SKILL.md`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` and `.cursor-plugin/plugin.json`.

MIT license.
