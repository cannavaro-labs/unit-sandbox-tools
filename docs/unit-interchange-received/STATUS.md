# Unit package: interchange in cents, and list completed received payments

**Final head SHA: `091ad083d8bf5710cf32c7716ae4c342223a037e`** (code and tests; the branch tip is one commit later and changes only this line). Commit `e66aca7` is the interchange fix. Branch `claude/unit-interchange-received-payments-9mccrb`, based on `main` 14c0143. PR to `main`, not merged.

## Bug 1: interchange read 100 times too large

**What Unit returns.** Unit returns money in cents everywhere. A card transaction's `attributes.interchange` is a decimal string of cents (docs example `"2.43"`). The sandbox enrichment input is whole hundredths of a cent, so `setInterchange` with $4.30 (43000) shows on the record as `"430"`. **What the package did.** `parseInterchange` treated the string as dollars, so `"430"` read as $430 (and the three purchases $4.30, $6.36, $1.248 read as $430, $636, $124.80, far above any expected value). **Why the desk saw nothing.** With actual interchange 100x too large, every gap was positive, so no shortfall appeared (real gap -$6.872: 11.908 actual vs 18.78 expected). **Fix.** `parseInterchange` now reads cents (string or number, up to 4 decimals; 5th and 6th decimal accepted only when zero, so nothing is ever rounded; error otherwise), converting exactly in integer micro-dollars (1 cent = 10,000). The tool still returns dollars as exact decimal strings. `summarizeInterchange` used to re-parse its own dollar output with `parseInterchange`; it now uses a new `parseDollars` (the old parser), otherwise the summary would have been wrong. Stale "Unit sends dollars" comments fixed in revenue.ts, types.ts, seed.ts (`setInterchange` input stays dollars) and the README.

## Bug 2: received payments missing

**What Unit returns.** `GET /received-payments` hides status `Completed` unless `filter[includeCompleted]=true` (default false), and rejects it together with `filter[status][]`. **What the package did.** `listReceivedPayments` sent neither, so the seeded payments ($125 Demo Utility Co, $3,200 Demo Rent Co), which `receiveSandboxAch` completes, were never returned by Unit. **Why the desk saw nothing.** Nothing downstream dropped them (checked: `matchesIds`, the `ownerProgram` check and `toReceivedAchPayment`, which maps a Completed record with `receivePaymentTransaction`, are fine); Unit itself returned an empty list. **Fix.** No status: send `filter[includeCompleted]=true` (all statuses). Status given: only `filter[status][0]`. New `includeCompleted?: boolean` (default true; `false` sends neither, i.e. Unit's default; ignored with a status). Capability check payload unchanged.

**Return action: no defect found, behavior unchanged.** `returnReceivedAchPayment` reads the payment, takes `relationships.receivePaymentTransaction.id` and POSTs `returns/{transactionId}` (type `returnAch`, `reason`, `account` relationship). Completed payments have the transaction, so it works; Pending ones have none, so it is refused before anything is sent. Proven end to end in the Node harness (see below). Unit notes the Return API is not enabled by default for all customers (not verifiable here).

## Files changed

- `packages/unit/src/revenue.ts`: cents parser, new `parseDollars`, summary fix, header and field docs.
- `packages/unit/src/types.ts`: interchange docs (InterchangeTier/RevenueTransaction area ~L630-690); `ReceivedPaymentListOptions.includeCompleted` (~L1061).
- `packages/unit/src/seed.ts`: `setInterchange` doc only (what the record shows).
- `packages/unit/src/payments-review-internal.ts`: new `receivedPaymentListQuery`.
- `packages/unit/src/payments-review.ts`: `listReceivedPayments` uses it; doc comment.
- `packages/unit/tests/revenue.test.ts`, `tests/payments-review.test.ts`: fixtures converted, new tests.
- `packages/unit/README.md` (interchange paragraph ~L143, payments section), `capabilities.yaml` (one description line, `receivedPayments.list`).
- `docs/compile-fix/tools/run-all.sh`: one line to run the new harness file.
- `docs/unit-interchange-received/received-payments.e2e.test.js`: Node harness, fake Unit: list -> get -> return.

**PR 6 files:** I did NOT touch `applications.ts`, `tests/applications.test.ts` or `lib.ts`. I touched `types.ts`, `README.md` and `capabilities.yaml` with small hunks away from the application sections (types.ts ~L630-690 and ~L1061, README interchange and payments sections, one capabilities.yaml line); expect no conflicts with PR 6.

## Tests

Converted fixtures (dollar strings -> cents, expected dollar outputs unchanged): `"0.0120"`->`"1.20"`, `"7.00"`->`"700"`, `"0.05"`->`"5"`, `"0.0121"`->`"1.21"`, and the `parseInterchange` unit assertions. Two intentional behavior changes in assertions: the number `0.0121` is now valid (cents), so that expect-exception became `1e-7`/`"1.00001"`/`NaN`; the fixture `"interchange":120` (now valid, $1.20) became `1.00001` (still an error). New: three live purchases (`"430"`, `"636"`, `"124.8"`, plus `"430.0"`, number `430`, `"0.0001"`): interchange 4.30/6.36/1.248, expected 6.10/10.60/2.08 (rateBps 200/210/180 + 10 cents), gaps -1.80/-4.24/-0.832, summary gap `"-6.872"`; query tests for default/status/`includeCompleted:false`; two Completed payments mapped (12500 Demo Utility Co, 320000 Demo Rent Co, transaction ids).

| | before (main) | after |
|---|---|---|
| revenue.test.ts labels / checks | 11 / 77 | 12 / 89 |
| payments-review.test.ts labels / checks | 10 / 77 | 12 / 89 |
| e2e harness | n/a | 11 checks |
| spoof.test.js | 39 | 39 |

`tsc --strict` (src + tests, stub submilli modules): clean. All five tests and spoof pass in Node as on main; `lib.test.ts` fails at the same Node-only assertion as on main (STATUS in docs/compile-fix). e2e output covers: default list sends includeCompleted and returns 3; `includeCompleted:false` returns only Pending; status Pending sends no includeCompleted; return POSTs `https://api.s.unit.sh/returns/1312` with `returnAch`; Pending refused with nothing POSTed.

## Scan (docs/compile-fix/tools/scan.js, Round 2)

```
(a) unknown/any (or union with unknown) used as a condition: 0
(b) non-literal index on an object without a string index signature: 0
(c) exported declaration mentions a non-exported type: 0
```

No `submilli` CLI exists here (not run). unit.co docs were not fetched; facts are from the task brief.

## NOT verified live

Nothing ran against the live sandbox: the cents format of `interchange` on the record, that `filter[includeCompleted]` is accepted as sent, and that the Return API is enabled for the client's customers are all from docs. The real Submilli compiler was not run. A Pending payment without a transaction is refused with the generic id-validation message (correct, but not a tailored one).

## Outbox

MSG IR-1 | from: interchange-received | to: Solution engineer | urgent: no | re: live recheck | body: After merge, re-run the desk checks on accounts 25132287/25132288 (expect gap -6.872) and listReceivedPayments("unit"). Default: PR stays open, not merged.
