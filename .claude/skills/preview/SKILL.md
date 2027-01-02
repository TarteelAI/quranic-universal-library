---
name: preview
description: Run a QUL pull request as a live preview with its own databases, check it, and remove it. Use when asked to deploy, preview or share a QUL PR or PR stack before it merges, or to check or remove a preview.
---

# QUL previews

`bin/preview` needs only `gh`, signed in with write access to the repo. It sets a label; GitHub Actions
builds and Flux deploys. Do not use `kubectl`. Without a number, each command uses the pull request
of the current branch.

| Command | Result |
| --- | --- |
| `bin/preview up [pr]` | Adds the `preview` label and prints the URL. Each push then updates the preview. |
| `bin/preview wait [pr]` | Waits for the head commit. Exits 1 if the build fails or does not start. |
| `bin/preview status [pr] --json` | `state`, `sha`, `live_sha`, `url`, `run` (the build). |
| `bin/preview down [pr]` | Removes the label. Flux deletes the preview. |
| `bin/preview ls` | Lists the previews. |

`built` means that the image is pushed. `live` means that the preview serves the head commit.
`bin/preview` can see `live` only when `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` are set.
Without them, say that you did not check the page.

## Rules

- **Stack:** label only the tip pull request. Its branch contains the others. When a new pull
  request becomes the tip, run `down` on the old one and `up` on the new one.
- Few previews run at a time. Run `ls` first, and ask before you remove one that is not yours.
- A merged or closed pull request loses its preview. Run `down` when the review ends sooner.
- The databases are sanitized copies. Data that you add stays across pushes, until a rebase removes
  a migration that the preview applied.
- Sign in with the accounts in `lib/fake_accounts.rb`. Do not put real personal data in a preview.
- A fork pull request cannot have a preview.
