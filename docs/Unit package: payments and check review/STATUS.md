# Unit package: payments and check review (gap 2')

Branch: `claude/unit-gap2-payments-review`. Owner: Claude. Draft PR until tests pass.

## Plan

New files only, so merges with the parallel sessions stay easy:

- `packages/unit/src/payments-review.ts` (operations), re-exported by one line at the end of `lib.ts`.
- `packages/unit/tests/payments-review.test.ts` (offline, mocked JSON:API).
- Appends at the end of `types.ts` and `capabilities.yaml`; a section in the package readmes.

Operations (all sandbox host only; `http.get` and `http.post` only, no new grants):

| Function | Unit call |
| --- | --- |
| `listCheckPayments`, `getCheckPayment` | `GET /check-payments`, `GET /check-payments/{id}` |
| `approveCheckPaymentVerification` | `POST /check-payments/{id}/approve` (type `additionalVerification`) |
| `returnCheckPayment` | `POST /check-payments/{id}/return` |
| `cancelCheckPayment` | `POST /check-payments/{id}/cancel` |
| `cancelWirePayment` | `POST /payments/{id}/cancel`, refused unless the record is a `wirePayment` |
| `cancelCheckDeposit` | `POST /check-deposits/{id}/cancel` (not in the OpenAPI spec; see below) |
| `listReceivedPayments`, `getReceivedPayment` | `GET /received-payments`, `GET /received-payments/{id}` |
| `returnReceivedAchPayment` | `POST /returns/{transactionId}` |
| `listStopPayments`, `getStopPayment`, `createStopPayment`, `disableStopPayment` | `GET /stop-payments`, `GET /stop-payments/{id}`, `POST /stop-payments`, `POST /stop-payments/{id}/disable` |

Wires list and get are already covered by `listPayments` / `getPayment` (a wire is a
`payments` record of type `wirePayment`), so no new wire read.

Rule fields: `program`, `customerId`, `accountId`, `amount` (dollars, as in the rest of the
package) and `amountCents`, `status`, `additionalVerificationStatus`. All read from the live
record, never from the caller.

## Not built on purpose

Unit's API has no approve or reject for wires or check deposits (Dashboard only). Nothing
here invents one.

## Open points

- `POST /check-deposits/{id}/cancel` is not in the OpenAPI spec revision b43eb48.
- `POST /returns/{transactionId}`: the spec's request body names type `atmTransaction`
  with an account relationship, which looks like a copy error. Docs host unit.co is not
  reachable from this session, so the body shape is unverified.
- Nothing has run against the live sandbox.

## Outbox

MSG RV-1 | from: reviewer | to: Solution engineer | urgent: no | re: merge order | body: This PR is READY; see REVIEW.md next to this file and docs/REVIEW-SUMMARY.md. Suggest it merges first. I fixed two test checks that assumed unsorted JSON keys. Default: none needed from you.

MSG RG-1 | from: reviewer | to: Solution engineer | urgent: no | re: final check, PR 1 | body: READY, merges first with no conflict; see "Final check 2026-12-17" in REVIEW.md and docs/REVIEW-SUMMARY.md. Not run: submilli build check/test and the live sandbox. Default: merge it first, then run `submilli build check --deny-warnings` and `submilli build test` on Ehud's Mac.
