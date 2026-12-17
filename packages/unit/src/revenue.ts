// Revenue and reserve account reads, interchange and interest checks. READS ONLY:
// nothing here transfers money or changes a record.
//
// Unit's public docs describe no endpoint that lists or gets organization (revenue or
// reserve) accounts, and no field on a deposit account that tells them apart (a deposit
// account has `tags`, which the program sets, and nothing else that marks its purpose). So
// this file reads them through the documented account and transaction endpoints, and
// classifies each LIVE account ("revenue", "reserve", "customer") against an operator-set
// list of org account ids: the secret `UNIT_ORG_ACCOUNTS`, read at call time exactly as the
// token is. The secret's name and its JSON shape are this package's design choice, not a
// Unit feature. The kind is never an argument: no caller or agent input can change it.
// An id that is not in the list is always "customer".
//
// Money: this tool RETURNS interchange in DOLLARS, as exact decimal strings (for example
// "0.0121"), computed in integer micro-dollars so nothing drifts. What Unit SENDS is CENTS:
// Unit returns money in cents everywhere, and a transaction record's `interchange` is a
// string of cents with decimals (docs example "2.43"). The sandbox enrichment input is an
// integer in hundredths of a cent, so 43000 comes back as "430" (cents, i.e. $4.30), and
// 121 comes back as "1.21" (cents, i.e. $0.0121). parseInterchange reads cents; the output
// is converted to dollars, like amountCents -> dollars. Transaction amounts stay in cents.
//
// UNVERIFIED (nothing here has run against the live sandbox):
//   - the field NAME `attributes.interchange` on a card transaction record. Its format
//     (a decimal string in cents) is read from Unit's cards and transaction docs; when Unit
//     sends none, the record's interchange is null.
//   - the shape of the interest-total response: its one numeric attribute is read as the total.
//   - `extraFields[account]=interestTerms` and the shape of `attributes.interestTerms`.
//
// Docs: https://unit.co/docs/api/interest/api.md (GET /accrued-interest/total),
// https://unit.co/docs/api/transactions/api.md (GET /transactions),
// https://unit.co/docs/api/transactions/resources.md.

import { get, Response } from "submilli:http";
import secrets from "submilli:secrets";
import { check } from "submilli:security";
import { encodeQuery } from "submilli:url";
import {
    accountIdOf,
    apiErrorMessage,
    commonProgram,
    customerIdsOf,
    nextOffset,
    optionalId,
    pageRequest,
    parseList,
    parseResource,
    programTagOf,
    requireId,
    requireProgram,
    Relationships,
    Resource,
    soleCustomerId,
    statusOf,
    tagsOf,
} from "./internal";
import {
    InterchangeReport,
    InterchangeSummary,
    InterchangeTable,
    InterchangeTier,
    InterestPeriod,
    InterestTerms,
    InterestTotal,
    Page,
    RevenueAccount,
    RevenueTransaction,
    RevenueTransactionOptions,
} from "./types";

// The sandbox host, same constant as src/lib.ts. No parameter changes it.
const BASE = "https://api.s.unit.sh/";

// The operator-set secret holding the org account ids. Read at call time, never an argument.
const ORG_ACCOUNTS_SECRET = "UNIT_ORG_ACCOUNTS";

// One micro-dollar is 0.000001 dollar. Interchange math is done in whole micro-dollars.
const MICRO = 1000000;

// ---------------------------------------------------------------------------
// Wire shapes this file reads on top of src/internal.ts.
// ---------------------------------------------------------------------------

export interface MerchantWire {
    name?: string | null;
    type?: number | null;
    category?: string | null;
}

export interface RevenueAttributes {
    createdAt?: string | null;
    name?: string | null;
    status?: string | null;
    balance?: number | null;
    available?: number | null;
    hold?: number | null;
    amount?: number | null;
    direction?: string | null;
    summary?: string | null;
    merchant?: MerchantWire | null;
    /** UNVERIFIED field name. Per Unit's docs the value is a decimal string in CENTS with decimals, e.g. "2.43" ("430" is $4.30). */
    interchange?: string | number | null;
    /** UNVERIFIED shape. */
    interestTerms?: Record<string, string | number | boolean | null> | null;
}

export interface RevenueResource {
    id: string;
    type: string;
    attributes?: RevenueAttributes | null;
    relationships?: Relationships | null;
}

interface InterestTotalResource {
    attributes?: Record<string, string | number | boolean | null> | null;
}

interface InterestTotalDocument {
    data: InterestTotalResource;
}

interface RevenueDocument {
    data: RevenueResource;
}

interface RevenueListDocument {
    data: RevenueResource[];
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for the tests; not re-exported by lib.ts).
// ---------------------------------------------------------------------------

/**
 * Parse the operator's org account list (the secret `UNIT_ORG_ACCOUNTS`): JSON like
 * `{"revenue":["id",...],"reserve":["id",...]}`. Unset or empty means no org accounts, so every
 * account is "customer". A malformed list is an error, never a guess; the error does not echo the value.
 * @param raw The secret's value, or undefined when it is not set.
 * @returns A map from account id to "revenue" or "reserve".
 * @throws Error when the value is not that shape, an id is invalid, or an id is in both lists.
 */
export function parseOrgAccounts(raw: string | undefined): Map<string, string> {
    const kinds = new Map<string, string>();
    if (raw === undefined || raw.trim() === "") {
        return kinds;
    }
    let parsed: Record<string, string[] | undefined>;
    try {
        parsed = JSON.parse(raw) as Record<string, string[] | undefined>;
    } catch (e) {
        throw new Error(`${ORG_ACCOUNTS_SECRET} is not valid JSON`);
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${ORG_ACCOUNTS_SECRET} must be a JSON object with "revenue" and "reserve" lists`);
    }
    for (const key of Object.keys(parsed)) {
        if (key !== "revenue" && key !== "reserve") {
            throw new Error(`${ORG_ACCOUNTS_SECRET} may only have "revenue" and "reserve" lists`);
        }
    }
    for (const kind of ["revenue", "reserve"]) {
        const ids = parsed[kind];
        if (ids === undefined) {
            continue;
        }
        if (!Array.isArray(ids)) {
            throw new Error(`${ORG_ACCOUNTS_SECRET}: "${kind}" must be a list of account ids`);
        }
        for (const entry of ids) {
            if (typeof entry !== "string") {
                throw new Error(`${ORG_ACCOUNTS_SECRET}: "${kind}" must hold account ids as strings`);
            }
            let id: string;
            try {
                id = requireId(entry, "accountId");
            } catch (e) {
                throw new Error(`${ORG_ACCOUNTS_SECRET}: "${kind}" holds an invalid account id`);
            }
            if (kinds.has(id)) {
                throw new Error(`${ORG_ACCOUNTS_SECRET}: account ${id} is listed more than once`);
            }
            kinds.set(id, kind);
        }
    }
    return kinds;
}

/**
 * The kind of a LIVE account: the operator list's classification for its id, else "customer".
 * Nothing the caller sends can change it, and an id that is not listed is never revenue or reserve.
 * @param orgAccounts The parsed operator list.
 * @param liveId The id of the record Unit returned.
 * @returns "revenue", "reserve" or "customer".
 */
export function kindOf(orgAccounts: Map<string, string>, liveId: string): string {
    return orgAccounts.get(liveId) ?? "customer";
}

/**
 * Validate an expected-tier table.
 * @param table The table.
 * @returns The same table.
 * @throws RangeError for a tier outside these rules, before anything is sent.
 */
export function requireTable(table: InterchangeTable): InterchangeTable {
    for (const tier of table.tiers) {
        if (tier.name.trim() === "") {
            throw new RangeError("a tier needs a name");
        }
        if (!Number.isSafeInteger(tier.rateBps) || tier.rateBps < 0 || tier.rateBps > 10000) {
            throw new RangeError("rateBps must be a whole number from 0 to 10000");
        }
        if (!Number.isSafeInteger(tier.fixedCents) || tier.fixedCents < 0) {
            throw new RangeError("fixedCents must be a non-negative whole number of cents");
        }
    }
    return table;
}

/**
 * The first tier matching a merchant.
 * @param table The table.
 * @param merchantType Merchant category code, or null.
 * @param merchantCategory Merchant category name, or "".
 * @returns The tier, or null.
 */
export function matchTier(
    table: InterchangeTable,
    merchantType: number | null,
    merchantCategory: string,
): InterchangeTier | null {
    for (const tier of table.tiers) {
        const types = tier.merchantTypes;
        const category = tier.merchantCategory;
        if (types === undefined && category === undefined) {
            return tier;
        }
        if (types !== undefined && merchantType !== null && types.includes(merchantType)) {
            return tier;
        }
        if (category !== undefined && category === merchantCategory) {
            return tier;
        }
    }
    return null;
}

/**
 * Parse a decimal string of dollars (this package's own output format, such as "0.0121") into micro-dollars.
 * Exact: never a float.
 * @param value The dollar string.
 * @returns Micro-dollars.
 * @throws Error when the value is not a decimal string with at most 6 decimals.
 */
export function parseDollars(value: string): number {
    if (!/^-?[0-9]+(\.[0-9]{1,6})?$/.test(value)) {
        throw new Error("not a decimal string in dollars with at most 6 decimals");
    }
    const negative = value.startsWith("-");
    const parts = (negative ? value.slice(1) : value).split(".");
    const dollars = parseInt(parts[0], 10);
    const fraction = parts.length === 2 ? parseInt((parts[1] + "000000").slice(0, 6), 10) : 0;
    const micro = dollars * MICRO + fraction;
    if (!Number.isSafeInteger(micro)) {
        throw new Error("not in range");
    }
    return negative ? -micro : micro;
}

/**
 * Parse an interchange amount as Unit reports it on a record: CENTS, as a decimal string (or a number),
 * such as "430" ($4.30) or "1.21" ($0.0121). Unit's enrichment input is whole hundredths of a cent, so
 * up to 4 decimals are expected; up to 6 are accepted when digits past the 4th are zero (so nothing is
 * ever rounded). Exact: the result is a whole number of micro-dollars (0.000001 dollar; 1 cent is 10,000),
 * never a float.
 * @param value The record's interchange in cents, or null/undefined when absent.
 * @returns Micro-dollars, or null when absent.
 * @throws Error when the value is not a decimal in cents with at most 6 decimals, or would need rounding.
 */
export function parseInterchange(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined) {
        return null;
    }
    let text = "";
    if (typeof value === "string") {
        text = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
        text = String(value);
    }
    if (!/^-?[0-9]+(\.[0-9]{1,6})?$/.test(text)) {
        throw new Error("Unit's interchange is not a decimal in cents with at most 6 decimals; the field is unverified");
    }
    const negative = text.startsWith("-");
    const parts = (negative ? text.slice(1) : text).split(".");
    const cents = parseInt(parts[0], 10);
    const padded = parts.length === 2 ? parts[1] + "000000" : "000000";
    if (parseInt(padded.slice(4, 6), 10) !== 0) {
        throw new Error("Unit's interchange has more precision than hundredths of a cent; it is not rounded");
    }
    const micro = cents * 10000 + parseInt(padded.slice(0, 4), 10);
    if (!Number.isSafeInteger(micro)) {
        throw new Error("Unit's interchange is out of range");
    }
    return negative ? -micro : micro;
}

/**
 * Format micro-dollars as a decimal string in dollars: at least 2 decimals, up to 6, no trailing
 * zeros past the second ("1.05", "0.0121", "-0.006").
 * @param micro A whole number of micro-dollars.
 * @returns The dollar string.
 */
export function formatDollars(micro: number): string {
    const negative = micro < 0;
    const abs = Math.abs(micro);
    const whole = Math.floor(abs / MICRO);
    let fraction = (abs % MICRO).toString();
    while (fraction.length < 6) {
        fraction = "0" + fraction;
    }
    while (fraction.length > 2 && fraction.endsWith("0")) {
        fraction = fraction.slice(0, fraction.length - 1);
    }
    return (negative ? "-" : "") + whole.toString() + "." + fraction;
}

/**
 * Expected interchange for an amount under a tier, in micro-dollars: amount x rate plus the fixed part. Exact:
 * amountCents x rateBps is already a whole number of micro-dollars, so nothing is rounded.
 * @param amountCents Transaction amount in cents.
 * @param tier The tier.
 * @returns Expected interchange in micro-dollars (divide by 1,000,000 for dollars; `formatDollars` does it exactly).
 */
export function expectedInterchange(amountCents: number, tier: InterchangeTier): number {
    return amountCents * tier.rateBps + tier.fixedCents * 10000;
}

/**
 * Whether a transaction type is a card purchase, the only kind the table applies to.
 * @param type The resource type, such as "purchaseTransaction".
 * @returns True for a purchase.
 */
export function isCardPurchase(type: string): boolean {
    return type === "purchaseTransaction";
}

/**
 * Map a transaction resource, adding expected interchange and the gap (all in dollars) when a table is given.
 * @param r The wire resource.
 * @param accountId The account asked about.
 * @param accountKind The account's kind, from the live id and the operator list.
 * @param program The account owner's program.
 * @param table The expected-tier table, if any.
 * @returns The record.
 */
export function toRevenueTransaction(
    r: RevenueResource,
    accountId: string,
    accountKind: string,
    program: string,
    table: InterchangeTable | undefined,
): RevenueTransaction {
    const a = r.attributes;
    const amountCents = a?.amount ?? 0;
    const merchantType = a?.merchant?.type ?? null;
    const merchantCategory = a?.merchant?.category ?? "";
    const actual = parseInterchange(a?.interchange);
    let tier = "";
    let expected: number | null = null;
    if (table !== undefined && isCardPurchase(r.type)) {
        const matched = matchTier(table, merchantType, merchantCategory);
        if (matched !== null) {
            tier = matched.name;
            expected = expectedInterchange(amountCents, matched);
        }
    }
    return {
        id: r.id,
        type: r.type,
        accountId,
        accountKind,
        program,
        createdAt: a?.createdAt ?? "",
        amountCents,
        direction: a?.direction ?? "",
        summary: a?.summary ?? "",
        merchantName: a?.merchant?.name ?? "",
        merchantCategory,
        merchantType,
        interchange: actual === null ? null : formatDollars(actual),
        tier,
        expectedInterchange: expected === null ? null : formatDollars(expected),
        interchangeGap: expected !== null && actual !== null ? formatDollars(actual - expected) : null,
    };
}

/**
 * Total interchange over transactions, in dollars. Only those with both a tier and a reported interchange are compared.
 * @param items The transactions.
 * @returns The totals.
 */
export function summarizeInterchange(items: RevenueTransaction[]): InterchangeSummary {
    let compared = 0;
    let actual = 0;
    let expected = 0;
    for (const item of items) {
        if (item.interchange !== null && item.expectedInterchange !== null) {
            compared += 1;
            actual += parseDollars(item.interchange);
            expected += parseDollars(item.expectedInterchange);
        }
    }
    return {
        transactions: items.length,
        compared,
        skipped: items.length - compared,
        actual: formatDollars(actual),
        expected: formatDollars(expected),
        gap: formatDollars(actual - expected),
    };
}

const MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const TIME = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(Z|[+-][0-9]{2}:[0-9]{2})$/;

/**
 * The query string of an interest-total request, without the leading "?". Unit wants exactly
 * one range: `since` with `until`, or the two interest-month bounds.
 * @param period The period and optional account or customer.
 * @returns The encoded query.
 * @throws RangeError for no range, half a range, both ranges, or a bad value, before anything is sent.
 */
export function interestQuery(period: InterestPeriod): string {
    const hasTimes = period.since !== undefined || period.until !== undefined;
    const hasMonths = period.sinceInterestMonth !== undefined || period.untilInterestMonth !== undefined;
    const query = new Map<string, string>();
    if (hasTimes === hasMonths) {
        throw new RangeError("send exactly one range: since with until, or sinceInterestMonth with untilInterestMonth");
    }
    if (hasTimes) {
        if (period.since === undefined || period.until === undefined) {
            throw new RangeError("since and until go together");
        }
        if (!TIME.test(period.since) || !TIME.test(period.until)) {
            throw new RangeError("since and until must be RFC3339 times");
        }
        query.set("filter[since]", period.since);
        query.set("filter[until]", period.until);
    } else {
        const first = period.sinceInterestMonth;
        const last = period.untilInterestMonth;
        if (first === undefined || last === undefined) {
            throw new RangeError("sinceInterestMonth and untilInterestMonth go together");
        }
        if (!MONTH.test(first) || !MONTH.test(last)) {
            throw new RangeError("interest months must look like 2026-03");
        }
        if (first > last) {
            throw new RangeError("sinceInterestMonth is after untilInterestMonth");
        }
        query.set("filter[sinceInterestMonth]", first);
        query.set("filter[untilInterestMonth]", last);
    }
    const accountId = optionalId(period.accountId, "accountId");
    const customerId = optionalId(period.customerId, "customerId");
    if (accountId !== "") {
        query.set("filter[accountId]", accountId);
    }
    if (customerId !== "") {
        query.set("filter[customerId]", customerId);
    }
    return encodeQuery(query);
}

/**
 * Read the total out of an interest-total body. UNVERIFIED shape: the response's one numeric
 * attribute is the total; zero or several numeric attributes is an error, never a guess.
 * @param body The response body.
 * @returns The total in cents.
 * @throws Error when the body has no single numeric attribute.
 */
export function parseInterestTotal(body: string): number {
    const document = JSON.parse(body) as InterestTotalDocument;
    const attributes: Record<string, string | number | boolean | null> = document.data.attributes ?? {};
    let found: number | null = null;
    let count = 0;
    for (const key of Object.keys(attributes)) {
        const value = attributes[key];
        if (typeof value === "number") {
            found = value;
            count += 1;
        }
    }
    if (found === null || count !== 1) {
        throw new Error("Unit's interest total has no single numeric attribute; the response shape is unverified");
    }
    return found;
}

// ---------------------------------------------------------------------------
// Operations.
// ---------------------------------------------------------------------------

/**
 * List the operator's revenue accounts, each read live, whose owner's program is the one asked for.
 * The kind is fixed by this function and checked against the operator list; nothing in the call changes it.
 * @param program The client program.
 * @returns The accounts.
 * @capability unit.co/revenueAccounts.list { program: string, accountKind: string }
 */
export function listRevenueAccounts(program: string): RevenueAccount[] {
    return listOrgAccounts(program, "revenue", "unit.co/revenueAccounts.list");
}

/**
 * List the operator's reserve accounts, each read live, whose owner's program is the one asked for.
 * @param program The client program.
 * @returns The accounts.
 * @capability unit.co/reserveAccounts.list { program: string, accountKind: string }
 */
export function listReserveAccounts(program: string): RevenueAccount[] {
    return listOrgAccounts(program, "reserve", "unit.co/reserveAccounts.list");
}

/**
 * Fetch one account for the Revenue desk. Its kind is the operator list's classification of the live id.
 * @param accountId Unit account id.
 * @returns The account.
 * @capability unit.co/revenueAccounts.get { program: string, accountKind: string, accountId: string, customerId: string, status: string }
 */
export function getRevenueAccount(accountId: string): RevenueAccount {
    const id = requireId(accountId, "accountId");
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountKind = kindOf(orgAccounts(), record.id);
    const status = statusOf(record);
    check("unit.co/revenueAccounts.get", { program, accountKind, accountId: id, customerId, status });
    return toRevenueAccount(record, accountKind, program);
}

/**
 * List an account's transactions, newest first. With a table of expected tiers, each card
 * purchase carries `expectedInterchange` and `interchangeGap` (dollars).
 * @param accountId Unit account id.
 * @param table The expected-tier table (data, for example from a read-only volume), or undefined.
 * @param options Period and paging.
 * @returns One page of transactions.
 * @capability unit.co/revenueTransactions.list { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function listRevenueTransactions(
    accountId: string,
    table?: InterchangeTable,
    options?: RevenueTransactionOptions,
): Page<RevenueTransaction> {
    const id = requireId(accountId, "accountId");
    const tiers = table === undefined ? undefined : requireTable(table);
    const page = pageRequest(options?.limit, options?.offset);
    requireWindow(options);
    const account = fetchAccount(id);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const accountKind = kindOf(orgAccounts(), account.id);
    check("unit.co/revenueTransactions.list", { program, accountKind, accountId: id, customerId });

    return readTransactions(id, page.limit, page.offset, options, accountKind, program, tiers);
}

/**
 * One page of an account's transactions with expected interchange, the gap per card purchase
 * and the page's totals, all in dollars.
 * @param accountId Unit account id.
 * @param table The expected-tier table.
 * @param options Period and paging.
 * @returns The page and its totals.
 * @capability unit.co/interchange.check { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function checkInterchange(
    accountId: string,
    table: InterchangeTable,
    options?: RevenueTransactionOptions,
): InterchangeReport {
    const id = requireId(accountId, "accountId");
    const tiers = requireTable(table);
    const page = pageRequest(options?.limit, options?.offset);
    requireWindow(options);
    const account = fetchAccount(id);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const accountKind = kindOf(orgAccounts(), account.id);
    check("unit.co/interchange.check", { program, accountKind, accountId: id, customerId });

    const result = readTransactions(id, page.limit, page.offset, options, accountKind, program, tiers);
    return { page: result, summary: summarizeInterchange(result.items) };
}

/**
 * Total interest accrued over a period, in cents. Unit answers only to an organization or bank
 * token. With no account or customer the total is organization-wide: its `program` and
 * `accountKind` are "". Narrowed to a customer, `accountKind` is "customer"; narrowed to an
 * account, it is the operator list's classification of that live account.
 * @param period The period (exactly one range) and optional account or customer.
 * @returns The total.
 * @capability unit.co/interest.total { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function getInterestTotal(period: InterestPeriod): InterestTotal {
    const query = interestQuery(period);
    const accountId = optionalId(period.accountId, "accountId");
    const customerId = optionalId(period.customerId, "customerId");
    let program = "";
    let accountKind = "";
    if (accountId !== "") {
        const account = fetchAccount(accountId);
        program = accountProgram(account, new Map<string, string>());
        accountKind = kindOf(orgAccounts(), account.id);
    } else if (customerId !== "") {
        program = customerProgram(customerId);
        accountKind = "customer";
    }
    check("unit.co/interest.total", { program, accountKind, accountId, customerId });

    const totalCents = parseInterestTotal(read("accrued-interest/total?" + query));
    return { totalCents, accountId, customerId, program, accountKind };
}

/**
 * The interest terms of a deposit account (UNVERIFIED: `extraFields[account]=interestTerms`).
 * @param accountId Unit account id.
 * @returns The terms as Unit reports them.
 * @capability unit.co/interestTerms.get { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function getInterestTerms(accountId: string): InterestTerms {
    const id = requireId(accountId, "accountId");
    const plain = fetchAccount(id);
    const program = accountProgram(plain, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(plain));
    const accountKind = kindOf(orgAccounts(), plain.id);
    check("unit.co/interestTerms.get", { program, accountKind, accountId: id, customerId });

    const query = new Map<string, string>();
    query.set("extraFields[account]", "interestTerms");
    const document = JSON.parse(read(`accounts/${id}?` + encodeQuery(query))) as RevenueDocument;
    if (document.data.id !== id) {
        throw new Error("Unit returned a different record than requested");
    }
    const empty: Record<string, string | number | boolean | null> = {};
    return { accountId: id, program, accountKind, terms: document.data.attributes?.interestTerms ?? empty };
}

// ---------------------------------------------------------------------------
// Private: requests and live-record lookups (same rules as src/lib.ts, read-only).
// ---------------------------------------------------------------------------

function requireWindow(options: RevenueTransactionOptions | undefined): void {
    if (options?.since !== undefined) {
        requireTime(options.since, "since");
    }
    if (options?.until !== undefined) {
        requireTime(options.until, "until");
    }
}

function requireTime(value: string, name: string): void {
    if (!TIME.test(value)) {
        throw new RangeError(`${name} must be an RFC3339 time`);
    }
}

function toRevenueAccount(r: RevenueResource, accountKind: string, program: string): RevenueAccount {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        accountKind,
        program,
        customerId: soleCustomerId(customerIdsOf(r)),
        name: a?.name ?? "",
        status: statusOf(r),
        balanceCents: a?.balance ?? 0,
        availableCents: a?.available ?? 0,
        holdCents: a?.hold ?? 0,
        createdAt: a?.createdAt ?? "",
        tags: tagsOf(r),
    };
}

/** The operator's org account list, read at call time from the secret (never from the call's arguments). */
function orgAccounts(): Map<string, string> {
    return parseOrgAccounts(secrets.get(ORG_ACCOUNTS_SECRET));
}

function listOrgAccounts(program: string, accountKind: string, capability: string): RevenueAccount[] {
    const wanted = requireProgram(program);
    const kinds = orgAccounts();
    check(capability, { program: wanted, accountKind });

    const owners = new Map<string, string>();
    const items: RevenueAccount[] = [];
    for (const listed of kinds.keys()) {
        if (kinds.get(listed) !== accountKind) {
            continue;
        }
        const record = fetchAccount(listed);
        if (accountProgram(record, owners) === wanted) {
            items.push(toRevenueAccount(record, kindOf(kinds, record.id), wanted));
        }
    }
    return items;
}

function readTransactions(
    id: string,
    limit: number,
    offset: number,
    options: RevenueTransactionOptions | undefined,
    accountKind: string,
    program: string,
    table: InterchangeTable | undefined,
): Page<RevenueTransaction> {
    const query = new Map<string, string>();
    query.set("page[limit]", limit.toString());
    query.set("page[offset]", offset.toString());
    query.set("filter[accountId]", id);
    query.set("sort", "-createdAt");
    if (options?.since !== undefined) {
        requireTime(options.since, "since");
        query.set("filter[since]", options.since);
    }
    if (options?.until !== undefined) {
        requireTime(options.until, "until");
        query.set("filter[until]", options.until);
    }
    const records = (JSON.parse(read("transactions?" + encodeQuery(query))) as RevenueListDocument).data;
    const items: RevenueTransaction[] = [];
    for (const record of records) {
        if (accountIdOf(record) === id) {
            items.push(toRevenueTransaction(record, id, accountKind, program, table));
        }
    }
    return { items, offset, limit, nextOffset: nextOffset({ limit, offset }, records.length) };
}

function headers(): Map<string, string> {
    const token = secrets.get("UNIT_SANDBOX_TOKEN");
    if (token === undefined) {
        throw new Error("UNIT_SANDBOX_TOKEN is not configured for this agent");
    }
    const result = new Map<string, string>();
    result.set("Authorization", "Bearer " + token);
    result.set("Accept", "application/vnd.api+json");
    return result;
}

function body(response: Response): string {
    if (!response.ok) {
        throw new Error(apiErrorMessage(response.status, response.statusText, response.body));
    }
    return response.body;
}

function read(path: string): string {
    return body(get(BASE + path, headers()));
}

function fetchAccount(id: string): Resource {
    const record = parseResource(read("accounts/" + id));
    if (record.id !== id) {
        throw new Error("Unit returned a different record than requested");
    }
    return record;
}

function customerProgram(id: string): string {
    const record = parseResource(read("customers/" + requireId(id, "customerId")));
    if (record.id !== id) {
        throw new Error("Unit returned a different record than requested");
    }
    return programTagOf(record);
}

/**
 * An account's program: its customers' tag (ambiguity gives ""), or the account's own tag when it has none.
 * Organization accounts have no customer, so they rely on their own `program` tag.
 * @param account The account record.
 * @param cache Programs already read, by customer id.
 * @returns The program, or "".
 */
function accountProgram(account: Resource, cache: Map<string, string>): string {
    const ids = customerIdsOf(account);
    if (ids.length === 0) {
        return programTagOf(account);
    }
    const programs: string[] = [];
    for (const id of ids) {
        let program = cache.get(id);
        if (program === undefined) {
            program = customerProgram(id);
            cache.set(id, program);
        }
        programs.push(program);
    }
    return commonProgram(programs);
}
