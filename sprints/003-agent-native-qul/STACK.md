# Sprint 003 stack

Layers are cut from `sprint/003-agent-native-qul` at chunk boundaries and opened as draft PRs.
Each layer's base is the layer below it; the first is based on `main`. Layers are merged forward,
never rebased or force-pushed, while the sprint runs.

| # | Chunk | Branch | PR | Base | Stories | Files |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | A | `stack/003-01-docs-markdown-edge-base` | #1175 | `main` | 003-01 (+ 2 review fixes) | 11 |
| 2 | B | `stack/003-02-cli-auth-migrations` | #1177 | layer 1 | 003-02 | 6 |
| 3 | C | `stack/003-03-cli-auth-flow` | #1178 | layer 2 | 003-03 (+ 3 review fixes) | 21 |
| 4 | D | `stack/003-04-dual-mode-downloads` | #1184 | layer 3 | 003-04 (+ 2 review fixes) | 6 |
| 5 | E | `stack/003-05-catalog-json-and-manifest` | #1185 | layer 4 | 003-05, 003-06 (+ 3 review fixes) | 9 |
| 6 | F | `stack/003-06-qul-cli` | #1193 | layer 5 | 003-07, 003-08 (+ 5 review fixes) | 29 |
| 7 | G | `stack/003-07-discovery-ui-browser` | #1195 | layer 6 | 003-09..11 (+ 3 review fixes) | 39 |
| 8 | H | `stack/003-08-validation-and-docs` | #1198 | layer 7 | 003-12, 003-13 | 8 |
