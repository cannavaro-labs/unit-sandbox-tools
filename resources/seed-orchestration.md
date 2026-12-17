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
| 5 | Applications | `approveSandboxApplication(U2 application)` | | `Approved`, customer U2 |
| 6 | Support | `createDepositAccount(U1 customer)`, `createDepositAccount(U2 customer)` | | accounts A1, A2 |
| 7 | Support | `receiveSandboxAch(A1, ...)`, `receiveSandboxAch(A2, ...)` | $5,000.00 (500000), $3,000.00 (300000) | funded |
| 8 | Fraud | `createIndividualVirtualDebitCard(A1)`, `(A2)` | | cards C1, C2 |
| 9 | Fraud | `simulateCardPurchase(C1, ...)` | $42.17 Corner Grocery 5411; $899.00 Gadget Depot Web 5732 | two transactions T1, T2 |
| 10 | Fraud | `markCardSuspectedFraud(C1)` | | card `SuspectedFraud` |
| 11 | Revenue | `simulateCardPurchase(C2, ...)` | $100.00 Pier Cafe 5814 | transaction T3 |
| 12 | Revenue | `setInterchange(A2, T3, 15000)` | 15000 = $1.50 (hundredths of a cent) | transaction updated (UNVERIFIED request type) |
| 13 | Payments | `createSandboxCheckPayment(A1, { amountCents: 2600000 })` | $26,000.00, over $25,000 | check payment; whether additional verification is `Required` is UNVERIFIED |
| 14 | Payments | `advanceSandboxCheckPayment(id, "mail")` then `"deliver"` | | in delivery, delivered (check-payment read path UNVERIFIED) |
| 15 | Payments | `receiveSandboxWire(A2, { amountCents: 500000 })` | $5,000.00 | wire received; throws if wires are disabled on the org |
| 16 | Payments | `createSandboxReceivedAch(A2, { amountCents: 12500 })` | $125.00, left `Pending` | returnable until completed |
| 17 | Payments | check deposit: `approveSandboxCheckDeposit`, `transmitSandboxCheckDeposit`, `clearSandboxCheckDeposit`, `returnSandboxCheckDeposit` | an existing check deposit id | `PendingReview`, `Pending`, `Clearing`, `Sent`, then returned |

Not covered:

- **Creating the check deposit and an outgoing wire.** This package has no call that creates them (the deposit
  needs front and back check images; the sandbox only generates them with `GET /sandbox/generate-check/front|back`).
  Step 17 and `transmitSandboxWire(wireId)` need an id created some other way. Not invented here.
- **Document upload** for step 3's `AwaitingDocuments` application, so `approveSandboxDocument` and
  `rejectSandboxDocument` need a document id from the application's documents (gap 1).
- Idempotency keys: the simulation endpoints take none; a re-run duplicates the funding, purchase, wire and check payment.

Check afterwards: `listCustomers("unit")` shows U1 and U2; `listTransactions("unit")` shows funding, three
purchases and the wire; `getCard(C1).status` is `SuspectedFraud`.
