// Offline tests for src/revenue.ts: no network, no secret. Unit's responses are mocked as
// JSON:API documents; the field `interchange` and the interest-total shape are UNVERIFIED
// against the live sandbox, so they are fixtures here, not facts.

import { label, expectException } from "submilli:test";
import {
    checkInterchange,
    getInterestTerms,
    getInterestTotal,
    getRevenueAccount,
    listRevenueAccounts,
    listRevenueTransactions,
} from "@cannavaro-labs/unit";
import {
    expectedInterchange,
    interestQuery,
    isCardPurchase,
    kindMap,
    kindOf,
    matchTier,
    parseInterestTotal,
    requireTable,
    summarizeInterchange,
    toRevenueTransaction,
} from "../src/revenue";

// Test fixture tiers only; real tables are passed in as data from a read-only volume.
const TABLE = {
    tiers: [
        { name: "grocery", rateBps: 100, fixedCents: 5, merchantTypes: [5411] },
        { name: "electronics", rateBps: 150, fixedCents: 10, merchantCategory: "Electronics Stores" },
        { name: "other", rateBps: 200, fixedCents: 0 },
    ],
};

const CONFIG = {
    accounts: [
        { accountId: "9001", accountKind: "revenue" as const },
        { accountId: "9002", accountKind: "reserve" as const },
    ],
};

const PURCHASE = `{"id":"401","type":"purchaseTransaction","attributes":{
  "createdAt":"2026-11-02T09:00:00.000Z","direction":"Debit","amount":10000,"summary":"Corner Shop",
  "merchant":{"name":"Corner Shop","type":5411,"category":"Grocery Stores"},"interchange":120}}`;
const ELECTRONICS = `{"id":"402","type":"purchaseTransaction","attributes":{
  "amount":50000,"direction":"Debit","merchant":{"name":"Gadget World","type":5732,"category":"Electronics Stores"},
  "interchange":700}}`;
const NO_INTERCHANGE = `{"id":"403","type":"purchaseTransaction","attributes":{
  "amount":2000,"direction":"Debit","merchant":{"name":"Cafe","type":5814,"category":"Fast Food"}}}`;
const ACH = `{"id":"404","type":"receivedAchTransaction","attributes":{"amount":9999,"direction":"Credit","interchange":5}}`;

function main(): void {
    label("config: kinds are validated and unknown accounts are customer only when they have a customer");
    const kinds = kindMap(CONFIG);
    assert(kindOf(kinds, "9001", false) === "revenue", "configured revenue account");
    assert(kindOf(kinds, "9002", false) === "reserve", "configured reserve account");
    assert(kindOf(kinds, "201", true) === "customer", "customer-owned account");
    assert(kindOf(kinds, "9999", false) === "", "unknown customerless account has no kind");
    expectException(() => { kindMap({ accounts: [{ accountId: "1", accountKind: "revenue" }, { accountId: "1", accountKind: "reserve" }] }); }, "RangeError");
    expectException(() => { kindMap({ accounts: [{ accountId: "../x", accountKind: "revenue" }] }); }, "RangeError");

    label("tier matching: first match wins, catch-all last");
    assert(matchTier(TABLE, 5411, "Grocery Stores")?.name === "grocery", "by merchant type");
    assert(matchTier(TABLE, 5732, "Electronics Stores")?.name === "electronics", "by category");
    assert(matchTier(TABLE, 5814, "Fast Food")?.name === "other", "catch-all");
    assert(matchTier({ tiers: [TABLE.tiers[0]] }, null, "") === null, "no match is null");

    label("expected interchange is rate plus fixed, rounded to the cent");
    assert(expectedInterchange(10000, TABLE.tiers[0]) === 105, "1% of $100 plus 5 cents");
    assert(expectedInterchange(50000, TABLE.tiers[1]) === 760, "1.5% of $500 plus 10 cents");
    assert(expectedInterchange(333, { name: "t", rateBps: 150, fixedCents: 0 }) === 5, "4.995 rounds up");

    label("table is validated");
    expectException(() => { requireTable({ tiers: [{ name: "", rateBps: 1, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { requireTable({ tiers: [{ name: "a", rateBps: 10001, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { requireTable({ tiers: [{ name: "a", rateBps: 1.5, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { requireTable({ tiers: [{ name: "a", rateBps: 1, fixedCents: -1 }] }); }, "RangeError");

    label("transaction: expectedInterchange and interchangeGap from the table");
    const purchase = toRevenueTransaction(JSON.parse(PURCHASE), "9001", "revenue", "unit", TABLE);
    assert(purchase.tier === "grocery" && purchase.interchangeCents === 120, "tier and actual");
    assert(purchase.expectedInterchangeCents === 105, "expected");
    assert(purchase.interchangeGapCents === 15, "gap is actual minus expected");
    assert(purchase.merchantType === 5411 && purchase.accountKind === "revenue", "merchant type and kind");
    const electronics = toRevenueTransaction(JSON.parse(ELECTRONICS), "9001", "revenue", "unit", TABLE);
    assert(electronics.interchangeGapCents === -60, "undercollected interchange is a negative gap");
    const missing = toRevenueTransaction(JSON.parse(NO_INTERCHANGE), "9001", "revenue", "unit", TABLE);
    assert(missing.interchangeCents === null && missing.interchangeGapCents === null, "no reported interchange, no gap");
    assert(missing.expectedInterchangeCents === 40, "expected is still computed");
    const ach = toRevenueTransaction(JSON.parse(ACH), "9001", "revenue", "unit", TABLE);
    assert(!isCardPurchase(ach.type) && ach.tier === "" && ach.expectedInterchangeCents === null, "non-purchase has no tier");
    const noTable = toRevenueTransaction(JSON.parse(PURCHASE), "9001", "revenue", "unit", undefined);
    assert(noTable.expectedInterchangeCents === null && noTable.interchangeCents === 120, "no table, actual only");

    label("summary compares only records with both sides");
    const summary = summarizeInterchange([purchase, electronics, missing, ach]);
    assert(summary.transactions === 4 && summary.compared === 2 && summary.skipped === 2, "counts");
    assert(summary.actualCents === 820 && summary.expectedCents === 865 && summary.gapCents === -45, "totals");

    label("interest query: exactly one range");
    assert(
        interestQuery({ sinceInterestMonth: "2026-03", untilInterestMonth: "2026-07" }) ===
            "filter%5BsinceInterestMonth%5D=2026-03&filter%5BuntilInterestMonth%5D=2026-07",
        "month range",
    );
    assert(
        interestQuery({ since: "2026-01-13T16:01:19.346Z", until: "2026-05-06T16:01:00.123Z", accountId: "201" }).includes(
            "filter%5BaccountId%5D=201",
        ),
        "date range with account",
    );
    expectException(() => { interestQuery({}); }, "RangeError");
    expectException(() => { interestQuery({ since: "2026-01-13T16:01:19.346Z" }); }, "RangeError");
    expectException(() => { interestQuery({ sinceInterestMonth: "2026-03", untilInterestMonth: "2026-02" }); }, "RangeError");
    expectException(() => { interestQuery({ sinceInterestMonth: "2026-13", untilInterestMonth: "2026-14" }); }, "RangeError");
    expectException(
        () => { interestQuery({ since: "2026-01-13T16:01:19.346Z", until: "2026-05-06T16:01:00.123Z", sinceInterestMonth: "2026-01", untilInterestMonth: "2026-02" }); },
        "RangeError",
    );
    expectException(() => { interestQuery({ sinceInterestMonth: "2026-03", untilInterestMonth: "2026-07", accountId: "1/2" }); }, "RangeError");

    label("interest total: one numeric attribute, never a guess (UNVERIFIED shape)");
    assert(parseInterestTotal(`{"data":{"type":"totalAccruedInterest","attributes":{"amount":4217,"currency":"USD"}}}`) === 4217, "one number");
    expectException(() => { parseInterestTotal(`{"data":{"attributes":{"a":1,"b":2}}}`); });
    expectException(() => { parseInterestTotal(`{"data":{"attributes":{}}}`); });

    label("operations refuse bad input before reading the token or sending anything");
    expectException(() => { getRevenueAccount("../accounts", CONFIG); }, "RangeError");
    expectException(() => { listRevenueAccounts("", CONFIG, "revenue"); }, "RangeError");
    expectException(() => { listRevenueTransactions("9001", CONFIG, TABLE, { limit: 0 }); }, "RangeError");
    expectException(() => { listRevenueTransactions("9001", CONFIG, TABLE, { since: "yesterday" }); }, "RangeError");
    expectException(() => { checkInterchange("9001", CONFIG, { tiers: [{ name: "a", rateBps: -1, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { getInterestTotal({}, CONFIG); }, "RangeError");
    expectException(() => { getInterestTerms("1/2", CONFIG); }, "RangeError");

    label("without the secret an operation stops before any request");
    const noToken = expectException(() => { getRevenueAccount("9001", CONFIG); });
    assert(noToken.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
}
