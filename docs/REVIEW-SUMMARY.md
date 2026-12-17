# Final check: the four Unit PRs

Reviewer: Claude review session, 2026-12-17 (final merged check). Nothing was merged into `main` or any PR branch, approved or closed. Details, per PR, are in the section "Final check 2026-12-17" of each branch's `REVIEW.md`.

## Verdict per PR

| PR | Branch | What | Verdict |
| --- | --- | --- | --- |
| 1 | `claude/unit-gap2-payments-review` | Check payment review, cancels, returns, stop payments | **READY** |
| 4 | `claude/applications-fraud-fields-eb2mr3` | Applications desk, real fraud fields | **READY** |
| 3 | `claude/unit-gap9-revenue` | Revenue and reserve reads, interchange, interest | **READY** (two small fixes by me) |
| 2 | `claude/unit-gap7-seeders` | Sandbox seeders | **READY** |

"READY" means: it type-checks and its tests pass offline, alone on `main` and in the merged tree, and I found nothing that breaks it. It does not mean it was run against Unit.

## Merge order: 1, 4, 3, 2

1. **PR 1** (nothing depends on it).
2. **PR 4** (adds the `http.put` and `http.patch` grants; PR 2 is built on it).
3. **PR 3** (adds the second secret `UNIT_ORG_ACCOUNTS`).
4. **PR 2** last (already rebased on PR 4, so there is no duplicate code left).

## What I did

In a scratch branch (never pushed) from `main` I merged the four in that order, then ran, on the final tree: `tsc --strict` against stub `submilli:*` modules; all five test files in Node; PR 3's own fake-Unit/fake-policy harness (39 checks); a check that `capabilities.yaml` matches the `@capability` lines (83 of 83, same fields, no duplicate names) and that no function or type name is exported twice. I also type-checked and tested each branch alone against `main`, and each intermediate step of the merge. All green.

Greps on the merged tree:

- **PR 3 and `accountKind`:** none of the seven public functions takes `accountKind` or a config. The kind comes from the live account's id and the operator secret `UNIT_ORG_ACCOUNTS`. (The tier table `table` and the date `period` are data; they never reach `check()`.)
- **Interchange is dollars everywhere:** PR 2 `setInterchange` takes dollars and sends hundredths of a cent; PR 3 reads and reports exact dollar strings. They agree.
- **PR 2 has none of PR 4's four sandbox application and document functions** (or `DocumentRejectInput`, or their four capabilities) a second time. Its `applications.ts` is identical to PR 4's.

## Conflict and rebase notes

I did not rebase or merge any PR branch. Merging in order against a moving `main` gives:

| Step | Conflicted files | How trivial |
| --- | --- | --- |
| PR 1 onto `main` | none | clean |
| PR 4 onto that | `capabilities.yaml`, `lib.ts`, `types.ts` | end-of-file appends; keep both |
| PR 3 onto that | `README.md`, `capabilities.yaml`, `lib.ts`, `types.ts` | same; one wording fix in the README (below) |
| PR 2 onto that | `capabilities.yaml`, `lib.ts` | same; PR 2 is already on PR 4, so `README.md`, `types.ts` and `docs/readme.md` merged alone |

Things that are easy to get wrong when resolving (each one is caught by `tsc` or the capabilities check):

- **`lib.ts` and `types.ts`:** the closing `} from "./types";` (lib) and `}` plus the `// ----` rule (types) are shared lines that git leaves after the second block. Delete the markers and the first block is left unclosed (TS1131). Put the closing line after each block.
- **`capabilities.yaml`:** the conflict chunks cut entries in half. Merge by entry name, not by chunk. The `requires:` list must end with `http.get`, `http.post`, `secrets.get UNIT_SANDBOX_TOKEN`, `http.put`, `http.patch`, `secrets.get UNIT_ORG_ACCOUNTS`.
- **`README.md` (PR 3 step):** PR 4 says "All five are required", PR 3 says "All four are required"; after both the policy example has six lines, so the sentence must read "All six are required".
- If PR 4 merges first, PR 2's copy of PR 4's commits drops out; this is only a history effect, the content is identical.

## What I fixed (PR 3 only, pushed to its branch)

- `61b75e9`: `listRevenueAccounts` and `listReserveAccounts` asked the policy before parsing the org-account secret, so a malformed secret surfaced after the policy check; the README said otherwise. Parse first; two new harness checks.
- `3a8b389`: the PR 3 harness stubs lacked `put` and `patch`, so its type-check broke once PR 4 was merged. Stubs added.

PR 1, PR 4 and PR 2: no code change; only the docs (REVIEW, STATUS outbox).

## Still unverified (needs the live sandbox or the real build)

- `submilli build check --deny-warnings` and `submilli build test` (not available in this session). In particular: does `submilli:http` export `put` and `patch`, and are `http.put` / `http.patch` the capability names (PR 4)? Are `unknown`, `object` and `as unknown as` accepted (PRs 2, 3, 4)? The base test that expects a `TypeError` from typed `JSON.parse` could not run in Node.
- Calls the Unit docs digest does not cover, and the demo leans on: the cancel and beneficial-owner calls and the `Required` document word (PR 4); the card reading `SuspectedFraud` after the fraud call, the fraud and interchange response shapes, and whether a seeded check over $25,000 asks for extra verification (PR 2, PR 1); the `interchange` field name, the interest-total shape and `extraFields[account]=interestTerms` (PR 3); the check and ACH return-reason lists and the `receivePaymentTransaction` link (PR 1).
- The merged package was never run against the live sandbox. unit.co is blocked from this session, so I did not re-read Unit's docs; "the card fraud call is documented" is the seeders author's statement.
- The live board was not updated: `LIVE_BOARD_TOKEN` is not set here.

## Decisions needed from Ehud

None to merge. Two actions, not decisions:

1. Create the space secret `UNIT_ORG_ACCOUNTS` (`{"revenue":[ids],"reserve":[ids]}`) and grant `secrets.get` for it and for `UNIT_SANDBOX_TOKEN`; and grant `http.put` and `http.patch` to every agent that uses the package. Unset, the revenue reads still work but treat every account as a customer.
2. After the merge, run `submilli build check --deny-warnings` and `submilli build test` on the Mac, then one pass of the seed order (`resources/seed-orchestration.md`) on the live sandbox.

## Other notes

- Sandbox only: all four PRs call only `https://api.s.unit.sh/` and read only `UNIT_SANDBOX_TOKEN` (and `UNIT_ORG_ACCOUNTS` in PR 3). Nothing invents an approve or reject for wires or check deposits.
- PR 1's README section is appended after "License"; move it above "Install" when convenient.
- No Big Brain or company context was read; no network call to unit.co.
