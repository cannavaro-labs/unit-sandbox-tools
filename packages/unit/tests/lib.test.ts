// Offline tests: no network, no secret. Unit's responses are mocked as JSON:API
// documents shaped after the public OpenAPI schemas, and run through the same
// parsers, mappers and fact builders the operations use. Operations themselves
// are only exercised up to the point where they would need the token.

import { label, expectException } from "submilli:test";
import {
    approveAuthorizationRequest,
    closeAccount,
    closeCard,
    createBookPayment,
    declineAuthorizationRequest,
    freezeAccount,
    freezeCard,
    getCard,
    listCustomers,
    listTransactions,
    receiveSandboxAch,
} from "@cannavaro-labs/unit";
import {
    accountActionType,
    accountFraudFlag,
    accountIdOf,
    apiErrorMessage,
    cardIdOf,
    commonProgram,
    customerIdsOf,
    declineReason,
    dollars,
    hasOpenFraudCase,
    listQuery,
    matchesIds,
    nextOffset,
    normalizeClose,
    normalizeFreeze,
    ownedTags,
    pageRequest,
    parseLimits,
    parseList,
    parseResource,
    programTagOf,
    requireCents,
    requireId,
    requireProgram,
    requireText,
    soleCustomerId,
    toAccount,
    toAuthorization,
    toAuthorizationRequest,
    toCard,
    toCheckDeposit,
    toCounterparty,
    toCustomer,
    toDispute,
    toEvent,
    toPayment,
    toTransaction,
} from "../src/internal";

// ---------------------------------------------------------------------------
// Mocked responses.
// ---------------------------------------------------------------------------

const CUSTOMER = `{"data":{"type":"individualCustomer","id":"101","attributes":{
  "createdAt":"2026-11-01T10:00:00.000Z","fullName":{"first":"Dana","last":"Demo"},
  "email":"dana@example.test","ssn":"000000000","dateOfBirth":"1990-01-01",
  "status":"Active","tags":{"program":"harbor"}},
  "relationships":{"org":{"data":{"type":"org","id":"1"}}}}}`;

const ACCOUNT = `{"data":{"type":"depositAccount","id":"201","attributes":{
  "createdAt":"2026-11-01T10:01:00.000Z","name":"Dana Demo","depositProduct":"checking",
  "routingNumber":"812345678","accountNumber":"1000000001","currency":"USD",
  "balance":250000,"hold":1000,"available":249000,"status":"Frozen","freezeReason":"Fraud",
  "tags":{"program":"harbor"}},
  "relationships":{"customer":{"data":{"type":"customer","id":"101"}}}}}`;

const CARDS = `{"data":[
  {"type":"individualVirtualDebitCard","id":"301","attributes":{
    "createdAt":"2026-11-01T10:02:00.000Z","last4Digits":"0019","expirationDate":"2030-11",
    "status":"Active","tags":{"program":"harbor","fraudCase":"open"}},
   "relationships":{"account":{"data":{"type":"account","id":"201"}},
    "customer":{"data":{"type":"customer","id":"101"}}}},
  {"type":"individualVirtualDebitCard","id":"302","attributes":{
    "createdAt":"2026-11-01T10:03:00.000Z","last4Digits":"0027","expirationDate":"2030-11",
    "status":"Frozen","freezeReason":null,"tags":null},
   "relationships":{"account":{"data":{"type":"account","id":"202"}},
    "customer":{"data":{"type":"customer","id":"102"}}}}
]}`;

const TRANSACTION = `{"data":{"type":"purchaseTransaction","id":"401","attributes":{
  "createdAt":"2026-11-02T09:00:00.000Z","direction":"Debit","amount":4599,"balance":245401,
  "summary":"Corner Shop","cardLast4Digits":"0019",
  "merchant":{"name":"Corner Shop","type":5411,"category":"Grocery Stores"},"recurring":false},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}},
   "customers":{"data":[{"type":"customer","id":"101"}]},
   "card":{"data":{"type":"card","id":"301"}}}}}`;

const AUTH_REQUEST = `{"data":{"type":"purchaseAuthorizationRequest","id":"501","attributes":{
  "createdAt":"2026-11-02T09:05:00.000Z","amount":50001,"status":"Pending",
  "partialApprovalAllowed":false,"recurring":false,
  "merchant":{"name":"Gadget World","type":5732,"category":"Electronics Stores","location":null}},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}},
   "card":{"data":{"type":"card","id":"301"}}}}}`;

const AUTHORIZATION = `{"data":{"type":"authorization","id":"502","attributes":{
  "createdAt":"2026-11-02T09:06:00.000Z","amount":1200,"status":"Declined","declineReason":"DoNotHonor",
  "cardLast4Digits":"0019","merchant":{"name":"Cafe","type":5814,"category":"Fast Food"},"recurring":false},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}},"card":{"data":{"type":"card","id":"301"}},
   "authorizationRequest":{}}}}`;

const EVENT = `{"data":{"type":"account.frozen","id":"601",
  "attributes":{"createdAt":"2026-11-02T10:00:00.000Z"},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}}}}}`;

const DISPUTE = `{"data":{"type":"dispute","id":"701","attributes":{"source":"DebitCard","externalId":"x1",
  "description":"Not my purchase","amount":4599,"status":"InvestigationStarted",
  "createdAt":"2026-11-03T08:00:00.000Z"},
  "relationships":{"customer":{"data":{"type":"customer","id":"101"}},
   "account":{"data":{"type":"account","id":"201"}},"transaction":{"data":{"type":"transaction","id":"401"}}}}}`;

const CHECK_DEPOSIT = `{"data":{"type":"checkDeposit","id":"801","attributes":{
  "createdAt":"2026-11-03T08:00:00.000Z","amount":20000,"description":"Paycheck","status":"Pending"},
  "relationships":{"account":{"data":{"type":"account","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}}}}}`;

const COUNTERPARTY = `{"data":{"type":"achCounterparty","id":"901","attributes":{
  "name":"Landlord","routingNumber":"812345678","accountNumber":"555","accountType":"Checking",
  "type":"Business","permissions":"CreditOnly","createdAt":"2026-11-03T08:00:00.000Z"},
  "relationships":{"customer":{"data":{"type":"customer","id":"101"}}}}}`;

const PAYMENT = `{"data":{"type":"bookPayment","id":"1001","attributes":{
  "createdAt":"2026-11-03T09:00:00.000Z","amount":100000,"direction":"Credit","description":"Move",
  "status":"Sent"},
  "relationships":{"account":{"data":{"type":"depositAccount","id":"201"}},
   "customer":{"data":{"type":"customer","id":"101"}},
   "counterpartyAccount":{"data":{"type":"depositAccount","id":"202"}}}}}`;

const LIMITS = `{"data":{"type":"limits","attributes":{
  "ach":{"limits":{"dailyDebit":5000000,"dailyCredit":5000000,"monthlyDebit":12000000,"monthlyCredit":12000000},
    "totalsDaily":{"debits":0,"credits":250000},"totalsMonthly":{"debits":0,"credits":250000}},
  "card":{"limits":{"dailyWithdrawal":100000,"dailyDeposit":100000,"dailyPurchase":500000,"dailyCardTransaction":500000},
    "totalsDaily":{"withdrawals":0,"deposits":0,"purchases":4599,"cardTransactions":0}}}}}`;

function main(): void {
    label("customer maps tags.program and drops identity data");
    const customer = toCustomer(parseResource(CUSTOMER));
    assert(customer.program === "harbor", "program from tags");
    assert(customer.name === "Dana Demo", "full name joined");
    const customerJson = JSON.stringify(customer);
    assert(!customerJson.includes("ssn"), "no ssn field");
    assert(!customerJson.includes("1990-01-01"), "no birth date");

    label("account maps balances, hides account numbers, and is flagged when frozen for fraud");
    const accountRecord = parseResource(ACCOUNT);
    const account = toAccount(accountRecord, "harbor");
    assert(account.customerId === "101" && account.balanceCents === 250000, "owner and balance");
    assert(account.availableCents === 249000 && account.holdCents === 1000, "available and hold");
    assert(!JSON.stringify(account).includes("1000000001"), "no account number");
    assert(accountFraudFlag(accountRecord), "Frozen + Fraud reason flags");
    const open = parseResource(
        `{"data":{"type":"depositAccount","id":"1","attributes":{"status":"Open","tags":{"fraudCase":"open"}}}}`,
    );
    assert(accountFraudFlag(open), "open fraud case flags");
    const other = parseResource(
        `{"data":{"type":"depositAccount","id":"1","attributes":{"status":"Frozen","freezeReason":"Customer asked","tags":{"fraudCase":"closed"}}}}`,
    );
    assert(!accountFraudFlag(other), "frozen for another reason and closed case do not flag");

    label("cards: list parsing, tags, nulls, ownership matching");
    const cards = parseList(CARDS);
    assert(cards.length === 2, "two cards");
    assert(hasOpenFraudCase(cards[0]) && !hasOpenFraudCase(cards[1]), "only the tagged card is flagged");
    assert(programTagOf(cards[1]) === "", "null tags mean no program");
    assert(toCard(cards[1], "lantern").freezeReason === "", "null freezeReason maps to empty");
    assert(accountIdOf(cards[0]) === "201", "account relationship");
    assert(matchesIds(cards[0], "101", "201", ""), "matches its own ids");
    assert(!matchesIds(cards[0], "102", "", ""), "other customer does not match");
    assert(!matchesIds(cards[0], "", "202", ""), "other account does not match");
    assert(!matchesIds(cards[0], "", "", "301"), "a card record has no card relationship");

    label("transaction facts, with duplicate customer relationships collapsed");
    const transaction = parseResource(TRANSACTION);
    assert(customerIdsOf(transaction).length === 1, "customer and customers deduplicated");
    assert(cardIdOf(transaction) === "301", "card relationship");
    const mapped = toTransaction(transaction, "harbor");
    assert(mapped.amountCents === 4599 && mapped.direction === "Debit", "amount and direction");
    assert(mapped.merchantCategory === "Grocery Stores", "merchant category");

    label("authorization request over $500 reads as dollars");
    const request = toAuthorizationRequest(parseResource(AUTH_REQUEST), "harbor");
    assert(dollars(request.amountCents) === 500.01, "cents to dollars");
    assert(dollars(request.amountCents) > 500, "one cent over the limit is over the limit");
    assert(dollars(50000) === 500, "exact boundary");
    assert(!request.partialApprovalAllowed && request.merchantName === "Gadget World", "attributes");
    assert(toAuthorization(parseResource(AUTHORIZATION), "harbor").declineReason === "DoNotHonor", "authorization");

    label("remaining record mappers");
    assert(toEvent(parseResource(EVENT), "harbor").accountId === "201", "event account");
    assert(toDispute(parseResource(DISPUTE), "harbor").transactionId === "401", "dispute transaction");
    assert(toCheckDeposit(parseResource(CHECK_DEPOSIT), "harbor").amountCents === 20000, "check deposit");
    const counterparty = toCounterparty(parseResource(COUNTERPARTY), "harbor");
    assert(counterparty.permissions === "CreditOnly", "counterparty permissions");
    assert(!JSON.stringify(counterparty).includes("555"), "no counterparty account number");
    assert(toPayment(parseResource(PAYMENT), "harbor").counterpartyAccountId === "202", "payment destination");
    const limits = parseLimits(LIMITS, "201", "harbor");
    assert(limits.ach?.totalsDaily.credits === 250000, "ach totals");
    assert(limits.card?.limits.dailyPurchase === 500000, "card limits");
    assert(limits.checkDeposit === undefined, "absent section stays absent");

    label("a wrong-shaped response throws instead of yielding facts");
    expectException(() => { parseResource("{\"data\":{\"id\":5}}"); }, "TypeError");
    expectException(() => { parseResource("<html>bad gateway</html>"); }, "SyntaxError");

    label("program resolution fails closed");
    assert(commonProgram(["harbor"]) === "harbor", "one owner");
    assert(commonProgram(["harbor", "harbor"]) === "harbor", "agreeing owners");
    assert(commonProgram(["harbor", "lantern"]) === "", "disagreeing owners");
    assert(commonProgram(["harbor", ""]) === "", "an untagged owner");
    assert(commonProgram([]) === "", "no owner");
    assert(soleCustomerId(["101"]) === "101" && soleCustomerId(["101", "102"]) === "", "sole customer only");

    label("new records get the owner's program and nothing the caller chooses");
    assert(JSON.stringify(ownedTags("harbor", false)) === "{\"program\":\"harbor\"}", "program only");
    assert(
        JSON.stringify(ownedTags("harbor", true)) === "{\"fraudCase\":\"open\",\"program\":\"harbor\"}",
        "fraud case tag",
    );
    assert(JSON.stringify(ownedTags("", false)) === "{}", "untagged owner sets nothing");

    label("list queries carry paging and filters");
    const page = pageRequest();
    assert(page.limit === 50 && page.offset === 0, "defaults");
    assert(
        listQuery(page, { programTag: "harbor" }) ===
            "page%5Blimit%5D=50&page%5Boffset%5D=0&filter%5Btags%5D=%7B%22program%22%3A%22harbor%22%7D",
        "tag filter is encoded JSON",
    );
    assert(
        listQuery(pageRequest(10, 20), { customerId: "101", accountId: "", sort: "-createdAt" }) ===
            "page%5Blimit%5D=10&page%5Boffset%5D=20&filter%5BcustomerId%5D=101&sort=-createdAt",
        "empty filters are omitted",
    );
    assert(nextOffset(pageRequest(2, 4), 2) === 6, "full page has a next");
    assert(nextOffset(pageRequest(2, 4), 1) === null, "short page is the last");
    expectException(() => { pageRequest(0); }, "RangeError");
    expectException(() => { pageRequest(101); }, "RangeError");
    expectException(() => { pageRequest(10, -1); }, "RangeError");

    label("ids, programs, amounts and text are validated");
    assert(requireId("42", "id") === "42", "numeric id");
    expectException(() => { requireId("../accounts", "id"); }, "RangeError");
    expectException(() => { requireId("1?x=1", "id"); }, "RangeError");
    expectException(() => { requireId("1/close", "id"); }, "RangeError");
    expectException(() => { requireId("", "id"); }, "RangeError");
    expectException(() => { requireProgram(""); }, "RangeError");
    assert(requireCents(1) === 1, "one cent");
    expectException(() => { requireCents(0); }, "RangeError");
    expectException(() => { requireCents(-5); }, "RangeError");
    expectException(() => { requireCents(10.5); }, "RangeError");
    expectException(() => { requireCents(0 / 0); }, "RangeError");
    assert(requireText("  hi ", "t", 5) === "hi", "trimmed");
    expectException(() => { requireText("too long", "t", 5); }, "RangeError");

    label("reasons are limited to what Unit accepts");
    assert(normalizeFreeze("Fraud").reason === "Fraud", "fraud freeze");
    assert(normalizeFreeze("Other", " review ").reasonText === "review", "other with text");
    expectException(() => { normalizeFreeze("Other"); }, "RangeError");
    expectException(() => { normalizeFreeze("Whim"); }, "RangeError");
    assert(normalizeClose("ByCustomer").reason === "ByCustomer", "close by customer");
    assert(normalizeClose("Fraud", "CardActivity").fraudReason === "CardActivity", "fraud close");
    expectException(() => { normalizeClose("Fraud"); }, "RangeError");
    expectException(() => { normalizeClose("ByCustomer", "CardActivity"); }, "RangeError");
    assert(declineReason(undefined) === "DoNotHonor", "default decline reason");
    expectException(() => { declineReason("because"); }, "RangeError");
    assert(accountActionType("depositAccount", "Freeze") === "accountFreeze", "deposit freeze type");
    assert(accountActionType("depositAccount", "Close") === "depositAccountClose", "deposit close type");
    assert(accountActionType("creditAccount", "Freeze") === "creditAccountFreeze", "credit freeze type");

    label("API errors carry status and title only");
    const forbidden = apiErrorMessage(
        403,
        "Forbidden",
        "{\"errors\":[{\"title\":\"Insufficient scope\",\"status\":\"403\",\"detail\":\"token abc\"}]}",
    );
    assert(forbidden === "Unit API request failed: HTTP 403 Insufficient scope", "status and title");
    assert(
        apiErrorMessage(502, "Bad Gateway", "<html>") === "Unit API request failed: HTTP 502 Bad Gateway",
        "non-JSON falls back to the status line",
    );

    label("operations refuse bad input before reading the token or sending anything");
    expectException(() => { getCard("../cards"); }, "RangeError");
    expectException(() => { freezeCard("1/2"); }, "RangeError");
    expectException(() => { closeCard(""); }, "RangeError");
    expectException(() => { listCustomers(""); }, "RangeError");
    expectException(() => { listTransactions("harbor", { customerId: "a b" }); }, "RangeError");
    expectException(() => { freezeAccount("201", { reason: "Other" }); }, "RangeError");
    expectException(() => { closeAccount("201", { reason: "Fraud" }); }, "RangeError");
    expectException(() => { approveAuthorizationRequest("501", 0); }, "RangeError");
    expectException(() => { declineAuthorizationRequest("501", "nope"); }, "RangeError");
    expectException(
        () => { createBookPayment({ fromAccountId: "1", toAccountId: "1", amountCents: 100, description: "x" }); },
        "RangeError",
    );
    expectException(
        () => { createBookPayment({ fromAccountId: "1", toAccountId: "2", amountCents: 1.5, description: "x" }); },
        "RangeError",
    );
    expectException(() => { receiveSandboxAch("201", { amountCents: -1 }); }, "RangeError");

    label("without the secret an operation stops before any request");
    const missing = expectException(() => { getCard("301"); });
    assert(missing.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
    const missingWrite = expectException(() => { freezeCard("301"); });
    assert(missingWrite.message.includes("UNIT_SANDBOX_TOKEN"), "writes stop there too");
}
