// Revenue and reserve account reads, interchange and interest checks. READS ONLY:
// nothing here transfers money or changes a record.
//
// Unit's public docs describe no endpoint that lists or gets organization (revenue or
// reserve) accounts, so this file does not call one. It reads them through the
// documented account and transaction endpoints, and takes the kind of each account
// ("revenue", "reserve", "customer") from a `RevenueConfig` of known account ids that
// the operator passes in. Interest, fees and transactions use their documented endpoints.
//
// UNVERIFIED (nothing here has run against the live sandbox):
//   - `attributes.interchange` on a card transaction record (cents). The field name is not in
//     the docs we have; when Unit sends none, the record's interchange is null.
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
    Resource,
    soleCustomerId,
    statusOf,
    tagsOf,
} from "./internal";
import {
    AccountKind,
    InterchangeReport,
    InterchangeSummary,
    InterchangeTable,
    InterchangeTier,
    InterestPeriod,
    InterestTerms,
    InterestTotal,
    KnownAccount,
    Page,
    RevenueAccount,
    RevenueConfig,
    RevenueTransaction,
    RevenueTransactionOptions,
} from "./types";

// The sandbox host, same constant as src/lib.ts. No parameter changes it.
const BASE = "https://api.s.unit.sh/";

const KINDS = ["revenue", "reserve", "customer"];

// ---------------------------------------------------------------------------
// Wire shapes this file reads on top of src/internal.ts.
// ---------------------------------------------------------------------------

interface MerchantWire {
    name?: string | null;
    type?: number | null;
    category?: string | null;
}

interface RevenueAttributes {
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
    /** UNVERIFIED field name: interchange in cents. */
    interchange?: number | null;
    /** UNVERIFIED shape. */
    interestTerms?: Record<string, string | number | boolean | null> | null;
}

interface RevenueResource {
    id: string;
    type: string;
    attributes?: RevenueAttributes | null;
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
 * Validate the operator's known accounts.
 * @param config The known accounts.
 * @returns A map from account id to kind.
 * @throws RangeError for a bad id or kind, or an account listed twice, before anything is sent.
 */
export function kindMap(config: RevenueConfig): Map<string, string> {
    const kinds = new Map<string, string>();
    for (const known of config.accounts) {
        const id = requireId(known.accountId, "accountId");
        if (!KINDS.includes(known.accountKind)) {
            throw new RangeError("accountKind must be \"revenue\", \"reserve\" or \"customer\"");
        }
        if (kinds.has(id)) {
            throw new RangeError(`account ${id} is listed twice in the config`);
        }
        kinds.set(id, known.accountKind);
    }
    return kinds;
}

/**
 * The kind of an account: the config's, else "customer" when the account has a customer, else "".
 * @param kinds The validated config.
 * @param id The account id.
 * @param hasCustomer Whether the live record names a customer.
 * @returns The kind.
 */
export function kindOf(kinds: Map<string, string>, id: string, hasCustomer: boolean): string {
    const configured = kinds.get(id);
    if (configured !== undefined) {
        return configured;
    }
    return hasCustomer ? "customer" : "";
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
 * Expected interchange for an amount under a tier: amount * rate, rounded to the cent, plus the fixed part.
 * @param amountCents Transaction amount in cents.
 * @param tier The tier.
 * @returns Expected interchange in cents.
 */
export function expectedInterchange(amountCents: number, tier: InterchangeTier): number {
    return Math.round((amountCents * tier.rateBps) / 10000) + tier.fixedCents;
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
 * Map a transaction resource, adding expected interchange and the gap when a table is given.
 * @param r The wire resource.
 * @param accountId The account asked about.
 * @param accountKind The account's kind.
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
    const interchangeCents = a?.interchange ?? null;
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
        interchangeCents,
        tier,
        expectedInterchangeCents: expected,
        interchangeGapCents: expected !== null && interchangeCents !== null ? interchangeCents - expected : null,
    };
}

/**
 * Total interchange over transactions. Only those with both a tier and a reported interchange are compared.
 * @param items The transactions.
 * @returns The totals.
 */
export function summarizeInterchange(items: RevenueTransaction[]): InterchangeSummary {
    let compared = 0;
    let actualCents = 0;
    let expectedCents = 0;
    for (const item of items) {
        if (item.interchangeCents !== null && item.expectedInterchangeCents !== null) {
            compared += 1;
            actualCents += item.interchangeCents;
            expectedCents += item.expectedInterchangeCents;
        }
    }
    return {
        transactions: items.length,
        compared,
        skipped: items.length - compared,
        actualCents,
        expectedCents,
        gapCents: actualCents - expectedCents,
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
    const document = JSON.parse(body) as { data: { attributes?: Record<string, unknown> | null } };
    const attributes = document.data.attributes ?? {};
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
 * List the known accounts of a kind, read live, whose owner's program is the one asked for.
 * @param program The client program.
 * @param config The operator's known accounts (kinds are never read from the caller's request).
 * @param accountKind "revenue", "reserve" or "customer": which configured accounts to read.
 * @returns The accounts.
 * @capability unit.co/revenueAccounts.list { program: string, accountKind: string }
 */
export function listRevenueAccounts(program: string, config: RevenueConfig, accountKind: AccountKind): RevenueAccount[] {
    const wanted = requireProgram(program);
    const kinds = kindMap(config);
    if (!KINDS.includes(accountKind)) {
        throw new RangeError("accountKind must be \"revenue\", \"reserve\" or \"customer\"");
    }
    check("unit.co/revenueAccounts.list", { program: wanted, accountKind });

    const owners = new Map<string, string>();
    const items: RevenueAccount[] = [];
    for (const id of kinds.keys()) {
        if (kinds.get(id) !== accountKind) {
            continue;
        }
        const record = fetchAccount(id);
        if (accountProgram(record, owners) === wanted) {
            items.push(toRevenueAccount(record, kinds, wanted));
        }
    }
    return items;
}

/**
 * Fetch one account for the Revenue desk.
 * @param accountId Unit account id.
 * @param config The operator's known accounts.
 * @returns The account.
 * @capability unit.co/revenueAccounts.get { program: string, accountKind: string, accountId: string, customerId: string, status: string }
 */
export function getRevenueAccount(accountId: string, config: RevenueConfig): RevenueAccount {
    const id = requireId(accountId, "accountId");
    const kinds = kindMap(config);
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountKind = kindOf(kinds, id, customerIdsOf(record).length > 0);
    const status = statusOf(record);
    check("unit.co/revenueAccounts.get", { program, accountKind, accountId: id, customerId, status });
    return toRevenueAccount(record, kinds, program);
}

/**
 * List an account's transactions, newest first. With a table of expected tiers, each card
 * purchase carries `expectedInterchangeCents` and `interchangeGapCents`.
 * @param accountId Unit account id.
 * @param config The operator's known accounts.
 * @param table The expected-tier table (data, for example from a read-only volume), or undefined.
 * @param options Period and paging.
 * @returns One page of transactions.
 * @capability unit.co/revenueTransactions.list { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function listRevenueTransactions(
    accountId: string,
    config: RevenueConfig,
    table?: InterchangeTable,
    options?: RevenueTransactionOptions,
): Page<RevenueTransaction> {
    const id = requireId(accountId, "accountId");
    const kinds = kindMap(config);
    const tiers = table === undefined ? undefined : requireTable(table);
    const page = pageRequest(options?.limit, options?.offset);
    requireWindow(options);
    const account = fetchAccount(id);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const accountKind = kindOf(kinds, id, customerIdsOf(account).length > 0);
    check("unit.co/revenueTransactions.list", { program, accountKind, accountId: id, customerId });

    return readTransactions(id, page.limit, page.offset, options, accountKind, program, tiers);
}

/**
 * One page of an account's transactions with expected interchange, the gap per card purchase
 * and the page's totals.
 * @param accountId Unit account id.
 * @param config The operator's known accounts.
 * @param table The expected-tier table.
 * @param options Period and paging.
 * @returns The page and its totals.
 * @capability unit.co/interchange.check { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function checkInterchange(
    accountId: string,
    config: RevenueConfig,
    table: InterchangeTable,
    options?: RevenueTransactionOptions,
): InterchangeReport {
    const id = requireId(accountId, "accountId");
    const kinds = kindMap(config);
    const tiers = requireTable(table);
    const page = pageRequest(options?.limit, options?.offset);
    requireWindow(options);
    const account = fetchAccount(id);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const accountKind = kindOf(kinds, id, customerIdsOf(account).length > 0);
    check("unit.co/interchange.check", { program, accountKind, accountId: id, customerId });

    const result = readTransactions(id, page.limit, page.offset, options, accountKind, program, tiers);
    return { page: result, summary: summarizeInterchange(result.items) };
}

/**
 * Total interest accrued over a period, in cents. Unit answers only to an organization or bank
 * token. With no account or customer the total is organization-wide, and its `program` is "".
 * @param period The period (exactly one range) and optional account or customer.
 * @param config The operator's known accounts.
 * @returns The total.
 * @capability unit.co/interest.total { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function getInterestTotal(period: InterestPeriod, config: RevenueConfig): InterestTotal {
    const query = interestQuery(period);
    const kinds = kindMap(config);
    const accountId = optionalId(period.accountId, "accountId");
    const customerId = optionalId(period.customerId, "customerId");
    let program = "";
    let accountKind = "";
    if (accountId !== "") {
        const account = fetchAccount(accountId);
        program = accountProgram(account, new Map<string, string>());
        accountKind = kindOf(kinds, accountId, customerIdsOf(account).length > 0);
    } else if (customerId !== "") {
        program = customerProgram(customerId);
    }
    check("unit.co/interest.total", { program, accountKind, accountId, customerId });

    const totalCents = parseInterestTotal(read("accrued-interest/total?" + query));
    return { totalCents, accountId, customerId, program, accountKind };
}

/**
 * The interest terms of a deposit account (UNVERIFIED: `extraFields[account]=interestTerms`).
 * @param accountId Unit account id.
 * @param config The operator's known accounts.
 * @returns The terms as Unit reports them.
 * @capability unit.co/interestTerms.get { program: string, accountKind: string, accountId: string, customerId: string }
 */
export function getInterestTerms(accountId: string, config: RevenueConfig): InterestTerms {
    const id = requireId(accountId, "accountId");
    const kinds = kindMap(config);
    const plain = fetchAccount(id);
    const program = accountProgram(plain, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(plain));
    const accountKind = kindOf(kinds, id, customerIdsOf(plain).length > 0);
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

function toRevenueAccount(r: Resource, kinds: Map<string, string>, program: string): RevenueAccount {
    const a = (r as unknown as RevenueResource).attributes;
    return {
        id: r.id,
        type: r.type,
        accountKind: kindOf(kinds, r.id, customerIdsOf(r).length > 0),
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
        if (accountIdOf(record as unknown as Resource) === id) {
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
