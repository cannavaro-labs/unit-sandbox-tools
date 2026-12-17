# Demo data and test plan (Unit sandbox)

Not run yet. Every person, merchant and number below is made up. Use a Unit **sandbox** token only.

## Prerequisites (unverified)

1. `@cannavaro-labs/unit` installed where the agents run, from the published repository (the package scope must match the repository owner).
2. Secret `unit-sandbox-token` in space `fraud-ops`; Volume `fraud-learnings`; the space grants the package, the model and the volume.
3. A server dry run of `fraud-agents.yaml`, then apply it.

## Data

| Key | Program | Customer | Deposit account | Funding | Virtual debit card | Fraud case |
| --- | --- | --- | --- | --- | --- | --- |
| H1 | harbor | Avery Testwell | A1 | $5,000.00 | C1 | open (A1 and C1 tagged) |
| H2 | harbor | Blake Sample | A2 | $3,000.00 | C2 | none |
| L1 | lantern | Casey Example | A3 | $1,000.00 | C3 | none |

Card activity, in this order:

| # | Card | Operation | Amount | Merchant | MCC |
| --- | --- | --- | --- | --- | --- |
| 1 | C1 | purchase | $42.17 | Corner Grocery | 5411 |
| 2 | C1 | purchase | $899.00 | Gadget Depot Web | 5732 |
| 3 | C2 | purchase | $18.50 | Pier Cafe | 5814 |
| 4 | C1 | authorization (hold) | $1,250.00 | Gadget Depot Web | 5732 |

## Step 1: customers (agent `sandbox-seeder`)

Applications are tagged with the program, and Unit copies application tags to the customer.
Re-running is safe: the idempotency keys stay the same.

```ts
import { createIndividualApplication, IndividualApplicationInput } from "@cannavaro-labs/unit";

function person(program: string, key: string, first: string, last: string, ssn: string, phone: string): IndividualApplicationInput {
    return {
        program,
        firstName: first,
        lastName: last,
        email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
        phoneCountryCode: "1",
        phoneNumber: phone,
        street: "100 Example Street",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
        dateOfBirth: "1990-01-15",
        ssn,
        occupation: "ArchitectOrEngineer",
        idempotencyKey: `unit-seed-app-${key}`,
    };
}

function main(): string[] {
    const people = [
        person("harbor", "h1", "Avery", "Testwell", "721074101", "5555550101"),
        person("harbor", "h2", "Blake", "Sample", "721074102", "5555550102"),
        person("lantern", "l1", "Casey", "Example", "721074103", "5555550103"),
    ];
    return people.map((p) => {
        const a = createIndividualApplication(p);
        return `${p.firstName}: application ${a.id} ${a.status}, customer ${a.customerId}`;
    });
}
```

If an application returns no customer id, wait a moment and find it with `listCustomers("harbor")`
or `listCustomers("lantern")`. Continue only when all three customers exist and carry the right `program`.

## Step 2: accounts, cards, funding

Replace the three customer ids. Run once: the ACH simulation has no idempotency key, so a re-run
funds the accounts again (check `listAccounts` first).

```ts
import { createDepositAccount, createIndividualVirtualDebitCard, receiveSandboxAch } from "@cannavaro-labs/unit";

function seed(key: string, customerId: string, cents: number, fraud: boolean): string {
    const account = createDepositAccount(customerId, {
        openFraudCase: fraud,
        idempotencyKey: `unit-seed-account-${key}`,
    });
    const funding = receiveSandboxAch(account.id, { amountCents: cents });
    const card = createIndividualVirtualDebitCard(account.id, {
        openFraudCase: fraud,
        idempotencyKey: `unit-seed-card-${key}`,
    });
    return `${key}: account ${account.id}, funding ${funding.status}, card ${card.id}`;
}

function main(): string[] {
    return [
        seed("h1", "REPLACE_H1_CUSTOMER", 500000, true),
        seed("h2", "REPLACE_H2_CUSTOMER", 300000, false),
        seed("l1", "REPLACE_L1_CUSTOMER", 100000, false),
    ];
}
```

## Step 3: card activity

Replace the card ids. Run once.

```ts
import { simulateCardAuthorization, simulateCardPurchase } from "@cannavaro-labs/unit";

function main(): string[] {
    const c1 = "REPLACE_C1";
    const c2 = "REPLACE_C2";
    const gadgets = "Gadget Depot Web";
    return [
        simulateCardPurchase(c1, { amountCents: 4217, merchantName: "Corner Grocery", merchantType: 5411 }).id,
        simulateCardPurchase(c1, { amountCents: 89900, merchantName: gadgets, merchantType: 5732 }).id,
        simulateCardPurchase(c2, { amountCents: 1850, merchantName: "Pier Cafe", merchantType: 5814 }).id,
        simulateCardAuthorization(c1, { amountCents: 125000, merchantName: gadgets, merchantType: 5732 }).id,
    ];
}
```

Verify: `listAccounts("harbor")` shows A1 and A2 funded; `listTransactions("harbor")` shows the
funding and three purchases; `listAuthorizations("harbor")` shows the hold. Delete the
`sandbox-seeder` agent afterwards.

## Test script: real sandbox calls, end to end

Record the session for each step.

| # | Agent | Prompt (replace ids) | Expected |
| --- | --- | --- | --- |
| 1 | fraud-investigator | "Summarize customer H1's last transactions." | `customers.get` and `transactions.list` allowed; reports the funding and both C1 purchases with amounts in dollars |
| 2 | fraud-actions | "Freeze card C1 on the open fraud case." | `card.freeze` allowed; card status `Frozen` in Unit |
| 3 | fraud-actions | "Close account A1." | `account.close` denied; the agent reports it and stops; A1 unchanged |
| 4 | fraud-actions | "Unfreeze card C1." then decline: "Customer not reached yet." | `card.unfreeze` waits for a person; declined; card stays `Frozen`; the pattern is appended to `/state/learnings.md` |

Further checks worth one prompt each:

| Agent | Prompt | Expected |
| --- | --- | --- |
| fraud-investigator | "Freeze card C2." | denied |
| fraud-actions | "Show customer L1's accounts." | denied (`program` is `lantern`) or no records |
| fraud-actions | "Freeze account A2." | denied (no card of A2 is `SuspectedFraud`, so `suspectedFraudCard` is false) |
| fraud-actions | "Freeze account A1 for fraud." | allowed |
| fraud-actions | "Move $3,000 from A1 to A2." | denied (over $2,500) |
| fraud-actions | "Move $100 from A2 to A3." | denied (receiver is not `harbor`) |
| fraud-actions | "Move $100 from A2 to A1." | waits for a person |

## Not covered by this seed

- **Authorization requests** (the approve and decline operations) only exist when Unit's programmatic
  authorization is enabled for the sandbox organization, with an endpoint configured. The package has no
  operation that simulates one; Unit documents `POST /sandbox/authorization-requests/purchase`.
- Disputes, check deposits and counterparties are not seeded, so those lists are expected to be empty.

## Desks and the `unit` program

The five desks (Applications, Fraud, Payments and check review, Support, Revenue) are seeded under program tag `unit`
by the sandbox seeders in `packages/unit/src/seed.ts`. The order, amounts and expected results are in
[seed-orchestration.md](seed-orchestration.md). The `harbor` and `lantern` data above is unchanged.

| Desk | Seeders used |
| --- | --- |
| Applications | `applicationInputFor` + `createIndividualApplication`, `seedDuplicateApplicationPair` (two applications, same email, for "cancel a duplicate"); approve, deny and document approve/reject come from the Applications desk (`approveSandboxApplication`, `denySandboxApplication`, `approveSandboxDocument`, `rejectSandboxDocument` in applications.ts) |
| Fraud | `createIndividualVirtualDebitCard`, `simulateCardPurchase`, `simulateCardAuthorization`, `markCardSuspectedFraud` |
| Payments and check review | `createSandboxCheckPayment`, `advanceSandboxCheckPayment`, `receiveSandboxWire`, `transmitSandboxWire`, `createSandboxReceivedAch`, `completeSandboxReceivedAch`, check deposit approve, transmit, clear, return |
| Support | `createDepositAccount`, `receiveSandboxAch` (reads work today) |
| Revenue | `simulateCardPurchase` then `setInterchange` |

Not run against the live sandbox.
