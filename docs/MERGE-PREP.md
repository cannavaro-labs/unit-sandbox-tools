# Merge prep: three Unit PR branches, 2026-12-17

Merge-prep session. PR 1 is merged (merge commit 76740a6). The owner merges PRs 4, 3, 2 in that order on GitHub. I never merged a PR, never pushed to `main`, never rebased or force-pushed: each branch got a plain `git merge` of the one before it, so after PR 4 is merged, PR 3 and PR 2 merge cleanly in turn (rehearsed locally on a scratch branch, never pushed: clean).

## Per branch

| Order | PR | Branch | Merged in | Merge commit (tested tree) | Head after my push | Checks |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 | `claude/applications-fraud-fields-eb2mr3` | `origin/main` (PR 1) | 9369c44 | cf43ec01ce4beffa831efe5843ca6a677d0ec7fb | green |
| 2 | 3 | `claude/unit-gap9-revenue` | PR 4 branch (cf43ec0) | 873a607 | 00444234746425024b0b3860dca437286c89a1cd | green |
| 3 | 2 | `claude/unit-gap7-seeders` | PR 3 branch (0044423) | 7320f28 | the commit that carries this file (docs only after the merge commit); see the PR 2 comment or `git log -1` | green |

The head of each branch is a docs-only commit (REVIEW section and STATUS outbox) on top of the merge commit; the code of the head equals the code of the tested merge commit. This file cannot name its own commit, so PR 2's final head is in the PR comment.

## Green means (the same procedure as the earlier final check)

- `tsc --strict` (TypeScript 6.0.2) against stub `submilli:*` modules (get, post, put, patch, secrets, security, url, test), the whole package including all tests: clean on all three.
- All test files in Node with stub runtime modules: PR 4: applications, lib, payments-review; PR 3: those plus revenue; PR 2: those plus seed. All pass. PR 3's own harness (39 fake-Unit/fake-policy checks) passes on PR 3 and PR 2.
- `capabilities.yaml` vs `@capability` lines: PR 4 63 of 63, PR 3 70 of 70, PR 2 83 of 83; same names and fields; no duplicate entries; each need once in `requires:`; no function or type name defined or re-exported twice.
- README says "All six are required" (PR 3 and PR 2); "All five are required" on PR 4 (four `http.*` plus one secret), which is correct for that tree.
- No conflict markers; `git diff --check` clean.

## Conflicts and how they were resolved

All were end-of-file appends, resolved by keeping both sides: `capabilities.yaml` by entry name (`account.close` and `account.freeze` were taken from the side that changed them from the merge base: PR 4's `freezeReason` and `suspectedFraudCard`), `lib.ts` and `types.ts` with each block's closing line restored (on PR 3 the first `types.ts` block was left unclosed by git; I closed it), README policy sentence "All six are required". Details per branch: `REVIEW.md`, section "Branch update for merge 2026-12-17".

## What could not be run

- `submilli build check --deny-warnings` and `submilli build test`: no `submilli` command here. Not known: whether `submilli:http` exports `put` and `patch` (capability names `http.put`, `http.patch`), and whether `unknown`, `object` and `as unknown as` are accepted by the real build.
- Node-only stand-ins: the base-test line expecting `TypeError` from `parseResource` is skipped (needs the real runtime's typed `JSON.parse`; fails on plain `main` too); `Temporal.Now.plainDateISO` is stubbed for `seed.test.ts`.
- Nothing ran against the live sandbox; unit.co was not fetched. Calls the docs digest does not cover stay UNVERIFIED as listed in each REVIEW.md.
- The live board was not updated: `LIVE_BOARD_TOKEN` is not set in this session.

## No failed checks, no stop

Every check passed on every branch; nothing is left that needs a decision. The owner's actions are unchanged from `docs/REVIEW-SUMMARY.md`: create `UNIT_ORG_ACCOUNTS`, grant `secrets.get` (both secrets) and `http.put`/`http.patch`, and run `submilli build check --deny-warnings` and `submilli build test` after the merge.
