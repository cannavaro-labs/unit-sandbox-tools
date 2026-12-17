// Offline tests for src/revenue.ts: no network, no secret. Unit's responses are mocked as
// JSON:API documents; the field name `interchange` and the interest-total shape are UNVERIFIED
// against the live sandbox, so they are fixtures here, not facts. Interchange is cents on the wire, dollars in the output, as a
// decimal string (Unit's docs show "0.0121"); every check below is on exact strings.
// The end-to-end checks that a caller cannot change an account's kind need a fake Unit and a
// fake policy; they run in the Node harness under docs/ (see REVIEW.md), not in this file.

import { label, expectException } from "submilli:test";
import { RevenueTransaction } from "../src/types";
import {
    checkInterchange,
    getInterestTerms,
    getInterestTotal,
    getRevenueAccount,
    listReserveAccounts,
    listRevenueAccounts,
    listRevenueTransactions,
} from "@cannavaro-labs/unit";
import {
    expectedInterchange,
    formatDollars,
    interestQuery,
    isCardPurchase,
    kindOf,
    matchTier,
    parseDollars,
    parseInterchange,
    parseInterestTotal,
    parseOrgAccounts,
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

const PURCHASE = `{"id":"401","type":"purchaseTransaction","attributes":{
  "createdAt":"2026-11-02T09:00:00.000Z","direction":"Debit","amount":10000,"summary":"Corner Shop",
  "merchant":{"name":"Corner Shop","type":5411,"category":"Grocery Stores"},"interchange":"1.20"}}`;
const ELECTRONICS = `{"id":"402","type":"purchaseTransaction","attributes":{
  "amount":50000,"direction":"Debit","merchant":{"name":"Gadget World","type":5732,"category":"Electronics Stores"},
  "interchange":"700"}}`;
const NO_INTERCHANGE = `{"id":"403","type":"purchaseTransaction","attributes":{
  "amount":2000,"direction":"Debit","merchant":{"name":"Cafe","type":5814,"category":"Fast Food"}}}`;
const ACH = `{"id":"404","type":"receivedAchTransaction","attributes":{"amount":9999,"direction":"Credit","interchange":"5"}}`;

// Demo tiers for the live desk purchases (test data).
const DEMO = { tiers: [
        { name: "gadget", rateBps: 200, fixedCents: 10, merchantTypes: [5732] },
        { name: "airline", rateBps: 210, fixedCents: 10, merchantTypes: [4511] },
        { name: "diner", rateBps: 180, fixedCents: 10, merchantTypes: [5812] },
    ] };
function demo(id: string, amount: number, name: string, type: number, wire: string): RevenueTransaction {
        return toRevenueTransaction(
            JSON.parse(`{"id":"${id}","type":"purchaseTransaction","attributes":{"amount":${amount},"direction":"Debit","merchant":{"name":"${name}","type":${type}},"interchange":${wire}}}`),
            "25132287", "customer", "unit", DEMO,
        );
    }

function main(): void {
    label("org accounts: the operator's secret classifies live ids; anything unlisted is a customer");
    const orgs = parseOrgAccounts(`{"revenue":["9001"],"reserve":["9002","9003"]}`);
    assert(kindOf(orgs, "9001") === "revenue", "listed revenue account");
    assert(kindOf(orgs, "9002") === "reserve" && kindOf(orgs, "9003") === "reserve", "listed reserve accounts");
    assert(kindOf(orgs, "201") === "customer", "an unlisted id is a customer");
    assert(kindOf(orgs, "9001 ") === "customer" && kindOf(orgs, "") === "customer", "near-misses are customers");
    assert(parseOrgAccounts(undefined).size === 0 && parseOrgAccounts("").size === 0, "unset: no org accounts");
    assert(kindOf(parseOrgAccounts(undefined), "9001") === "customer", "unset: nothing is revenue");
    assert(parseOrgAccounts(`{"revenue":["9001"]}`).size === 1, "one list alone is fine");
    expectException(() => { parseOrgAccounts("not json"); });
    expectException(() => { parseOrgAccounts("[]"); });
    expectException(() => { parseOrgAccounts("null"); });
    expectException(() => { parseOrgAccounts(`{"revenue":"9001"}`); });
    expectException(() => { parseOrgAccounts(`{"revenue":[9001]}`); });
    expectException(() => { parseOrgAccounts(`{"revenue":["../x"]}`); });
    expectException(() => { parseOrgAccounts(`{"customer":["201"]}`); });
    expectException(() => { parseOrgAccounts(`{"revenue":["9001"],"reserve":["9001"]}`); });
    const badValue = expectException(() => { parseOrgAccounts(`{"revenue":["secret-looking-id/../"]}`); });
    assert(!badValue.message.includes("secret-looking-id"), "the error never echoes the secret's value");

    label("tier matching: first match wins, catch-all last");
    assert(matchTier(TABLE, 5411, "Grocery Stores")?.name === "grocery", "by merchant type");
    assert(matchTier(TABLE, 5732, "Electronics Stores")?.name === "electronics", "by category");
    assert(matchTier(TABLE, 5814, "Fast Food")?.name === "other", "catch-all");
    assert(matchTier({ tiers: [TABLE.tiers[0]] }, null, "") === null, "no match is null");

    label("interchange is parsed (Unit sends cents) and formatted exactly, in dollars");
    assert(parseInterchange("1.21") === 12100, "1.21 cents is $0.0121 is 12100 micro-dollars");
    assert(parseInterchange("105") === 1050000 && parseInterchange("300") === 3000000, "whole cents");
    assert(parseInterchange("-0.6") === -6000, "negative (a reversal)");
    assert(parseInterchange(430) === 4300000 && parseInterchange("430.0") === 4300000, "a number and a trailing zero");
    assert(parseInterchange("0.0001") === 1 && parseInterchange("0.000100") === 1, "hundredth-of-a-cent step parses exactly");
    assert(parseDollars("0.0121") === 12100 && parseDollars("-0.006") === -6000, "dollar strings (the tool's own output)");
    assert(parseInterchange(null) === null && parseInterchange(undefined) === null, "absent is null");
    assert(formatDollars(12100) === "0.0121" && formatDollars(1050000) === "1.05", "formats back");
    assert(formatDollars(3000000) === "3.00" && formatDollars(0) === "0.00" && formatDollars(-6000) === "-0.006", "two decimals at least");
    assert(formatDollars(parseInterchange("1.21") ?? 0) === "0.0121", "round trip");
    // 0.0121 - 0.0105 is 0.0016000000000000007 in floating point; here it is exact.
    assert(formatDollars((parseInterchange("1.21") ?? 0) - (parseInterchange("1.05") ?? 0)) === "0.0016", "no float drift");
    expectException(() => { parseInterchange("0.0000001"); });
    expectException(() => { parseInterchange("1e-2"); });
    expectException(() => { parseInterchange("abc"); });
    expectException(() => { parseInterchange("$1.00"); });
    expectException(() => { parseInterchange(1e-7); });
    expectException(() => { parseInterchange("1.00001"); });
    expectException(() => { parseInterchange(NaN); });

    label("expected interchange is rate plus fixed, in exact dollars (no rounding)");
    assert(formatDollars(expectedInterchange(10000, TABLE.tiers[0])) === "1.05", "1% of $100 plus 5 cents");
    assert(formatDollars(expectedInterchange(50000, TABLE.tiers[1])) === "7.60", "1.5% of $500 plus 10 cents");
    assert(formatDollars(expectedInterchange(333, { name: "t", rateBps: 150, fixedCents: 0 })) === "0.04995", "1.5% of $3.33, exact");
    assert(formatDollars(expectedInterchange(1, { name: "t", rateBps: 1, fixedCents: 0 })) === "0.000001", "smallest step");

    label("table is validated");
    expectException(() => { requireTable({ tiers: [{ name: "", rateBps: 1, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { requireTable({ tiers: [{ name: "a", rateBps: 10001, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { requireTable({ tiers: [{ name: "a", rateBps: 1.5, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { requireTable({ tiers: [{ name: "a", rateBps: 1, fixedCents: -1 }] }); }, "RangeError");

    label("transaction: expectedInterchange and interchangeGap from the table, in dollars");
    const purchase = toRevenueTransaction(JSON.parse(PURCHASE), "9001", "revenue", "unit", TABLE);
    assert(purchase.tier === "grocery" && purchase.interchange === "0.012", "tier and actual");
    assert(purchase.expectedInterchange === "1.05", "expected");
    assert(purchase.interchangeGap === "-1.038", "gap is actual minus expected");
    assert(purchase.merchantType === 5411 && purchase.accountKind === "revenue", "merchant type and kind");
    const electronics = toRevenueTransaction(JSON.parse(ELECTRONICS), "9001", "revenue", "unit", TABLE);
    assert(electronics.interchange === "7.00" && electronics.expectedInterchange === "7.60", "electronics");
    assert(electronics.interchangeGap === "-0.60", "undercollected interchange is a negative gap");
    const missing = toRevenueTransaction(JSON.parse(NO_INTERCHANGE), "9001", "revenue", "unit", TABLE);
    assert(missing.interchange === null && missing.interchangeGap === null, "no reported interchange, no gap");
    assert(missing.expectedInterchange === "0.40", "expected is still computed");
    const ach = toRevenueTransaction(JSON.parse(ACH), "9001", "revenue", "unit", TABLE);
    assert(!isCardPurchase(ach.type) && ach.tier === "" && ach.expectedInterchange === null, "non-purchase has no tier");
    const noTable = toRevenueTransaction(JSON.parse(PURCHASE), "9001", "revenue", "unit", undefined);
    assert(noTable.expectedInterchange === null && noTable.interchange === "0.012", "no table, actual only");
    const unit121 = toRevenueTransaction(
        JSON.parse(`{"id":"405","type":"purchaseTransaction","attributes":{"amount":100,"merchant":{"type":5411},"interchange":"1.21"}}`),
        "9001", "revenue", "unit", { tiers: [{ name: "t", rateBps: 100, fixedCents: 0 }] },
    );
    assert(unit121.interchange === "0.0121" && unit121.expectedInterchange === "0.01" && unit121.interchangeGap === "0.0021", "enrichment 121 reads as $0.0121");
    expectException(() => {
        toRevenueTransaction(JSON.parse(`{"id":"406","type":"purchaseTransaction","attributes":{"interchange":1.00001}}`), "9001", "revenue", "unit", TABLE);
    });

    label("live desk purchases: Unit sends cents (\"430\" is $4.30); the tool returns dollars");
    const gadget = demo("28142638", 30000, "Gadget Depot Web", 5732, `"430"`);
    const skyline = demo("28142639", 50000, "Skyline Air", 4511, `"636"`);
    const harbor = demo("28142640", 11000, "Harbor Diner", 5812, `"124.8"`);
    assert(gadget.interchange === "4.30" && skyline.interchange === "6.36" && harbor.interchange === "1.248", "actual in dollars");
    assert(gadget.expectedInterchange === "6.10" && skyline.expectedInterchange === "10.60" && harbor.expectedInterchange === "2.08", "expected");
    assert(gadget.interchangeGap === "-1.80" && skyline.interchangeGap === "-4.24" && harbor.interchangeGap === "-0.832", "gap per purchase");
    const desk = summarizeInterchange([gadget, skyline, harbor]);
    assert(desk.compared === 3 && desk.actual === "11.908" && desk.expected === "18.78" && desk.gap === "-6.872", "summary gap");
    assert(demo("1", 30000, "Gadget Depot Web", 5732, `"430.0"`).interchange === "4.30", "430.0 is the same as 430");
    assert(demo("2", 30000, "Gadget Depot Web", 5732, "430").interchange === "4.30", "a JSON number 430 is accepted");
    assert(demo("3", 30000, "Gadget Depot Web", 5732, `"0.0001"`).interchange === "0.000001", "0.0001 cent reads exactly");

    label("summary compares only records with both sides, in dollars");
    const summary = summarizeInterchange([purchase, electronics, missing, ach]);
    assert(summary.transactions === 4 && summary.compared === 2 && summary.skipped === 2, "counts");
    assert(summary.actual === "7.012" && summary.expected === "8.65" && summary.gap === "-1.638", "totals");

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
    expectException(() => { getRevenueAccount("../accounts"); }, "RangeError");
    expectException(() => { listRevenueAccounts(""); }, "RangeError");
    expectException(() => { listReserveAccounts(""); }, "RangeError");
    expectException(() => { listRevenueTransactions("9001", TABLE, { limit: 0 }); }, "RangeError");
    expectException(() => { listRevenueTransactions("9001", TABLE, { since: "yesterday" }); }, "RangeError");
    expectException(() => { checkInterchange("9001", { tiers: [{ name: "a", rateBps: -1, fixedCents: 0 }] }); }, "RangeError");
    expectException(() => { getInterestTotal({}); }, "RangeError");
    expectException(() => { getInterestTerms("1/2"); }, "RangeError");

    label("without the secret an operation stops before any request");
    const noToken = expectException(() => { getRevenueAccount("9001"); });
    assert(noToken.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
}
