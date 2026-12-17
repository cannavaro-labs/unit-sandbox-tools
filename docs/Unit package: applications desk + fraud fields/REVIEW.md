# Review: applications operations and real fraud fields (PR 4)

Reviewer: Claude review session, 2026-12-17. Reviewed against the docs digest and the desk rules.

## Verdict: READY

It can merge as it is, after PR 1. Two things to know first: it adds two new needs to the whole package (`http.put` and `http.patch`), and a few calls are unverified (below).

## What I checked

I ran every operation against a fake Unit with the demo rules written as code, and looked at what `check()` received and what was sent.

**Fraud desk**
- Freeze with reason `Fraud` while one of the account's cards is `SuspectedFraud`: **allowed**. The card list is read inside the operation (`GET cards?filter[accountId]=…`), not taken from the caller.
- Freeze with reason `Other`: **blocked**, nothing sent.
- Freeze with reason `Fraud` when no card is `SuspectedFraud`: **blocked**.
- Close (either reason): **blocked**, nothing sent. The fraud agent file also has `account.close` on deny.
- On close, `freezeReason` is the account's real Unit freeze reason; on freeze it is the reason asked for. `fraudFlag` (the old demo tag) is still passed, for compatibility.

**Applications desk** (program unit)
- Upload a document: **allowed** only when the application is `AwaitingDocuments` and that document is `Required` (`documentRequested: true`). **Blocked** when the application is `PendingReview`, or when the document is already received. The PUT goes to the sandbox host with the file's content type.
- Cancel an application that is a duplicate: **allowed** (`isDuplicate: true`).
- Edit a beneficial owner: **blocked** by default (nothing sent). If a rule did allow it, the call still refuses an owner that does not belong to the application.
- Approve / deny an application and approve / reject a document are separate `sandbox.*` capabilities, for seeding only.
- All five governed fields (`program`, `status`, `applicationType`, `documentRequested`, `isDuplicate`) are read from the live application and its documents inside the operation.

**Endpoints against the digest.** In the digest and matching: applications create (business), get with `extraFields[application]=evaluationFlags,decisionReasonCodes`, list with `filter[tags]` and `filter[status][0]`, documents list, upload (`PUT`, `image/png`, `image/jpeg` or `application/pdf`, 20 MB), download, and sandbox approve / deny (`applicationApprove`, `applicationDeny`) / document approve / reject. Sandbox host only, secret by name only. The capabilities file matches the code (49 of 49, same fields).

## Issues fixed

- `ecb6be3`: comment only. The header listed some unverified items but not the **cancel** call (`POST applications/{id}/cancel`, body `applicationCancel`) and the **beneficial-owner update** (`PATCH beneficial-owner/{id}`). The digest ends before both. Now listed.

## Issues still open

1. **New package-wide needs: `http.put` and `http.patch`.** Every agent that uses the package must now grant all five (get, post, put, patch, secrets). The author updated `resources/fraud-agents.yaml`. Anything else deployed will fail to register until it grants them. It is also unverified that `submilli:http` exports `put` and `patch` with the same shape as `post`, and that the capability names are `http.put` and `http.patch`. If either is wrong, `submilli build check` will fail on this PR. This is the biggest build risk of the four PRs.
2. **`isDuplicate` is a judgment call.** Two applications that share an email (case-insensitive), SSN or EIN of the same program are both "duplicates" of each other, so the original can be cancelled too. It scans the program's 500 newest applications. Unit probably does not return the SSN, so in practice it is the email only. The seeding PR does not create a duplicate pair; make two applications with the same email.
3. **The "Required" document status is a guess** (flagged by the author). If Unit uses another word, `documentRequested` is never true and the upload is always blocked.
4. Freeze accepts only `Fraud` and `Other`; Unit's own `ByBank` is not offered. Fine for the demo.
5. `suspectedFraudCard` looks at the first 100 cards of the account only.
6. `resources/seed-plan.md` now says "freeze A1 for fraud" needs a `SuspectedFraud` card. That card comes from PR 2's `markCardSuspectedFraud`, whose endpoint is unverified.
7. PR 2 duplicates four of these operations (see its REVIEW). PR 4 should keep them; PR 2 rebases.
8. Merging will conflict at the end of `lib.ts`, `types.ts`, `capabilities.yaml` with the other PRs, and in `packages/unit/docs/readme.md` with PR 2.

## Unverified (not in the digest, nothing run against Unit)

- The cancel call and the beneficial-owner update (see above).
- `submilli:http` `put` / `patch`, and how a binary file travels as a string (upload and download).
- Document attribute names (`documentType`, `reason`, `reasonCode`) and the `Required` status.
- The shapes of `evaluationFlags` and `decisionReasonCodes`, the officer / contact / beneficial-owner shapes in the business application, and the sandbox deny / reject bodies.
- Whether Unit returns `ssn` / `ein` on an application read.

## What I could not run

- `submilli build check` and `submilli build test` (no `submilli` command here). I type-checked with `tsc` against stub `submilli:*` modules and ran `applications.test.ts` and the base test in Node with stubs.
- Two behaviours of the real runtime cannot be copied in Node: typed `JSON.parse` (the file uses `object` for the flag fields; unknown if that is accepted) and anything that needs the live API.
- Nothing was run against the live sandbox.

## Final check 2026-12-17

**Verdict: READY** (unchanged). No code change in this pass.

### Tests run

How I ran it (there is no `submilli` command in this session):

- `tsc --strict` (TypeScript 6.0) against stub `submilli:*` module declarations (`get`, `post`, `put`, `patch`, secrets, security, url, test), and every test file in Node with stub runtime modules. The stubs have no secret and make no request, so the tests stop where the real ones do. Two behaviours of the real runtime are copied or skipped in Node: JSON keys are written sorted (copied; the base `ownedTags` test relies on it) and `JSON.parse` is checked against declared types (cannot be copied: the one base-test line that expects `TypeError` from `parseResource` is skipped in my run, and it also fails on plain `main`).
- A script that reads `capabilities.yaml` and every `@capability` line, and checks names, fields and duplicate exports.

- **This branch alone on `main`:** type-check clean; `applications.test.ts` and `lib.test.ts` pass; `capabilities.yaml` has 49 entries, matching the 49 `@capability` lines, no duplicates, no name exported twice.
- **In the scratch merge (order 1, 4, 3, 2):** merged second, after PR 1. Tree after this step: type-check clean, `applications`, `lib` and `payments-review` tests pass, 63 capabilities, none duplicated.

### Rebase and merge notes

- **Conflicted after PR 1, trivially:** `capabilities.yaml`, `lib.ts`, `types.ts` (all end-of-file appends). `README.md` and `docs/readme.md` merged on their own.
- `lib.ts` and `types.ts`: keep both sides. Watch the shared closing line: git leaves one `} from "./types";` (in `lib.ts`) or `}` plus the `// ----` rule (in `types.ts`) after the second block, so a plain "delete the markers" leaves the first block unclosed. `tsc` reports it at once (TS1131).
- `capabilities.yaml`: git cuts the sorted entries at odd places, so do not edit by hand; merge by entry name. The `requires:` list gains `http.put` and `http.patch` (it must keep both, plus whatever PR 3 adds).
- This PR is the base of PR 2: PR 2's branch already contains these commits (same `applications.ts`, byte for byte). After this merges, PR 2 shows only its own commits.

### Still open (none block the merge)

- Same as above in this file: `put` and `patch` exported by `submilli:http` is the biggest build risk; the cancel, beneficial-owner and `Required` document word are UNVERIFIED.

### What I could not run

- `submilli build check --deny-warnings` and `submilli build test`: there is no `submilli` command here.
- Whether the real build accepts TypeScript forms the base code does not use (`unknown`, `object`, object spread, `as unknown as`, and for the applications code `put` and `patch` from `submilli:http`).
- Nothing was run against the live sandbox (and unit.co is blocked from this session, so the docs were not re-read; only what is already in the repo and the earlier review was used).
- The live board was not updated: `LIVE_BOARD_TOKEN` is not set in this session.

## Branch update for merge 2026-12-17

Merge-prep session. `main` now has PR 1 (merge commit 76740a6). I merged `origin/main` into this branch with a plain `git merge` (no rebase, no force push). Merge commit 9369c44. The owner still merges the PR on GitHub; nothing was merged into `main`.

### What conflicted

- `packages/unit/capabilities.yaml`, `packages/unit/src/lib.ts`, `packages/unit/src/types.ts`: end-of-file append collisions with PR 1. `README.md` and `docs/readme.md` merged on their own.

### How it was resolved (keep both sides)

- `capabilities.yaml`: merged by entry name, not by chunk. 49 entries here + 51 on `main` = 63 (37 are common). Two entries exist on both sides (`unit.co/account.close`, `unit.co/account.freeze`); `main`'s copy equals the merge base, only this PR added `freezeReason` and `suspectedFraudCard`, so this branch's copy was kept. `requires:` has each need once: `http.get`, `http.post`, `http.put`, `http.patch`, `secrets.get UNIT_SANDBOX_TOKEN`.
- `lib.ts`: both export blocks kept; each keeps its own closing `} from "./types";` line.
- `types.ts`: both blocks kept, with the `// ----` rule restored before PR 1's block.
- `README.md` says "All five are required": correct for this tree (four `http.*` plus one secret).

### Checks run on the merged tree (merge commit 9369c44)

- `tsc --strict` (TypeScript 6.0.2) against stub `submilli:*` modules (get, post, put, patch, secrets, security, url, test), whole package including all tests: clean.
- Node tests with stub runtime: `applications.test.ts`, `lib.test.ts`, `payments-review.test.ts`: all pass.
- `capabilities.yaml` vs `@capability` lines: 63 of 63, same names and fields, no duplicate entries, no duplicate `requires`; no function or type name defined or re-exported twice.
- No conflict markers left (`git diff --check` clean).

### What could not be run

- `submilli build check --deny-warnings` and `submilli build test`: there is no `submilli` command here. Same open risks as above (`put`/`patch` exported by `submilli:http`, `unknown`/`object`/`as unknown as` accepted).
- One base-test line is skipped in Node: `expectException(..., "TypeError")` for `parseResource` needs the real runtime's typed `JSON.parse` (it also fails on plain `main`).
- Nothing ran against the live sandbox. unit.co was not fetched.
- The live board was not updated: `LIVE_BOARD_TOKEN` is not set in this session.
