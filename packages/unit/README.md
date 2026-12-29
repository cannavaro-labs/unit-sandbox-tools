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

For the revenue and reserve reads the package also reads a second secret,
`UNIT_ORG_ACCOUNTS` (see [Revenue, reserve and interchange reads](#revenue-reserve-and-interchange-reads)).
It is optional: without it no account is ever treated as revenue or reserve.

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
  - { capability: secrets.get, filter: 'name == "UNIT_ORG_ACCOUNTS"', action: allow }
```

All six are required, for a read-only agent too: `submilli blueprint lint` rejects a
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
| `unit.co/revenueAccounts.list` | `listRevenueAccounts` | `program`, `accountKind` (always `revenue`) |
| `unit.co/reserveAccounts.list` | `listReserveAccounts` | `program`, `accountKind` (always `reserve`) |
| `unit.co/revenueAccounts.get` | `getRevenueAccount` | `program`, `accountKind`, `accountId`, `customerId`, `status` |
| `unit.co/revenueTransactions.list` | `listRevenueTransactions` | `program`, `accountKind`, `accountId`, `customerId` |
| `unit.co/interchange.check` | `checkInterchange` | `program`, `accountKind`, `accountId`, `customerId` |
| `unit.co/interest.total` | `getInterestTotal` | `program`, `accountKind`, `accountId`, `customerId` |
| `unit.co/interestTerms.get` | `getInterestTerms` | `program`, `accountKind`, `accountId`, `customerId` |

### Revenue, reserve and interchange reads

Reads only: none of these functions moves money or changes a record.

**`accountKind` is never an argument.** It is `"revenue"`, `"reserve"` or `"customer"`, and
the package decides it, not the caller or the agent:

1. The account is read live (`GET /accounts/{id}`).
2. Its kind is the operator's classification of that live account id. The operator sets
   the list of org account ids in the **secret `UNIT_ORG_ACCOUNTS`**, in the space
   config, JSON like `{"revenue":["1001","1002"],"reserve":["2001"]}`. The package reads it
   at call time through `submilli:secrets`, the same way it reads `UNIT_SANDBOX_TOKEN`.
   Programs cannot read or write secrets, so nothing an agent sends can change it.
3. An id that is not in the list is `"customer"`, never revenue or reserve. If the secret
   is unset, every account is `"customer"`. A malformed secret (not that JSON shape, a bad
   id, an id in both lists) makes the call throw before any policy check and before anything is
   returned (the list reads throw before any request; the single-account reads have fetched the
   live account by then).

Why a list and not something from Unit: Unit's docs show no endpoint that lists or
gets organization (revenue and reserve) accounts, and a deposit account has no field that
marks its purpose; its only free-form field is `tags`, which the program sets. So the
package cannot tell them apart from the live record alone. **The secret's name and shape
are a design choice of this package, not a Unit feature.** Treat the list as operator
configuration, like the token: it is not a call argument, so it cannot be spoofed by one.
Keep it correct: an id listed here is trusted to be a revenue or reserve account.

`listRevenueAccounts(program)` and `listReserveAccounts(program)` fix the kind by function
(the policy sees `accountKind` `"revenue"` or `"reserve"` for the call), read each listed
account of that kind live, and return only those whose owner's `program` is the one asked for.
An organization-wide interest total (no account, no customer) has `program` and
`accountKind` `""`, so a rule on `program == "unit"` denies it; only totals narrowed to an
account or customer can be allowed. Narrowed to a customer, `accountKind` is `"customer"`.

**Interchange: Unit sends cents, this tool returns dollars.** Unit returns money in cents
everywhere, and a card transaction's `interchange` is a decimal string of cents (Unit's docs
example: `"2.43"`). The sandbox enrichment input is an integer in hundredths of a cent, so
`setInterchange` with `4.30` dollars (43000) shows on the record as `"430"` (cents). The package
reads the record's value as cents, and `interchange`, `expectedInterchange`, `interchangeGap` and
the report totals (`actual`, `expected`, `gap`) are exact decimal strings in dollars, like
`amountCents` to dollars. The math is done in whole micro-dollars, so there is no floating-point
drift and nothing is rounded: a value with digits finer than hundredths of a cent, more than 6
decimals, or not a decimal, throws instead of being guessed (a number such as `430` is accepted
like the string). Transaction
`amountCents` stays in cents. Expected interchange comes from a tier table you pass as data
(`rateBps` in basis points, `fixedCents` in cents), never hardcoded. **UNVERIFIED:** the
field name `interchange` on the transaction record; nothing here has run against the live
sandbox.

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
| `unit.co/payment.createWire` | `createWirePayment` | `program`, `customerId`, `accountId`, `status`, `amount`, `amountCents`, `counterpartyName`, `counterpartyRoutingNumber`, `counterpartyAccountNumber` |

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
and returns them as JSON text.

**Applicant fields.** Every `ApplicationRecord` carries what Unit returns about the applicant
(no new capability: these come from the same reads as `applications.list` and `applications.get`).
Each is `""` when Unit does not return it, and the SSN and EIN are never on the record.

| Field | Value |
| --- | --- |
| `applicantName` | Individual: `fullName.first` + `fullName.last` ("Riley Stone"). Business: the business `name`. |
| `contactName` | Business: the contact's `fullName` as "First Last". Individual: `""`. |
| `email` | Individual `email`, or business `contact.email`, as returned (not lower-cased). |
| `phone` | `"+<countryCode> <number>"` (just the number when there is no country code). A business's own `phone`, else its contact's. |
| `dateOfBirth` | Individuals only, as returned (`YYYY-MM-DD`). |
| `possibleDuplicateOf` | Ids of OTHER applications of the same program that look like the same applicant. `listApplications`: computed over the returned page only, with no extra calls. `getApplication` and `cancelApplication`: computed over the program's newest 500 applications by the same scan that sets `isDuplicate`. Every other operation: `[]`. |

`findLikelyDuplicates(records)` (exported from `src/applications.ts`, pure, not a capability and not
re-exported by `lib.ts`, like the package's other helpers) returns `DuplicateApplicationPair`s
(`firstId`, `secondId`, `program`, `reasons`) for records of the same program that have the same
email (trimmed, case-insensitive), or the same name (trimmed, case-insensitive, spaces collapsed)
plus the same date of birth or the same phone (digits only). A name alone is never enough. It is
separate from the `isDuplicate` rule fact, which is unchanged (email, SSN or EIN). Upload and download move a file as a string: binary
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
| `unit.co/sandbox.duplicateApplicationPair` | `seedDuplicateApplicationPair` | `program` |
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
| `unit.co/sandbox.wireApprove` | `approveSandboxWire` | `program`, `customerId`, `accountId`, `status`, `amount`, `amountCents` |
| `unit.co/sandbox.receivedAchCreate` | `createSandboxReceivedAch` | `program`, `customerId`, `accountId`, `amount` |
| `unit.co/sandbox.receivedAchComplete` | `completeSandboxReceivedAch` | `program`, `customerId`, `accountId`, `status`, `amount` |

`amount` and `interchange` are in dollars. `seedDuplicateApplicationPair` also needs `unit.co/applications.createIndividual`.
The card fraud and interchange calls are in Unit's docs; that the card then reads `SuspectedFraud` is UNVERIFIED.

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

Revenue and interchange reads: tested offline with mocked responses and a fake Unit and
fake policy; unverified against the live sandbox are the `interchange` field name, the
interest-total response shape, `extraFields[account]=interestTerms` and its response, and
the `UNIT_ORG_ACCOUNTS` list (a package design choice).

Offline tests with mocked responses only. Request and response shapes come from the
spec and Unit's docs and have **not** been run against the live sandbox. The sandbox
card simulations (`/sandbox/purchases`, `/sandbox/authorizations`) and the received-payment
completion come from Unit's docs; they are not in the OpenAPI spec revision above.

## License

Apache License 2.0; see `LICENSE` at the repository root.

## Payment review, cancels, returns and stop payments

Source: `src/payments-review.ts`. Sandbox only. Every call reads its facts (`program`, `customerId`, `accountId`, `amount` in dollars, `amountCents`, `status`, `additionalVerificationStatus`) from the live Unit record, never from the caller.

| Capability | Function | Unit call |
| --- | --- | --- |
| `unit.co/checkPayments.list` / `.get` | `listCheckPayments`, `getCheckPayment` | `GET /check-payments` |
| `unit.co/checkPayment.approveVerification` | `approveCheckPaymentVerification` | `POST /check-payments/{id}/approve` |
| `unit.co/checkPayment.return` | `returnCheckPayment` | `POST /check-payments/{id}/return` |
| `unit.co/checkPayment.cancel` | `cancelCheckPayment` | `POST /check-payments/{id}/cancel` |
| `unit.co/wire.cancel` | `cancelWirePayment` | `POST /payments/{id}/cancel` (wires only) |
| `unit.co/checkDeposit.cancel` | `cancelCheckDeposit` | `POST /check-deposits/{id}/cancel` |
| `unit.co/receivedPayments.list` / `.get` | `listReceivedPayments`, `getReceivedPayment` | `GET /received-payments` |
| `unit.co/returns.create` | `returnReceivedAchPayment` | `POST /returns/{transactionId}` |
| `unit.co/stopPayments.list` / `.get` / `.create` / `.disable` | `listStopPayments`, `getStopPayment`, `createStopPayment`, `disableStopPayment` | `/stop-payments` |

Wires are listed and read with `listPayments` and `getPayment`.

**Received payments include Completed ones.** Unit's `GET /received-payments` hides status `Completed` unless `filter[includeCompleted]=true` is sent (default false), and refuses that filter together with `filter[status][]`. So `listReceivedPayments` sends `filter[includeCompleted]=true` when no `status` is given, and returns every status. With a `status` it sends only `filter[status][0]=<status>`. `includeCompleted: false` sends neither (Unit's own default: open payments only; ignored when `status` is set). The sandbox's seeded ACH payments (`receiveSandboxAch` completes them) are Completed, so before this change a list returned none of them. `returnReceivedAchPayment` reads the payment, takes its `receivePaymentTransaction` id and posts `returns/{transactionId}`: it works on Completed payments (they have the transaction) and is refused on Pending ones (no transaction yet). Unit notes the Return API is not enabled by default for all customers.

Demo limits: Unit requires additional verification only for checks over about $25,000, so a rule on `checkPayment.approveVerification` must allow amounts above that (for example `amount <= 30000`).

Not built, on purpose: Unit's API has no approve or reject call for wires or check deposits (Dashboard only). Wire and check deposit review stay in the Dashboard.

### Wire and check review fields

`Payment` (from `listPayments` / `getPayment`) also carries `counterparty` (the wire beneficiary:
`name`, `routingNumber`, `accountNumber`, `address` with `street`, `street2`, `city`, `state`,
`postalCode`, `country`), `settlementDate` and `imadOmad` (`imad`, `omad`). `counterparty` and
`imadOmad` are `null` when Unit does not report them; missing text is `""`. `reason` was already there.

`CheckPayment` (from `listCheckPayments` / `getCheckPayment`) also carries `counterparty` (the payee:
`name`, `address`), `returnCutoffTime` and `originated` (`true`, `false`, or `null` when not reported).
`deliveryStatus` was already there.

`createWirePayment(input)` creates an outgoing wire (`POST /payments`, type `wirePayment`) and is meant
for the seeder. `approveSandboxWire(paymentId)` simulates approving a wire in `PendingReview`
(`POST /sandbox/wire/approve`). Neither has run against the live sandbox: UNVERIFIED.
