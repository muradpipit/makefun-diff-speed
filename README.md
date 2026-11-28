# makefun-diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/muradpipit/makefun-diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/muradpipit/makefun-diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

# Diff Speed — fastest exact Myers diff

A dependency-free, drop-in replacement for makefun-diff 1.0.0: for every
case it returns the reference's patch, byte for byte, in about half the CPU
time on the practice set. `solve.js` reproduces the reference's semantics
exactly — line splitting on `\n` only, common prefix then suffix trimming,
Myers's greedy search with the deletion-wins tie-break and no edge pruning,
and the `makefun-diff/1` patch format with 3 lines of context — but runs the
search over interned line ids in one flat `Int32Array` of furthest-x values
(one row per edit distance, kept for an arithmetic backtrack) instead of the
reference's per-cell path objects and component lists. No network, no clock,
no randomness: the same input always returns the same string, and nothing is
cached from one case to the next.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Practice-set results

| case | old lines | new lines | edits (D) | this entry | house baseline |
|------|-----------|-----------|-----------|------------|----------------|
| g-0001 | 27,072 | 27,371 | 3,793 | ~129 ms | ~382 ms |
| g-0002 | 25,134 | 25,347 | 3,979 | ~127 ms | ~383 ms |
| g-0003 | 31,524 | 31,817 | 3,477 | ~103 ms | ~288 ms |
| g-0004 | 21,584 | 21,869 | 3,739 | ~111 ms | ~320 ms |

Per-case `run()` medians of 3 in-process runs; whole practice set (4 cases,
one process run): **~0.81 s** for this entry vs **~1.65 s** for the house
baseline (medians of 5 runs each, same machine), about **2.0× faster**. Kit scorer on the practice set: `passed 1,
cases_passed 4/4`; two runs write byte-identical output. Output was also
checked against the reference on 11,712 extra differential-test cases
(random texts, edge cases, CRLF, bare final lines): all identical.

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=16hpme30&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>

---
