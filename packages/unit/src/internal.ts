// Pure helpers behind src/lib.ts: JSON:API wire shapes, validation, query and
// body builders, mappers and error messages. No network, secret or policy call
// happens here, so the package's tests exercise these with mocked responses.

import { encodeQuery } from "submilli:url";
import {
    Account,
    AccountCloseInput,
    AccountFreezeInput,
    AccountLimits,
    AchLimits,
    Authorization,
    AuthorizationRequest,
    Card,
    CardLimits,
    CheckDeposit,
    CheckDepositLimits,
    Counterparty,
    Customer,
    Dispute,
    CounterpartyAddress,
    ImadOmad,
    WireAddressInput,
    WireCounterpartyInput,
    WirePaymentInput,
    Payment,
    PaymentCounterparty,
    Transaction,
    UnitEvent,
} from "./types";

// ---------------------------------------------------------------------------
// JSON:API wire shapes (only the fields the package reads).
// ---------------------------------------------------------------------------

/** A resource identifier. */
export interface Ref {
    id: string;
    type?: string;
}

/** A to-one relationship. */
export interface ToOne {
    data?: Ref | null;
}

/** A to-many relationship. */
export interface ToMany {
    data?: Ref[] | null;
}

/** The relationships the package reads, across resource types. */
export interface Relationships {
    customer?: ToOne | null;
    customers?: ToMany | null;
    account?: ToOne | null;
    card?: ToOne | null;
    transaction?: ToOne | null;
    counterpartyAccount?: ToOne | null;
}

/** A merchant as Unit reports it. */
export interface Merchant {
    name?: string | null;
    category?: string | null;
}

/** A person's name. */
export interface FullName {
    first?: string | null;
    last?: string | null;
}

/** The union of resource attributes the package reads; every one is optional on the wire. */
export interface Attributes {
    createdAt?: string | null;
    status?: string | null;
    tags?: Record<string, string> | null;
    name?: string | null;
    fullName?: FullName | null;
    email?: string | null;
    balance?: number | null;
    available?: number | null;
    hold?: number | null;
    depositProduct?: string | null;
    freezeReason?: string | null;
    closeReason?: string | null;
    amount?: number | null;
    direction?: string | null;
    summary?: string | null;
    merchant?: Merchant | null;
    last4Digits?: string | null;
    expirationDate?: string | null;
    declineReason?: string | null;
    partialApprovalAllowed?: boolean | null;
    source?: string | null;
    description?: string | null;
    decisionReason?: string | null;
    reason?: string | null;
    type?: string | null;
    accountType?: string | null;
    permissions?: string | null;
    counterparty?: WireCounterpartyAttributes | null;
    settlementDate?: string | null;
    imadOmad?: ImadOmadAttributes | null;
}

/** An address as Unit reports it on a counterparty. */
export interface AddressAttributes {
    street?: string | null;
    street2?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    country?: string | null;
}

/** A wire counterparty as Unit reports it on a payment. */
export interface WireCounterpartyAttributes {
    name?: string | null;
    routingNumber?: string | null;
    accountNumber?: string | null;
    address?: AddressAttributes | null;
}

/** IMAD/OMAD as Unit reports it. */
export interface ImadOmadAttributes {
    imad?: string | null;
    omad?: string | null;
}

/** Any Unit resource. */
export interface Resource {
    id: string;
    type: string;
    attributes?: Attributes | null;
    relationships?: Relationships | null;
}

/** A single-resource response. */
export interface ResourceDocument {
    data: Resource;
}

/** A list response. */
export interface ListDocument {
    data: Resource[];
}

/** The attributes of an account-limits response. */
export interface LimitsAttributes {
    ach?: AchLimits | null;
    card?: CardLimits | null;
    checkDeposit?: CheckDepositLimits | null;
}

/** The account-limits resource. */
export interface LimitsResource {
    attributes: LimitsAttributes;
}

/** An account-limits response. */
export interface LimitsDocument {
    data: LimitsResource;
}

/** One JSON:API error. */
export interface ApiError {
    title?: string | null;
}

/** A JSON:API error response. */
export interface ErrorDocument {
    errors?: ApiError[] | null;
}

// ---------------------------------------------------------------------------
// Response parsers. A body of the wrong shape throws.
// ---------------------------------------------------------------------------

/**
 * Parse a single-resource body.
 * @param body The response body.
 * @returns The resource.
 */
export function parseResource(body: string): Resource {
    const document = JSON.parse(body) as ResourceDocument;
    return document.data;
}

/**
 * Parse a list body.
 * @param body The response body.
 * @returns The resources.
 */
export function parseList(body: string): Resource[] {
    const document = JSON.parse(body) as ListDocument;
    return document.data;
}

/**
 * Parse an account-limits body.
 * @param body The response body.
 * @param accountId The account asked about.
 * @param program The resolved owner program.
 * @returns The limits.
 */
export function parseLimits(body: string, accountId: string, program: string): AccountLimits {
    const attributes = (JSON.parse(body) as LimitsDocument).data.attributes;
    return {
        accountId,
        program,
        ach: attributes.ach ?? undefined,
        card: attributes.card ?? undefined,
        checkDeposit: attributes.checkDeposit ?? undefined,
    };
}

/**
 * The message of the Error thrown for a failed request: status and Unit's error titles, never headers.
 * @param status HTTP status.
 * @param statusText Reason phrase.
 * @param body The response body.
 * @returns The message.
 */
export function apiErrorMessage(status: number, statusText: string, body: string): string {
    const titles: string[] = [];
    try {
        const errors = (JSON.parse(body) as ErrorDocument).errors;
        if (errors) {
            for (const error of errors) {
                const title = error.title;
                if (title) {
                    titles.push(title);
                }
            }
        }
    } catch (e) {
        // Not a JSON:API error document (proxy HTML, empty body): use the status line.
    }
    const detail = titles.length > 0 ? titles.join("; ") : statusText;
    return `Unit API request failed: HTTP ${status} ${detail}`;
}

// ---------------------------------------------------------------------------
// Input validation.
// ---------------------------------------------------------------------------

/**
 * A resource id safe to place in a URL path: letters, digits, "-" and "_" only.
 * @param value The id.
 * @param name Name used in the error.
 * @returns The id.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function requireId(value: string, name: string): string {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
        throw new RangeError(`${name} must be a Unit resource id (letters, digits, "-" or "_")`);
    }
    return value;
}

/**
 * An optional id, validated when given.
 * @param value The id, if any.
 * @param name Name used in the error.
 * @returns The id, or "" when omitted.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function optionalId(value: string | undefined, name: string): string {
    if (value === undefined || value === "") {
        return "";
    }
    return requireId(value, name);
}

/**
 * A program name: 1 to 64 letters, digits, "-" or "_", so a list call always names one program.
 * @param value The program.
 * @returns The program.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function requireProgram(value: string): string {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
        throw new RangeError("program is required: letters, digits, \"-\" or \"_\"");
    }
    return value;
}

/**
 * A money amount: a positive whole number of cents.
 * @param value The amount.
 * @returns The amount.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function requireCents(value: number): number {
    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new RangeError("amountCents must be a positive whole number of cents");
    }
    return value;
}

/**
 * A non-blank string of at most `max` characters, trimmed.
 * @param value The text.
 * @param name Name used in the error.
 * @param max Longest length allowed.
 * @returns The trimmed text.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function requireText(value: string, name: string, max: number): string {
    const text = value.trim();
    if (text.length === 0 || text.length > max) {
        throw new RangeError(`${name} must be 1 to ${max} characters`);
    }
    return text;
}

/**
 * Cents to dollars, the unit of the `amount` check field.
 * @param cents Amount in cents.
 * @returns Amount in dollars.
 */
export function dollars(cents: number): number {
    return cents / 100;
}

/** A normalized page request. */
export interface PageRequest {
    limit: number;
    offset: number;
}

/**
 * Apply defaults and bounds to paging options.
 * @param requestedLimit Page size; 50 when omitted.
 * @param requestedOffset Records to skip; 0 when omitted.
 * @returns The page to request.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function pageRequest(requestedLimit?: number, requestedOffset?: number): PageRequest {
    const limit = requestedLimit ?? 50;
    const offset = requestedOffset ?? 0;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new RangeError("limit must be an integer from 1 to 100");
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
        throw new RangeError("offset must be a non-negative integer");
    }
    return { limit, offset };
}

/**
 * The offset of the next page, or null when Unit returned less than a full page.
 * @param page The page requested.
 * @param received Records Unit returned.
 * @returns The next offset, or null.
 */
export function nextOffset(page: PageRequest, received: number): number | null {
    return received >= page.limit ? page.offset + received : null;
}

/** The filters of a list request; "" leaves one out. */
export interface ListFilter {
    customerId?: string;
    accountId?: string;
    cardId?: string;
    /** Sent as `filter[tags]={"program":…}`. */
    programTag?: string;
    sort?: string;
}

/**
 * The query string of a list request, without the leading "?".
 * @param page Paging.
 * @param filter Filters; "" or absent leaves one out.
 * @returns The encoded query.
 */
export function listQuery(page: PageRequest, filter: ListFilter): string {
    const query = new Map<string, string>();
    query.set("page[limit]", page.limit.toString());
    query.set("page[offset]", page.offset.toString());
    const customerId = filter.customerId ?? "";
    const accountId = filter.accountId ?? "";
    const cardId = filter.cardId ?? "";
    const programTag = filter.programTag ?? "";
    const sort = filter.sort ?? "";
    if (customerId !== "") {
        query.set("filter[customerId]", customerId);
    }
    if (accountId !== "") {
        query.set("filter[accountId]", accountId);
    }
    if (cardId !== "") {
        query.set("filter[cardId]", cardId);
    }
    if (programTag !== "") {
        const tags: Record<string, string> = { program: programTag };
        query.set("filter[tags]", JSON.stringify(tags));
    }
    if (sort !== "") {
        query.set("sort", sort);
    }
    return encodeQuery(query);
}

// ---------------------------------------------------------------------------
// Ownership and policy facts.
// ---------------------------------------------------------------------------

function relatedId(relationship: ToOne | null | undefined): string {
    return relationship?.data?.id ?? "";
}

/**
 * The account id a resource points at, or "".
 * @param resource A Unit resource.
 * @returns The account id, or "".
 */
export function accountIdOf(resource: Resource): string {
    return relatedId(resource.relationships?.account);
}

/**
 * The card id a resource points at, or "".
 * @param resource A Unit resource.
 * @returns The card id, or "".
 */
export function cardIdOf(resource: Resource): string {
    return relatedId(resource.relationships?.card);
}

/**
 * The receiving account of a payment, or "".
 * @param resource A Unit resource.
 * @returns The account id, or "".
 */
export function counterpartyAccountIdOf(resource: Resource): string {
    return relatedId(resource.relationships?.counterpartyAccount);
}

/**
 * Every customer a resource belongs to, without duplicates.
 * @param resource A Unit resource.
 * @returns The customer ids.
 */
export function customerIdsOf(resource: Resource): string[] {
    const ids: string[] = [];
    const single = relatedId(resource.relationships?.customer);
    if (single !== "") {
        ids.push(single);
    }
    const many = resource.relationships?.customers?.data;
    if (many) {
        for (const ref of many) {
            if (!ids.includes(ref.id)) {
                ids.push(ref.id);
            }
        }
    }
    return ids;
}

/**
 * The single owning customer, or "" when there is none or more than one.
 * @param ids Owning customer ids.
 * @returns The id, or "".
 */
export function soleCustomerId(ids: string[]): string {
    return ids.length === 1 ? ids[0] : "";
}

/**
 * A resource's tags, never null.
 * @param resource A Unit resource.
 * @returns The tags.
 */
export function tagsOf(resource: Resource): Record<string, string> {
    const empty: Record<string, string> = {};
    return resource.attributes?.tags ?? empty;
}

/**
 * The value of `tags.program`, or "".
 * @param resource A Unit resource.
 * @returns The program, or "".
 */
export function programTagOf(resource: Resource): string {
    return tagsOf(resource)["program"] ?? "";
}

/**
 * The one program shared by every owner. Ambiguity never satisfies a program rule.
 * @param programs Each owner's program.
 * @returns The program, or "" when there is no owner, an owner is untagged, or owners disagree.
 */
export function commonProgram(programs: string[]): string {
    if (programs.length === 0) {
        return "";
    }
    const first = programs[0];
    for (const program of programs) {
        if (program !== first) {
            return "";
        }
    }
    return first;
}

/**
 * A resource's status, or "".
 * @param resource A Unit resource.
 * @returns The status.
 */
export function statusOf(resource: Resource): string {
    return resource.attributes?.status ?? "";
}

/**
 * Whether the record is tagged with an open fraud case.
 * @param resource A Unit resource.
 * @returns True when `tags.fraudCase` is "open".
 */
export function hasOpenFraudCase(resource: Resource): boolean {
    return (tagsOf(resource)["fraudCase"] ?? "") === "open";
}

/**
 * The `fraudFlag` of an account: an open fraud case, or already frozen for fraud.
 * @param account An account resource.
 * @returns The flag.
 */
export function accountFraudFlag(account: Resource): boolean {
    const frozenForFraud =
        statusOf(account) === "Frozen" && (account.attributes?.freezeReason ?? "") === "Fraud";
    return hasOpenFraudCase(account) || frozenForFraud;
}

/**
 * The `suspectedFraudCard` rule field: any of an account's cards has status "SuspectedFraud".
 * @param cards The account's card resources, read live.
 * @returns True when one card is in that status.
 */
export function anySuspectedFraudCard(cards: Resource[]): boolean {
    for (const card of cards) {
        if (statusOf(card) === "SuspectedFraud") {
            return true;
        }
    }
    return false;
}

/**
 * The `freezeReason` rule field of an account: Unit's own `freezeReason` ("Fraud", "ByBank" or
 * "Other"), or "" when the account is not frozen.
 * @param account An account resource.
 * @returns The reason, or "".
 */
export function accountFreezeReason(account: Resource): string {
    return account.attributes?.freezeReason ?? "";
}

/**
 * Whether a record matches the ids a list was narrowed to; "" matches anything.
 * @param resource A Unit resource.
 * @param customerId Wanted customer, or "".
 * @param accountId Wanted account, or "".
 * @param cardId Wanted card, or "".
 * @returns True when every wanted id matches.
 */
export function matchesIds(
    resource: Resource,
    customerId: string,
    accountId: string,
    cardId: string,
): boolean {
    if (customerId !== "" && !customerIdsOf(resource).includes(customerId)) {
        return false;
    }
    if (accountId !== "" && accountIdOf(resource) !== accountId) {
        return false;
    }
    if (cardId !== "" && cardIdOf(resource) !== cardId) {
        return false;
    }
    return true;
}

/**
 * The tags for a new record owned by a customer of a program. Callers cannot set tags
 * of their own.
 * @param program The owner's program, or "" to set none.
 * @param openFraudCase Whether to tag the record `fraudCase: "open"`.
 * @returns A fresh tag map.
 */
export function ownedTags(program: string, openFraudCase: boolean): Record<string, string> {
    const tags: Record<string, string> = {};
    if (program !== "") {
        tags["program"] = program;
    }
    if (openFraudCase) {
        tags["fraudCase"] = "open";
    }
    return tags;
}

// ---------------------------------------------------------------------------
// Request bodies (JSON:API).
// ---------------------------------------------------------------------------

/**
 * The Unit resource type of an account action, which depends on the account type.
 * @param accountType The account resource type.
 * @param action "Freeze" or "Close".
 * @returns The request type.
 */
export function accountActionType(accountType: string, action: string): string {
    if (action === "Freeze") {
        if (accountType === "creditAccount") {
            return "creditAccountFreeze";
        }
        if (accountType === "walletAccount") {
            return "walletAccountFreeze";
        }
        return "accountFreeze";
    }
    if (accountType === "creditAccount") {
        return "creditAccountClose";
    }
    if (accountType === "walletAccount") {
        return "walletAccountClose";
    }
    return "depositAccountClose";
}

/**
 * A validated freeze request, read once from the caller's object.
 * @param reason "Fraud" or "Other".
 * @param explanation Required for "Other".
 * @returns The validated request.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function normalizeFreeze(reason: string, explanation?: string): AccountFreezeInput {
    const reasonText = (explanation ?? "").trim();
    if (reason !== "Fraud" && reason !== "Other") {
        throw new RangeError("reason must be \"Fraud\" or \"Other\"");
    }
    if (reason === "Other" && reasonText === "") {
        throw new RangeError("reasonText is required when reason is \"Other\"");
    }
    return { reason, reasonText: reasonText === "" ? undefined : reasonText };
}

const FRAUD_REASONS = [
    "ACHActivity",
    "CardActivity",
    "CheckActivity",
    "ApplicationHistory",
    "AccountActivity",
    "ClientIdentified",
    "IdentityTheft",
    "LinkedToFraudulentCustomer",
];

/**
 * A validated close request, read once from the caller's object.
 * @param reason "ByCustomer" or "Fraud".
 * @param fraudReason Required for "Fraud".
 * @returns The validated request.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function normalizeClose(reason: string, fraudReason?: string): AccountCloseInput {
    if (reason !== "ByCustomer" && reason !== "Fraud") {
        throw new RangeError("reason must be \"ByCustomer\" or \"Fraud\"");
    }
    if (reason === "Fraud") {
        if (fraudReason === undefined || !FRAUD_REASONS.includes(fraudReason)) {
            throw new RangeError("fraudReason is required when reason is \"Fraud\": " + FRAUD_REASONS.join(", "));
        }
    } else if (fraudReason !== undefined) {
        throw new RangeError("fraudReason only applies when reason is \"Fraud\"");
    }
    return { reason, fraudReason };
}

const DECLINE_REASONS = [
    "AccountClosed",
    "CardExceedsAmountLimit",
    "DoNotHonor",
    "InsufficientFunds",
    "InvalidMerchant",
    "ReferToCardIssuer",
    "RestrictedCard",
    "TransactionNotPermittedToCardholder",
];

/**
 * A decline reason Unit accepts; "DoNotHonor" when omitted.
 * @param reason The reason, if any.
 * @returns The reason to send.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function declineReason(reason: string | undefined): string {
    const value = reason ?? "DoNotHonor";
    if (!DECLINE_REASONS.includes(value)) {
        throw new RangeError("reason must be one of: " + DECLINE_REASONS.join(", "));
    }
    return value;
}

// ---------------------------------------------------------------------------
// Mappers from wire resources to the package's records.
// ---------------------------------------------------------------------------

function text(value: string | null | undefined): string {
    return value ?? "";
}

function cents(value: number | null | undefined): number {
    return value ?? 0;
}

/**
 * Map a customer resource.
 * @param r The wire resource.
 * @returns The record.
 */
export function toCustomer(r: Resource): Customer {
    const a = r.attributes;
    const person = `${text(a?.fullName?.first)} ${text(a?.fullName?.last)}`.trim();
    return {
        id: r.id,
        type: r.type,
        program: programTagOf(r),
        name: person !== "" ? person : text(a?.name),
        email: text(a?.email),
        status: statusOf(r),
        createdAt: text(a?.createdAt),
        tags: tagsOf(r),
    };
}

/**
 * Map a account resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toAccount(r: Resource, program: string): Account {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        name: text(a?.name),
        status: statusOf(r),
        balanceCents: cents(a?.balance),
        availableCents: cents(a?.available),
        holdCents: cents(a?.hold),
        depositProduct: text(a?.depositProduct),
        freezeReason: text(a?.freezeReason),
        closeReason: text(a?.closeReason),
        createdAt: text(a?.createdAt),
        tags: tagsOf(r),
    };
}

/**
 * Map a transaction resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toTransaction(r: Resource, program: string): Transaction {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        direction: text(a?.direction),
        balanceCents: cents(a?.balance),
        summary: text(a?.summary),
        merchantName: text(a?.merchant?.name),
        merchantCategory: text(a?.merchant?.category),
        tags: tagsOf(r),
    };
}

/**
 * Map a card resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toCard(r: Resource, program: string): Card {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        status: statusOf(r),
        last4Digits: text(a?.last4Digits),
        expirationDate: text(a?.expirationDate),
        freezeReason: text(a?.freezeReason),
        createdAt: text(a?.createdAt),
        tags: tagsOf(r),
    };
}

/**
 * Map a authorization resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toAuthorization(r: Resource, program: string): Authorization {
    const a = r.attributes;
    return {
        id: r.id,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        cardId: cardIdOf(r),
        program,
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        status: statusOf(r),
        declineReason: text(a?.declineReason),
        merchantName: text(a?.merchant?.name),
        merchantCategory: text(a?.merchant?.category),
        tags: tagsOf(r),
    };
}

/**
 * Map a authorization request resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toAuthorizationRequest(r: Resource, program: string): AuthorizationRequest {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        cardId: cardIdOf(r),
        program,
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        status: statusOf(r),
        partialApprovalAllowed: a?.partialApprovalAllowed ?? false,
        declineReason: text(a?.declineReason),
        merchantName: text(a?.merchant?.name),
        merchantCategory: text(a?.merchant?.category),
        tags: tagsOf(r),
    };
}

/**
 * Map a event resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toEvent(r: Resource, program: string): UnitEvent {
    return {
        id: r.id,
        type: r.type,
        createdAt: text(r.attributes?.createdAt),
        customerId: soleCustomerId(customerIdsOf(r)),
        accountId: accountIdOf(r),
        cardId: cardIdOf(r),
        transactionId: relatedId(r.relationships?.transaction),
        program,
    };
}

/**
 * Map a dispute resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toDispute(r: Resource, program: string): Dispute {
    const a = r.attributes;
    return {
        id: r.id,
        customerId: soleCustomerId(customerIdsOf(r)),
        accountId: accountIdOf(r),
        transactionId: relatedId(r.relationships?.transaction),
        program,
        source: text(a?.source),
        status: statusOf(r),
        description: text(a?.description),
        amountCents: cents(a?.amount),
        createdAt: text(a?.createdAt),
        decisionReason: text(a?.decisionReason),
    };
}

/**
 * Map a check deposit resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toCheckDeposit(r: Resource, program: string): CheckDeposit {
    const a = r.attributes;
    return {
        id: r.id,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        status: statusOf(r),
        description: text(a?.description),
        reason: text(a?.reason),
        tags: tagsOf(r),
    };
}

/**
 * Map a counterparty resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toCounterparty(r: Resource, program: string): Counterparty {
    const a = r.attributes;
    return {
        id: r.id,
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        name: text(a?.name),
        type: text(a?.type),
        accountType: text(a?.accountType),
        permissions: text(a?.permissions),
        createdAt: text(a?.createdAt),
        tags: tagsOf(r),
    };
}

/**
 * Map a payment resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toPayment(r: Resource, program: string): Payment {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        counterpartyAccountId: counterpartyAccountIdOf(r),
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        direction: text(a?.direction),
        status: statusOf(r),
        description: text(a?.description),
        reason: text(a?.reason),
        tags: tagsOf(r),
        counterparty: toPaymentCounterparty(a?.counterparty),
        settlementDate: text(a?.settlementDate),
        imadOmad: toImadOmad(a?.imadOmad),
    };
}

/**
 * Map an address on a counterparty; every missing part is "".
 * @param a The address, if Unit reported one.
 * @returns The address.
 */
export function toCounterpartyAddress(a: AddressAttributes | null | undefined): CounterpartyAddress {
    return {
        street: text(a?.street),
        street2: text(a?.street2),
        city: text(a?.city),
        state: text(a?.state),
        postalCode: text(a?.postalCode),
        country: text(a?.country),
    };
}

/**
 * Map a payment's counterparty.
 * @param c The counterparty, if Unit reported one.
 * @returns The counterparty, or null when absent.
 */
export function toPaymentCounterparty(c: WireCounterpartyAttributes | null | undefined): PaymentCounterparty | null {
    if (c === undefined || c === null) {
        return null;
    }
    return {
        name: text(c.name),
        routingNumber: text(c.routingNumber),
        accountNumber: text(c.accountNumber),
        address: toCounterpartyAddress(c.address),
    };
}

/**
 * Map IMAD/OMAD.
 * @param v IMAD/OMAD, if Unit reported it.
 * @returns IMAD/OMAD, or null when absent.
 */
export function toImadOmad(v: ImadOmadAttributes | null | undefined): ImadOmad | null {
    if (v === undefined || v === null) {
        return null;
    }
    return { imad: text(v.imad), omad: text(v.omad) };
}

/** A validated outgoing wire, ready to send. */
export interface NormalizedWirePayment {
    accountId: string;
    amountCents: number;
    description: string;
    counterparty: WireCounterpartyInput;
    idempotencyKey: string | undefined;
    tags: Record<string, string>;
}

/**
 * Validate and trim an outgoing wire input before anything is sent.
 * @param input The caller's input.
 * @returns The normalized wire.
 * @throws RangeError for a value outside Unit's rules.
 */
export function normalizeWirePayment(input: WirePaymentInput): NormalizedWirePayment {
    const accountId = requireId(input.accountId, "accountId");
    const amountCents = requireCents(input.amountCents);
    const description = requireText(input.description, "description", 50);
    const cp = input.counterparty;
    const name = requireText(cp.name, "counterparty.name", 50);
    const routingNumber = cp.routingNumber.trim();
    if (!/^[0-9]{9}$/.test(routingNumber)) {
        throw new RangeError("counterparty.routingNumber must be 9 digits");
    }
    const accountNumber = cp.accountNumber.trim();
    if (!/^[A-Za-z0-9]{1,34}$/.test(accountNumber)) {
        throw new RangeError("counterparty.accountNumber must be 1 to 34 letters or digits");
    }
    const street = requireText(cp.address.street, "counterparty.address.street", 50);
    const street2 = cp.address.street2 === undefined ? undefined : cp.address.street2.trim();
    if (street2 !== undefined && street.length + street2.length > 50) {
        throw new RangeError("counterparty.address.street and street2 together must be at most 50 characters");
    }
    const city = requireText(cp.address.city, "counterparty.address.city", 50);
    const state = requireText(cp.address.state, "counterparty.address.state", 50);
    const postalCode = requireText(cp.address.postalCode, "counterparty.address.postalCode", 20);
    const country = requireText(cp.address.country, "counterparty.address.country", 2);
    const idempotencyKey = input.idempotencyKey === undefined ? undefined : requireText(input.idempotencyKey, "idempotencyKey", 255);
    const tags: Record<string, string> = {};
    if (input.tags !== undefined) {
        const given: Record<string, string> = input.tags;
        for (const key of Object.keys(given)) {
            tags[key] = given[key];
        }
    }
    const address: WireAddressInput = { street, city, state, postalCode, country };
    if (street2 !== undefined && street2 !== "") {
        address.street2 = street2;
    }
    return {
        accountId,
        amountCents,
        description,
        counterparty: { name, routingNumber, accountNumber, address },
        idempotencyKey,
        tags,
    };
}

/**
 * The JSON:API body that creates an outgoing wire, tagged with the program.
 * @param wire The normalized wire.
 * @param accountType The paying account's resource type.
 * @param program The owning customer's program, written as `tags.program`.
 * @returns JSON text.
 */
export function wirePaymentBody(wire: NormalizedWirePayment, accountType: string, program: string): string {
    const tags: Record<string, string> = {};
    for (const key of Object.keys(wire.tags)) {
        tags[key] = wire.tags[key];
    }
    tags["program"] = program;
    const address: WireAddressInput = {
        street: wire.counterparty.address.street,
        city: wire.counterparty.address.city,
        state: wire.counterparty.address.state,
        postalCode: wire.counterparty.address.postalCode,
        country: wire.counterparty.address.country,
    };
    if (wire.counterparty.address.street2 !== undefined) {
        address.street2 = wire.counterparty.address.street2;
    }
    return JSON.stringify({
        data: {
            type: "wirePayment",
            attributes: {
                amount: wire.amountCents,
                direction: "Credit",
                description: wire.description,
                counterparty: {
                    name: wire.counterparty.name,
                    routingNumber: wire.counterparty.routingNumber,
                    accountNumber: wire.counterparty.accountNumber,
                    address,
                },
                idempotencyKey: wire.idempotencyKey,
                tags,
            },
            relationships: { account: { data: { type: accountType, id: wire.accountId } } },
        },
    });
}
