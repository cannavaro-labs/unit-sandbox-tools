// Offline tests for the wire and check reviewer fields and the wire seeder helpers:
// no network, no secret. Unit's responses are mocked as JSON:API documents shaped after
// Unit's public docs, and run through the same parsers, mappers and body builders the
// operations use. Operations themselves are only exercised up to the point where they
// would need the token; the mocked end-to-end run is docs/wire-check-review/wire-check-review.e2e.test.js.

import { label, expectException } from "submilli:test";
import {
    approveSandboxWire,
    createWirePayment,
    getCheckPayment,
    getPayment,
    listCheckPayments,
    listPayments,
    WirePaymentInput,
} from "@cannavaro-labs/unit";
import {
    normalizeWirePayment,
    parseList,
    parseResource,
    toPayment,
    wirePaymentBody,
} from "../src/internal";
import { parseReviewList, toCheckPayment } from "../src/payments-review-internal";

const WIRE = `{"data":{"type":"wirePayment","id":"1135","attributes":{
  "createdAt":"2026-12-20T12:19:18.639Z","amount":2500000,"direction":"Credit","description":"Invoice 4471 deposit",
  "counterparty":{"name":"April Oniel","routingNumber":"812345678","accountNumber":"1000000001",
    "address":{"street":"20 Ingram St","street2":"Apt 4","city":"Forest Hills","state":"CA","postalCode":"11375","country":"US"}},
  "status":"PendingReview","settlementDate":"2026-12-21","reason":"",
  "imadOmad":{"imad":"123456","omad":"654321"},"tags":{"program":"unit"}},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},"customer":{"data":{"type":"customer","id":"101"}}}}}`;

const WIRE_MINIMAL = `{"data":{"type":"wirePayment","id":"1136","attributes":{
  "createdAt":"2026-12-20T12:19:18.639Z","amount":5000,"direction":"Credit","description":"Seed wire",
  "counterparty":{"name":"New Beneficiary LLC","routingNumber":"021000021"},
  "status":"Pending"},
  "relationships":{"account":{"data":{"type":"account","id":"201"}}}}}`;

const BOOK = `{"data":{"type":"bookPayment","id":"900","attributes":{
  "createdAt":"2026-12-20T12:19:18.639Z","amount":1200,"direction":"Debit","description":"Move","status":"Sent"},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},"counterpartyAccount":{"data":{"type":"account","id":"202"}}}}}`;

const WIRES = `{"data":[
  {"type":"wirePayment","id":"1135","attributes":{"createdAt":"2026-12-20T12:19:18.639Z","amount":2500000,"direction":"Credit",
    "description":"Invoice 4471 deposit","status":"Sent","settlementDate":"2026-12-21",
    "counterparty":{"name":"April Oniel","routingNumber":"812345678","accountNumber":"1000000001",
      "address":{"street":"20 Ingram St","city":"Forest Hills","state":"CA","postalCode":"11375","country":"US"}},
    "imadOmad":{"imad":"123456"}},
    "relationships":{"account":{"data":{"type":"account","id":"201"}}}},
  {"type":"bookPayment","id":"900","attributes":{"createdAt":"2026-12-20T12:19:18.639Z","amount":1200,"direction":"Debit",
    "description":"Move","status":"Sent"},
    "relationships":{"account":{"data":{"type":"account","id":"201"}},"counterpartyAccount":{"data":{"type":"account","id":"202"}}}}
]}`;

const CHECKS = `{"data":[
  {"type":"checkPayment","id":"1101","attributes":{"createdAt":"2026-12-01T10:00:00.000Z","amount":2600000,
    "status":"PendingReview","memo":"Invoice 77","originated":false,"checkNumber":"1042",
    "pendingReviewReasons":["NameMissMatch"],"additionalVerificationStatus":"Required","deliveryStatus":"",
    "counterparty":{"name":"Casey Moore","address":{"street":"5230 Newell Rd","street2":"Suite 2","city":"Palo Alto","state":"CA","postalCode":"94303"}},
    "counterpartyRoutingNumber":"051402372","returnCutoffTime":"2026-12-02T16:50:00.000Z"},
    "relationships":{"account":{"data":{"type":"account","id":"201"}},"customer":{"data":{"type":"customer","id":"101"}}}},
  {"type":"checkPayment","id":"1102","attributes":{"createdAt":"2026-12-01T10:00:00.000Z","amount":4000,
    "status":"Processed","originated":true,"checkNumber":"1043","description":"Check Payment | 1043"},
    "relationships":{"account":{"data":{"type":"account","id":"201"}}}}
]}`;

function wireInput(): WirePaymentInput {
    return {
        accountId: "201",
        amountCents: 2500000,
        description: "Invoice 4471 deposit",
        counterparty: {
            name: "April Oniel",
            routingNumber: "812345678",
            accountNumber: "1000000001",
            address: { street: "20 Ingram St", city: "Forest Hills", state: "CA", postalCode: "11375", country: "US" },
        },
    };
}

function main(): void {
    label("W1: a wire payment maps its beneficiary, settlement date, reason and IMAD/OMAD");
    const wire = toPayment(parseResource(WIRE), "unit");
    assert(wire.id === "1135" && wire.type === "wirePayment" && wire.status === "PendingReview", "wire identity");
    assert(wire.amountCents === 2500000 && wire.accountId === "201" && wire.customerId === "101", "existing fields unchanged");
    const cp = wire.counterparty;
    assert(cp !== null, "counterparty present");
    if (cp !== null) {
        assert(cp.name === "April Oniel" && cp.routingNumber === "812345678" && cp.accountNumber === "1000000001", "beneficiary ids");
        assert(cp.address.street === "20 Ingram St" && cp.address.street2 === "Apt 4", "beneficiary street");
        assert(cp.address.city === "Forest Hills" && cp.address.state === "CA", "beneficiary city and state");
        assert(cp.address.postalCode === "11375" && cp.address.country === "US", "beneficiary postal code and country");
    }
    assert(wire.settlementDate === "2026-12-21", "settlement date");
    const io = wire.imadOmad;
    assert(io !== null && io.imad === "123456" && io.omad === "654321", "imadOmad");
    assert(wire.tags["program"] === "unit" && wire.program === "unit", "tags and program");

    label("W1: missing optional fields read as empty or null, never throw");
    const minimal = toPayment(parseResource(WIRE_MINIMAL), "unit");
    const mcp = minimal.counterparty;
    assert(mcp !== null, "partial counterparty present");
    if (mcp !== null) {
        assert(mcp.name === "New Beneficiary LLC" && mcp.accountNumber === "", "missing account number is empty");
        assert(mcp.address.street === "" && mcp.address.country === "" && mcp.address.street2 === "", "missing address parts are empty");
    }
    assert(minimal.settlementDate === "" && minimal.imadOmad === null && minimal.reason === "", "missing settlement, imadOmad, reason");
    const book = toPayment(parseResource(BOOK), "unit");
    assert(book.counterparty === null && book.imadOmad === null && book.settlementDate === "", "book payment has no beneficiary");
    assert(book.counterpartyAccountId === "202" && book.amountCents === 1200, "book payment existing fields unchanged");

    label("W1: a payments list maps each record the same way");
    const list = parseList(WIRES).map((r) => toPayment(r, "unit"));
    assert(list.length === 2, "two payments");
    const first = list[0].counterparty;
    assert(first !== null && first.name === "April Oniel" && first.address.street2 === "", "listed wire beneficiary, no street2");
    const fio = list[0].imadOmad;
    assert(fio !== null && fio.imad === "123456" && fio.omad === "", "listed wire imadOmad with missing omad");
    assert(list[0].settlementDate === "2026-12-21", "listed wire settlement date");
    assert(list[1].counterparty === null, "listed book payment has no beneficiary");

    label("C1: a check payment maps its payee, return cutoff, originated and delivery status");
    const checks = parseReviewList(CHECKS).map((r) => toCheckPayment(r, "unit"));
    const presented = checks[0];
    const payee = presented.counterparty;
    assert(payee !== null && payee.name === "Casey Moore", "payee name");
    if (payee !== null) {
        assert(payee.address.street === "5230 Newell Rd" && payee.address.street2 === "Suite 2", "payee street");
        assert(payee.address.city === "Palo Alto" && payee.address.state === "CA" && payee.address.postalCode === "94303", "payee city");
        assert(payee.address.country === "", "payee country missing is empty");
    }
    assert(presented.returnCutoffTime === "2026-12-02T16:50:00.000Z", "return cutoff");
    assert(presented.originated === false, "presented check is not originated");
    assert(presented.additionalVerificationStatus === "Required" && presented.pendingReviewReasons[0] === "NameMissMatch", "existing review fields unchanged");
    const mailed = checks[1];
    assert(mailed.counterparty === null, "missing payee is null");
    assert(mailed.returnCutoffTime === "" && mailed.deliveryStatus === "", "missing cutoff and delivery status are empty");
    assert(mailed.originated === true, "originated check");

    label("W2: an outgoing wire input is validated and trimmed before anything is sent");
    const ok = normalizeWirePayment(wireInput());
    assert(ok.accountId === "201" && ok.amountCents === 2500000 && ok.counterparty.routingNumber === "812345678", "valid input kept");
    const padded = wireInput();
    padded.description = "  Rent  ";
    padded.counterparty.routingNumber = " 021000021 ";
    assert(normalizeWirePayment(padded).description === "Rent" && normalizeWirePayment(padded).counterparty.routingNumber === "021000021", "trimmed");
    const badId = wireInput();
    badId.accountId = "../201";
    expectException(() => { normalizeWirePayment(badId); }, "RangeError");
    const badAmount = wireInput();
    badAmount.amountCents = 0;
    expectException(() => { normalizeWirePayment(badAmount); }, "RangeError");
    const longDescription = wireInput();
    longDescription.description = "x".repeat(51);
    expectException(() => { normalizeWirePayment(longDescription); }, "RangeError");
    const badRouting = wireInput();
    badRouting.counterparty.routingNumber = "12345";
    expectException(() => { normalizeWirePayment(badRouting); }, "RangeError");
    const badAccount = wireInput();
    badAccount.counterparty.accountNumber = "12 34";
    expectException(() => { normalizeWirePayment(badAccount); }, "RangeError");
    const noName = wireInput();
    noName.counterparty.name = "   ";
    expectException(() => { normalizeWirePayment(noName); }, "RangeError");
    const noStreet = wireInput();
    noStreet.counterparty.address.street = "";
    expectException(() => { normalizeWirePayment(noStreet); }, "RangeError");
    const longStreet = wireInput();
    longStreet.counterparty.address.street = "a".repeat(40);
    longStreet.counterparty.address.street2 = "b".repeat(11);
    expectException(() => { normalizeWirePayment(longStreet); }, "RangeError");

    label("W2: the create body matches Unit's documented wirePayment request and tags the program");
    const tagged = wireInput();
    tagged.idempotencyKey = "seed-wire-1";
    tagged.tags = { batch: "demo", program: "someone-else" };
    const body = JSON.parse(wirePaymentBody(normalizeWirePayment(tagged), "depositAccount", "unit"));
    assert(body.data.type === "wirePayment", "type wirePayment");
    assert(body.data.attributes.amount === 2500000 && body.data.attributes.direction === "Credit", "amount and direction");
    assert(body.data.attributes.description === "Invoice 4471 deposit", "description");
    assert(body.data.attributes.counterparty.name === "April Oniel" && body.data.attributes.counterparty.address.city === "Forest Hills", "beneficiary");
    assert(body.data.attributes.idempotencyKey === "seed-wire-1", "idempotency key");
    assert(body.data.attributes.tags.program === "unit" && body.data.attributes.tags.batch === "demo", "program tag wins, extra tags kept");
    assert(body.data.relationships.account.data.id === "201" && body.data.relationships.account.data.type === "depositAccount", "account relationship");
    const plain = JSON.parse(wirePaymentBody(normalizeWirePayment(wireInput()), "depositAccount", "unit"));
    assert(plain.data.attributes.idempotencyKey === undefined, "no idempotency key when omitted");
    assert(plain.data.attributes.counterparty.address.street2 === undefined, "no street2 when omitted");

    label("operations refuse bad input before reading the token or sending anything");
    expectException(() => { approveSandboxWire("1/approve"); }, "RangeError");
    expectException(() => { approveSandboxWire(""); }, "RangeError");
    const bad = wireInput();
    bad.counterparty.routingNumber = "abc";
    expectException(() => { createWirePayment(bad); }, "RangeError");

    label("without the secret an operation stops before any request");
    const missing = expectException(() => { createWirePayment(wireInput()); });
    assert(missing.message.includes("UNIT_SANDBOX_TOKEN"), "createWirePayment stops at the missing secret");
    const missingApprove = expectException(() => { approveSandboxWire("1135"); });
    assert(missingApprove.message.includes("UNIT_SANDBOX_TOKEN"), "approveSandboxWire stops at the missing secret");
    const missingGet = expectException(() => { getPayment("1135"); });
    assert(missingGet.message.includes("UNIT_SANDBOX_TOKEN"), "getPayment stops at the missing secret");
    expectException(() => { listPayments("unit"); });
    expectException(() => { getCheckPayment("1101"); });
    expectException(() => { listCheckPayments("unit"); });
}

export { main };
