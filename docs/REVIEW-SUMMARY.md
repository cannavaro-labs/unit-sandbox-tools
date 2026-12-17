# Review summary: the four Unit PRs

Reviewer: Claude review session, 2026-12-17. Nothing was merged, approved or closed. Details are in each branch's `REVIEW.md`.

## Per PR

| PR | What | Verdict | Why, in one line |
| --- | --- | --- | --- |
| 1 | Check payment review, cancels, returns, stop payments | **READY** | Facts are live, every call matches the digest, $26,000 allowed and $60,000 blocked in my run. I fixed two test checks. |
| 4 | Applications operations and real fraud fields | **READY** | Freeze with reason Fraud allowed, close and reason Other blocked, upload allowed only for a requested document, owner edit blocked. Adds package-wide `http.put` / `http.patch` needs (unverified). |
| 3 | Revenue and reserve reads, interchange, interest | **NOT READY** | `accountKind` comes from the caller, not Unit. One decision needed. Interchange unit disagrees with PR 2. |
| 2 | Sandbox seeders | **NOT READY** | Clashes with PR 4 (4 functions, 1 type, 4 capabilities). The card fraud call is not in the digest. I fixed a broken `capabilities.yaml`. |

## Recommended merge order

1. **PR 1.** No dependencies.
2. **PR 4.** Needs the `http.put` / `http.patch` grants on every agent; check the build right after.
3. **PR 3**, once you decide about `accountKind` (or skip it for the first demo).
4. **PR 2**, last. After PR 4 is in, delete from PR 2 the four duplicate operations and their type and capabilities (recipe in PR 2's REVIEW).

## Rebase needed

I did not rebase or merge anything: all four branches sit on the same `main`, and nothing has merged yet.

- Every PR touches the end of `src/lib.ts`, the end of `src/types.ts` and `capabilities.yaml`, so after each merge the next PR shows a conflict in those three files. They are append collisions: keep both sides. `capabilities.yaml` is easiest by taking `main`'s file and adding the branch's entries (or let `submilli build` rewrite it). PR 2 and PR 4 also collide in `packages/unit/docs/readme.md`.
- **PR 2 must rebase on `main` after PR 4**, and remove the duplicates; that part is not just keep-both.
- PR 3 and PR 1 only need the keep-both fix.

I tested this for real: merging all four in a scratch branch (keep both sides, PR 2's duplicates removed) type-checks clean, all five test files pass in Node, and there are 81 capabilities with no duplicate names. Before the clean-up, the only clashes are the PR 2 / PR 4 ones above.

## Things that cut across the PRs

- **Not in the digest, and the demo leans on it:** the card fraud simulation (PR 2), the interchange field, unit and simulation (PR 2 and PR 3), whether a seeded check over $25,000 asks for extra verification (PR 2 and PR 1), the `Required` document word (PR 4), and `http.put` / `http.patch` (PR 4). Each is marked UNVERIFIED in its own PR. A short run on the live sandbox settles most of them.
- **Seeder coverage:** the guide's application, check payments and interchange are covered by PR 2. The fraud card is covered but unverified. A duplicate application pair (for "cancel a duplicate") is not covered; use the same email twice.
- **No invented approvals:** nobody invented an approve or reject for wires or check deposits. The check deposit approve / transmit / clear / return calls in PR 2 are Unit's sandbox simulations, for the seeding agent only.
- **Sandbox only, secrets by name only:** all four PRs call only `https://api.s.unit.sh/` and read only the secret `UNIT_SANDBOX_TOKEN`.

## What I could not run

- `submilli build check` and `submilli build test`: there is no `submilli` command in this session. I type-checked with `tsc` against stub `submilli:*` modules and ran the tests in Node with stubs.
- The real runtime checks `JSON.parse` results against the declared types, and some TypeScript forms (`unknown`, `object`, object spread, `as unknown as`) used by PR 2, 3 and 4 are not used by the base code. Whether the real build accepts them is unknown.
- Nothing was run against the live sandbox. unit.co was not reachable, so only the digest was used.
- The live board was not updated (`LIVE_BOARD_TOKEN` is not set in this session).
