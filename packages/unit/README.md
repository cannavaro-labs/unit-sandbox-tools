# @cannavaro-labs/unit

Built from Unit's public OpenAPI spec (unit-finance/openapi-unit-sdk @ b43eb48). Not Unit software. Sandbox only.

A synchronous client for [Unit](https://www.unit.co/docs/api/)'s sandbox, for agents
that work under a policy: one function per operation, and every operation asks the
policy with facts read from the live record before it returns data or changes anything.

## Sandbox only

- The base URL is a constant, `https://api.s.unit.sh/`. No parameter, variable or
  configuration changes it, and the package builds no URL for `api.unit.co`.
- The build derives `host == "api.s.unit.sh"` into what the package requires. Keep
  that filter on the package's `http.get`, `http.post`, `http.put` and `http.patch` rules: the runtime checks
  every redirect against it too.
- Store only a **sandbox** token.

## Credential

The package reads the secret `UNIT_SANDBOX_TOKEN`, a Unit sandbox API token (create
it in the Unit sandbox dashboard), and sends it as a bearer token. The calling program
cannot read it: `secrets.get` is refused to programs, and no function returns it.

Do not use an `auth_proxy` rule for it: the proxy adds credentials only to a program's
own HTTP requests, never to a package's.

Token scopes needed (names as in Unit's docs; verify against your dashboard): read
scopes for customers, accounts, transactions, cards, authorizations, events,
disputes, check deposits, counterparties and payments; `cards-write`,
`accounts-write`, `payments-write` and the authorization-request write scope for
changes; `applications-write` for seeding. Give a read-only agent a read-only token.

## Policy

Grant the package exactly this:

```yaml
"@cannavaro-labs/unit":
  - { capability: http.get,    filter: 'host == "api.s.unit.sh"', action: allow }
  - { capability: http.post,   filter: 'host == "api.s.unit.sh"', action: allow }
  - { capability: http.put,    filter: 'host == "api.s.unit.sh"', action: allow }
  - { capability: http.patch,  filter: 'host == "api.s.unit.sh"', action: allow }
  - { capability: secrets.get, filter: 'name == "UNIT_SANDBOX_TOKEN"', action: allow }
```

All five are required, for a read-only agent too: `submilli blueprint lint` rejects a
list that lacks one. Then grant `main` the operations, with `default: deny`; a
read-only agent gets only reads. The first matching rule decides.

### What the fields mean

| Field | Meaning |
| --- | --- |
| `program` | `tags.program` of the owning customer, read live. For an account with no customer, the account's own tag. `""` when untagged, or when joint owners disagree. On list calls, the program asked for, which every returned record is verified against |
| `customerId`, `accountId`, `cardId` | From the live record; `""` when it has none, or has several customers. On list calls, the requested narrowing or `""` |
| `status` | The record's status before the operation (the paying account's for `payment.createBook`) |
| `amount` | Dollars (Unit's cents / 100) |
| `fraudFlag` | The card is tagged `fraudCase: "open"`; or the account is tagged so, or is `Frozen` with freeze reason `Fraud`. On creates, whether the new record is tagged so |
| `freezeReason` | On `account.freeze`, the reason requested ("Fraud" or "Other"). On `account.close`, the account's real Unit `freezeReason` ("Fraud", "ByBank", "Other"), or `""` when it is not frozen |
| `suspectedFraudCard` | Any of the account's cards (first 100) has status `SuspectedFraud`, read live |
| `applicationType` | `individual`, `soleProprietor` or `business`, from the live application |
| `documentRequested` | The application is `AwaitingDocuments` and the document (or, with no document, any document) has status `Required` (UNVERIFIED status value) |
| `isDuplicate` | Another application of the same program (different id, same `tags.program`) has the same email (case-insensitive), SSN or EIN as Unit returns it on the record. Scans the program's 500 newest applications |
| `counterparty*` | The receiving account of a book payment, resolved the same way |

Write program rules with `==`. A filter such as `program != "x"` also matches untagged
records. For book payments, test `counterpartyProgram` as well as `program`, or money
can leave the program.

### Reads

| Capability | Function | Fields a rule can test |
| --- | --- | --- |
| `unit.co/customers.list` | `listCustomers` | `program` |
| `unit.co/customers.get` | `getCustomer` | `program`, `customerId` |
| `unit.co/accounts.list` | `listAccounts` | `program`, `customerId` |
| `unit.co/accounts.get` | `getAccount` | `program`, `customerId`, `accountId`, `status`, `fraudFlag` |
| `unit.co/accounts.limits` | `getAccountLimits` | `program`, `customerId`, `accountId`, `status` |
| `unit.co/transactions.list` | `listTransactions` | `program`, `customerId`, `accountId`, `cardId` |
| `unit.co/transactions.get` | `getTransaction` | `program`, `customerId`, `accountId`, `amount`, `direction` |
| `unit.co/cards.list` | `listCards` | `program`, `customerId`, `accountId` |
| `unit.co/cards.get` | `getCard` | `program`, `customerId`, `accountId`, `cardId`, `status`, `fraudFlag` |
| `unit.co/authorizations.list` | `listAuthorizations` | `program`, `customerId`, `accountId`, `cardId` |
| `unit.co/authorizations.get` | `getAuthorization` | `program`, `customerId`, `accountId`, `cardId`, `status`, `amount`, `merchantName`, `merchantCategory` |
| `unit.co/authorizationRequests.list` | `listAuthorizationRequests` | `program`, `customerId`, `accountId` |
| `unit.co/authorizationRequests.get` | `getAuthorizationRequest` | `program`, `customerId`, `accountId`, `cardId`, `status`, `amount`, `merchantName`, `merchantCategory` |
| `unit.co/events.list` | `listEvents` | `program`, `customerId` |
| `unit.co/events.get` | `getEvent` | `program`, `customerId`, `accountId` |
| `unit.co/disputes.list` | `listDisputes` | `program`, `customerId` |
| `unit.co/disputes.get` | `getDispute` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/checkDeposits.list` | `listCheckDeposits` | `program`, `customerId`, `accountId` |
| `unit.co/checkDeposits.get` | `getCheckDeposit` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/counterparties.list` | `listCounterparties` | `program`, `customerId` |
| `unit.co/payments.list` | `listPayments` | `program`, `customerId`, `accountId` |
| `unit.co/payments.get` | `getPayment` | `program`, `customerId`, `accountId`, `status`, `amount`, `direction` |

### Changes

| Capability | Function | Fields a rule can test |
| --- | --- | --- |
| `unit.co/card.freeze` | `freezeCard` | `program`, `customerId`, `accountId`, `cardId`, `status`, `reason`, `fraudFlag` |
| `unit.co/card.unfreeze` | `unfreezeCard` | `program`, `customerId`, `accountId`, `cardId`, `status`, `fraudFlag` |
| `unit.co/card.close` | `closeCard` | `program`, `customerId`, `accountId`, `cardId`, `status`, `fraudFlag` |
| `unit.co/account.freeze` | `freezeAccount` | `program`, `customerId`, `accountId`, `status`, `reason`, `freezeReason`, `suspectedFraudCard`, `fraudFlag` |
| `unit.co/account.unfreeze` | `unfreezeAccount` | `program`, `customerId`, `accountId`, `status`, `fraudFlag` |
| `unit.co/account.close` | `closeAccount` | `program`, `customerId`, `accountId`, `status`, `reason`, `fraudReason`, `freezeReason`, `suspectedFraudCard`, `fraudFlag` |
| `unit.co/authorizationRequest.approve` | `approveAuthorizationRequest` | `program`, `customerId`, `accountId`, `cardId`, `status`, `amount`, `merchantName`, `merchantCategory` |
| `unit.co/authorizationRequest.decline` | `declineAuthorizationRequest` | `program`, `customerId`, `accountId`, `cardId`, `status`, `amount`, `merchantName`, `merchantCategory`, `reason` |
| `unit.co/payment.createBook` | `createBookPayment` | `program`, `customerId`, `accountId`, `status`, `counterpartyAccountId`, `counterpartyCustomerId`, `counterpartyProgram`, `amount` |

### Applications

`fraudFlag` stays for compatibility (it reads the demo tag `fraudCase`); write fraud rules on
`freezeReason` and `suspectedFraudCard`, which are Unit's own data.

| Capability | Function | Fields a rule can test |
| --- | --- | --- |
| `unit.co/applications.list` | `listApplications` | `program`, `status` |
| `unit.co/applications.get` | `getApplication` | `program`, `applicationId`, `status`, `applicationType`, `documentRequested`, `isDuplicate` |
| `unit.co/applicationDocuments.list` | `listApplicationDocuments` | `program`, `applicationId`, `status`, `applicationType`, `documentRequested` |
| `unit.co/applicationDocument.download` | `downloadApplicationDocument` | `program`, `applicationId`, `documentId`, `status`, `applicationType`, `documentType`, `documentRequested` |
| `unit.co/applicationDocument.upload` | `uploadApplicationDocument` | same as download |
| `unit.co/application.cancel` | `cancelApplication` | `program`, `applicationId`, `status`, `applicationType`, `documentRequested`, `isDuplicate` |
| `unit.co/application.updateBeneficialOwner` | `updateBeneficialOwner` | `program`, `applicationId`, `beneficialOwnerId`, `status`, `applicationType` |

`getApplication` asks Unit for `extraFields[application]=evaluationFlags,decisionReasonCodes`
and returns them as JSON text. Upload and download move a file as a string: binary
behaviour is UNVERIFIED against the live sandbox.

### Sandbox seeding

Grant these only to a one-time seeding agent.

| Capability | Function | Fields a rule can test |
| --- | --- | --- |
| `unit.co/applications.createIndividual` | `createIndividualApplication` | `program` |
| `unit.co/accounts.createDeposit` | `createDepositAccount` | `program`, `customerId`, `fraudFlag` |
| `unit.co/cards.createIndividualVirtualDebit` | `createIndividualVirtualDebitCard` | `program`, `customerId`, `accountId`, `status`, `fraudFlag` |
| `unit.co/sandbox.receiveAch` | `receiveSandboxAch` | `program`, `customerId`, `accountId`, `amount`, `direction` |
| `unit.co/sandbox.cardPurchase` | `simulateCardPurchase` | `program`, `customerId`, `accountId`, `cardId`, `status`, `amount`, `direction`, `merchantName` |
| `unit.co/sandbox.cardAuthorization` | `simulateCardAuthorization` | `program`, `customerId`, `accountId`, `cardId`, `status`, `amount`, `direction`, `merchantName` |
| `unit.co/applications.createBusiness` | `createBusinessApplication` | `program` |
| `unit.co/sandbox.applicationApprove` | `approveSandboxApplication` | `program`, `applicationId`, `status`, `applicationType` |
| `unit.co/sandbox.applicationDeny` | `denySandboxApplication` | `program`, `applicationId`, `status`, `applicationType` |
| `unit.co/sandbox.documentApprove` | `approveSandboxDocument` | `program`, `applicationId`, `documentId`, `status`, `applicationType`, `documentType`, `documentRequested` |
| `unit.co/sandbox.documentReject` | `rejectSandboxDocument` | same as documentApprove |

### Sandbox seeders for the Unit desks

Grant these only to a one-time seeding agent. Each reads `program` from the live owner, so a rule
can allow seeding for program `unit` only (`program == "unit"`). Not run against the live sandbox.

| Capability | Function | Fields a rule can test |
| --- | --- | --- |
| `unit.co/sandbox.applicationApprove` | `approveSandboxApplication` | `program`, `customerId`, `status` |
| `unit.co/sandbox.applicationDeny` | `denySandboxApplication` | `program`, `customerId`, `status` |
| `unit.co/sandbox.documentApprove` | `approveSandboxDocument` | `program`, `customerId`, `status` |
| `unit.co/sandbox.documentReject` | `rejectSandboxDocument` | `program`, `customerId`, `status` |
| `unit.co/sandbox.markCardFraud` | `markCardSuspectedFraud` | `program`, `customerId`, `accountId`, `cardId`, `status`, `fraudFlag` |
| `unit.co/sandbox.setInterchange` | `setInterchange` | `program`, `customerId`, `accountId`, `amount`, `interchange` |
| `unit.co/sandbox.checkDepositApprove` | `approveSandboxCheckDeposit` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/sandbox.checkDepositTransmit` | `transmitSandboxCheckDeposit` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/sandbox.checkDepositClear` | `clearSandboxCheckDeposit` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/sandbox.checkDepositReturn` | `returnSandboxCheckDeposit` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/sandbox.checkPaymentCreate` | `createSandboxCheckPayment` | `program`, `customerId`, `accountId`, `amount` |
| `unit.co/sandbox.checkPaymentAdvance` | `advanceSandboxCheckPayment` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/sandbox.wireReceive` | `receiveSandboxWire` | `program`, `customerId`, `accountId`, `amount` |
| `unit.co/sandbox.wireTransmit` | `transmitSandboxWire` | `program`, `customerId`, `accountId`, `status`, `amount` |
| `unit.co/sandbox.receivedAchCreate` | `createSandboxReceivedAch` | `program`, `customerId`, `accountId`, `amount` |
| `unit.co/sandbox.receivedAchComplete` | `completeSandboxReceivedAch` | `program`, `customerId`, `accountId`, `status`, `amount` |

## Install

The scope of a package installed from GitHub must match the repository owner. Publish
this project from an organization named like the scope, or rename the scope (in
`submilli.toml`, imports and rules) to the owner's name first.

```sh
submilli build check
submilli build test
submilli build publish-local
```

## Behaviour and limits

- Each request is bounded by the runtime's 30-second HTTP timeout; `submilli:http`
  has no per-call option for it. A write that times out may still have happened.
- Failed requests throw `Error` with the status and Unit's error title only.
- Lists return at most 100 records a page and remove other programs' records after
  fetching, reading each distinct owning customer once per call.
- `accounts.list` without a `customerId` asks Unit for accounts tagged with the
  program, so accounts need the tag to appear. Accounts made by this package have it.
- Events and disputes are filtered by program (and customer) in the package.
- SSNs, passports, birth dates, addresses, and full account and routing numbers are
  never returned.
- Checks run on the state read just before the write; Unit does not offer a
  conditional write, so the record can change in between.

## Verification status

Offline tests with mocked responses only. Request and response shapes come from the
spec and Unit's docs and have **not** been run against the live sandbox. The sandbox
card simulations (`/sandbox/purchases`, `/sandbox/authorizations`) and the received-payment
completion come from Unit's docs; they are not in the OpenAPI spec revision above.

## License

Apache License 2.0; see `LICENSE` at the repository root.
