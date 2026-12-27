// Pure helpers behind src/payments-review.ts: wire shapes for check payments,
// received payments and stop payments, validation, query and body builders, and
// mappers. No network, secret or policy call happens here, so the tests exercise
// these with mocked responses. Shared helpers stay in ./internal.

import { encodeQuery } from "submilli:url";
import {
    accountIdOf,
    AddressAttributes,
    Attributes,
    toCounterpartyAddress,
    customerIdsOf,
    listQuery,
    PageRequest,
    Relationships,
    soleCustomerId,
    statusOf,
    tagsOf,
    ToOne,
} from "./internal";
import { AchReturn, CheckPayment, CheckPaymentPayee, ReceivedAchPayment, StopPayment, StopPaymentInput } from "./types";

// ---------------------------------------------------------------------------
// Wire shapes (only the fields this file reads).
// ---------------------------------------------------------------------------

/** The attributes of check payments, received payments and stop payments. */
export interface ReviewAttributes extends Attributes {
    updatedAt?: string | null;
    additionalVerificationStatus?: string | null;
    pendingReviewReasons?: string[] | null;
    deliveryStatus?: string | null;
    checkNumber?: string | null;
    memo?: string | null;
    returnReason?: string | null;
    rejectReason?: string | null;
    companyName?: string | null;
    minAmount?: number | null;
    disableReason?: string | null;
    counterparty?: CheckPayeeAttributes | null;
    returnCutoffTime?: string | null;
    originated?: boolean | null;
}

/** The payee of a check payment as Unit reports it. */
export interface CheckPayeeAttributes {
    name?: string | null;
    address?: AddressAttributes | null;
}

/** The relationships of those records. */
export interface ReviewRelationships extends Relationships {
    receivePaymentTransaction?: ToOne | null;
}

/** A resource of one of those types. */
export interface ReviewResource {
    id: string;
    type: string;
    attributes?: ReviewAttributes | null;
    relationships?: ReviewRelationships | null;
}

/** A single-resource response carrying this file's extra fields. */
export interface ReviewDocument {
    data: ReviewResource;
}

/** A list response carrying this file's extra fields. */
export interface ReviewListDocument {
    data: ReviewResource[];
}

/**
 * Parse a single-resource body, keeping this file's extra fields.
 * @param body The response body.
 * @returns The resource.
 */
export function parseReview(body: string): ReviewResource {
    return (JSON.parse(body) as ReviewDocument).data;
}

/**
 * Parse a list body, keeping this file's extra fields.
 * @param body The response body.
 * @returns The resources.
 */
export function parseReviewList(body: string): ReviewResource[] {
    return (JSON.parse(body) as ReviewListDocument).data;
}

// ---------------------------------------------------------------------------
// Input validation.
// ---------------------------------------------------------------------------

/** Return reasons Unit accepts for a check payment. */
export const CHECK_RETURN_REASONS = [
    "InsufficientFunds",
    "AccountClosed",
    "AlteredCheck",
    "ForgedSignature",
    "PostdatedCheck",
    "StopPaymentOrder",
    "UnauthorizedDebit",
    "WrongAmount",
    "DuplicatePayment",
    "MissingSignature",
    "IrregularEndorsement",
    "Other",
];

/** Return reasons Unit accepts for a received ACH payment. */
export const ACH_RETURN_REASONS = [
    "InsufficientFunds",
    "AccountClosed",
    "NoAccount",
    "InvalidAccountNumberStructure",
    "UnauthorizedDebitToConsumer",
    "ReturnedPerOdfiRequest",
    "AuthorizationRevokedByCustomer",
    "PaymentStopped",
    "UncollectedFunds",
    "CustomerAdvisesNotAuthorized",
    "CheckTruncationEntryReturned",
    "BranchSoldToAnotherDfi",
    "RdfiNotQualifiedToParticipate",
    "RepresentativePayeeDeceasedOrUnableToContinue",
    "BeneficiaryOrBankAccountHolderDeceased",
    "AccountFrozen",
    "FileRecordEditCriteria",
    "ImproperEffectiveEntryDate",
    "AmountFieldError",
    "NonTransactionAccount",
    "InvalidCompanyIdentification",
    "InvalidIndividualIdNumber",
    "CreditEntryRefusedByReceiver",
    "DuplicateEntry",
    "AddendaError",
    "MandatoryFieldError",
    "TraceNumberError",
    "RoutingNumberCheckDigitError",
    "CorporateCustomerAdvisesNotAuthorized",
    "RdfiNotParticipantInCheckTruncationProgram",
    "PermissibleReturnEntry",
    "RdfiNonSettlement",
    "ReturnOfXckEntry",
    "LimitedParticipationDfi",
    "ReturnOfImproperDebitEntry",
    "ReturnOfImproperCreditEntry",
    "SourceDocumentPresentedForPayment",
    "StopPaymentOnSourceDocument",
    "ImproperSourceDocument",
    "InvalidIndividualOrCompanyName",
    "IncorrectlyCodedOutboundInternationalPayment",
];

/**
 * A reason from a fixed list.
 * @param reason The reason.
 * @param allowed The reasons Unit accepts.
 * @returns The reason.
 * @throws RangeError for a value outside the list, before anything is sent.
 */
export function requireReason(reason: string, allowed: string[]): string {
    if (!allowed.includes(reason)) {
        throw new RangeError("reason must be one of: " + allowed.join(", "));
    }
    return reason;
}

/**
 * A status to filter a list by, or "" for none.
 * @param status The status, if any.
 * @param allowed The statuses Unit lists for this resource.
 * @returns The status, or "".
 * @throws RangeError for a value outside the list, before anything is sent.
 */
export function optionalStatus(status: string | undefined, allowed: string[]): string {
    if (status === undefined || status === "") {
        return "";
    }
    if (!allowed.includes(status)) {
        throw new RangeError("status must be one of: " + allowed.join(", "));
    }
    return status;
}

/** Statuses Unit lists for check payments. */
export const CHECK_PAYMENT_STATUSES = [
    "New",
    "Pending",
    "Canceled",
    "Rejected",
    "InDelivery",
    "InProduction",
    "Delivered",
    "ReturnedToSender",
    "Processed",
    "PendingReview",
    "MarkedForReturn",
    "Returned",
];

/** Statuses Unit lists for received payments. */
export const RECEIVED_PAYMENT_STATUSES = [
    "Pending",
    "Advanced",
    "PendingReview",
    "MarkedForReturn",
    "Returned",
    "Completed",
];

/** Statuses of a stop payment. */
export const STOP_PAYMENT_STATUSES = ["Active", "Disabled"];

/**
 * The query string of a list narrowed by customer, account and one status.
 * @param page Paging.
 * @param customerId Customer, or "".
 * @param accountId Account, or "".
 * @param status Status, or "".
 * @returns The encoded query, without the leading "?".
 */
export function statusListQuery(page: PageRequest, customerId: string, accountId: string, status: string): string {
    const base = listQuery(page, { customerId, accountId });
    if (status === "") {
        return base;
    }
    const extra = new Map<string, string>();
    extra.set("filter[status][0]", status);
    return base + "&" + encodeQuery(extra);
}

/**
 * The query for `GET /received-payments`. Unit hides payments with status "Completed" unless
 * `filter[includeCompleted]=true` is sent (default false), and refuses that filter together with
 * `filter[status][]`. So: with a status, only the status filter is sent; with none and
 * `includeCompleted` true, `filter[includeCompleted]=true` is sent so every status is returned;
 * with none and `includeCompleted` false, neither is sent (Unit's own default: open payments only).
 * @param page Paging.
 * @param customerId Customer id, or "".
 * @param accountId Account id, or "".
 * @param status Status, or "".
 * @param includeCompleted Whether to ask Unit for Completed payments too; ignored when a status is given.
 * @returns The encoded query, without the leading "?".
 */
export function receivedPaymentListQuery(
    page: PageRequest,
    customerId: string,
    accountId: string,
    status: string,
    includeCompleted: boolean,
): string {
    if (status !== "" || !includeCompleted) {
        return statusListQuery(page, customerId, accountId, status);
    }
    const extra = new Map<string, string>();
    extra.set("filter[includeCompleted]", "true");
    return listQuery(page, { customerId, accountId }) + "&" + encodeQuery(extra);
}

/**
 * A validated stop payment, read once from the caller's object.
 * @param input The caller's request.
 * @returns The request with every field checked.
 * @throws RangeError for a value outside these rules, before anything is sent.
 */
export function normalizeStopPayment(input: StopPaymentInput): StopPaymentInput {
    const kind = input.kind;
    if (kind === "check") {
        const checkNumber = (input.checkNumber ?? "").trim();
        if (checkNumber.length < 1 || checkNumber.length > 12) {
            throw new RangeError("checkNumber is required for a check stop payment: 1 to 12 characters");
        }
        const amountCents = input.amountCents;
        if (amountCents !== undefined && (!Number.isSafeInteger(amountCents) || amountCents <= 0)) {
            throw new RangeError("amountCents must be a positive whole number of cents");
        }
        if (input.description !== undefined || input.minAmountCents !== undefined || input.originatorName !== undefined) {
            throw new RangeError("description, minAmountCents and originatorName only apply to an ACH stop payment");
        }
        return { accountId: input.accountId, kind, checkNumber, amountCents, idempotencyKey: input.idempotencyKey };
    }
    if (kind === "ach") {
        const description = (input.description ?? "").trim();
        if (description.length < 1 || description.length > 255) {
            throw new RangeError("description is required for an ACH stop payment: 1 to 255 characters");
        }
        const minAmountCents = input.minAmountCents;
        if (minAmountCents !== undefined && (!Number.isSafeInteger(minAmountCents) || minAmountCents <= 0)) {
            throw new RangeError("minAmountCents must be a positive whole number of cents");
        }
        const expiration = input.expiration;
        if (expiration !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(expiration)) {
            throw new RangeError("expiration must be a date like 2026-12-31");
        }
        if (input.checkNumber !== undefined || input.amountCents !== undefined) {
            throw new RangeError("checkNumber and amountCents only apply to a check stop payment");
        }
        return {
            accountId: input.accountId,
            kind,
            description,
            minAmountCents,
            originatorName: input.originatorName,
            expiration,
            isMultiUse: input.isMultiUse,
            idempotencyKey: input.idempotencyKey,
        };
    }
    throw new RangeError("kind must be \"check\" or \"ach\"");
}

// ---------------------------------------------------------------------------
// Request bodies (JSON:API).
// ---------------------------------------------------------------------------

/**
 * The body that approves a check payment's additional verification.
 * @returns The JSON document.
 */
export function approveVerificationBody(): string {
    return JSON.stringify({ data: { type: "additionalVerification" } });
}

/**
 * The body that returns a check payment.
 * @param reason A validated return reason.
 * @returns The JSON document.
 */
export function returnCheckPaymentBody(reason: string): string {
    return JSON.stringify({ data: { type: "checkPaymentReturn", attributes: { reason } } });
}

/**
 * The body that returns a received ACH payment.
 * @param reason A validated return reason.
 * @param accountId The deposit account of the received payment.
 * @param accountType The account resource type; "depositAccount" when omitted.
 * @returns The JSON document.
 */
export function returnAchBody(reason: string, accountId: string, accountType?: string): string {
    const resourceType = accountType ?? "depositAccount";
    // Shape from Unit's "Return" doc for received ACH: data type `returnAch`, attribute
    // `reason`, relationship `account` (the customer's deposit account).
    return JSON.stringify({
        data: {
            type: "returnAch",
            attributes: { reason },
            relationships: { account: { data: { type: resourceType, id: accountId } } },
        },
    });
}

/**
 * The body that creates a stop payment.
 * @param input A request validated by `normalizeStopPayment`.
 * @param accountType The account's resource type, such as "depositAccount".
 * @param tags The tags to set, from the account's program.
 * @returns The JSON document.
 */
export function createStopPaymentBody(
    input: StopPaymentInput,
    accountType: string,
    tags: Record<string, string>,
): string {
    const relationships = { account: { data: { type: accountType, id: input.accountId } } };
    if (input.kind === "check") {
        return JSON.stringify({
            data: {
                type: "checkStopPayment",
                attributes: {
                    amount: input.amountCents,
                    checkNumber: input.checkNumber,
                    tags,
                    idempotencyKey: input.idempotencyKey,
                },
                relationships,
            },
        });
    }
    return JSON.stringify({
        data: {
            type: "achStopPayment",
            attributes: {
                minAmount: input.minAmountCents,
                originatorName: input.originatorName,
                direction: "Debit",
                expiration: input.expiration,
                isMultiUse: input.isMultiUse,
                description: input.description,
                tags,
                idempotencyKey: input.idempotencyKey,
            },
            relationships,
        },
    });
}

// ---------------------------------------------------------------------------
// Facts and mappers.
// ---------------------------------------------------------------------------

/**
 * The amount in cents. A record without one is refused rather than checked as zero.
 * @param record A money record.
 * @returns The amount in cents.
 */
export function requireRecordAmount(record: ReviewResource): number {
    const amount = record.attributes?.amount;
    if (amount === undefined || amount === null) {
        throw new Error("Unit returned a record without an amount");
    }
    return amount;
}

/**
 * The additional-verification status of a check payment, or "".
 * @param record A check payment.
 * @returns "Required", "NotRequired" or "Approved", or "".
 */
export function verificationStatusOf(record: ReviewResource): string {
    return record.attributes?.additionalVerificationStatus ?? "";
}

/**
 * The transaction a received payment posted, or "".
 * @param record A received payment.
 * @returns The transaction id, or "".
 */
export function receivedTransactionIdOf(record: ReviewResource): string {
    return record.relationships?.receivePaymentTransaction?.data?.id ?? "";
}

/**
 * The status of a stop payment. Unit reports one for check stop payments only; an ACH stop
 * payment with a `disableReason` is "Disabled", any other is "Active".
 * @param record A stop payment.
 * @returns "Active" or "Disabled".
 */
export function stopPaymentStatusOf(record: ReviewResource): string {
    const status = statusOf(record);
    if (status !== "") {
        return status;
    }
    return (record.attributes?.disableReason ?? "") === "" ? "Active" : "Disabled";
}

function text(value: string | null | undefined): string {
    return value ?? "";
}

function cents(value: number | null | undefined): number {
    return value ?? 0;
}

/**
 * Map a check payment resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toCheckPayment(r: ReviewResource, program: string): CheckPayment {
    const a = r.attributes;
    return {
        id: r.id,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        status: statusOf(r),
        additionalVerificationStatus: verificationStatusOf(r),
        pendingReviewReasons: a?.pendingReviewReasons ?? [],
        deliveryStatus: text(a?.deliveryStatus),
        checkNumber: text(a?.checkNumber),
        memo: text(a?.memo),
        description: text(a?.description),
        returnReason: text(a?.returnReason),
        rejectReason: text(a?.rejectReason),
        tags: tagsOf(r),
        counterparty: toCheckPaymentPayee(a?.counterparty),
        returnCutoffTime: text(a?.returnCutoffTime),
        originated: a?.originated ?? null,
    };
}

/**
 * Map a check payment's payee.
 * @param c The payee, if Unit reported one.
 * @returns The payee, or null when absent.
 */
export function toCheckPaymentPayee(c: CheckPayeeAttributes | null | undefined): CheckPaymentPayee | null {
    if (c === undefined || c === null) {
        return null;
    }
    return { name: text(c.name), address: toCounterpartyAddress(c.address) };
}

/**
 * Map a received payment resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toReceivedAchPayment(r: ReviewResource, program: string): ReceivedAchPayment {
    const a = r.attributes;
    return {
        id: r.id,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        createdAt: text(a?.createdAt),
        amountCents: cents(a?.amount),
        status: statusOf(r),
        direction: text(a?.direction),
        companyName: text(a?.companyName),
        description: text(a?.description),
        returnReason: text(a?.returnReason),
        transactionId: receivedTransactionIdOf(r),
        tags: tagsOf(r),
    };
}

/**
 * Map a stop payment resource.
 * @param r The wire resource.
 * @param program The resolved owner program.
 * @returns The record.
 */
export function toStopPayment(r: ReviewResource, program: string): StopPayment {
    const a = r.attributes;
    return {
        id: r.id,
        type: r.type,
        accountId: accountIdOf(r),
        customerId: soleCustomerId(customerIdsOf(r)),
        program,
        createdAt: text(a?.createdAt),
        status: stopPaymentStatusOf(r),
        amountCents: cents(a?.amount),
        minAmountCents: cents(a?.minAmount),
        checkNumber: text(a?.checkNumber),
        description: text(a?.description),
        disableReason: text(a?.disableReason),
        tags: tagsOf(r),
    };
}

/**
 * Map the transaction Unit creates when a received ACH payment is returned.
 * @param r The wire resource.
 * @param received The received payment that was returned.
 * @param reason The reason sent.
 * @returns The record.
 */
export function toAchReturn(r: ReviewResource, received: ReceivedAchPayment, reason: string): AchReturn {
    return {
        id: r.id,
        receivedPaymentId: received.id,
        accountId: received.accountId,
        amountCents: received.amountCents,
        reason,
    };
}
