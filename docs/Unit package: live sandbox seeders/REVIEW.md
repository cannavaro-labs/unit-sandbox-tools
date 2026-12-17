# Review: sandbox seeders (PR 2)

> Updated 2026-12-17: see **Follow-up 2026-12-17** at the end. Open items 1, 2, 4, 5 and 6 below, and the fraud and interchange entries under Unverified, are resolved there. The verdict and details below are the first review, kept for the record.

Reviewer: Claude review session, 2026-12-17. Reviewed against the docs digest and the desk rules.

## Verdict: NOT READY

Two reasons, both need a person to decide or confirm:

1. **It clashes with the applications PR (PR 4).** Both define the same four functions, one type and four capability names. Merge both and the build breaks.
2. **The call that makes a card `SuspectedFraud` is not in the docs digest.** The fraud demo depends on it.

Merge it last, after PR 4, with the small clean-up below.

## What I checked

- **Every seeder calls `check()`** with `program` read from the live record (the owning customer, or the application's tag). All 16 `unit.co/sandbox.*` capabilities have a `program` field. `applicationInputFor` sends nothing, so it needs no check.
- **Endpoints against the digest.** In the digest and matching: check deposit approve / transmit / clear / return, sandbox check payment create, mail / InLocalArea / InProduction / ReRoute / deliver / returnToSender, sandbox wire receive and transmit, sandbox received ACH create and complete, application approve / deny, document approve / reject, and the reserved SSNs (000000001 denied, 000000003 AwaitingDocuments, 000000004 PendingReview). Sandbox host only, secret by name only.
- No wire or check-deposit approval is invented. The check deposit approve/transmit/clear/return calls are Unit's **sandbox simulations**, not desk actions: give them only to the seeding agent.
- **Guide coverage** (what the demo needs):

| Needed | Covered? |
| --- | --- |
| One application to work on (AwaitingDocuments) | Yes: `applicationInputFor("AwaitingDocuments", …)` plus the existing `createIndividualApplication`. The document upload comes from PR 4. |
| A fraud-flagged card (SuspectedFraud) | Code is there (`markCardSuspectedFraud`), but its endpoint is UNVERIFIED. |
| Check payments at $26,000 and $60,000 | Yes: `createSandboxCheckPayment(account, { amountCents: 2600000 })` and `6000000`. Whether Unit then asks for extra verification is UNVERIFIED. |
| Interchange on card purchases | Code is there (`setInterchange` after `simulateCardPurchase`), endpoint and unit UNVERIFIED. |
| Two applications that duplicate each other (for "cancel a duplicate") | Not covered. Make two applications with the same email. |

## Issues fixed

- `a1e4eca`: the 16 new capability entries had been added **after** the `requires:` list in `capabilities.yaml`, so they were declared as needs, not as provided capabilities. Moved them into `provides`. The file now matches the `@capability` lines in the code (53 of 53, same fields).
- `5fd1765`: comment and STATUS only. Marked the unverified calls (below).

## Issues still open

1. **Duplicates with PR 4.** Both define `approveSandboxApplication`, `denySandboxApplication`, `approveSandboxDocument`, `rejectSandboxDocument`, the type `DocumentRejectInput` (different fields: `reasonCode` here, `reasonText` there) and the capabilities `sandbox.applicationApprove`, `.applicationDeny`, `.documentApprove`, `.documentReject` (different fields). PR 4's versions also read `applicationType` and `documentRequested`. **Fix, after PR 4 is merged:** rebase this branch on `main`, then delete those four functions from `seed.ts`, their export names in `lib.ts`, `DocumentRejectInput` in `types.ts` and their four entries in `capabilities.yaml`. I tried exactly that in a scratch merge of all four PRs: it type-checks, all five test files pass in Node, 81 capabilities, none duplicated. I did not do it here because it depends on PR 4 landing first.
2. **Interchange unit disagrees with PR 3.** `setInterchange` sends hundredths of a cent (15000 = $1.50). The revenue reads (PR 3) read `attributes.interchange` as cents. One of them is wrong, and neither is in the digest. Check on the live sandbox before the demo.
3. **No check deposit and no outgoing wire can be created** by this package (author said so). Step 17 and `transmitSandboxWire` need an id made some other way. Unit's check origination call (`POST /check-payments`) is in the digest and could seed an outgoing check, but needs a counterparty; not built.
4. The seeder runs once; the simulation calls take no idempotency key, so a re-run duplicates the data.
5. Dialect risk: `applicationInputFor` uses object spread (`{ ...input, ssn }`). The base code uses none. Unknown whether `submilli build check` accepts it.
6. Merging will conflict at the end of `lib.ts`, `types.ts`, `capabilities.yaml`, and in `packages/unit/docs/readme.md` (also edited by PR 4).

## Unverified (not in the digest, nothing run against Unit)

- `POST /sandbox/cards/{id}/fraud` (`markCardSuspectedFraud`): path, verb, empty body. **This was not listed as unverified by the author; I added it.**
- `POST /sandbox/transactions/{id}/interchange-enrichment`, its body type `interchangeEnrichment`, and the interchange unit.
- Whether a simulated check payment over $25,000 gets additional verification `Required`. The digest also words the simulation as the account "receiving" the check payment, which may not be the outgoing check the Payments desk approves.
- The `documentReject` body, the `applicationApprove`/`applicationDeny` bodies, the `wirePayment` relationship type, and the read paths `check-payments/{id}`, `payments/{id}`, `received-payments/{id}`.

## What I could not run

- `submilli build check` and `submilli build test` (no `submilli` command here). I type-checked with `tsc` against stub `submilli:*` modules and ran `seed.test.ts` in Node with stubs. That test only checks input rules and the missing-secret stop; it never sends a request.
- I also ran two seeders (`markCardSuspectedFraud`, `createSandboxCheckPayment` at $26,000 and $60,000) against a fake Unit: the right paths and bodies are sent and `check()` gets `program` and `amount` in dollars.
- Nothing was run against the live sandbox.

## Follow-up 2026-12-17

Branch rebased onto PR 4 (`origin/claude/applications-fraud-fields-eb2mr3`, tip `d27fee5`), PR 2's target stays `main`. The owner OK'd rewriting this branch; pushed with `--force-with-lease` to `claude/unit-gap7-seeders` only. When PR 4 merges, its commits drop out on a rebase onto `main`. The end-of-file collisions in `lib.ts`, `types.ts`, `capabilities.yaml` and `docs/readme.md` were resolved by keeping both sides.

### What changed

Commit ids are those on the rebased branch.

- `94355f9` code, tests and capabilities:
  - **Duplicates removed.** `approveSandboxApplication`, `denySandboxApplication`, `approveSandboxDocument`, `rejectSandboxDocument`, the type `DocumentRejectInput` and the capabilities `sandbox.applicationApprove`, `.applicationDeny`, `.documentApprove`, `.documentReject` now exist once, PR 4's (applications.ts). Nothing in the seed code called the old ones; the seed order calls PR 4's `approveSandboxApplication(applicationId)` (same call, now returns an `ApplicationRecord`). PR 4's `DocumentRejectInput` uses `reasonText`. Tests of those four moved out (PR 4's `applications.test.ts` covers them).
  - **Duplicate application pair.** `seedDuplicateApplicationPair(input, secondSsn?)` in `lib.ts` (it reuses `createIndividualApplication`; seed.ts cannot import lib.ts without a cycle). It creates two individual applications for the same person and email in the given program, with distinct ids, reads both back from Unit and runs them through PR 4's own `isDuplicateApplication` (same `tags.program`, same email in any case, or same SSN/EIN). It throws if the live records do not match. The rule is symmetric, so `isDuplicate` is true for both; the desk cancels the second. New capability `unit.co/sandbox.duplicateApplicationPair { program }`. The optional `secondSsn` exists because whether Unit's sandbox refuses a repeated SSN is UNVERIFIED; the seed order uses SSN 000000004 and 000000002 (both in the docs) so the pair does not depend on it, and both stay in a status the desk can cancel.
  - **Card fraud call.** Path, verb and no body are confirmed by Unit's docs ("Mark Card as Suspected fraud", `POST /sandbox/cards/{cardId}/fraud`, fires Card Status Changed). The UNVERIFIED mark stays only on the resulting card status being `SuspectedFraud`: the docs say "Mark a card as suspected fraud" and show no response. The function returns the status Unit actually returns and does not assume it.
  - **Interchange.** `setInterchange` now takes DOLLARS (package-wide unit) and converts to Unit's integer in hundredths of a cent with `interchangeHundredthsOfCent`: `0.0121` sends 121, `1.5` sends 15000. It goes through the shortest decimal text of the number, so there is no float drift (`0.07 * 10000` is `700.0000000000001`, this gives 700), and anything that is not a whole number of hundredths of a cent (`0.00005`, `0.1 + 0.2`, `1e-7`, zero, negatives, NaN) is refused with `RangeError`. The call is marked verified by the docs: `POST /sandbox/transactions/{id}/interchange-enrichment`, data type `interchangeEnrichment`, attribute `interchange` (integer), relationship `account` (depositAccount). Unit's transaction record then shows `interchange` as a dollar string (`"0.0121"` for 121). The `check()` fact `interchange` is in dollars.
  - **Dialect risk (old open item 5).** No object spread in seed code or its tests any more: `applicationInputFor` copies fields explicitly (`copyApplicationInput`).
- `96d68bf` docs: both readmes, `resources/seed-plan.md`, `resources/seed-orchestration.md` (new steps 5b duplicate pair and 13b the $60,000 check payment; fraud and interchange wording; idempotency note).
- The commits that touched PR 2's earlier history were replayed by the rebase and have new ids: seeders `76f454d`, tests and docs `94cac54`, outbox `172e9e2`, capabilities in `provides` `b758201`, UNVERIFIED marks `90d2f91`, first review `afd61ac`.

### Coverage against the guide

| Needed | Covered by | Where in the seed order | Still UNVERIFIED |
| --- | --- | --- | --- |
| One application to work on (AwaitingDocuments) | `applicationInputFor("AwaitingDocuments", U3)` + `createIndividualApplication` (SSN 000000003, from the docs); documents via PR 4's `listApplicationDocuments` / `uploadApplicationDocument` | step 3 | upload of binary content (PR 4) |
| The duplicate pair | `seedDuplicateApplicationPair` (same email twice, program `unit`) | step 5b | whether Unit's sandbox refuses a repeated SSN (avoided with `secondSsn`) |
| A fraud-flagged card | `markCardSuspectedFraud` | step 10 | the card reading `SuspectedFraud` afterwards |
| Check payments at $26,000 and $60,000 | `createSandboxCheckPayment(A1, { amountCents: 2600000 })` and `6000000` | steps 13, 13b | whether Unit then asks for additional verification `Required` over $25,000; the docs word the simulation as the account "receiving" the check payment |
| Interchange on card purchases | `simulateCardPurchase` then `setInterchange(account, transaction, dollars)` | steps 11, 12 (one purchase, T3; call `setInterchange` again for more) | response shape of the enrichment call |

### Issues still open

1. **PR 3 (revenue) and the interchange unit.** The package-wide unit is dollars and Unit's record shows a dollar string. PR 3 reads `attributes.interchange` as cents; that read must parse the dollar string. I did not touch PR 3.
2. **Merge order.** PR 4 first; this branch's PR 4 commits then drop out on a rebase onto `main`.
3. **No check deposit and no outgoing wire can be created** by this package (unchanged). Step 17 and `transmitSandboxWire` need an id made some other way.
4. **Idempotency.** The simulation calls take no idempotency key, so run the seed order once; a re-run duplicates the data (noted in `seed-orchestration.md`). An `idempotencyKey` on an application input is passed through (the pair's second application gets the key plus `-2`).
5. **Still UNVERIFIED** (not in the docs): the card status after the fraud call; the response shapes of the fraud and interchange calls; extra verification for check payments over $25,000; the `wirePayment` relationship type; the read paths `check-payments/{id}`, `payments/{id}`, `received-payments/{id}` and `accounts/{id}/transactions/{id}`.
6. Whether `submilli build check` accepts everything else the package uses that the base code does not (`unknown`, `as unknown as`) is not known.

### What I could not run

- `submilli build check` and `submilli build test`: there is no `submilli` command here.
- I type-checked with `tsc` against stub `submilli:*` modules (clean) and ran the three test files in Node with stubs: `applications.test.ts` and `seed.test.ts` pass. In `lib.test.ts` one assertion fails in my stub run: `parseResource("{\"data\":{\"id\":5}}")` is expected to throw `TypeError`, which needs submilli's typed `JSON.parse`; plain Node does not do that. The file and `parseResource` are not touched by this branch.
- I also ran the new seeders against a fake Unit: `markCardSuspectedFraud` sends `POST sandbox/cards/{id}/fraud` with no body; `setInterchange(…, 0.0121)` sends `interchangeEnrichment` with `interchange: 121` and an `account` relationship of type `depositAccount`, `1.5` sends 15000, and `check()` gets the interchange in dollars; `seedDuplicateApplicationPair` creates two applications with the same email, distinct ids, program `unit`, the intended SSNs, and the records pass `isDuplicateApplication` both ways.
- `capabilities.yaml` against the `@capability` lines: 62 of 62, same names and fields, none duplicated.
- Nothing was run against the live sandbox. `LIVE_BOARD_TOKEN` is not set in this session, so the live board was not updated.

## Final check 2026-12-17

**Verdict: READY** (the earlier NOT READY reasons are gone: the duplicates are removed and the card fraud call is documented). No code change in this pass.

### Checks asked for

- **None of PR 4's four sandbox application and document functions is defined again.** `approveSandboxApplication`, `denySandboxApplication`, `approveSandboxDocument` and `rejectSandboxDocument` each have exactly one definition, in `applications.ts`; `DocumentRejectInput` exists once in `types.ts`; their four capabilities (`sandbox.applicationApprove`, `.applicationDeny`, `.documentApprove`, `.documentReject`) appear once in `capabilities.yaml`. This branch's `applications.ts` is byte-identical to PR 4's.
- **Interchange is dollars:** `setInterchange(accountId, transactionId, interchange)` takes dollars, converts exactly to hundredths of a cent (`0.0121` to 121, `1.5` to 15000; no float drift; anything not a whole number of hundredths is refused), and the `check()` fact `interchange` is in dollars. It matches PR 3's reads.

### Tests run

How I ran it (there is no `submilli` command in this session):

- `tsc --strict` (TypeScript 6.0) against stub `submilli:*` module declarations (`get`, `post`, `put`, `patch`, secrets, security, url, test), and every test file in Node with stub runtime modules. The stubs have no secret and make no request, so the tests stop where the real ones do. Two behaviours of the real runtime are copied or skipped in Node: JSON keys are written sorted (copied; the base `ownedTags` test relies on it) and `JSON.parse` is checked against declared types (cannot be copied: the one base-test line that expects `TypeError` from `parseResource` is skipped in my run, and it also fails on plain `main`).
- A script that reads `capabilities.yaml` and every `@capability` line, and checks names, fields and duplicate exports.

- **This branch alone on `main`** (it contains PR 4's commits, so it stands on `main` + PR 4 + this): type-check clean; `applications`, `lib` and `seed` tests pass; `capabilities.yaml` 62 entries = 62 `@capability` lines, no duplicates, no name exported twice.
- **In the scratch merge (order 1, 4, 3, 2):** merged last. Final tree: type-check clean, all five test files pass (`applications`, `lib`, `payments-review`, `revenue`, `seed`), 83 capabilities, none duplicated, the PR 3 harness passes.

### Rebase and merge notes

- **Conflicted after PR 1, 4 and 3, trivially:** only `capabilities.yaml` and `lib.ts` (end-of-file appends). `README.md`, `types.ts` and `docs/readme.md` merged on their own because this branch is already rebased on PR 4, and there is no duplicate code to remove.
- `lib.ts`: keep both; restore the closing `} from "./types";` after the PR 3 export block (the shared closing line sits after the second block). `capabilities.yaml`: merge by entry.
- If PR 4 merges first, the PR 4 commits drop out of this PR. I did not rebase or force-push this branch.

### Still open (none block the merge)

- UNVERIFIED on the live sandbox: the card reading `SuspectedFraud` after the fraud call, the response shapes of the fraud and interchange calls, whether a seeded check over $25,000 asks for extra verification, the `wirePayment` relationship type, and the read paths `check-payments/{id}`, `payments/{id}`, `received-payments/{id}`. I could not re-check the docs (unit.co is blocked here), so "the card fraud call is documented" is the author's statement, not re-verified by me.
- No check deposit and no outgoing wire can be created by this package; the seed order's step 17 and `transmitSandboxWire` need an id made another way. Run the seed order once: the simulations take no idempotency key.

### What I could not run

- `submilli build check --deny-warnings` and `submilli build test`: there is no `submilli` command here.
- Whether the real build accepts TypeScript forms the base code does not use (`unknown`, `object`, object spread, `as unknown as`, and for the applications code `put` and `patch` from `submilli:http`).
- Nothing was run against the live sandbox (and unit.co is blocked from this session, so the docs were not re-read; only what is already in the repo and the earlier review was used).
- The live board was not updated: `LIVE_BOARD_TOKEN` is not set in this session.

## Branch update for merge 2026-12-17

Merge-prep session. This branch now contains the updated PR 3 branch, which contains the updated PR 4 branch, which contains `main` with PR 1. I merged `origin/claude/unit-gap9-revenue` (head 0044423) into it with a plain `git merge` (no rebase, no force push). Merge commit 7320f28. The owner still merges the PR on GitHub; nothing was merged into `main`. This tree is main + PR 4 + PR 3 + PR 2. After the owner merges PR 4 and PR 3, this PR merges cleanly (their commits drop out).

### What conflicted

- `packages/unit/capabilities.yaml`, `src/lib.ts`, `src/types.ts`. `README.md` (policy sentence: "All six are required", taken from PR 3 with no conflict), `docs/readme.md` and the resources merged on their own.

### How it was resolved (keep both sides)

- `capabilities.yaml`: merged by entry name. 62 entries here + 70 from PR 3's branch = 83 (49 common). Every entry of both sides is present and byte-identical in the result (checked by script); the two sides never differed on an entry that both had. `requires:` has each need once: `http.get`, `http.post`, `http.put`, `http.patch`, `secrets.get UNIT_SANDBOX_TOKEN`, `secrets.get UNIT_ORG_ACCOUNTS`.
- `lib.ts`, `types.ts`: both blocks kept (each already closed on its own side here); files end cleanly.
- `applications.ts` is byte-identical to PR 4's.

### Checks run on the merged tree (merge commit 7320f28)

- `tsc --strict` (TypeScript 6.0.2) against stub `submilli:*` modules, whole package including all tests: clean.
- Node tests with stub runtime: `applications`, `lib`, `payments-review`, `revenue`, `seed`: all pass.
- PR 3's harness `harness/run.sh` (39 fake-Unit/fake-policy checks): passes on this tree.
- `capabilities.yaml` vs `@capability` lines: 83 of 83, same names and fields, no duplicate entries or `requires`; no function or type name defined or re-exported twice.
- Rehearsal, local and never pushed: from `origin/main`, merged PR 4's branch, then PR 3's branch, then this branch, each a clean merge with no conflict; the final tree equals this branch's tree.
- No conflict markers left (`git diff --check` clean).

### What could not be run

- `submilli build check --deny-warnings` and `submilli build test`: no `submilli` command here. Open risks unchanged (`put`/`patch` in `submilli:http`; `unknown`/`object`/`as unknown as` accepted).
- Two Node-only stand-ins: the base-test line `expectException(..., "TypeError")` on `parseResource` is skipped (needs the real runtime's typed `JSON.parse`; fails on plain `main` too), and `Temporal.Now.plainDateISO` is stubbed (`createSandboxReceivedAch` reads the runtime's `Temporal`).
- Nothing ran against the live sandbox; unit.co was not fetched.
- The live board was not updated: `LIVE_BOARD_TOKEN` is not set in this session.
