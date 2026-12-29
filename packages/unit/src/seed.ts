// Sandbox seeders for the Unit desks (Applications, Fraud, Payments and check
// review, Support, Revenue). Every function here simulates something only the
// Unit SANDBOX can simulate; each asks the blueprint with `check()` under
// `unit.co/sandbox.*`, with `program` read from the live owning customer, so a
// rule can allow seeding for program "unit" only.
//
// Endpoints come from Unit's sandbox simulation pages (see packages/unit/README.md).
// Anything not documented there is marked UNVERIFIED. Nothing has run against
// the live sandbox. The existing seeders (createIndividualApplication,
// createDepositAccount, createIndividualVirtualDebitCard, receiveSandboxAch,
// simulateCardPurchase, simulateCardAuthorization) stay in lib.ts and are reused.
//
// Verified by Unit's docs (cards simulation page): `POST sandbox/cards/{cardId}/fraud` (no body; fires
// Card Status Changed) and `POST sandbox/transactions/{transactionId}/interchange-enrichment`
// (data type `interchangeEnrichment`, attribute `interchange` = integer in hundredths of a cent,
// relationship `account` = depositAccount; fires Transaction updated).
//
// UNVERIFIED (not in the docs): that the fraud call leaves the card in status `SuspectedFraud` (the docs
// say "Mark a card as suspected fraud" and show no response), the response shape of both calls, and whether
// a simulated check payment over $25,000 gets additional verification `Required`.
//
// SANDBOX ONLY: the base URL below is the only host this file builds URLs for.

import { get, post, Response } from "submilli:http";
import secrets from "submilli:secrets";
import { check } from "submilli:security";
import { AppResource, applicationProgram, isDuplicateApplication } from "./applications";
import {
    accountIdOf,
    apiErrorMessage,
    commonProgram,
    customerIdsOf,
    dollars,
    parseResource,
    programTagOf,
    requireCents,
    requireId,
    requireText,
    Resource,
    soleCustomerId,
    statusOf,
    tagsOf,
} from "./internal";
import {
    ApplicationOutcome,
    CheckPaymentStep,
    IndividualApplicationInput,
    SandboxMoneyInput,
    SandboxReceivedAchInput,
    SeedResult,
} from "./types";

const BASE = "https://api.s.unit.sh/";

/** Unit's reserved sandbox SSNs, from the application simulation page. */
const OUTCOME_SSN: Record<string, string> = {
    Denied: "000000001",
    // 000000002 is AwaitingDocuments for address verification; 000000003 for an ID document.
    AwaitingDocuments: "000000003",
    PendingReview: "000000004",
};

// ---------------------------------------------------------------------------
// Applications (Applications desk).
// ---------------------------------------------------------------------------

/**
 * The input for `createIndividualApplication` that lands in a given status, by Unit's
 * reserved sandbox SSNs. `Approved` keeps the caller's SSN (Unit's sandbox approves most
 * applications at once). Pure: sends nothing, so it needs no capability.
 * @param outcome The wanted status.
 * @param input The person; its `ssn` is replaced for the three non-approved outcomes.
 * @returns A copy with the reserved SSN.
 */
export function applicationInputFor(
    outcome: ApplicationOutcome,
    input: IndividualApplicationInput,
): IndividualApplicationInput {
    const ssn = outcome === "Approved" ? input.ssn : OUTCOME_SSN[outcome];
    if (ssn === undefined) {
        throw new RangeError("outcome must be Approved, AwaitingDocuments, PendingReview or Denied");
    }
    return copyApplicationInput(input, ssn, input.idempotencyKey);
}

/**
 * A copy of an application input with another SSN and idempotency key. Fields are copied one by
 * one (no object spread), so the original is never changed.
 * @param input The person.
 * @param ssn The SSN of the copy.
 * @param idempotencyKey The idempotency key of the copy, if any.
 * @returns The copy.
 */
export function copyApplicationInput(
    input: IndividualApplicationInput,
    ssn: string,
    idempotencyKey: string | undefined,
): IndividualApplicationInput {
    return {
        program: input.program,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phoneCountryCode: input.phoneCountryCode,
        phoneNumber: input.phoneNumber,
        street: input.street,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        country: input.country,
        dateOfBirth: input.dateOfBirth,
        ssn,
        occupation: input.occupation,
        idempotencyKey,
    };
}

/**
 * Whether two live application records are duplicates of each other under the Applications desk's
 * `isDuplicate` rule (`isDuplicateApplication` in applications.ts): both tagged with the program,
 * and sharing an email (any case), SSN or EIN. Pure; sends nothing.
 * @param first One application as Unit returned it.
 * @param second The other.
 * @param program The program both must be tagged with.
 * @returns True when each is a duplicate of the other.
 */
export function duplicatePairMatches(first: AppResource, second: AppResource, program: string): boolean {
    if (first.id === second.id || applicationProgram(first) !== program || applicationProgram(second) !== program) {
        return false;
    }
    return isDuplicateApplication(second, [first]) && isDuplicateApplication(first, [second]);
}

// ---------------------------------------------------------------------------
// Cards (Fraud and Revenue desks).
// ---------------------------------------------------------------------------

/**
 * Sandbox seeding: mark a card as suspected fraud. Unit's docs ("Mark Card as Suspected fraud") give
 * `POST /sandbox/cards/{cardId}/fraud` with no body and fire the Card Status Changed webhook. The docs
 * show no response, so that the card then reads `SuspectedFraud` is UNVERIFIED: the result carries the
 * status Unit actually returns, and nothing here promises it.
 * @param cardId Unit card id.
 * @returns The card as read back after the call.
 * @capability unit.co/sandbox.markCardFraud { program: string, customerId: string, accountId: string, cardId: string, status: string, fraudFlag: boolean }
 */
export function markCardSuspectedFraud(cardId: string): SeedResult {
    const id = requireId(cardId, "cardId");
    const card = fetchRecord("cards/", id);
    const program = ownerProgram(card);
    check("unit.co/sandbox.markCardFraud", {
        program,
        customerId: soleCustomerId(customerIdsOf(card)),
        accountId: accountIdOf(card),
        cardId: id,
        status: statusOf(card),
        fraudFlag: (tagsOf(card)["fraudCase"] ?? "") === "open",
    });
    write(`sandbox/cards/${id}/fraud`, undefined);
    return result(fetchRecord("cards/", id), program);
}

/**
 * Convert an interchange amount in dollars to Unit's unit, hundredths of a cent (dollars x 10,000),
 * exactly. The conversion goes through the shortest decimal text of the number (`0.0121`, not a
 * float product), so there is no floating-point drift, and anything that is not a whole number of
 * hundredths of a cent is refused instead of rounded.
 * @param dollarsValue Interchange in dollars, such as 0.0121 (121) or 1.5 (15000).
 * @returns A positive safe integer.
 * @throws RangeError when the value is not positive, has more than four decimals, or is too large.
 */
export function interchangeHundredthsOfCent(dollarsValue: number): number {
    const text = typeof dollarsValue === "number" && Number.isFinite(dollarsValue) ? String(dollarsValue) : "";
    if (!/^\d+(\.\d{1,4})?$/.test(text)) {
        throw new RangeError(
            "interchange must be a positive amount in dollars with at most 4 decimals (a whole number of hundredths of a cent)",
        );
    }
    const dot = text.indexOf(".");
    const whole = Number(dot === -1 ? text : text.slice(0, dot));
    const fraction = Number((dot === -1 ? "" : text.slice(dot + 1)).padEnd(4, "0"));
    const hundredths = whole * 10000 + fraction;
    if (!Number.isSafeInteger(hundredths) || hundredths <= 0) {
        throw new RangeError("interchange must be a positive amount in dollars that fits a whole number of hundredths of a cent");
    }
    return hundredths;
}

/**
 * Sandbox seeding: set the interchange of a card transaction (PurchaseTransaction, AtmTransaction
 * or CardTransaction) with Unit's interchange enrichment simulation. Takes DOLLARS, like every other
 * amount-in-dollars in this package, and converts exactly to Unit's unit: the request carries an
 * integer in hundredths of a cent (`0.0121` sends 121). Unit's transaction record then shows
 * `interchange` in CENTS with decimals, as Unit does for all money (`"1.21"` is $0.0121; $4.30 reads `"430"`). Endpoint, data type `interchangeEnrichment`, attribute
 * and `account` relationship are in Unit's docs; the response shape is UNVERIFIED.
 * @param accountId Unit deposit account id the transaction is on.
 * @param transactionId Unit transaction id.
 * @param interchange Interchange in dollars, positive, a whole number of hundredths of a cent (at most 4 decimals).
 * @returns The transaction after enrichment.
 * @throws RangeError for an amount that is not a whole number of hundredths of a cent.
 * @capability unit.co/sandbox.setInterchange { program: string, customerId: string, accountId: string, amount: number, interchange: number }
 */
export function setInterchange(accountId: string, transactionId: string, interchange: number): SeedResult {
    const account = requireId(accountId, "accountId");
    const id = requireId(transactionId, "transactionId");
    const hundredths = interchangeHundredthsOfCent(interchange);
    const record = parseResource(read(`accounts/${account}/transactions/${id}`));
    if (record.id !== id || accountIdOf(record) !== account) {
        throw new Error("transaction does not belong to this account");
    }
    const program = ownerProgram(record);
    check("unit.co/sandbox.setInterchange", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: account,
        amount: dollars(requireAmount(record)),
        // Dollars, like `amount`.
        interchange: hundredths / 10000,
    });
    const body = JSON.stringify({
        data: {
            type: "interchangeEnrichment",
            attributes: { interchange: hundredths },
            relationships: { account: { data: { type: "depositAccount", id: account } } },
        },
    });
    return result(parseResource(write(`sandbox/transactions/${id}/interchange-enrichment`, body)), program);
}

// ---------------------------------------------------------------------------
// Check deposits (Payments and check review desk).
// ---------------------------------------------------------------------------

/**
 * Sandbox seeding: approve a check deposit in `PendingReview`; it becomes `Pending`.
 * @param checkDepositId Unit check deposit id.
 * @returns The check deposit after the call.
 * @capability unit.co/sandbox.checkDepositApprove { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function approveSandboxCheckDeposit(checkDepositId: string): SeedResult {
    return checkDepositStep(checkDepositId, "approve", "PendingReview", "unit.co/sandbox.checkDepositApprove");
}

/**
 * Sandbox seeding: transmit a `Pending` check deposit to the network; it becomes `Clearing`.
 * @param checkDepositId Unit check deposit id.
 * @returns The check deposit after the call.
 * @capability unit.co/sandbox.checkDepositTransmit { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function transmitSandboxCheckDeposit(checkDepositId: string): SeedResult {
    return checkDepositStep(checkDepositId, "transmit", "Pending", "unit.co/sandbox.checkDepositTransmit");
}

/**
 * Sandbox seeding: clear a `Clearing` check deposit at once; it becomes `Sent` and a transaction posts.
 * @param checkDepositId Unit check deposit id.
 * @returns The check deposit after the call.
 * @capability unit.co/sandbox.checkDepositClear { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function clearSandboxCheckDeposit(checkDepositId: string): SeedResult {
    return checkDepositStep(checkDepositId, "clear", "Clearing", "unit.co/sandbox.checkDepositClear");
}

/**
 * Sandbox seeding: return a `Sent` check deposit, for testing.
 * @param checkDepositId Unit check deposit id.
 * @returns The check deposit after the call.
 * @capability unit.co/sandbox.checkDepositReturn { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function returnSandboxCheckDeposit(checkDepositId: string): SeedResult {
    return checkDepositStep(checkDepositId, "return", "Sent", "unit.co/sandbox.checkDepositReturn");
}

// ---------------------------------------------------------------------------
// Check payments, wires, received ACH (Payments and check review desk).
// ---------------------------------------------------------------------------

/**
 * Sandbox seeding: simulate the creation of a check payment on a deposit account.
 * Whether an amount over $25,000 puts additional verification into `Required` is NOT in the
 * docs this was built from: UNVERIFIED, so this does not enforce or promise it.
 * @param accountId Unit deposit account id.
 * @param input Amount in cents and optional check number.
 * @returns The check payment Unit created.
 * @capability unit.co/sandbox.checkPaymentCreate { program: string, customerId: string, accountId: string, amount: number }
 */
export function createSandboxCheckPayment(accountId: string, input: SandboxMoneyInput): SeedResult {
    const id = requireId(accountId, "accountId");
    const amountCents = requireCents(input.amountCents);
    const checkNumber = input.checkNumber === undefined ? undefined : requireText(input.checkNumber, "checkNumber", 20);
    const account = fetchRecord("accounts/", id);
    const program = ownerProgram(account);
    check("unit.co/sandbox.checkPaymentCreate", {
        program,
        customerId: soleCustomerId(customerIdsOf(account)),
        accountId: id,
        amount: dollars(amountCents),
    });
    const body = JSON.stringify({
        data: {
            type: "checkPayment",
            attributes: { amount: amountCents, checkNumber },
            relationships: { account: { data: { type: account.type, id } } },
        },
    });
    return result(parseResource(write("sandbox/check-payments", body)), program);
}

/**
 * Sandbox seeding: move a check payment along: mail, InLocalArea, InProduction, ReRoute, deliver
 * or returnToSender. The path the check payment is read from (`check-payments/{id}`) is
 * not in the docs this was built from: UNVERIFIED.
 * @param checkPaymentId Unit check payment id.
 * @param step The simulation step.
 * @returns The check payment after the call.
 * @capability unit.co/sandbox.checkPaymentAdvance { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function advanceSandboxCheckPayment(checkPaymentId: string, step: CheckPaymentStep): SeedResult {
    const id = requireId(checkPaymentId, "checkPaymentId");
    if (!CHECK_STEPS.includes(step)) {
        throw new RangeError("step must be mail, InLocalArea, InProduction, ReRoute, deliver or returnToSender");
    }
    const record = fetchRecord("check-payments/", id);
    const program = ownerProgram(record);
    checkMoney("unit.co/sandbox.checkPaymentAdvance", record, program);
    write(`sandbox/check-payments/${id}/${step}`, undefined);
    return result(fetchRecord("check-payments/", id), program);
}

const CHECK_STEPS: string[] = ["mail", "InLocalArea", "InProduction", "ReRoute", "deliver", "returnToSender"];

/**
 * Sandbox seeding: simulate an incoming wire. The wires feature may be disabled on the organization;
 * then Unit refuses and this throws with Unit's error title.
 * @param accountId Unit deposit account id.
 * @param input Amount in cents and optional description (at most 50 characters).
 * @returns The wire payment Unit created.
 * @capability unit.co/sandbox.wireReceive { program: string, customerId: string, accountId: string, amount: number }
 */
export function receiveSandboxWire(accountId: string, input: SandboxMoneyInput): SeedResult {
    const id = requireId(accountId, "accountId");
    const amountCents = requireCents(input.amountCents);
    const description = requireText(input.description ?? "Seed wire", "description", 50);
    const account = fetchRecord("accounts/", id);
    const program = ownerProgram(account);
    check("unit.co/sandbox.wireReceive", {
        program,
        customerId: soleCustomerId(customerIdsOf(account)),
        accountId: id,
        amount: dollars(amountCents),
    });
    const body = JSON.stringify({
        data: {
            type: "wirePayment",
            attributes: { amount: amountCents, description },
            relationships: { account: { data: { type: account.type, id } } },
        },
    });
    return result(parseResource(write("sandbox/wire-payments", body)), program);
}

/**
 * Sandbox seeding: transmit a `Pending` outgoing wire; it becomes `Sent`. The relationship type
 * `wirePayment` for the payment is an assumption: UNVERIFIED. The wire is read from `payments/{id}`.
 * @param paymentId Unit wire payment id.
 * @returns The wire payment after the call.
 * @capability unit.co/sandbox.wireTransmit { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function transmitSandboxWire(paymentId: string): SeedResult {
    const id = requireId(paymentId, "paymentId");
    const record = fetchRecord("payments/", id);
    const program = ownerProgram(record);
    checkMoney("unit.co/sandbox.wireTransmit", record, program);
    requireStatusIn(record, ["Pending"], "wire payment");
    const body = JSON.stringify({
        data: {
            type: "transmitWirePayment",
            relationships: { payment: { data: { type: "wirePayment", id } } },
        },
    });
    write("sandbox/wire/transmit", body);
    return result(fetchRecord("payments/", id), program);
}

/**
 * Sandbox seeding: approve an outgoing wire in `PendingReview`, so the seeder can clear review
 * queues between demo runs. Unit's docs give `POST /sandbox/wire/approve` with data type
 * `approveWirePayment` and say the simulation response does not include the payment status, so the
 * wire is read back afterwards. The docs' example names the payment relationship type
 * `fedWirePayment`; that is UNVERIFIED. Reviewer agents should be denied this capability.
 * @param paymentId Unit wire payment id.
 * @returns The wire payment as read back after the call.
 * @capability unit.co/sandbox.wireApprove { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number }
 */
export function approveSandboxWire(paymentId: string): SeedResult {
    const id = requireId(paymentId, "paymentId");
    const record = fetchRecord("payments/", id);
    if (record.type !== "wirePayment") {
        throw new Error("Only a wire payment can be approved with this function");
    }
    const program = ownerProgram(record);
    const amountCents = requireAmount(record);
    check("unit.co/sandbox.wireApprove", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
    });
    requireStatusIn(record, ["PendingReview"], "wire payment");
    const body = JSON.stringify({
        data: {
            type: "approveWirePayment",
            relationships: { payment: { data: { type: "fedWirePayment", id } } },
        },
    });
    write("sandbox/wire/approve", body);
    return result(fetchRecord("payments/", id), program);
}

/**
 * Sandbox seeding: create a received ACH payment and leave it `Pending`, so it can be returned or
 * stopped before it completes (unlike `receiveSandboxAch`, which completes it). Complete it with
 * `completeSandboxReceivedAch`.
 * @param accountId Unit deposit account id.
 * @param input Amount in cents and optional completion date, company name, description, SEC code.
 * @returns The received payment, status "Pending".
 * @capability unit.co/sandbox.receivedAchCreate { program: string, customerId: string, accountId: string, amount: number }
 */
export function createSandboxReceivedAch(accountId: string, input: SandboxReceivedAchInput): SeedResult {
    const id = requireId(accountId, "accountId");
    const amountCents = requireCents(input.amountCents);
    const companyName = requireText(input.companyName ?? "Sandbox Seed", "companyName", 16);
    const description = requireText(input.description ?? "Seed ACH", "description", 10);
    const secCode = input.secCode === undefined ? undefined : requireText(input.secCode, "secCode", 3);
    const completionDate = input.completionDate ?? Temporal.Now.plainDateISO("UTC").toString();
    const account = fetchRecord("accounts/", id);
    const program = ownerProgram(account);
    check("unit.co/sandbox.receivedAchCreate", {
        program,
        customerId: soleCustomerId(customerIdsOf(account)),
        accountId: id,
        amount: dollars(amountCents),
    });
    const body = JSON.stringify({
        data: {
            type: "achReceivedPayment",
            attributes: { amount: amountCents, completionDate, description, companyName, secCode },
            relationships: { account: { data: { type: account.type, id } } },
        },
    });
    return result(parseResource(write("sandbox/received-payments", body)), program);
}

/**
 * Sandbox seeding: complete a `Pending` or `Advanced` received payment.
 * @param receivedPaymentId Unit received payment id.
 * @returns The received payment after completion.
 * @capability unit.co/sandbox.receivedAchComplete { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function completeSandboxReceivedAch(receivedPaymentId: string): SeedResult {
    const id = requireId(receivedPaymentId, "receivedPaymentId");
    const record = fetchRecord("received-payments/", id);
    const program = ownerProgram(record);
    checkMoney("unit.co/sandbox.receivedAchComplete", record, program);
    requireStatusIn(record, ["Pending", "Advanced"], "received payment");
    return result(parseResource(write(`sandbox/received-payments/${id}/complete`, undefined)), program);
}

// ---------------------------------------------------------------------------
// Private helpers (this file only).
// ---------------------------------------------------------------------------

/**
 * One check-deposit simulation step, after checking the deposit is in the status Unit requires.
 * @param checkDepositId Unit check deposit id.
 * @param action Path segment: approve, transmit, clear or return.
 * @param requiredStatus Status the docs require before the step.
 * @param capability Capability to check.
 * @returns The check deposit after the call.
 */
function checkDepositStep(
    checkDepositId: string,
    action: string,
    requiredStatus: string,
    capability: string,
): SeedResult {
    const id = requireId(checkDepositId, "checkDepositId");
    const record = fetchRecord("check-deposits/", id);
    const program = ownerProgram(record);
    checkMoney(capability, record, program);
    requireStatusIn(record, [requiredStatus], "check deposit");
    write(`sandbox/check-deposits/${id}/${action}`, undefined);
    return result(fetchRecord("check-deposits/", id), program);
}

/**
 * Ask the policy about a money record, with facts read from the live record.
 * @param capability The capability name.
 * @param record A check deposit, check payment, payment or received payment.
 * @param program The owner program.
 */
function checkMoney(capability: string, record: Resource, program: string): void {
    check(capability, {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(requireAmount(record)),
    });
}

/**
 * The empty request document of a body-less simulation that Unit still types.
 * @param type The data type.
 * @returns JSON text.
 */
function applicationBody(type: string): string {
    return JSON.stringify({ data: { type } });
}

/**
 * Map a Unit response to a seed result.
 * @param record The returned resource.
 * @param program The owner program.
 * @returns The result.
 */
function result(record: Resource, program: string): SeedResult {
    return {
        id: record.id,
        type: record.type,
        status: statusOf(record),
        program,
        accountId: accountIdOf(record),
        amountCents: record.attributes?.amount ?? 0,
    };
}

/**
 * Throw unless a record is in one of the statuses Unit requires for the step.
 * @param record The live record.
 * @param allowed Statuses the docs allow.
 * @param what Name used in the error.
 */
function requireStatusIn(record: Resource, allowed: string[], what: string): void {
    const status = statusOf(record);
    if (!allowed.includes(status)) {
        throw new Error(`${what} is ${status || "without a status"}; the sandbox step needs ${allowed.join(" or ")}`);
    }
}

/**
 * The amount in cents. A record without one is refused rather than checked as zero.
 * @param record A money record.
 * @returns The amount in cents.
 */
function requireAmount(record: Resource): number {
    const amount = record.attributes?.amount;
    if (amount === undefined || amount === null) {
        throw new Error("Unit returned a record without an amount");
    }
    return amount;
}

/**
 * The program tag of an application (applications carry the tag; the customer inherits it).
 * @param record The application.
 * @returns The program, or "".
 */
function tagProgram(record: Resource): string {
    return programTagOf(record);
}

/**
 * The program owning a record: its customers' tag when all agree, else the account's own tag.
 * @param record Any record with customer or account relationships.
 * @returns The program, or "".
 */
function ownerProgram(record: Resource): string {
    const ids = customerIdsOf(record);
    if (ids.length > 0) {
        const programs: string[] = [];
        for (const id of ids) {
            programs.push(programTagOf(fetchRecord("customers/", requireId(id, "customer id"))));
        }
        return commonProgram(programs);
    }
    const accountId = accountIdOf(record);
    if (accountId === "") {
        return programTagOf(record);
    }
    return ownerProgram(fetchRecord("accounts/", requireId(accountId, "account id")));
}

/**
 * Fetch a record and refuse a response about a different one.
 * @param path Collection path ending in a slash.
 * @param id Validated id.
 * @returns The record.
 */
function fetchRecord(path: string, id: string): Resource {
    const record = parseResource(read(path + id));
    if (record.id !== id) {
        throw new Error("Unit returned a different record than requested");
    }
    return record;
}

/**
 * The headers of every request, with the token from the secret.
 * @returns Authorization and Accept headers.
 */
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

/**
 * The body of a successful response.
 * @param response What Unit answered.
 * @returns The body text.
 */
function body(response: Response): string {
    if (!response.ok) {
        throw new Error(apiErrorMessage(response.status, response.statusText, response.body));
    }
    return response.body;
}

/**
 * GET a path of the sandbox API.
 * @param path Path and query, without a leading slash.
 * @returns The response body.
 */
function read(path: string): string {
    return body(get(BASE + path, headers()));
}

/**
 * POST to a path of the sandbox API.
 * @param path Path, without a leading slash.
 * @param payload JSON:API document, or undefined for no body.
 * @returns The response body.
 */
function write(path: string, payload: string | undefined): string {
    const requestHeaders = headers();
    requestHeaders.set("Content-Type", "application/vnd.api+json");
    return body(post(BASE + path, payload, requestHeaders));
}
