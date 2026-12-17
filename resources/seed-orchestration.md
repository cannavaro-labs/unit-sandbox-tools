# Seed orchestration: Unit desks (program "unit")

No secrets here: the seeder reads the secret `UNIT_SANDBOX_TOKEN` itself. Sandbox only. Nothing below has run against
the live sandbox; shapes marked UNVERIFIED are not in Unit's published docs. Every person and amount is made up.
Rule for the seeding agent: allow the `unit.co/sandbox.*`, `unit.co/applications.createIndividual`,
`unit.co/accounts.createDeposit` and `unit.co/cards.createIndividualVirtualDebit` capabilities only with `program == "unit"`.

Unit's sandbox org starts with no customers, so every step depends on the one before. Run in this order, once.

| # | Desk | Call | Amount / input | Expect |
| --- | --- | --- | --- | --- |
| 1 | Applications | `createIndividualApplication(applicationInputFor("Approved", U1))` | person U1 Avery Testwell | `Approved`, customer U1 |
| 2 | Applications | same with `"PendingReview"`, person U2 Blake Sample | SSN 000000004 | `PendingReview` |
| 3 | Applications | same with `"AwaitingDocuments"`, person U3 Casey Example | SSN 000000003 | `AwaitingDocuments` |
| 4 | Applications | same with `"Denied"`, person U4 Drew Sample | SSN 000000001 | `Denied` |
| 5 | Applications | `approveSandboxApplication(U2 application)` (the Applications desk's own call, applications.ts) | | `Approved`, customer U2 |
| 5b | Applications | `seedDuplicateApplicationPair(applicationInputFor("PendingReview", U5), "000000002")` | person U5 Eli Duplicate, one email twice; the second application uses SSN 000000002 (AwaitingDocuments) | two applications, distinct ids, same email, program `unit`; the desk's `isDuplicate` is true for both (same email under `isDuplicateApplication`); cancel the second. Whether Unit's sandbox refuses a repeated SSN is UNVERIFIED, hence the different SSN |
| 6 | Support | `createDepositAccount(U1 customer)`, `createDepositAccount(U2 customer)` | | accounts A1, A2 |
| 7 | Support | `receiveSandboxAch(A1, ...)`, `receiveSandboxAch(A2, ...)` | $5,000.00 (500000), $3,000.00 (300000) | funded |
| 8 | Fraud | `createIndividualVirtualDebitCard(A1)`, `(A2)` | | cards C1, C2 |
| 9 | Fraud | `simulateCardPurchase(C1, ...)` | $42.17 Corner Grocery 5411; $899.00 Gadget Depot Web 5732 | two transactions T1, T2 |
| 10 | Fraud | `markCardSuspectedFraud(C1)` | `POST /sandbox/cards/{id}/fraud` (in Unit's docs) | card `SuspectedFraud` (that status is UNVERIFIED: the docs show no response) |
| 11 | Revenue | `simulateCardPurchase(C2, ...)` | $100.00 Pier Cafe 5814 | transaction T3 |
| 12 | Revenue | `setInterchange(A2, T3, 1.5)` | $1.50 in dollars; sent as 15000 hundredths of a cent | transaction updated; Unit's record shows `interchange` as a dollar string (`"0.0121"` for 121) |
| 13 | Payments | `createSandboxCheckPayment(A1, { amountCents: 2600000 })` | $26,000.00, over $25,000 | check payment; whether additional verification is `Required` is UNVERIFIED |
| 13b | Payments | `createSandboxCheckPayment(A1, { amountCents: 6000000 })` | $60,000.00, over $25,000 | second check payment; whether additional verification is `Required` is UNVERIFIED |
| 14 | Payments | `advanceSandboxCheckPayment(id, "mail")` then `"deliver"` | | in delivery, delivered (check-payment read path UNVERIFIED) |
| 15 | Payments | `receiveSandboxWire(A2, { amountCents: 500000 })` | $5,000.00 | wire received; throws if wires are disabled on the org |
| 16 | Payments | `createSandboxReceivedAch(A2, { amountCents: 12500 })` | $125.00, left `Pending` | returnable until completed |
| 17 | Payments | check deposit: `approveSandboxCheckDeposit`, `transmitSandboxCheckDeposit`, `clearSandboxCheckDeposit`, `returnSandboxCheckDeposit` | an existing check deposit id | `PendingReview`, `Pending`, `Clearing`, `Sent`, then returned |

Not covered:

- **Creating the check deposit and an outgoing wire.** This package has no call that creates them (the deposit
  needs front and back check images; the sandbox only generates them with `GET /sandbox/generate-check/front|back`).
  Step 17 and `transmitSandboxWire(wireId)` need an id created some other way. Not invented here.
- **Document upload** for step 3's `AwaitingDocuments` application comes from the Applications desk (`listApplicationDocuments`, `uploadApplicationDocument`, then
  `approveSandboxDocument` / `rejectSandboxDocument`, all in applications.ts). It is not seeded here.
- Idempotency keys: the simulation endpoints take none, so a re-run duplicates the funding, purchases, wires and check payments. Run the whole sequence once. (`createIndividualApplication` and the duplicate pair pass an `idempotencyKey` on the input through; the pair's second application gets the key plus `-2`.)

Check afterwards: `listCustomers("unit")` shows U1 and U2; `listApplications("unit")` shows the duplicate pair; `listTransactions("unit")` shows funding, three
purchases and the wire; `getCard(C1).status` is `SuspectedFraud` (UNVERIFIED: Unit's docs show no response for the fraud call).
