// Public types of @cannavaro-labs/unit: flat records derived from the schemas in
// Unit's public OpenAPI spec. Only the fields the package returns are modelled.
// src/lib.ts re-exports every type here.

/** A Unit customer. Sensitive identity fields (SSN, passport, birth date, address) are never returned. */
export interface Customer {
    /** Unit customer id. */
    id: string;
    /** Resource type, such as "individualCustomer" or "businessCustomer". */
    type: string;
    /** The client program, from `tags.program`; "" when untagged. */
    program: string;
    /** Person or business name. */
    name: string;
    /** Email address, or "" when Unit reports none. */
    email: string;
    /** "Active" or "Archived". */
    status: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** The customer's tags. */
    tags: Record<string, string>;
}

/** A Unit account. Full account and routing numbers are never returned. */
export interface Account {
    /** Unit account id. */
    id: string;
    /** Resource type, such as "depositAccount". */
    type: string;
    /** Owning customer id; "" for a jointly owned or customerless account. */
    customerId: string;
    /** The owning customer's program; "" when absent or ambiguous. */
    program: string;
    /** Account name. */
    name: string;
    /** "Open", "Frozen" or "Closed". */
    status: string;
    /** Balance in cents. */
    balanceCents: number;
    /** Available balance in cents. */
    availableCents: number;
    /** Held amount in cents. */
    holdCents: number;
    /** Deposit product, such as "checking"; "" when not a deposit account. */
    depositProduct: string;
    /** Why the account is frozen, or "". */
    freezeReason: string;
    /** Why the account was closed, or "". */
    closeReason: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** The account's tags. */
    tags: Record<string, string>;
}

/** ACH limits of a deposit account, in cents. */
export interface AchLimitValues {
    /** Daily debit limit. */
    dailyDebit: number;
    /** Daily credit limit. */
    dailyCredit: number;
    /** Monthly debit limit. */
    monthlyDebit: number;
    /** Monthly credit limit. */
    monthlyCredit: number;
}

/** ACH amounts already used, in cents. */
export interface DebitCreditTotals {
    /** Debits so far. */
    debits: number;
    /** Credits so far. */
    credits: number;
}

/** ACH limits and usage. */
export interface AchLimits {
    /** The limits. */
    limits: AchLimitValues;
    /** Used today. */
    totalsDaily: DebitCreditTotals;
    /** Used this month. */
    totalsMonthly: DebitCreditTotals;
}

/** Card limits of a deposit account, in cents. */
export interface CardLimitValues {
    /** Daily ATM withdrawal limit. */
    dailyWithdrawal: number;
    /** Daily deposit limit. */
    dailyDeposit: number;
    /** Daily purchase limit. */
    dailyPurchase: number;
    /** Daily card transaction limit. */
    dailyCardTransaction: number;
}

/** Card amounts used today, in cents. */
export interface CardTotals {
    /** Withdrawals today. */
    withdrawals: number;
    /** Deposits today. */
    deposits: number;
    /** Purchases today. */
    purchases: number;
    /** Card transactions today. */
    cardTransactions: number;
}

/** Card limits and usage. */
export interface CardLimits {
    /** The limits. */
    limits: CardLimitValues;
    /** Used today. */
    totalsDaily: CardTotals;
}

/** Check deposit limits, in cents. */
export interface CheckDepositLimitValues {
    /** Daily limit. */
    daily: number;
    /** Monthly limit. */
    monthly: number;
}

/** Check deposit limits and usage. */
export interface CheckDepositLimits {
    /** The limits. */
    limits: CheckDepositLimitValues;
    /** Deposited today, in cents. */
    totalsDaily: number;
    /** Deposited this month, in cents. */
    totalsMonthly: number;
}

/** The limits of one account. A section Unit does not report for the account type is absent. */
export interface AccountLimits {
    /** Account id. */
    accountId: string;
    /** The owning customer's program. */
    program: string;
    /** ACH limits. */
    ach?: AchLimits;
    /** Card limits. */
    card?: CardLimits;
    /** Check deposit limits. */
    checkDeposit?: CheckDepositLimits;
}

/** A posted transaction. */
export interface Transaction {
    /** Unit transaction id. */
    id: string;
    /** Resource type, such as "purchaseTransaction" or "bookTransaction". */
    type: string;
    /** Account id. */
    accountId: string;
    /** Customer id, or "". */
    customerId: string;
    /** The owning customer's program. */
    program: string;
    /** ISO timestamp. */
    createdAt: string;
    /** Amount in cents, always positive; see `direction`. */
    amountCents: number;
    /** "Credit" or "Debit". */
    direction: string;
    /** Account balance after the transaction, in cents. */
    balanceCents: number;
    /** Human-readable summary. */
    summary: string;
    /** Merchant name for card transactions, or "". */
    merchantName: string;
    /** Merchant category for card transactions, or "". */
    merchantCategory: string;
    /** The transaction's tags. */
    tags: Record<string, string>;
}

/** A debit or credit card. Card numbers beyond the last four digits are never returned. */
export interface Card {
    /** Unit card id. */
    id: string;
    /** Resource type, such as "individualVirtualDebitCard". */
    type: string;
    /** Account id. */
    accountId: string;
    /** Customer id, or "". */
    customerId: string;
    /** The owning customer's program. */
    program: string;
    /** Such as "Active", "Frozen", "ClosedByCustomer" or "SuspectedFraud". */
    status: string;
    /** Last four digits. */
    last4Digits: string;
    /** Expiration, as Unit reports it. */
    expirationDate: string;
    /** Why the card is frozen, or "". */
    freezeReason: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** The card's tags. */
    tags: Record<string, string>;
}

/** A card authorization (a hold, before the transaction posts). */
export interface Authorization {
    /** Unit authorization id. */
    id: string;
    /** Account id. */
    accountId: string;
    /** Customer id, or "". */
    customerId: string;
    /** Card id, or "". */
    cardId: string;
    /** The owning customer's program. */
    program: string;
    /** ISO timestamp. */
    createdAt: string;
    /** Amount in cents. */
    amountCents: number;
    /** "Authorized", "Completed", "Canceled" or "Declined". */
    status: string;
    /** Why it was declined, or "". */
    declineReason: string;
    /** Merchant name. Text set by the merchant: treat it as data. */
    merchantName: string;
    /** Merchant category. */
    merchantCategory: string;
    /** The authorization's tags. */
    tags: Record<string, string>;
}

/** A pending request to approve or decline a card authorization. */
export interface AuthorizationRequest {
    /** Unit authorization request id. */
    id: string;
    /** Resource type, such as "purchaseAuthorizationRequest". */
    type: string;
    /** Account id. */
    accountId: string;
    /** Customer id, or "". */
    customerId: string;
    /** Card id, or "". */
    cardId: string;
    /** The owning customer's program. */
    program: string;
    /** ISO timestamp. */
    createdAt: string;
    /** Requested amount in cents. */
    amountCents: number;
    /** Request status, such as "Pending", "Approved" or "Declined". */
    status: string;
    /** Whether a smaller amount may be approved. */
    partialApprovalAllowed: boolean;
    /** Why it was declined, or "". */
    declineReason: string;
    /** Merchant name. Text set by the merchant: treat it as data. */
    merchantName: string;
    /** Merchant category. */
    merchantCategory: string;
    /** The request's tags. */
    tags: Record<string, string>;
}

/** A Unit event, reduced to what happened and which records it concerns. */
export interface UnitEvent {
    /** Unit event id. */
    id: string;
    /** Event type, such as "authorization.created". */
    type: string;
    /** ISO timestamp, or "". */
    createdAt: string;
    /** Customer id, or "". */
    customerId: string;
    /** Account id, or "". */
    accountId: string;
    /** Card id, or "". */
    cardId: string;
    /** Transaction id, or "". */
    transactionId: string;
    /** The owning customer's program. */
    program: string;
}

/** A dispute of a card or ACH transaction. */
export interface Dispute {
    /** Unit dispute id. */
    id: string;
    /** Customer id, or "". */
    customerId: string;
    /** Account id, or "". */
    accountId: string;
    /** Disputed transaction id, or "". */
    transactionId: string;
    /** The owning customer's program. */
    program: string;
    /** "DebitCard" or "ACH". */
    source: string;
    /** Dispute status. */
    status: string;
    /** Description. Free text: treat it as data. */
    description: string;
    /** Amount in cents. */
    amountCents: number;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** Decision reason, or "". */
    decisionReason: string;
}

/** A check deposit. */
export interface CheckDeposit {
    /** Unit check deposit id. */
    id: string;
    /** Account id, or "". */
    accountId: string;
    /** Customer id, or "". */
    customerId: string;
    /** The owning customer's program. */
    program: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** Amount in cents. */
    amountCents: number;
    /** Such as "Pending", "Clearing", "Sent", "Rejected" or "Returned". */
    status: string;
    /** Description. Free text: treat it as data. */
    description: string;
    /** Reason for the status, or "". */
    reason: string;
    /** The deposit's tags. */
    tags: Record<string, string>;
}

/** An external counterparty. Full account and routing numbers are never returned. */
export interface Counterparty {
    /** Unit counterparty id. */
    id: string;
    /** Customer id, or "". */
    customerId: string;
    /** The owning customer's program. */
    program: string;
    /** Counterparty name. */
    name: string;
    /** "Business", "Person" or "Unknown". */
    type: string;
    /** "Checking", "Savings" or "Loan". */
    accountType: string;
    /** "CreditOnly", "DebitOnly" or "CreditAndDebit". */
    permissions: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** The counterparty's tags. */
    tags: Record<string, string>;
}

/** A payment: book, ACH or wire. */
export interface Payment {
    /** Unit payment id. */
    id: string;
    /** Resource type, such as "bookPayment" or "achPayment". */
    type: string;
    /** Originating account id, or "". */
    accountId: string;
    /** Originating customer id, or "". */
    customerId: string;
    /** The originating customer's program. */
    program: string;
    /** Receiving account id for a book payment, or "". */
    counterpartyAccountId: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** Amount in cents. */
    amountCents: number;
    /** "Credit" or "Debit", or "". */
    direction: string;
    /** Such as "Pending", "Sent", "Rejected" or "Returned". */
    status: string;
    /** Description. Free text: treat it as data. */
    description: string;
    /** Reason for the status, or "". */
    reason: string;
    /** The payment's tags. */
    tags: Record<string, string>;
}

/** The result of a sandbox application. */
export interface Application {
    /** Unit application id. */
    id: string;
    /** Such as "Approved", "PendingReview", "AwaitingDocuments" or "Denied". */
    status: string;
    /** The customer created on approval; "" until there is one. */
    customerId: string;
    /** The program the application was tagged with. */
    program: string;
}

/** The result of a simulated incoming ACH credit. */
export interface ReceivedPayment {
    /** Unit received payment id. */
    id: string;
    /** "Completed" once the funds are on the account. */
    status: string;
    /** Account id. */
    accountId: string;
    /** Amount in cents. */
    amountCents: number;
}

/** The result of a simulated card purchase or authorization. */
export interface SimulationResult {
    /** Id of the transaction or authorization Unit created. */
    id: string;
    /** Its resource type: "purchaseTransaction" or "authorization". */
    type: string;
    /** Card id the simulation used. */
    cardId: string;
    /** Account id. */
    accountId: string;
    /** Amount in cents. */
    amountCents: number;
}

/** One page of a list. Records outside the requested program are removed, so a page may hold fewer than `limit`. */
export interface Page<T> {
    /** The records on this page. */
    items: T[];
    /** The offset this page started at. */
    offset: number;
    /** The page size requested from Unit. */
    limit: number;
    /** Offset of the next page, or null when Unit has no more records. */
    nextOffset: number | null;
}

/** Paging of a list call. */
export interface PageOptions {
    /** Page size, 1 to 100; 50 when omitted. */
    limit?: number;
    /** Records to skip; 0 when omitted. */
    offset?: number;
}

/** Narrowing of a list call by customer. */
export interface CustomerListOptions extends PageOptions {
    /** Only this customer's records. */
    customerId?: string;
}

/** Narrowing of a list call by customer or account. */
export interface AccountListOptions extends PageOptions {
    /** Only this customer's records. */
    customerId?: string;
    /** Only this account's records. */
    accountId?: string;
}

/** Narrowing of a list call by customer, account or card. */
export interface CardActivityListOptions extends PageOptions {
    /** Only this customer's records. */
    customerId?: string;
    /** Only this account's records. */
    accountId?: string;
    /** Only this card's records. */
    cardId?: string;
}

/** Reason for freezing an account. */
export interface AccountFreezeInput {
    /** "Fraud" or "Other". */
    reason: string;
    /** Explanation; required when `reason` is "Other". */
    reasonText?: string;
}

/** Reason for closing an account. */
export interface AccountCloseInput {
    /** "ByCustomer" or "Fraud". */
    reason: string;
    /**
     * Required when `reason` is "Fraud", refused otherwise: "ACHActivity", "CardActivity",
     * "CheckActivity", "ApplicationHistory", "AccountActivity", "ClientIdentified",
     * "IdentityTheft" or "LinkedToFraudulentCustomer".
     */
    fraudReason?: string;
}

/** A book payment between two Unit accounts. */
export interface BookPaymentInput {
    /** Account the money leaves. */
    fromAccountId: string;
    /** Account the money goes to. */
    toAccountId: string;
    /** Amount in cents, a positive integer. */
    amountCents: number;
    /** Description, 1 to 80 characters. */
    description: string;
    /** Unit idempotency key; pass the same one when retrying the same payment. */
    idempotencyKey?: string;
}

/** A sandbox individual application. Use made-up data only. */
export interface IndividualApplicationInput {
    /** Program to tag the application and its customer with, such as "harbor". */
    program: string;
    /** First name. */
    firstName: string;
    /** Last name. */
    lastName: string;
    /** Email address. */
    email: string;
    /** Phone country code, such as "1". */
    phoneCountryCode: string;
    /** Phone number, digits only. */
    phoneNumber: string;
    /** Street address. */
    street: string;
    /** City. */
    city: string;
    /** Two-letter state. */
    state: string;
    /** Postal code. */
    postalCode: string;
    /** Two-letter country, such as "US". */
    country: string;
    /** Date of birth, YYYY-MM-DD. */
    dateOfBirth: string;
    /** A made-up nine-digit SSN. In Unit's sandbox some values force an outcome, such as "000000001" for Denied. */
    ssn: string;
    /** Unit occupation value, such as "ArchitectOrEngineer". */
    occupation: string;
    /** Unit idempotency key; pass the same one when retrying. */
    idempotencyKey?: string;
}

/** Options for a new sandbox deposit account. */
export interface DepositAccountOptions {
    /** Deposit product; "checking" when omitted. */
    depositProduct?: string;
    /** Tag the new record `fraudCase: "open"`. Its `program` tag is always copied from the customer. */
    openFraudCase?: boolean;
    /** Unit idempotency key; pass the same one when retrying. */
    idempotencyKey?: string;
}

/** Options for a new sandbox virtual debit card. */
export interface VirtualCardOptions {
    /** Tag the new record `fraudCase: "open"`. Its `program` tag is always copied from the customer. */
    openFraudCase?: boolean;
    /** Unit idempotency key; pass the same one when retrying. */
    idempotencyKey?: string;
}

/** A simulated incoming ACH credit. */
export interface SandboxAchInput {
    /** Amount in cents, a positive integer. */
    amountCents: number;
    /** Sending company, at most 16 characters; "Sandbox Seed" when omitted. */
    companyName?: string;
    /** Description, at most 10 characters; "Seed ACH" when omitted. */
    description?: string;
}

/** A simulated card purchase or authorization. */
export interface SandboxCardInput {
    /** Amount in cents, a positive integer. */
    amountCents: number;
    /** Merchant name. */
    merchantName: string;
    /** Merchant category code, such as 5411. */
    merchantType: number;
    /** Merchant location, such as "Austin, TX". */
    merchantLocation?: string;
}

// ---------------------------------------------------------------------------
// Revenue and reserve account reads, interchange and interest checks (src/revenue.ts).
// ---------------------------------------------------------------------------

/**
 * What an account is for. Never an input: the package classifies each LIVE account against the
 * operator-set list in the secret `UNIT_ORG_ACCOUNTS` (a package design choice, not a Unit
 * feature); an id not in that list is "customer".
 */
export type AccountKind = "revenue" | "reserve" | "customer";

/** An account read for the Revenue desk. Full account and routing numbers are never returned. */
export interface RevenueAccount {
    /** Unit account id. */
    id: string;
    /** Resource type, such as "depositAccount". */
    type: string;
    /** "revenue", "reserve" or "customer": the operator list's classification of the live account id. */
    accountKind: string;
    /** The owner's program (customer tag, else the account's own tag); "" when absent or ambiguous. */
    program: string;
    /** Owning customer id; "" when none or several. */
    customerId: string;
    /** Account name. */
    name: string;
    /** "Open", "Frozen" or "Closed". */
    status: string;
    /** Balance in cents. */
    balanceCents: number;
    /** Available balance in cents. */
    availableCents: number;
    /** Held amount in cents. */
    holdCents: number;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** The account's tags. */
    tags: Record<string, string>;
}

/**
 * One expected-interchange tier. Supplied as data (for example from a read-only volume), never hardcoded here.
 * The tier is the formula; the interchange it yields is in dollars. Its inputs stay in basis points and cents.
 */
export interface InterchangeTier {
    /** Tier name, reported on each transaction it matches. */
    name: string;
    /** Percentage part in basis points (100 = 1%), a whole number from 0 to 10000. */
    rateBps: number;
    /** Fixed part in cents, a whole number of 0 or more. */
    fixedCents: number;
    /** Match these merchant category codes. */
    merchantTypes?: number[];
    /** Match this merchant category name, as Unit reports it. */
    merchantCategory?: string;
}

/** The expected-tier table. The first tier that matches a transaction wins; a tier with no matcher matches everything. */
export interface InterchangeTable {
    /** Tiers in priority order. */
    tiers: InterchangeTier[];
}

/** A transaction of a revenue, reserve or customer account, with its interchange. */
export interface RevenueTransaction {
    /** Unit transaction id. */
    id: string;
    /** Transaction resource type, such as "purchaseTransaction". */
    type: string;
    /** The account. */
    accountId: string;
    /** "revenue", "reserve" or "customer": the operator list's classification of the live account id. */
    accountKind: string;
    /** The account owner's program. */
    program: string;
    /** ISO timestamp. */
    createdAt: string;
    /** Amount in cents. */
    amountCents: number;
    /** "Debit" or "Credit". */
    direction: string;
    /** Summary text. */
    summary: string;
    /** Merchant name, or "". */
    merchantName: string;
    /** Merchant category name, or "". */
    merchantCategory: string;
    /** Merchant category code, or null. */
    merchantType: number | null;
    /**
     * Interchange in DOLLARS as an exact decimal string, such as "0.0121", as Unit reports it on the
     * record (the field name `interchange` is UNVERIFIED); null when absent. Never a float.
     */
    interchange: string | null;
    /** The matching tier's name; "" when no table was given, nothing matched, or the record is not a card purchase. */
    tier: string;
    /** Expected interchange in DOLLARS (exact decimal string) from the table; null when there is no tier. */
    expectedInterchange: string | null;
    /** interchange minus expectedInterchange, in DOLLARS (exact decimal string); null when either is unknown. */
    interchangeGap: string | null;
}

/** Interchange totals over a set of transactions. */
export interface InterchangeSummary {
    /** Transactions counted. */
    transactions: number;
    /** Transactions with a tier and a reported interchange, which the totals cover. */
    compared: number;
    /** Transactions left out for lacking a tier or a reported interchange. */
    skipped: number;
    /** Sum of reported interchange over the compared transactions, in DOLLARS (exact decimal string). */
    actual: string;
    /** Sum of expected interchange over the compared transactions, in DOLLARS (exact decimal string). */
    expected: string;
    /** actual minus expected, in DOLLARS (exact decimal string). */
    gap: string;
}

/** A page of revenue transactions with the interchange totals of that page. */
export interface InterchangeReport {
    /** The page. */
    page: Page<RevenueTransaction>;
    /** Totals over the page. */
    summary: InterchangeSummary;
}

/** The period of an interest total: send exactly one of the two ranges. */
export interface InterestPeriod {
    /** Start, inclusive, RFC3339. With `until`. */
    since?: string;
    /** End, inclusive, RFC3339. With `since`. */
    until?: string;
    /** First interest month, "YYYY-MM". With `untilInterestMonth`. */
    sinceInterestMonth?: string;
    /** Last interest month, "YYYY-MM". With `sinceInterestMonth`. */
    untilInterestMonth?: string;
    /** Limit to one account. */
    accountId?: string;
    /** Limit to one customer's accounts. */
    customerId?: string;
}

/** Total accrued interest for a period. Needs an organization (or bank) token. */
export interface InterestTotal {
    /** Total interest in cents. */
    totalCents: number;
    /** The account asked about, or "". */
    accountId: string;
    /** The customer asked about, or "". */
    customerId: string;
    /** The program of the account or customer asked about; "" for an organization-wide total. */
    program: string;
    /** The operator list's classification of the account asked about; "customer" when narrowed to a customer; "" for an organization-wide total. */
    accountKind: string;
}

/** The interest terms of a deposit account (UNVERIFIED shape: returned as Unit sends it). */
export interface InterestTerms {
    /** The account. */
    accountId: string;
    /** The account owner's program. */
    program: string;
    /** "revenue", "reserve" or "customer": the operator list's classification of the live account id. */
    accountKind: string;
    /** The terms as Unit reports them under `attributes.interestTerms`; empty when none. */
    terms: Record<string, string | number | boolean | null>;
}

/** Paging and period of a revenue transaction list. */
export interface RevenueTransactionOptions extends PageOptions {
    /** Only transactions after this RFC3339 time. */
    since?: string;
    /** Only transactions before this RFC3339 time. */
    until?: string;
}
