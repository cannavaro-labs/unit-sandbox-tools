// Offline tests for payment review, cancels, returns and stop payments: no network,
// no secret. Unit's responses are mocked as JSON:API documents shaped after the
// public OpenAPI schemas, and run through the same parsers, mappers and body builders
// the operations use. Operations themselves are only exercised up to the point where
// they would need the token.

import { label, expectException } from "submilli:test";
import {
    approveCheckPaymentVerification,
    cancelCheckDeposit,
    cancelCheckPayment,
    cancelWirePayment,
    createStopPayment,
    disableStopPayment,
    getCheckPayment,
    getReceivedPayment,
    getStopPayment,
    listCheckPayments,
    listReceivedPayments,
    listStopPayments,
    returnCheckPayment,
    returnReceivedAchPayment,
} from "@cannavaro-labs/unit";
import { accountIdOf, matchesIds, pageRequest } from "../src/internal";
import {
    approveVerificationBody,
    createStopPaymentBody,
    normalizeStopPayment,
    optionalStatus,
    parseReview,
    parseReviewList,
    receivedPaymentListQuery,
    receivedTransactionIdOf,
    requireReason,
    requireRecordAmount,
    returnAchBody,
    returnCheckPaymentBody,
    statusListQuery,
    stopPaymentStatusOf,
    toAchReturn,
    toCheckPayment,
    toReceivedAchPayment,
    toStopPayment,
    verificationStatusOf,
    ACH_RETURN_REASONS,
    CHECK_PAYMENT_STATUSES,
    CHECK_RETURN_REASONS,
    RECEIVED_PAYMENT_STATUSES,
    STOP_PAYMENT_STATUSES,
} from "../src/payments-review-internal";

// ---------------------------------------------------------------------------
// Mocked responses.
// ---------------------------------------------------------------------------

const CHECK_PAYMENTS = `{"data":[
  {"type":"checkPayment","id":"1101","attributes":{
    "createdAt":"2026-12-01T10:00:00.000Z","updatedAt":"2026-12-01T10:00:00.000Z","amount":3000000,
    "status":"PendingReview","memo":"Invoice 77","originated":true,"checkNumber":"1042",
    "pendingReviewReasons":["SoftLimit"],"additionalVerificationStatus":"Required",
    "description":"Vendor payment","tags":{"program":"unit"}},
   "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
    "customer":{"data":{"type":"customer","id":"101"}},
    "customers":{"data":[{"type":"customer","id":"101"}]}}},
  {"type":"checkPayment","id":"1102","attributes":{
    "createdAt":"2026-12-01T11:00:00.000Z","updatedAt":"2026-12-01T11:00:00.000Z","amount":2500,
    "status":"Processed","originated":true,"deliveryStatus":"Mailed","tags":null},
   "relationships":{"account":{"data":{"type":"depositAccount","id":"202"}},
    "customer":{"data":{"type":"customer","id":"102"}}}}
]}`;

const RECEIVED_PAYMENT = `{"data":{"type":"achReceivedPayment","id":"1201","attributes":{
  "createdAt":"2026-12-02T09:00:00.000Z","status":"Completed","amount":125000,"direction":"Debit",
  "companyName":"Utility Co","description":"Bill","completionDate":"2026-12-02","wasAdvanced":false,
  "counterpartyRoutingNumber":"812345678","traceNumber":"123456","secCode":"WEB"},
  "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}},
   "receivePaymentTransaction":{"data":{"type":"transaction","id":"1301"}}}}}`;

const RECEIVED_PENDING = `{"data":{"type":"achReceivedPayment","id":"1202","attributes":{
  "createdAt":"2026-12-02T09:00:00.000Z","status":"Pending","amount":500,"direction":"Credit"},
  "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}}}}}`;

const CHECK_STOP = `{"data":{"type":"checkStopPayment","id":"1401","attributes":{
  "createdAt":"2026-12-03T09:00:00.000Z","updatedAt":"2026-12-03T09:00:00.000Z","amount":120000,
  "status":"Active","checkNumber":"1042","tags":{"program":"unit"}},
  "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}}}}}`;

const ACH_STOP = `{"data":[
  {"type":"achStopPayment","id":"1402","attributes":{
    "createdAt":"2026-12-03","updatedAt":"2026-12-03","minAmount":5000,"direction":"debit",
    "expiration":"2027-12-03","isMultiUse":true,"description":"Gym","tags":{"program":"unit"}},
   "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
    "customer":{"data":{"type":"customer","id":"101"}}}},
  {"type":"achStopPayment","id":"1403","attributes":{
    "createdAt":"2026-12-03","updatedAt":"2026-12-04","direction":"debit","expiration":"2027-12-03",
    "isMultiUse":false,"description":"Old","disableReason":"Requested","tags":{"program":"unit"}},
   "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
    "customer":{"data":{"type":"customer","id":"101"}}}}
]}`;

const COMPLETED_LIST = `{"data":[
  {"type":"achReceivedPayment","id":"1211","attributes":{"createdAt":"2026-12-03T09:00:00.000Z","status":"Completed",
    "amount":12500,"direction":"Credit","companyName":"Demo Utility Co","description":"Utility"},
   "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},"customer":{"data":{"type":"customer","id":"101"}},
    "receivePaymentTransaction":{"data":{"type":"transaction","id":"1311"}}}},
  {"type":"achReceivedPayment","id":"1212","attributes":{"createdAt":"2026-12-03T09:05:00.000Z","status":"Completed",
    "amount":320000,"direction":"Credit","companyName":"Demo Rent Co","description":"Rent"},
   "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},"customer":{"data":{"type":"customer","id":"101"}},
    "receivePaymentTransaction":{"data":{"type":"transaction","id":"1312"}}}}
]}`;

const RETURNED = `{"data":{"type":"returnedReceivedAchTransaction","id":"1501","attributes":{
  "createdAt":"2026-12-02T10:00:00.000Z","amount":125000,"direction":"Credit","reason":"UnauthorizedDebitToConsumer"},
  "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}}}}}`;

function main(): void {
    label("check payments map amount, status, verification status and review reasons");
    const checks = parseReviewList(CHECK_PAYMENTS);
    assert(checks.length === 2, "two check payments");
    const review = toCheckPayment(checks[0], "unit");
    assert(review.amountCents === 3000000 && review.status === "PendingReview", "amount and status");
    assert(review.additionalVerificationStatus === "Required", "verification status");
    assert(review.pendingReviewReasons.length === 1 && review.pendingReviewReasons[0] === "SoftLimit", "reasons");
    assert(review.accountId === "201" && review.customerId === "101", "ids; customer and customers collapse");
    assert(review.checkNumber === "1042" && review.program === "unit", "check number and program");
    const processed = toCheckPayment(checks[1], "unit");
    assert(processed.additionalVerificationStatus === "", "an absent verification status is empty, not Approved");
    assert(processed.pendingReviewReasons.length === 0 && processed.deliveryStatus === "Mailed", "defaults");
    assert(JSON.stringify(processed.tags) === "{}", "null tags map to none");
    assert(verificationStatusOf(checks[0]) === "Required", "fact reads the live record");
    assert(accountIdOf(checks[1]) === "202", "account relationship");
    assert(matchesIds(checks[0], "101", "201", ""), "matches its own ids");
    assert(!matchesIds(checks[1], "101", "", ""), "other customer does not match");

    label("amounts above $25,000 are far over the verification line; the facts are dollars and cents");
    assert(requireRecordAmount(checks[0]) === 3000000, "cents");
    assert(requireRecordAmount(checks[0]) / 100 === 30000, "dollars");
    expectException(() => { requireRecordAmount(parseReview(`{"data":{"id":"1","type":"checkPayment"}}`)); });

    label("received payments map the posted transaction, direction and return reason");
    const received = toReceivedAchPayment(parseReview(RECEIVED_PAYMENT), "unit");
    assert(received.amountCents === 125000 && received.direction === "Debit", "amount and direction");
    assert(received.status === "Completed" && received.companyName === "Utility Co", "status and sender");
    assert(received.transactionId === "1301", "transaction relationship");
    assert(receivedTransactionIdOf(parseReview(RECEIVED_PENDING)) === "", "no transaction yet");
    const returned = toAchReturn(parseReview(RETURNED), received, "UnauthorizedDebitToConsumer");
    assert(returned.id === "1501" && returned.receivedPaymentId === "1201", "return ids");
    assert(returned.amountCents === 125000 && returned.accountId === "201", "return amount and account");

    label("stop payments: check and ACH, with a derived status for ACH");
    const checkStop = toStopPayment(parseReview(CHECK_STOP), "unit");
    assert(checkStop.type === "checkStopPayment" && checkStop.status === "Active", "check stop status");
    assert(checkStop.amountCents === 120000 && checkStop.checkNumber === "1042", "check stop amount and number");
    const achStops = parseReviewList(ACH_STOP);
    assert(stopPaymentStatusOf(achStops[0]) === "Active", "ACH without a disable reason is active");
    assert(stopPaymentStatusOf(achStops[1]) === "Disabled", "ACH with a disable reason is disabled");
    assert(toStopPayment(achStops[0], "unit").minAmountCents === 5000, "ACH minimum");
    assert(toStopPayment(achStops[1], "unit").disableReason === "Requested", "disable reason");

    label("list queries carry paging, filters and one status");
    const page = pageRequest();
    assert(
        statusListQuery(page, "", "", "") === "page%5Blimit%5D=50&page%5Boffset%5D=0",
        "no filters",
    );
    assert(
        statusListQuery(page, "101", "201", "PendingReview") ===
            "page%5Blimit%5D=50&page%5Boffset%5D=0&filter%5BcustomerId%5D=101&filter%5BaccountId%5D=201&filter%5Bstatus%5D%5B0%5D=PendingReview",
        "status filter is an indexed array",
    );
    label("received payments list: Completed ones are asked for, and status and includeCompleted are never sent together");
    const base = "page%5Blimit%5D=50&page%5Boffset%5D=0";
    const withCompleted = receivedPaymentListQuery(page, "", "", "", true);
    assert(withCompleted === base + "&filter%5BincludeCompleted%5D=true", "default sends includeCompleted=true");
    assert(!withCompleted.includes("filter%5Bstatus%5D"), "and no status filter");
    const pendingOnly = receivedPaymentListQuery(page, "", "", "Pending", true);
    assert(pendingOnly === base + "&filter%5Bstatus%5D%5B0%5D=Pending", "a status sends only the status filter");
    assert(!pendingOnly.includes("includeCompleted"), "no includeCompleted with a status");
    assert(receivedPaymentListQuery(page, "", "", "", false) === base, "includeCompleted false sends neither (Unit's default)");
    assert(!receivedPaymentListQuery(page, "", "", "Pending", false).includes("includeCompleted"), "false with a status: still only the status");
    assert(
        receivedPaymentListQuery(page, "101", "201", "", true) ===
            base + "&filter%5BcustomerId%5D=101&filter%5BaccountId%5D=201&filter%5BincludeCompleted%5D=true",
        "with customer and account",
    );

    label("two Completed received payments from a list document map amount, sender and transaction");
    const completed = parseReviewList(COMPLETED_LIST);
    const utility = toReceivedAchPayment(completed[0], "unit");
    const rent = toReceivedAchPayment(completed[1], "unit");
    assert(completed.length === 2, "both are in the list");
    assert(utility.amountCents === 12500 && utility.companyName === "Demo Utility Co" && utility.transactionId === "1311", "Demo Utility Co");
    assert(rent.amountCents === 320000 && rent.companyName === "Demo Rent Co" && rent.transactionId === "1312", "Demo Rent Co");
    assert(utility.status === "Completed" && rent.status === "Completed" && utility.direction === "Credit", "status and direction");
    assert(receivedTransactionIdOf(parseReview(RECEIVED_PENDING)) === "", "a Pending payment has no transaction yet");

    assert(optionalStatus(undefined, CHECK_PAYMENT_STATUSES) === "", "no status");
    assert(optionalStatus("PendingReview", CHECK_PAYMENT_STATUSES) === "PendingReview", "known status");
    assert(optionalStatus("Pending", RECEIVED_PAYMENT_STATUSES) === "Pending", "received status");
    assert(optionalStatus("Active", STOP_PAYMENT_STATUSES) === "Active", "stop status");
    expectException(() => { optionalStatus("Approved", CHECK_PAYMENT_STATUSES); }, "RangeError");
    expectException(() => { optionalStatus("Active&x=1", STOP_PAYMENT_STATUSES); }, "RangeError");

    label("request bodies match the documented shapes");
    assert(approveVerificationBody() === `{"data":{"type":"additionalVerification"}}`, "approve body");
    // The runtime writes object keys in sorted order, so check the parts, not one exact string.
    const returnBody = returnCheckPaymentBody("StopPaymentOrder");
    assert(
        returnBody.includes(`"type":"checkPaymentReturn"`) && returnBody.includes(`"attributes":{"reason":"StopPaymentOrder"}`),
        "check return body",
    );
    assert(returnAchBody("AccountClosed", "10001").includes(`"reason":"AccountClosed"`) && returnAchBody("AccountClosed", "10001").includes(`"type":"returnAch"`), "ach return body carries the reason, type and account");
    const tags = { program: "unit" };
    const checkBody = createStopPaymentBody(
        normalizeStopPayment({ accountId: "201", kind: "check", checkNumber: " 1042 ", amountCents: 120000 }),
        "depositAccount",
        tags,
    );
    assert(
        checkBody.includes(`"type":"checkStopPayment"`) &&
            checkBody.includes(`"amount":120000`) &&
            checkBody.includes(`"checkNumber":"1042"`) &&
            checkBody.includes(`"tags":{"program":"unit"}`) &&
            checkBody.includes(`"relationships"`) &&
            checkBody.includes(`"id":"201"`) &&
            checkBody.includes(`"type":"depositAccount"`),
        "check stop body",
    );
    const achBody = createStopPaymentBody(
        normalizeStopPayment({ accountId: "201", kind: "ach", description: "Gym", minAmountCents: 5000 }),
        "depositAccount",
        tags,
    );
    assert(achBody.includes(`"type":"achStopPayment"`) && achBody.includes(`"direction":"Debit"`), "ach stop body");
    assert(achBody.includes(`"minAmount":5000`) && achBody.includes(`"description":"Gym"`), "ach stop fields");

    label("reasons and stop payment inputs are limited to what Unit accepts");
    assert(requireReason("Other", CHECK_RETURN_REASONS) === "Other", "check return reason");
    assert(requireReason("AccountClosed", ACH_RETURN_REASONS) === "AccountClosed", "ach return reason");
    expectException(() => { requireReason("Because", CHECK_RETURN_REASONS); }, "RangeError");
    expectException(() => { requireReason("AlteredCheck", ACH_RETURN_REASONS); }, "RangeError");
    expectException(() => { normalizeStopPayment({ accountId: "1", kind: "wire" }); }, "RangeError");
    expectException(() => { normalizeStopPayment({ accountId: "1", kind: "check" }); }, "RangeError");
    expectException(
        () => { normalizeStopPayment({ accountId: "1", kind: "check", checkNumber: "1234567890123" }); },
        "RangeError",
    );
    expectException(
        () => { normalizeStopPayment({ accountId: "1", kind: "check", checkNumber: "1", amountCents: 1.5 }); },
        "RangeError",
    );
    expectException(
        () => { normalizeStopPayment({ accountId: "1", kind: "check", checkNumber: "1", description: "x" }); },
        "RangeError",
    );
    expectException(() => { normalizeStopPayment({ accountId: "1", kind: "ach" }); }, "RangeError");
    expectException(
        () => { normalizeStopPayment({ accountId: "1", kind: "ach", description: "x", expiration: "next year" }); },
        "RangeError",
    );
    expectException(
        () => { normalizeStopPayment({ accountId: "1", kind: "ach", description: "x", checkNumber: "1" }); },
        "RangeError",
    );

    label("a wrong-shaped response throws instead of yielding facts");
    expectException(() => { parseReview("<html>bad gateway</html>"); }, "SyntaxError");

    label("operations refuse bad input before reading the token or sending anything");
    expectException(() => { getCheckPayment("../check-payments"); }, "RangeError");
    expectException(() => { approveCheckPaymentVerification("1/approve"); }, "RangeError");
    expectException(() => { cancelCheckPayment(""); }, "RangeError");
    expectException(() => { returnCheckPayment("1101", "Because"); }, "RangeError");
    expectException(() => { returnCheckPayment("1/2", "Other"); }, "RangeError");
    expectException(() => { cancelWirePayment("1?x=1"); }, "RangeError");
    expectException(() => { cancelCheckDeposit("a b"); }, "RangeError");
    expectException(() => { getReceivedPayment("../x"); }, "RangeError");
    expectException(() => { returnReceivedAchPayment("1201", "StopPaymentOrder"); }, "RangeError");
    expectException(() => { getStopPayment("1/disable"); }, "RangeError");
    expectException(() => { disableStopPayment(""); }, "RangeError");
    expectException(() => { listCheckPayments(""); }, "RangeError");
    expectException(() => { listCheckPayments("unit", { status: "Whenever" }); }, "RangeError");
    expectException(() => { listCheckPayments("unit", { accountId: "a b" }); }, "RangeError");
    expectException(() => { listReceivedPayments("unit", { limit: 0 }); }, "RangeError");
    expectException(() => { listStopPayments("unit", { status: "Gone" }); }, "RangeError");
    expectException(() => { createStopPayment({ accountId: "201", kind: "check" }); }, "RangeError");
    expectException(() => { createStopPayment({ accountId: "../201", kind: "ach", description: "x" }); }, "RangeError");

    label("without the secret an operation stops before any request");
    const missing = expectException(() => { getCheckPayment("1101"); });
    assert(missing.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
    const missingWrite = expectException(() => { returnCheckPayment("1101", "Other"); });
    assert(missingWrite.message.includes("UNIT_SANDBOX_TOKEN"), "writes stop there too");
}
