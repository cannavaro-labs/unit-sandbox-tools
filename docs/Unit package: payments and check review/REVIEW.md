# Review: payments and check review (PR 1)

Reviewer: Claude review session, 2026-12-17. Reviewed against the docs digest and the desk rules.

## Verdict: READY

It can merge as it is. It is the best one to merge first (it needs nothing from the others).

## What I checked

- **Live facts.** Every operation reads the record from Unit first (a GET inside the operation) and builds the `check()` fields from it. The caller passes only an id (and a return reason). I ran the approve call against a fake Unit with a rule of "program unit, verification Required, amount at most $30,000": a $26,000 check was approved (one POST sent), a $60,000 check was refused (no POST sent).
- **Dollars.** `amount` is dollars (cents / 100), `amountCents` is also given. A rule `amount <= 30000` works as the demo design wants.
- **No invented endpoints.** Every URL and body matches the digest: check payments list/get/approve (`additionalVerification`)/return (`checkPaymentReturn`)/cancel, wire cancel, check deposit cancel, received payments list/get, `returns/{transactionId}` (`returnAch` with the account), stop payments list/get/create (check and ACH)/disable. There is **no** approve or reject for wires or check deposits, and none was invented.
- **Sandbox host only**, secret by name only (`UNIT_SANDBOX_TOKEN`), only `http.get` and `http.post`.
- **Capabilities file** matches the `@capability` lines in the code (51 of 51, same fields).
- **Tests.** Both test files type-check and pass in my Node harness (see "What I could not run").

## Issues fixed

- `532ae02`: two test checks compared one exact JSON string (check return body, check stop-payment body). The runtime writes keys in sorted order (the base test for `ownedTags` relies on it), so these would have failed under `submilli build test`. They now check the parts.
- `d82d9a4`: comment only. Marked as UNVERIFIED the things the digest does not cover (below).

## Issues still open (none block the merge)

1. In `stopPayments.create` the `status` field is the **account's** status; in `stopPayments.get` and `.disable` it is the **stop payment's** status. A rule on `status` means two different things. Not a bug, but write rules with care.
2. The demo limit (`amount <= 30000`) is only an example in the README. No desk agent file uses it yet.
3. Merging later PRs after this one will conflict at the end of `lib.ts`, `types.ts`, `capabilities.yaml` and the README. See `docs/REVIEW-SUMMARY.md`.

## Unverified (not in the digest, nothing run against Unit)

- The lists of check return reasons and ACH return reasons, and the status lists used to check list filters. A valid value missing from a list is refused here before Unit sees it.
- The `receivePaymentTransaction` link used to find the transaction when returning a received ACH payment.
- The empty `{}` body sent with the wire cancel and the check deposit cancel.
- Whether Unit's sandbox shows `additionalVerificationStatus: Required` for a check over about $25,000 (that is the seeding PR's job).

## What I could not run

- `submilli build check` and `submilli build test`: there is no `submilli` command here.
- I type-checked with `tsc` against stub `submilli:*` modules and ran the tests in Node with stubs. Two behaviours of the real runtime cannot be copied in Node: typed `JSON.parse` (one base test expects a `TypeError`), and sorted JSON keys (I copied that one).
- Nothing was run against the live sandbox.
