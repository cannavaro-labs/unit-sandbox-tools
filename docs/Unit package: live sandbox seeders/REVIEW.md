# Review: sandbox seeders (PR 2)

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
