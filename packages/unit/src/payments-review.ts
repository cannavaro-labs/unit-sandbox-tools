// Payment review, cancels, returns and stop payments, over Unit's sandbox API
// (JSON:API over `submilli:http`). Every operation asks the blueprint with
// `check()` before it returns data or changes anything, with facts read from
// the live records (never taken from the caller).
//
// SANDBOX ONLY: the base URL below is the only host the package builds URLs for.
//
// Unit's API has no approve or reject call for wires or check deposits (Dashboard
// only), so none is offered here. What a client can do through the API is below:
// approve extra verification on an outgoing check, return or cancel a check,
// cancel a wire or a check deposit, return a received ACH payment, and manage
// stop payments.
//
// UNVERIFIED (not in the docs digest; nothing here has run against the live sandbox):
//   - the lists of check return reasons and ACH return reasons (the digest says "see the Valid via
//     Return API column" and shows only two ACH reasons) and the check-payment and received-payment
//     status lists used to validate list filters: a valid value missing from a list is refused
//     here before Unit sees it,
//   - the `receivePaymentTransaction` relationship used to find the transaction a received payment
//     posted (Unit's return call is `POST returns/{transactionId}`),
//   - the empty `{}` body sent with the wire cancel and the check deposit cancel (the digest shows no body).
//
// The API token is read from the `UNIT_SANDBOX_TOKEN` secret at call time, so
// the calling program never sees it.

import { get, post, Response } from "submilli:http";
import secrets from "submilli:secrets";
import { check } from "submilli:security";
import {
    accountIdOf,
    apiErrorMessage,
    commonProgram,
    customerIdsOf,
    dollars,
    matchesIds,
    nextOffset,
    optionalId,
    ownedTags,
    pageRequest,
    parseResource,
    programTagOf,
    requireId,
    requireProgram,
    soleCustomerId,
    statusOf,
    toCheckDeposit,
    toPayment,
} from "./internal";
import {
    ACH_RETURN_REASONS,
    approveVerificationBody,
    CHECK_PAYMENT_STATUSES,
    CHECK_RETURN_REASONS,
    createStopPaymentBody,
    normalizeStopPayment,
    optionalStatus,
    parseReview,
    parseReviewList,
    RECEIVED_PAYMENT_STATUSES,
    receivedTransactionIdOf,
    requireRecordAmount,
    requireReason,
    returnAchBody,
    returnCheckPaymentBody,
    ReviewResource,
    receivedPaymentListQuery,
    statusListQuery,
    STOP_PAYMENT_STATUSES,
    stopPaymentStatusOf,
    toAchReturn,
    toCheckPayment,
    toReceivedAchPayment,
    toStopPayment,
    verificationStatusOf,
} from "./payments-review-internal";
import {
    AchReturn,
    CheckDeposit,
    CheckPayment,
    CheckPaymentListOptions,
    Page,
    Payment,
    ReceivedAchPayment,
    ReceivedPaymentListOptions,
    StopPayment,
    StopPaymentInput,
    StopPaymentListOptions,
} from "./types";

// Unit's sandbox. Production (api.unit.co) is deliberately unreachable: there is
// no parameter or configuration that changes this host.
const BASE = "https://api.s.unit.sh/";

// ---------------------------------------------------------------------------
// Check payments.
// ---------------------------------------------------------------------------

/**
 * List the program's outgoing check payments.
 * @param program The client program.
 * @param options Customer, account or status to narrow to, and paging.
 * @returns One page of check payments.
 * @capability unit.co/checkPayments.list { program: string, customerId: string, accountId: string, status: string }
 */
export function listCheckPayments(program: string, options?: CheckPaymentListOptions): Page<CheckPayment> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const status = optionalStatus(options?.status, CHECK_PAYMENT_STATUSES);
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/checkPayments.list", { program: wanted, customerId, accountId, status });

    const records = parseReviewList(read("check-payments?" + statusListQuery(page, customerId, accountId, status)));
    const owners = new Map<string, string>();
    const items: CheckPayment[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toCheckPayment(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one check payment.
 * @param checkPaymentId Unit check payment id.
 * @returns The check payment.
 * @capability unit.co/checkPayments.get { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, additionalVerificationStatus: string }
 */
export function getCheckPayment(checkPaymentId: string): CheckPayment {
    const id = requireId(checkPaymentId, "checkPaymentId");
    const record = fetchById("check-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/checkPayments.get", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
        additionalVerificationStatus: verificationStatusOf(record),
    });
    return toCheckPayment(record, program);
}

/**
 * Approve the additional verification Unit asks for on an outgoing check (Unit requires
 * it only for checks over about $25,000). Not an approval of a check "in review" for
 * other reasons: Unit offers no such call.
 * @param checkPaymentId Unit check payment id.
 * @returns The check payment after the approval.
 * @capability unit.co/checkPayment.approveVerification { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, additionalVerificationStatus: string }
 */
export function approveCheckPaymentVerification(checkPaymentId: string): CheckPayment {
    const id = requireId(checkPaymentId, "checkPaymentId");
    const record = fetchById("check-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/checkPayment.approveVerification", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
        additionalVerificationStatus: verificationStatusOf(record),
    });

    const updated = parseReview(write(`check-payments/${id}/approve`, approveVerificationBody()));
    return toCheckPayment(updated, program);
}

/**
 * Return a check payment.
 * @param checkPaymentId Unit check payment id.
 * @param reason A return reason Unit accepts, such as "StopPaymentOrder" or "Other".
 * @returns The check payment after the return.
 * @capability unit.co/checkPayment.return { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, additionalVerificationStatus: string, reason: string }
 */
export function returnCheckPayment(checkPaymentId: string, reason: string): CheckPayment {
    const id = requireId(checkPaymentId, "checkPaymentId");
    const returnReason = requireReason(reason, CHECK_RETURN_REASONS);
    const record = fetchById("check-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/checkPayment.return", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
        additionalVerificationStatus: verificationStatusOf(record),
        reason: returnReason,
    });

    const updated = parseReview(write(`check-payments/${id}/return`, returnCheckPaymentBody(returnReason)));
    return toCheckPayment(updated, program);
}

/**
 * Cancel a check payment that has not been processed.
 * @param checkPaymentId Unit check payment id.
 * @returns The check payment after the cancellation.
 * @capability unit.co/checkPayment.cancel { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, additionalVerificationStatus: string }
 */
export function cancelCheckPayment(checkPaymentId: string): CheckPayment {
    const id = requireId(checkPaymentId, "checkPaymentId");
    const record = fetchById("check-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/checkPayment.cancel", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
        additionalVerificationStatus: verificationStatusOf(record),
    });

    const updated = parseReview(write(`check-payments/${id}/cancel`, undefined));
    return toCheckPayment(updated, program);
}

// ---------------------------------------------------------------------------
// Wires and check deposits: cancel only. Unit's API has no approve or reject.
// ---------------------------------------------------------------------------

/**
 * Cancel a wire payment that has not been sent. Refused for any other payment type.
 * @param paymentId Unit payment id of a wire.
 * @returns The payment after the cancellation.
 * @capability unit.co/wire.cancel { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number }
 */
export function cancelWirePayment(paymentId: string): Payment {
    const id = requireId(paymentId, "paymentId");
    const record = fetchById("payments/", id);
    if (record.type !== "wirePayment") {
        throw new Error("Only a wire payment can be canceled with this function");
    }
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/wire.cancel", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
    });

    return toPayment(parseResource(write(`payments/${id}/cancel`, "{}")), program);
}

/**
 * Cancel a check deposit that has not cleared.
 * @param checkDepositId Unit check deposit id.
 * @returns The check deposit after the cancellation.
 * @capability unit.co/checkDeposit.cancel { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number }
 */
export function cancelCheckDeposit(checkDepositId: string): CheckDeposit {
    const id = requireId(checkDepositId, "checkDepositId");
    const record = fetchById("check-deposits/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/checkDeposit.cancel", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
    });

    return toCheckDeposit(parseResource(write(`check-deposits/${id}/cancel`, "{}")), program);
}

// ---------------------------------------------------------------------------
// Received ACH payments, and returning them.
// ---------------------------------------------------------------------------

/**
 * List the ACH payments received by the program's accounts. By default every status is returned,
 * Completed included: Unit hides Completed payments unless `filter[includeCompleted]=true` is sent, so
 * this sends it when no status is given. With a status, only that status is asked for (Unit refuses
 * both filters together). `includeCompleted: false` restores Unit's own default (open payments only).
 * @param program The client program.
 * @param options Customer, account or status to narrow to, `includeCompleted`, and paging.
 * @returns One page of received payments.
 * @capability unit.co/receivedPayments.list { program: string, customerId: string, accountId: string, status: string }
 */
export function listReceivedPayments(program: string, options?: ReceivedPaymentListOptions): Page<ReceivedAchPayment> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const status = optionalStatus(options?.status, RECEIVED_PAYMENT_STATUSES);
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/receivedPayments.list", { program: wanted, customerId, accountId, status });

    const records = parseReviewList(read("received-payments?" + receivedPaymentListQuery(page, customerId, accountId, status, options?.includeCompleted ?? true)));
    const owners = new Map<string, string>();
    const items: ReceivedAchPayment[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toReceivedAchPayment(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one received ACH payment.
 * @param receivedPaymentId Unit received payment id.
 * @returns The received payment.
 * @capability unit.co/receivedPayments.get { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, direction: string }
 */
export function getReceivedPayment(receivedPaymentId: string): ReceivedAchPayment {
    const id = requireId(receivedPaymentId, "receivedPaymentId");
    const record = fetchById("received-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = requireRecordAmount(record);
    check("unit.co/receivedPayments.get", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
        direction: record.attributes?.direction ?? "",
    });
    return toReceivedAchPayment(record, program);
}

/**
 * Return a received ACH payment. Unit returns it by the transaction the payment posted,
 * which is read from the payment, so a payment that has not posted yet is refused.
 * @param receivedPaymentId Unit received payment id.
 * @param reason An ACH return reason Unit accepts, such as "UnauthorizedDebitToConsumer".
 * @returns What was returned.
 * @capability unit.co/returns.create { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, direction: string, reason: string }
 */
export function returnReceivedAchPayment(receivedPaymentId: string, reason: string): AchReturn {
    const id = requireId(receivedPaymentId, "receivedPaymentId");
    const returnReason = requireReason(reason, ACH_RETURN_REASONS);
    const record = fetchById("received-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const transactionId = requireId(receivedTransactionIdOf(record), "the received payment's transaction id");
    const amountCents = requireRecordAmount(record);
    check("unit.co/returns.create", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: statusOf(record),
        amount: dollars(amountCents),
        amountCents,
        direction: record.attributes?.direction ?? "",
        reason: returnReason,
    });

    const created = parseReview(write(`returns/${transactionId}`, returnAchBody(returnReason, accountIdOf(record))));
    return toAchReturn(created, toReceivedAchPayment(record, program), returnReason);
}

// ---------------------------------------------------------------------------
// Stop payments.
// ---------------------------------------------------------------------------

/**
 * List the program's stop payments.
 * @param program The client program.
 * @param options Customer, account or status to narrow to, and paging.
 * @returns One page of stop payments.
 * @capability unit.co/stopPayments.list { program: string, customerId: string, accountId: string, status: string }
 */
export function listStopPayments(program: string, options?: StopPaymentListOptions): Page<StopPayment> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const status = optionalStatus(options?.status, STOP_PAYMENT_STATUSES);
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/stopPayments.list", { program: wanted, customerId, accountId, status });

    const records = parseReviewList(read("stop-payments?" + statusListQuery(page, customerId, accountId, status)));
    const owners = new Map<string, string>();
    const items: StopPayment[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toStopPayment(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one stop payment.
 * @param stopPaymentId Unit stop payment id.
 * @returns The stop payment.
 * @capability unit.co/stopPayments.get { program: string, customerId: string, accountId: string, status: string, stopType: string, amount: number, amountCents: number }
 */
export function getStopPayment(stopPaymentId: string): StopPayment {
    const id = requireId(stopPaymentId, "stopPaymentId");
    const record = fetchById("stop-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = stopAmountCents(record);
    check("unit.co/stopPayments.get", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: stopPaymentStatusOf(record),
        amount: dollars(amountCents),
        amountCents,
        stopType: record.type,
    });
    return toStopPayment(record, program);
}

/**
 * Create a stop payment on a check number or on ACH debits. The new record is tagged with
 * the account owner's program.
 * `status` is the account's status; `amount` is the check amount or the ACH minimum, or 0.
 * @param input The account, the kind and what to stop.
 * @returns The new stop payment.
 * @capability unit.co/stopPayments.create { program: string, customerId: string, accountId: string, status: string, stopType: string, amount: number, amountCents: number }
 */
export function createStopPayment(input: StopPaymentInput): StopPayment {
    const accountId = requireId(input.accountId, "accountId");
    const request = normalizeStopPayment(input);
    const account = fetchById("accounts/", accountId);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const stopType = request.kind === "check" ? "checkStopPayment" : "achStopPayment";
    const amountCents = (request.kind === "check" ? request.amountCents : request.minAmountCents) ?? 0;
    check("unit.co/stopPayments.create", {
        program,
        customerId,
        accountId,
        status: statusOf(account),
        stopType,
        amount: dollars(amountCents),
        amountCents,
    });

    const tags = ownedTags(program, false);
    const created = parseReview(write("stop-payments", createStopPaymentBody(request, account.type, tags)));
    return toStopPayment(created, program);
}

/**
 * Disable a stop payment, so the check or ACH debit it stopped can go through.
 * @param stopPaymentId Unit stop payment id.
 * @returns The stop payment after it was disabled.
 * @capability unit.co/stopPayments.disable { program: string, customerId: string, accountId: string, status: string, stopType: string, amount: number, amountCents: number }
 */
export function disableStopPayment(stopPaymentId: string): StopPayment {
    const id = requireId(stopPaymentId, "stopPaymentId");
    const record = fetchById("stop-payments/", id);
    const program = ownerProgram(record, new Map<string, string>());
    const amountCents = stopAmountCents(record);
    check("unit.co/stopPayments.disable", {
        program,
        customerId: soleCustomerId(customerIdsOf(record)),
        accountId: accountIdOf(record),
        status: stopPaymentStatusOf(record),
        amount: dollars(amountCents),
        amountCents,
        stopType: record.type,
    });

    const updated = parseReview(write(`stop-payments/${id}/disable`, undefined));
    return toStopPayment(updated, program);
}

// ---------------------------------------------------------------------------
// Facts, read from the live record.
// ---------------------------------------------------------------------------

/**
 * A stop payment's amount in cents: a check stop payment's own, an ACH one's minimum, else 0.
 * @param record The live record.
 * @returns The amount in cents.
 */
function stopAmountCents(record: ReviewResource): number {
    return record.attributes?.amount ?? record.attributes?.minAmount ?? 0;
}

// ---------------------------------------------------------------------------
// Requests. The runtime bounds each request at 30 seconds, follows at most 10
// redirects, checks each against the package's rules, and drops the
// Authorization header on a redirect to another origin.
// ---------------------------------------------------------------------------

/**
 * The headers of every request, with the token from the secret.
 * @returns Authorization and Accept headers.
 * @throws Error when the secret is not configured.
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
 * @throws Error with status and title when the status is not 2xx.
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

// ---------------------------------------------------------------------------
// Live-record lookups behind the check fields.
// ---------------------------------------------------------------------------

/**
 * Fetch a record and refuse a response about a different one.
 * @param path Collection path ending in a slash.
 * @param id Validated record id.
 * @returns The record.
 */
function fetchById(path: string, id: string): ReviewResource {
    const record = parseReview(read(path + id));
    if (record.id !== id) {
        throw new Error("Unit returned a different record than requested");
    }
    return record;
}

/**
 * The program common to some customers, reading each customer at most once.
 * @param ids Customer ids.
 * @param cache Programs already read, by customer id.
 * @returns The shared program, or "".
 */
function customersProgram(ids: string[], cache: Map<string, string>): string {
    const programs: string[] = [];
    for (const id of ids) {
        let program = cache.get(id);
        if (program === undefined) {
            program = programTagOf(fetchById("customers/", requireId(id, "customer id")));
            cache.set(id, program);
        }
        programs.push(program);
    }
    return commonProgram(programs);
}

/**
 * An account's program: its customers' tag, or the account's own tag when it has no customer.
 * @param account The account record.
 * @param cache Programs already read, by customer id.
 * @returns The program, or "".
 */
function accountProgram(account: ReviewResource, cache: Map<string, string>): string {
    const ids = customerIdsOf(account);
    return ids.length > 0 ? customersProgram(ids, cache) : programTagOf(account);
}

/**
 * The program owning a record: through its customers, else through its account.
 * @param record The record.
 * @param cache Programs already read, by customer id.
 * @returns The program, or "".
 */
function ownerProgram(record: ReviewResource, cache: Map<string, string>): string {
    const ids = customerIdsOf(record);
    if (ids.length > 0) {
        return customersProgram(ids, cache);
    }
    const accountId = accountIdOf(record);
    if (accountId === "") {
        return "";
    }
    return accountProgram(fetchById("accounts/", requireId(accountId, "account id")), cache);
}
