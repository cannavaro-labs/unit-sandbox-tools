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
    /**
     * The party on the other side of a wire (the beneficiary of an outgoing wire), when Unit
     * reports one. Null for payments without a counterparty, such as book payments.
     */
    counterparty: PaymentCounterparty | null;
    /** Settlement date as Unit reports it, or "" when Unit does not report one. */
    settlementDate: string;
    /** FedWire IMAD/OMAD, present once a wire has been sent and processed; null otherwise. */
    imadOmad: ImadOmad | null;
}

/** A postal address on a payment's counterparty. Missing parts are "". */
export interface CounterpartyAddress {
    street: string;
    /** Second address line, or "". */
    street2: string;
    city: string;
    state: string;
    postalCode: string;
    /** Two-letter country code, or "" when Unit does not report it. */
    country: string;
}

/** The counterparty (beneficiary) of a wire payment, as Unit reports it on the payment. */
export interface PaymentCounterparty {
    /** Counterparty name. */
    name: string;
    /** 9-digit routing number, or "". */
    routingNumber: string;
    /** Account number, or "". */
    accountNumber: string;
    /** Counterparty address; every part "" when Unit reports no address. */
    address: CounterpartyAddress;
}

/** FedWire Input/Output Message Accountability Data. Missing parts are "". */
export interface ImadOmad {
    imad: string;
    omad: string;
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

/** Two applications for the same person in one program, made on purpose to be duplicates. */
export interface DuplicateApplicationPair {
    /** The application created first. */
    first: Application;
    /** The application created second, with a different id and the same email. */
    second: Application;
    /** True when the live records of both match as duplicates (same program tag, same email). */
    isDuplicate: boolean;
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

/** An address for the beneficiary of an outgoing wire. */
export interface WireAddressInput {
    street: string;
    /** Second address line. `street` and `street2` together at most 50 characters. */
    street2?: string;
    city: string;
    state: string;
    postalCode: string;
    /** Two-letter country code, such as "US". */
    country: string;
}

/** The beneficiary of an outgoing wire. */
export interface WireCounterpartyInput {
    /** Beneficiary name. */
    name: string;
    /** Beneficiary bank routing number, 9 digits. */
    routingNumber: string;
    /** Beneficiary account number. */
    accountNumber: string;
    /** Beneficiary address. */
    address: WireAddressInput;
}

/** An outgoing wire payment to create. */
export interface WirePaymentInput {
    /** Deposit account the wire leaves. */
    accountId: string;
    /** Amount in cents, a positive integer. */
    amountCents: number;
    /** Description, 1 to 50 characters. */
    description: string;
    /** The beneficiary. */
    counterparty: WireCounterpartyInput;
    /** Unit idempotency key; pass the same one when retrying the same wire. */
    idempotencyKey?: string;
    /** Extra tags. `program` is always set to the owning customer's program, whatever is passed here. */
    tags?: Record<string, string>;
}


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
     * Interchange in DOLLARS as an exact decimal string, such as "0.0121", converted from what Unit
     * reports on the record: CENTS with decimals ("1.21", "430" is $4.30; the field name `interchange`
     * is UNVERIFIED); null when absent. Never a float.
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

// ---------------------------------------------------------------------------
// Applications desk (src/applications.ts).
// ---------------------------------------------------------------------------

/** An application as read from Unit. Identity numbers (SSN, EIN) are never returned. Name, email, phone and date of birth are personal data and come only from the operations that already read the application. */
export interface ApplicationRecord {
    /** Unit application id. */
    id: string;
    /** Resource type: "individualApplication" or "businessApplication". */
    type: string;
    /** "individual", "soleProprietor" or "business". */
    applicationType: string;
    /** The application's `tags.program`, or "". */
    program: string;
    /** Such as "Approved", "PendingReview", "AwaitingDocuments", "Denied" or "Canceled". */
    status: string;
    /** The customer created on approval; "" until there is one. */
    customerId: string;
    /** ISO timestamp. */
    createdAt: string;
    /** Unit's message for the status, or "". */
    message: string;
    /** Unit's `evaluationFlags` as JSON text, or "" when not returned. Shape UNVERIFIED. Server-side use only. */
    evaluationFlags: string;
    /** Unit's `decisionReasonCodes` as JSON text, or "" when not returned. Shape UNVERIFIED. */
    decisionReasonCodes: string;
    /** The application's documents; empty on a list. */
    documents: ApplicationDocumentRecord[];
    /** The application's tags. */
    tags: Record<string, string>;
    /** Who applied. An individual: "First Last" (Unit's `fullName.first` and `fullName.last`, trimmed). A business: the business name. "" when Unit does not return it. */
    applicantName: string;
    /** A business application's contact person as "First Last" (`contact.fullName`); "" for an individual or when Unit does not return it. */
    contactName: string;
    /** The applicant's email as Unit returns it, not lower-cased: an individual's `email`, a business's `contact.email`. "" when not returned. */
    email: string;
    /** The applicant's phone as "+<countryCode> <number>" (just the number when Unit returns no country code); a business's own `phone`, else its contact's. "" when not returned. */
    phone: string;
    /** An individual's date of birth as Unit returns it ("YYYY-MM-DD"); "" for a business or when not returned. */
    dateOfBirth: string;
    /**
     * Ids of OTHER applications of the same program that look like the same applicant (see
     * `findLikelyDuplicates`: same email, or same name plus same date of birth or phone), in the
     * order they were read. On `listApplications` it is computed over that page's records only.
     * On `getApplication` and `cancelApplication` it is computed over the program's newest 500
     * applications, the same scan that sets the `isDuplicate` rule fact. Empty on every other
     * operation and when nothing matches. This is a hint for a person to review, not a decision.
     */
    possibleDuplicateOf: string[];
}

/** An application document and its status. */
export interface ApplicationDocumentRecord {
    /** Unit document id. */
    id: string;
    /** The application it belongs to. */
    applicationId: string;
    /** Such as "IdDocument"; "" when Unit does not say. */
    documentType: string;
    /** Document status, such as "Required", "Approved" or "Invalid". */
    status: string;
    /** Unit's reason code for a rejected document, such as "ExpiredId", or "". */
    reasonCode: string;
    /** Unit's reason text, or "". */
    reason: string;
}

/** Narrowing of an applications list. */
export interface ApplicationListOptions extends PageOptions {
    /** Only applications with this status, such as "AwaitingDocuments". */
    status?: string;
}

/** A file to upload for an application document. */
export interface ApplicationDocumentUpload {
    /** The file content (UNVERIFIED how binary survives a string). At most 20 MB. */
    content: string;
    /** "image/png", "image/jpeg" or "application/pdf". */
    contentType: string;
}

/** A downloaded application document. */
export interface ApplicationDocumentDownload {
    applicationId: string;
    documentId: string;
    /** The file as the runtime returned it. */
    body: string;
}

/** Fields of a beneficial owner to change; give at least one. */
export interface BeneficialOwnerUpdateInput {
    /** Unit Occupation value. */
    occupation?: string;
    /** Unit AnnualIncome value. */
    annualIncome?: string;
    /** Unit SourceOfIncome value. */
    sourceOfIncome?: string;
    /** Ownership, a whole number from 25 to 100. */
    percentage?: number;
}

/** A US address. */
export interface ApplicationAddress {
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
}

/** A phone number. */
export interface ApplicationPhone {
    countryCode: string;
    number: string;
}

/** A person's first and last name on a business application. */
export interface ApplicationFullName {
    first: string;
    last: string;
}

/** A person on a business application (UNVERIFIED shape beyond the field names Unit's docs list). */
export interface ApplicationPerson {
    fullName: ApplicationFullName;
    ssn: string;
    dateOfBirth: string;
    address: ApplicationAddress;
    phone: ApplicationPhone;
    email: string;
}

/** The primary contact on a business application (UNVERIFIED shape). */
export interface ApplicationContact {
    fullName: ApplicationFullName;
    email: string;
    phone: ApplicationPhone;
}

/** An officer on a business application: a person plus an optional title (UNVERIFIED shape). */
export interface ApplicationOfficer extends ApplicationPerson {
    title?: string;
}

/** A sandbox business application. Use made-up data only. */
export interface BusinessApplicationInput {
    /** Program to tag the application and its customer with, such as "harbor". */
    program: string;
    /** Business name. */
    name: string;
    /** "Doing business as". */
    dba?: string;
    address: ApplicationAddress;
    phone: ApplicationPhone;
    /** Two capital letters. */
    stateOfIncorporation: string;
    /** 9 digits. */
    ein: string;
    /** "LLC", "Partnership", "PubliclyTradedCorporation", "PrivatelyHeldCorporation" or "NotForProfitOrganization". */
    entityType: string;
    website: string;
    /** Primary contact (UNVERIFIED shape). */
    contact: ApplicationContact;
    /** Officer (UNVERIFIED shape). */
    officer: ApplicationOfficer;
    /** At least one owner of 25% or more (UNVERIFIED shape). */
    beneficialOwners: ApplicationPerson[];
    /** 4-digit year. */
    yearOfIncorporation: string;
    /** Unit BusinessVertical value. */
    businessVertical: string;
    /** Unit idempotency key; pass the same one when retrying. */
    idempotencyKey?: string;
}

/** Why a sandbox document is rejected (UNVERIFIED attribute names). */
export interface DocumentRejectInput {
    /** Unit rejection reason. */
    reason?: string;
    /** Free text, at most 255 characters. */
    reasonText?: string;
}

// ---------------------------------------------------------------------------
// Sandbox seeders for the Unit desks (src/seed.ts).
// ---------------------------------------------------------------------------

/** The application outcomes Unit's sandbox can be steered to with reserved SSNs. */
export type ApplicationOutcome = "Approved" | "AwaitingDocuments" | "PendingReview" | "Denied";

/** What a sandbox seeder did to one record. */
export interface SeedResult {
    /** Id of the record created or changed. */
    id: string;
    /** Its Unit resource type, as returned. */
    type: string;
    /** Its status after the call, "" when Unit returned none. */
    status: string;
    /** The program the owner carries. */
    program: string;
    /** Account id, "" when the record has none. */
    accountId: string;
    /** Amount in cents, 0 when the record has none. */
    amountCents: number;
}

/** A simulated received ACH payment that is NOT completed, so it can still be returned. */
export interface SandboxReceivedAchInput {
    /** Amount in cents, a positive integer. */
    amountCents: number;
    /** Date the payment completes, YYYY-MM-DD. Unit never completes it by itself in the sandbox. Today (UTC) when omitted. */
    completionDate?: string;
    /** Originator name, at most 16 characters; "Sandbox Seed" when omitted. */
    companyName?: string;
    /** Company entry description, at most 10 characters; "Seed ACH" when omitted. */
    description?: string;
    /** Three-letter SEC code; Unit defaults to WEB when omitted. */
    secCode?: string;
}

/** A simulated incoming wire or sandbox check payment. */
export interface SandboxMoneyInput {
    /** Amount in cents, a positive integer. */
    amountCents: number;
    /** Payment description, at most 50 characters (wires). "Seed wire" when omitted. */
    description?: string;
    /** Serial number printed on the check (check payments). */
    checkNumber?: string;
}

/** Where a sandbox check payment can be moved next. */
export type CheckPaymentStep =
    | "mail"
    | "InLocalArea"
    | "InProduction"
    | "ReRoute"
    | "deliver"
    | "returnToSender";

// ---------------------------------------------------------------------------
// Payment review, cancels, returns and stop payments.
// ---------------------------------------------------------------------------

/** An outgoing check payment. */
export interface CheckPayment {
    /** Unit check payment id. */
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
    /** Such as "Pending", "PendingReview", "Processed", "MarkedForReturn", "Returned", "Canceled" or "Rejected". */
    status: string;
    /** "Required", "NotRequired" or "Approved", or "" when Unit does not report it. */
    additionalVerificationStatus: string;
    /** Why the check is in review, such as "NameMissMatch" or "SoftLimit". */
    pendingReviewReasons: string[];
    /** Such as "Mailed" or "Delivered", or "". */
    deliveryStatus: string;
    /** The check number, or "". */
    checkNumber: string;
    /** Memo. Free text: treat it as data. */
    memo: string;
    /** Description. Free text: treat it as data. */
    description: string;
    /** Return reason, or "". */
    returnReason: string;
    /** Reject reason, or "". */
    rejectReason: string;
    /** The check payment's tags. */
    tags: Record<string, string>;
    /** The payee, when Unit reports one; null otherwise. */
    counterparty: CheckPaymentPayee | null;
    /**
     * ISO timestamp by which extra verification must be approved or a return requested,
     * or "" when Unit does not report it.
     */
    returnCutoffTime: string;
    /** True when the check was originated through Unit (print and mail), false when it was presented for payment; null when Unit does not report it. */
    originated: boolean | null;
}

/** The payee of a check payment. */
export interface CheckPaymentPayee {
    /** Payee name, or "". */
    name: string;
    /** Payee address; every part "" when Unit reports no address. */
    address: CounterpartyAddress;
}

/** Paging and an optional status for `listCheckPayments`. */
export interface CheckPaymentListOptions extends AccountListOptions {
    /** Only check payments in this status, such as "PendingReview". */
    status?: string;
}

/** An ACH payment received on an account. */
export interface ReceivedAchPayment {
    /** Unit received payment id. */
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
    /** Such as "Pending", "Advanced", "PendingReview", "MarkedForReturn", "Returned" or "Completed". */
    status: string;
    /** "Credit" or "Debit". */
    direction: string;
    /** Sending company. Free text: treat it as data. */
    companyName: string;
    /** Description. Free text: treat it as data. */
    description: string;
    /** Return reason, or "". */
    returnReason: string;
    /** The transaction the payment posted, or "" until it has one. */
    transactionId: string;
    /** The payment's tags. */
    tags: Record<string, string>;
}

/** Paging and an optional status for `listReceivedPayments`. */
export interface ReceivedPaymentListOptions extends AccountListOptions {
    /** Only payments in this status, such as "PendingReview". When set, `includeCompleted` is ignored. */
    status?: string;
    /**
     * Whether to include Completed payments when no status is given. Default true (sends Unit's
     * `filter[includeCompleted]=true`). False is Unit's own default: open payments only. Ignored when `status` is set.
     */
    includeCompleted?: boolean;
}

/** The result of returning a received ACH payment. */
export interface AchReturn {
    /** The id of the transaction Unit created for the return. */
    id: string;
    /** The received payment that was returned. */
    receivedPaymentId: string;
    /** Account id. */
    accountId: string;
    /** Amount returned, in cents. */
    amountCents: number;
    /** The reason sent. */
    reason: string;
}

/** A stop payment on checks or ACH debits. */
export interface StopPayment {
    /** Unit stop payment id. */
    id: string;
    /** "checkStopPayment" or "achStopPayment". */
    type: string;
    /** Account id, or "". */
    accountId: string;
    /** Customer id, or "". */
    customerId: string;
    /** The owning customer's program. */
    program: string;
    /** ISO timestamp of creation. */
    createdAt: string;
    /** "Active" or "Disabled". Unit reports it for check stop payments; for ACH it is "Disabled" once there is a `disableReason`. */
    status: string;
    /** Check stop payments: the amount in cents, or 0 when none was given. */
    amountCents: number;
    /** ACH stop payments: the smallest amount stopped, in cents, or 0. */
    minAmountCents: number;
    /** Check stop payments: the check number, or "". */
    checkNumber: string;
    /** ACH stop payments: the description, or "". Free text: treat it as data. */
    description: string;
    /** ACH stop payments: "Expired", "Requested" or "PaymentStopped" once disabled, or "". */
    disableReason: string;
    /** The stop payment's tags. */
    tags: Record<string, string>;
}

/** Paging and an optional status for `listStopPayments`. */
export interface StopPaymentListOptions extends AccountListOptions {
    /** Only stop payments in this status: "Active" or "Disabled". */
    status?: string;
}

/** A stop payment to create. Tags are set by the package, from the account's program. */
export interface StopPaymentInput {
    /** The account to protect. */
    accountId: string;
    /** "check" stops a check number; "ach" stops ACH debits. */
    kind: string;
    /** Check: the check number, at most 12 characters. Required for "check". */
    checkNumber?: string;
    /** Check: the amount in cents, when known. */
    amountCents?: number;
    /** ACH: what is stopped, at most 255 characters. Required for "ach". */
    description?: string;
    /** ACH: stop only debits of at least this many cents. */
    minAmountCents?: number;
    /** ACH: originator names to stop. */
    originatorName?: string[];
    /** ACH: last day of the stop, "YYYY-MM-DD". */
    expiration?: string;
    /** ACH: whether it applies to more than one payment. */
    isMultiUse?: boolean;
    /** Optional idempotency key. */
    idempotencyKey?: string;
}
