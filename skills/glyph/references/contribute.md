# contribute

Turns something learned in this session into an issue at `Suikyoo/glyph`. The issue appears publicly, or to everyone who
can see that repo, under the user's own GitHub account. So the user decides, and sees the exact text first.

## 1. Look for an existing issue

```bash
gh issue list --repo Suikyoo/glyph --state all --search "<two or three key words>"
```

If one matches, offer a comment on it instead, and only if you have something to add. If it is closed as fixed, the user may just need the
newer version: say so and stop.

## 2. Draft

Title: `Problem: …` or `Use case: …`, specific enough to recognize in a list.

For a problem:

```markdown
**What happened**
**What was expected**
**How to reproduce it** (smallest generic case)
**What fixed it here** (a diff against the template or reference, if there is one)

Skill <metadata.version from SKILL.md> · <harness> · <OS> · Node <version>
```

For a use case:

```markdown
**Kind of project** (runtime, build tool, hardware)
**How the pieces were divided**
**What the skill covered, and what it did not**
**What was added or changed to make it work**

Skill <metadata.version from SKILL.md> · <harness> · <OS> · Node <version>
```

The user's project is private unless they say otherwise. Describe the kind of thing, not the thing: "a panel with two chips" can already
identify a product to someone who knows it. Leave out names of products, companies, people and repos; paths, hostnames, addresses, SSIDs, tokens
and keys; and code or logs from the project. A diff may touch only the skill's own template or references. If the point cannot be made without
such details, tell the user what would be revealed and let them choose.

## 3. Ask once, with the draft in view

Show the title and full body, then ask in one plain question, for example:

> I ran into a problem in the Glyph skill and fixed it here. Want me to post the issue above to Suikyoo/glyph from your
> GitHub account (<login>)?

Get the login from `gh api user --jq .login`. Post only after a clear yes to this text; if they change it, show the new version. On a no, or no answer,
drop it and do not bring it up again.

## 4. Post

Write the body to a temporary file so that the shell cannot change it, then:

```bash
gh issue create --repo Suikyoo/glyph --title "<title>" --body-file <file>
```

Give the user the link. Without `gh`, or when it is not logged in, do not ask for a token: give them
`https://github.com/Suikyoo/glyph/issues/new` and the text to paste. If they want to send the fix itself, that is a pull request to the same repo,
and needs its own yes.
