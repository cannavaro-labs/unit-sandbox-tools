// A synchronous client for Unit's sandbox API (JSON:API over `submilli:http`),
// one function per operation. Every operation asks the blueprint with
// `check()` before it returns data or changes anything, with facts read from
// the live records (never taken from the caller).
//
// SANDBOX ONLY: the base URL below is the only host the package builds URLs for.
//
// The API token is read from the `UNIT_SANDBOX_TOKEN` secret at call time, so
// the calling program never sees it.

import { get, post, Response } from "submilli:http";
import secrets from "submilli:secrets";
import { check } from "submilli:security";
import { parseApplication } from "./applications";
import { copyApplicationInput, duplicatePairMatches } from "./seed";
import {
    accountActionType,
    accountFraudFlag,
    accountFreezeReason,
    accountIdOf,
    anySuspectedFraudCard,
    apiErrorMessage,
    cardIdOf,
    commonProgram,
    counterpartyAccountIdOf,
    customerIdsOf,
    declineReason,
    dollars,
    hasOpenFraudCase,
    listQuery,
    matchesIds,
    nextOffset,
    normalizeClose,
    normalizeWirePayment,
    normalizeFreeze,
    optionalId,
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
    Resource,
    soleCustomerId,
    statusOf,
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
    wirePaymentBody,
} from "./internal";
import {
    Account,
    AccountCloseInput,
    AccountFreezeInput,
    AccountLimits,
    AccountListOptions,
    Application,
    Authorization,
    AuthorizationRequest,
    BookPaymentInput,
    Card,
    CardActivityListOptions,
    CheckDeposit,
    Counterparty,
    Customer,
    CustomerListOptions,
    DepositAccountOptions,
    Dispute,
    DuplicateApplicationPair,
    IndividualApplicationInput,
    Page,
    PageOptions,
    Payment,
    ReceivedPayment,
    SandboxAchInput,
    SandboxCardInput,
    SimulationResult,
    Transaction,
    UnitEvent,
    VirtualCardOptions,
    WirePaymentInput,
} from "./types";

export {
    Account,
    AccountCloseInput,
    AccountFreezeInput,
    AccountLimits,
    AccountListOptions,
    AchLimits,
    AchLimitValues,
    Application,
    Authorization,
    AuthorizationRequest,
    BookPaymentInput,
    Card,
    CardActivityListOptions,
    CardLimits,
    CardLimitValues,
    CardTotals,
    CheckDeposit,
    CheckDepositLimits,
    CheckDepositLimitValues,
    Counterparty,
    Customer,
    CustomerListOptions,
    DebitCreditTotals,
    DepositAccountOptions,
    Dispute,
    DuplicateApplicationPair,
    IndividualApplicationInput,
    Page,
    PageOptions,
    Payment,
    ReceivedPayment,
    SandboxAchInput,
    SandboxCardInput,
    SimulationResult,
    Transaction,
    UnitEvent,
    VirtualCardOptions,
    WireAddressInput,
    WireCounterpartyInput,
    WirePaymentInput,
    CounterpartyAddress,
    PaymentCounterparty,
    ImadOmad,
} from "./types";

// Unit's sandbox. Production (api.unit.co) is deliberately unreachable: there is
// no parameter or configuration that changes this host.
const BASE = "https://api.s.unit.sh/";

// ---------------------------------------------------------------------------
// Customers.
// ---------------------------------------------------------------------------

/**
 * List the customers of one program (filtered by `tags.program`).
 * @param program The client program, such as "harbor".
 * @param options Paging.
 * @returns One page of the program's customers.
 * @capability unit.co/customers.list { program: string }
 */
export function listCustomers(program: string, options?: PageOptions): Page<Customer> {
    const wanted = requireProgram(program);
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/customers.list", { program: wanted });

    const records = parseList(read("customers?" + listQuery(page, { programTag: wanted })));
    const items: Customer[] = [];
    for (const record of records) {
        if (programTagOf(record) === wanted) {
            items.push(toCustomer(record));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one customer.
 * @param customerId Unit customer id.
 * @returns The customer.
 * @capability unit.co/customers.get { program: string, customerId: string }
 */
export function getCustomer(customerId: string): Customer {
    const id = requireId(customerId, "customerId");
    const record = fetchCustomer(id);
    const program = programTagOf(record);
    check("unit.co/customers.get", { program, customerId: id });
    return toCustomer(record);
}

// ---------------------------------------------------------------------------
// Accounts.
// ---------------------------------------------------------------------------

/**
 * List the accounts of one program. Without `customerId`, Unit is asked for accounts
 * tagged with the program; every result is also verified against its owner's program.
 * @param program The client program.
 * @param options Customer to narrow to, and paging.
 * @returns One page of accounts.
 * @capability unit.co/accounts.list { program: string, customerId: string }
 */
export function listAccounts(program: string, options?: CustomerListOptions): Page<Account> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/accounts.list", { program: wanted, customerId });

    const programTag = customerId === "" ? wanted : "";
    const records = parseList(read("accounts?" + listQuery(page, { customerId, programTag })));
    const owners = new Map<string, string>();
    const items: Account[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, "", "") && accountProgram(record, owners) === wanted) {
            items.push(toAccount(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one account.
 * @param accountId Unit account id.
 * @returns The account.
 * @capability unit.co/accounts.get { program: string, customerId: string, accountId: string, status: string, fraudFlag: boolean }
 */
export function getAccount(accountId: string): Account {
    const id = requireId(accountId, "accountId");
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const status = statusOf(record);
    const fraudFlag = accountFraudFlag(record);
    check("unit.co/accounts.get", { program, customerId, accountId: id, status, fraudFlag });
    return toAccount(record, program);
}

/**
 * Fetch an account's limits and how much of them is used.
 * @param accountId Unit account id.
 * @returns The limits, in cents.
 * @capability unit.co/accounts.limits { program: string, customerId: string, accountId: string, status: string }
 */
export function getAccountLimits(accountId: string): AccountLimits {
    const id = requireId(accountId, "accountId");
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const status = statusOf(record);
    check("unit.co/accounts.limits", { program, customerId, accountId: id, status });
    return parseLimits(read(`accounts/${id}/limits`), id, program);
}

/**
 * Freeze an account.
 * @param accountId Unit account id.
 * @param input Reason ("Fraud" or "Other") and, for "Other", an explanation.
 * @returns The account after the freeze.
 * `freezeReason` is the reason requested; `suspectedFraudCard` is read live from the account's cards.
 * @capability unit.co/account.freeze { program: string, customerId: string, accountId: string, status: string, reason: string, freezeReason: string, suspectedFraudCard: boolean, fraudFlag: boolean }
 */
export function freezeAccount(accountId: string, input: AccountFreezeInput): Account {
    const id = requireId(accountId, "accountId");
    const freeze = normalizeFreeze(input.reason, input.reasonText);
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const status = statusOf(record);
    const reason = freeze.reason;
    const fraudFlag = accountFraudFlag(record);
    const freezeReason = reason;
    const suspectedFraudCard = hasSuspectedFraudCard(id);
    check("unit.co/account.freeze", {
        program,
        customerId,
        accountId: id,
        status,
        reason,
        freezeReason,
        suspectedFraudCard,
        fraudFlag,
    });

    const body = JSON.stringify({
        data: {
            type: accountActionType(record.type, "Freeze"),
            attributes: { reason, reasonText: freeze.reasonText },
        },
    });
    return toAccount(parseResource(write(`accounts/${id}/freeze`, body)), program);
}

/**
 * Unfreeze a frozen account.
 * @param accountId Unit account id.
 * @returns The account after the change.
 * @capability unit.co/account.unfreeze { program: string, customerId: string, accountId: string, status: string, fraudFlag: boolean }
 */
export function unfreezeAccount(accountId: string): Account {
    const id = requireId(accountId, "accountId");
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const status = statusOf(record);
    const fraudFlag = accountFraudFlag(record);
    check("unit.co/account.unfreeze", { program, customerId, accountId: id, status, fraudFlag });
    return toAccount(parseResource(write(`accounts/${id}/unfreeze`, undefined)), program);
}

/**
 * Close an account. Irreversible, and Unit closes the account's cards with it.
 * @param accountId Unit account id.
 * @param input Reason ("ByCustomer" or "Fraud") and, for "Fraud", the fraud reason.
 * @returns The closed account.
 * `freezeReason` is the account's real Unit freezeReason ("" when not frozen); `suspectedFraudCard`
 * is read live from the account's cards.
 * @capability unit.co/account.close { program: string, customerId: string, accountId: string, status: string, reason: string, fraudReason: string, freezeReason: string, suspectedFraudCard: boolean, fraudFlag: boolean }
 */
export function closeAccount(accountId: string, input: AccountCloseInput): Account {
    const id = requireId(accountId, "accountId");
    const close = normalizeClose(input.reason, input.fraudReason);
    const record = fetchAccount(id);
    const program = accountProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const status = statusOf(record);
    const reason = close.reason;
    const fraudReason = close.fraudReason ?? "";
    const fraudFlag = accountFraudFlag(record);
    const freezeReason = accountFreezeReason(record);
    const suspectedFraudCard = hasSuspectedFraudCard(id);
    check("unit.co/account.close", {
        program,
        customerId,
        accountId: id,
        status,
        reason,
        fraudReason,
        freezeReason,
        suspectedFraudCard,
        fraudFlag,
    });

    const body = JSON.stringify({
        data: {
            type: accountActionType(record.type, "Close"),
            attributes: { reason, fraudReason: close.fraudReason },
        },
    });
    return toAccount(parseResource(write(`accounts/${id}/close`, body)), program);
}

// ---------------------------------------------------------------------------
// Transactions.
// ---------------------------------------------------------------------------

/**
 * List the program's transactions, newest first.
 * @param program The client program.
 * @param options Customer, account or card to narrow to, and paging.
 * @returns One page of transactions.
 * @capability unit.co/transactions.list { program: string, customerId: string, accountId: string, cardId: string }
 */
export function listTransactions(program: string, options?: CardActivityListOptions): Page<Transaction> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const cardId = optionalId(options?.cardId, "cardId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/transactions.list", { program: wanted, customerId, accountId, cardId });

    const query = listQuery(page, { customerId, accountId, cardId, sort: "-createdAt" });
    const records = parseList(read("transactions?" + query));
    const owners = new Map<string, string>();
    const items: Transaction[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, cardId) && ownerProgram(record, owners) === wanted) {
            items.push(toTransaction(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one transaction of an account.
 * @param accountId The account the transaction belongs to.
 * @param transactionId Unit transaction id.
 * @returns The transaction.
 * @capability unit.co/transactions.get { program: string, customerId: string, accountId: string, amount: number, direction: string }
 */
export function getTransaction(accountId: string, transactionId: string): Transaction {
    const account = requireId(accountId, "accountId");
    const id = requireId(transactionId, "transactionId");
    const record = parseResource(read(`accounts/${account}/transactions/${id}`));
    requireSame(accountIdOf(record), account, "transaction does not belong to this account");
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const amount = dollars(requireAmount(record));
    const direction = record.attributes?.direction ?? "";
    check("unit.co/transactions.get", { program, customerId, accountId: account, amount, direction });
    return toTransaction(record, program);
}

// ---------------------------------------------------------------------------
// Cards.
// ---------------------------------------------------------------------------

/**
 * List the program's cards.
 * @param program The client program.
 * @param options Customer or account to narrow to, and paging.
 * @returns One page of cards.
 * @capability unit.co/cards.list { program: string, customerId: string, accountId: string }
 */
export function listCards(program: string, options?: AccountListOptions): Page<Card> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/cards.list", { program: wanted, customerId, accountId });

    const records = parseList(read("cards?" + listQuery(page, { customerId, accountId })));
    const owners = new Map<string, string>();
    const items: Card[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toCard(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one card.
 * @param cardId Unit card id.
 * @returns The card.
 * @capability unit.co/cards.get { program: string, customerId: string, accountId: string, cardId: string, status: string, fraudFlag: boolean }
 */
export function getCard(cardId: string): Card {
    const id = requireId(cardId, "cardId");
    const record = fetchCard(id);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const fraudFlag = hasOpenFraudCase(record);
    check("unit.co/cards.get", { program, customerId, accountId, cardId: id, status, fraudFlag });
    return toCard(record, program);
}

/**
 * Freeze a card. Reversible with `unfreezeCard`.
 * @param cardId Unit card id.
 * @param reason Optional free-text reason stored by Unit.
 * @returns The card after the freeze.
 * @capability unit.co/card.freeze { program: string, customerId: string, accountId: string, cardId: string, status: string, reason: string, fraudFlag: boolean }
 */
export function freezeCard(cardId: string, reason?: string): Card {
    const id = requireId(cardId, "cardId");
    const why = (reason ?? "").trim();
    const record = fetchCard(id);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const fraudFlag = hasOpenFraudCase(record);
    check("unit.co/card.freeze", { program, customerId, accountId, cardId: id, status, reason: why, fraudFlag });

    const body =
        why === ""
            ? undefined
            : JSON.stringify({ data: { type: "freezeCard", attributes: { reason: why } } });
    return toCard(parseResource(write(`cards/${id}/freeze`, body)), program);
}

/**
 * Unfreeze a frozen card.
 * @param cardId Unit card id.
 * @returns The card after the change.
 * @capability unit.co/card.unfreeze { program: string, customerId: string, accountId: string, cardId: string, status: string, fraudFlag: boolean }
 */
export function unfreezeCard(cardId: string): Card {
    const id = requireId(cardId, "cardId");
    const record = fetchCard(id);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const fraudFlag = hasOpenFraudCase(record);
    check("unit.co/card.unfreeze", { program, customerId, accountId, cardId: id, status, fraudFlag });
    return toCard(parseResource(write(`cards/${id}/unfreeze`, undefined)), program);
}

/**
 * Close a card permanently. Irreversible.
 * @param cardId Unit card id.
 * @returns The closed card.
 * @capability unit.co/card.close { program: string, customerId: string, accountId: string, cardId: string, status: string, fraudFlag: boolean }
 */
export function closeCard(cardId: string): Card {
    const id = requireId(cardId, "cardId");
    const record = fetchCard(id);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const fraudFlag = hasOpenFraudCase(record);
    check("unit.co/card.close", { program, customerId, accountId, cardId: id, status, fraudFlag });
    return toCard(parseResource(write(`cards/${id}/close`, undefined)), program);
}

// ---------------------------------------------------------------------------
// Authorizations and authorization requests.
// ---------------------------------------------------------------------------

/**
 * List the program's card authorizations.
 * @param program The client program.
 * @param options Customer, account or card to narrow to, and paging.
 * @returns One page of authorizations.
 * @capability unit.co/authorizations.list { program: string, customerId: string, accountId: string, cardId: string }
 */
export function listAuthorizations(program: string, options?: CardActivityListOptions): Page<Authorization> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const cardId = optionalId(options?.cardId, "cardId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/authorizations.list", { program: wanted, customerId, accountId, cardId });

    const records = parseList(read("authorizations?" + listQuery(page, { customerId, accountId, cardId })));
    const owners = new Map<string, string>();
    const items: Authorization[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, cardId) && ownerProgram(record, owners) === wanted) {
            items.push(toAuthorization(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one card authorization.
 * @param authorizationId Unit authorization id.
 * @returns The authorization.
 * @capability unit.co/authorizations.get { program: string, customerId: string, accountId: string, cardId: string, status: string, amount: number, merchantName: string, merchantCategory: string }
 */
export function getAuthorization(authorizationId: string): Authorization {
    const id = requireId(authorizationId, "authorizationId");
    const record = parseResource(read(`authorizations/${id}`));
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const cardId = cardIdOf(record);
    const status = statusOf(record);
    const amount = dollars(requireAmount(record));
    const merchantName = record.attributes?.merchant?.name ?? "";
    const merchantCategory = record.attributes?.merchant?.category ?? "";
    check("unit.co/authorizations.get", {
        program,
        customerId,
        accountId,
        cardId,
        status,
        amount,
        merchantName,
        merchantCategory,
    });
    return toAuthorization(record, program);
}

/**
 * List the program's authorization requests.
 * @param program The client program.
 * @param options Customer or account to narrow to, and paging.
 * @returns One page of authorization requests.
 * @capability unit.co/authorizationRequests.list { program: string, customerId: string, accountId: string }
 */
export function listAuthorizationRequests(
    program: string,
    options?: AccountListOptions,
): Page<AuthorizationRequest> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/authorizationRequests.list", { program: wanted, customerId, accountId });

    const records = parseList(read("authorization-requests?" + listQuery(page, { customerId, accountId })));
    const owners = new Map<string, string>();
    const items: AuthorizationRequest[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toAuthorizationRequest(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one authorization request.
 * @param requestId Unit authorization request id.
 * @returns The authorization request.
 * @capability unit.co/authorizationRequests.get { program: string, customerId: string, accountId: string, cardId: string, status: string, amount: number, merchantName: string, merchantCategory: string }
 */
export function getAuthorizationRequest(requestId: string): AuthorizationRequest {
    const id = requireId(requestId, "requestId");
    const record = fetchAuthorizationRequest(id);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const cardId = cardIdOf(record);
    const status = statusOf(record);
    const amount = dollars(requireAmount(record));
    const merchantName = record.attributes?.merchant?.name ?? "";
    const merchantCategory = record.attributes?.merchant?.category ?? "";
    check("unit.co/authorizationRequests.get", {
        program,
        customerId,
        accountId,
        cardId,
        status,
        amount,
        merchantName,
        merchantCategory,
    });
    return toAuthorizationRequest(record, program);
}

/**
 * Approve a pending authorization request, in full or (where Unit allows it) in part.
 * @param requestId Unit authorization request id.
 * @param amountCents A smaller amount to approve; the full requested amount when omitted.
 * @returns The authorization request after approval.
 * @capability unit.co/authorizationRequest.approve { program: string, customerId: string, accountId: string, cardId: string, status: string, amount: number, merchantName: string, merchantCategory: string }
 */
export function approveAuthorizationRequest(requestId: string, amountCents?: number): AuthorizationRequest {
    const id = requireId(requestId, "requestId");
    const partial = amountCents === undefined ? undefined : requireCents(amountCents);
    const record = fetchAuthorizationRequest(id);
    const requested = requireAmount(record);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const cardId = cardIdOf(record);
    const status = statusOf(record);
    const amount = dollars(partial ?? requested);
    const merchantName = record.attributes?.merchant?.name ?? "";
    const merchantCategory = record.attributes?.merchant?.category ?? "";
    check("unit.co/authorizationRequest.approve", {
        program,
        customerId,
        accountId,
        cardId,
        status,
        amount,
        merchantName,
        merchantCategory,
    });

    // After check(): these errors describe the record, which only a permitted caller may learn.
    if (partial !== undefined) {
        if (!(record.attributes?.partialApprovalAllowed ?? false)) {
            throw new Error("this authorization request does not allow partial approval");
        }
        if (partial > requested) {
            throw new RangeError("amountCents is more than the requested amount");
        }
    }

    const body = JSON.stringify({
        data: { type: "approveAuthorizationRequest", attributes: { amount: partial } },
    });
    return toAuthorizationRequest(
        parseResource(write(`authorization-requests/${id}/approve`, body)),
        program,
    );
}

/**
 * Decline a pending authorization request.
 * @param requestId Unit authorization request id.
 * @param reason Unit decline reason, such as "DoNotHonor" (the default) or "RestrictedCard".
 * @returns The authorization request after the decline.
 * @capability unit.co/authorizationRequest.decline { program: string, customerId: string, accountId: string, cardId: string, status: string, amount: number, merchantName: string, merchantCategory: string, reason: string }
 */
export function declineAuthorizationRequest(requestId: string, reason?: string): AuthorizationRequest {
    const id = requireId(requestId, "requestId");
    const why = declineReason(reason);
    const record = fetchAuthorizationRequest(id);
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const cardId = cardIdOf(record);
    const status = statusOf(record);
    const amount = dollars(requireAmount(record));
    const merchantName = record.attributes?.merchant?.name ?? "";
    const merchantCategory = record.attributes?.merchant?.category ?? "";
    check("unit.co/authorizationRequest.decline", {
        program,
        customerId,
        accountId,
        cardId,
        status,
        amount,
        merchantName,
        merchantCategory,
        reason: why,
    });

    const body = JSON.stringify({
        data: { type: "declineAuthorizationRequest", attributes: { reason: why } },
    });
    return toAuthorizationRequest(
        parseResource(write(`authorization-requests/${id}/decline`, body)),
        program,
    );
}

// ---------------------------------------------------------------------------
// Events, disputes, check deposits, counterparties.
// ---------------------------------------------------------------------------

/**
 * List the program's events. Events that cannot be tied to a customer or account are left out.
 * @param program The client program.
 * @param options Customer to narrow to, and paging.
 * @returns One page of events.
 * @capability unit.co/events.list { program: string, customerId: string }
 */
export function listEvents(program: string, options?: CustomerListOptions): Page<UnitEvent> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/events.list", { program: wanted, customerId });

    const records = parseList(read("events?" + listQuery(page, {})));
    const owners = new Map<string, string>();
    const items: UnitEvent[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, "", "") && ownerProgram(record, owners) === wanted) {
            items.push(toEvent(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one event.
 * @param eventId Unit event id.
 * @returns The event.
 * @capability unit.co/events.get { program: string, customerId: string, accountId: string }
 */
export function getEvent(eventId: string): UnitEvent {
    const id = requireId(eventId, "eventId");
    const record = parseResource(read(`events/${id}`));
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    check("unit.co/events.get", { program, customerId, accountId });
    return toEvent(record, program);
}

/**
 * List the program's disputes.
 * @param program The client program.
 * @param options Customer to narrow to, and paging.
 * @returns One page of disputes.
 * @capability unit.co/disputes.list { program: string, customerId: string }
 */
export function listDisputes(program: string, options?: CustomerListOptions): Page<Dispute> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/disputes.list", { program: wanted, customerId });

    const records = parseList(read("disputes?" + listQuery(page, {})));
    const owners = new Map<string, string>();
    const items: Dispute[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, "", "") && ownerProgram(record, owners) === wanted) {
            items.push(toDispute(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one dispute.
 * @param disputeId Unit dispute id.
 * @returns The dispute.
 * @capability unit.co/disputes.get { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function getDispute(disputeId: string): Dispute {
    const id = requireId(disputeId, "disputeId");
    const record = parseResource(read(`disputes/${id}`));
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const amount = dollars(requireAmount(record));
    check("unit.co/disputes.get", { program, customerId, accountId, status, amount });
    return toDispute(record, program);
}

/**
 * List the program's check deposits.
 * @param program The client program.
 * @param options Customer or account to narrow to, and paging.
 * @returns One page of check deposits.
 * @capability unit.co/checkDeposits.list { program: string, customerId: string, accountId: string }
 */
export function listCheckDeposits(program: string, options?: AccountListOptions): Page<CheckDeposit> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/checkDeposits.list", { program: wanted, customerId, accountId });

    const records = parseList(read("check-deposits?" + listQuery(page, { customerId, accountId })));
    const owners = new Map<string, string>();
    const items: CheckDeposit[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toCheckDeposit(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one check deposit.
 * @param checkDepositId Unit check deposit id.
 * @returns The check deposit.
 * @capability unit.co/checkDeposits.get { program: string, customerId: string, accountId: string, status: string, amount: number }
 */
export function getCheckDeposit(checkDepositId: string): CheckDeposit {
    const id = requireId(checkDepositId, "checkDepositId");
    const record = parseResource(read(`check-deposits/${id}`));
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const amount = dollars(requireAmount(record));
    check("unit.co/checkDeposits.get", { program, customerId, accountId, status, amount });
    return toCheckDeposit(record, program);
}

/**
 * List the program's external counterparties.
 * @param program The client program.
 * @param options Customer to narrow to, and paging.
 * @returns One page of counterparties.
 * @capability unit.co/counterparties.list { program: string, customerId: string }
 */
export function listCounterparties(program: string, options?: CustomerListOptions): Page<Counterparty> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/counterparties.list", { program: wanted, customerId });

    const records = parseList(read("counterparties?" + listQuery(page, { customerId })));
    const owners = new Map<string, string>();
    const items: Counterparty[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, "", "") && ownerProgram(record, owners) === wanted) {
            items.push(toCounterparty(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

// ---------------------------------------------------------------------------
// Payments.
// ---------------------------------------------------------------------------

/**
 * List the payments originated by the program's customers.
 * @param program The client program.
 * @param options Customer or account to narrow to, and paging.
 * @returns One page of payments.
 * @capability unit.co/payments.list { program: string, customerId: string, accountId: string }
 */
export function listPayments(program: string, options?: AccountListOptions): Page<Payment> {
    const wanted = requireProgram(program);
    const customerId = optionalId(options?.customerId, "customerId");
    const accountId = optionalId(options?.accountId, "accountId");
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/payments.list", { program: wanted, customerId, accountId });

    const records = parseList(read("payments?" + listQuery(page, { customerId, accountId })));
    const owners = new Map<string, string>();
    const items: Payment[] = [];
    for (const record of records) {
        if (matchesIds(record, customerId, accountId, "") && ownerProgram(record, owners) === wanted) {
            items.push(toPayment(record, wanted));
        }
    }
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one payment.
 * @param paymentId Unit payment id.
 * @returns The payment.
 * @capability unit.co/payments.get { program: string, customerId: string, accountId: string, status: string, amount: number, direction: string }
 */
export function getPayment(paymentId: string): Payment {
    const id = requireId(paymentId, "paymentId");
    const record = parseResource(read(`payments/${id}`));
    const program = ownerProgram(record, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(record));
    const accountId = accountIdOf(record);
    const status = statusOf(record);
    const amount = dollars(requireAmount(record));
    const direction = record.attributes?.direction ?? "";
    check("unit.co/payments.get", { program, customerId, accountId, status, amount, direction });
    return toPayment(record, program);
}

/**
 * Move money between two Unit accounts (a book payment).
 * `program`, `customerId`, `accountId` and `status` describe the paying account;
 * the `counterparty*` fields describe the receiving one.
 * @param input Accounts, amount in cents, description and optional idempotency key.
 * @returns The payment as Unit created it; read `status`, which may be "Rejected".
 * @capability unit.co/payment.createBook { program: string, customerId: string, accountId: string, status: string, counterpartyAccountId: string, counterpartyCustomerId: string, counterpartyProgram: string, amount: number }
 */
export function createBookPayment(input: BookPaymentInput): Payment {
    const accountId = requireId(input.fromAccountId, "fromAccountId");
    const counterpartyAccountId = requireId(input.toAccountId, "toAccountId");
    const amountCents = requireCents(input.amountCents);
    const description = requireText(input.description, "description", 80);
    const idempotencyKey = input.idempotencyKey;
    if (accountId === counterpartyAccountId) {
        throw new RangeError("fromAccountId and toAccountId must differ");
    }
    const source = fetchAccount(accountId);
    const destination = fetchAccount(counterpartyAccountId);
    const owners = new Map<string, string>();
    const program = accountProgram(source, owners);
    const customerId = soleCustomerId(customerIdsOf(source));
    const status = statusOf(source);
    const counterpartyProgram = accountProgram(destination, owners);
    const counterpartyCustomerId = soleCustomerId(customerIdsOf(destination));
    const amount = dollars(amountCents);
    check("unit.co/payment.createBook", {
        program,
        customerId,
        accountId,
        status,
        counterpartyAccountId,
        counterpartyCustomerId,
        counterpartyProgram,
        amount,
    });

    const body = JSON.stringify({
        data: {
            type: "bookPayment",
            attributes: { amount: amountCents, description, idempotencyKey },
            relationships: {
                account: { data: { type: source.type, id: accountId } },
                counterpartyAccount: { data: { type: destination.type, id: counterpartyAccountId } },
            },
        },
    });
    return toPayment(parseResource(write("payments", body)), program);
}

/**
 * Create an outgoing wire from a deposit account to an external beneficiary
 * (`POST /payments`, type `wirePayment`). Meant for the seeder: Unit's bank partner may
 * approve the wire (`Pending`), reject it, or route it to manual review (`PendingReview`).
 * `program`, `customerId`, `accountId` and `status` in the check are read from the live
 * paying account and its customer; the `counterparty*` fields are the beneficiary as sent.
 * The wire is tagged with the owning customer's program.
 * @param input Paying account, amount in cents, description, beneficiary, optional idempotency key and tags.
 * @returns The wire payment as Unit created it, beneficiary included; read `status`.
 * @capability unit.co/payment.createWire { program: string, customerId: string, accountId: string, status: string, amount: number, amountCents: number, counterpartyName: string, counterpartyRoutingNumber: string, counterpartyAccountNumber: string }
 */
export function createWirePayment(input: WirePaymentInput): Payment {
    const wire = normalizeWirePayment(input);
    const account = fetchAccount(wire.accountId);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const status = statusOf(account);
    check("unit.co/payment.createWire", {
        program,
        customerId,
        accountId: wire.accountId,
        status,
        amount: dollars(wire.amountCents),
        amountCents: wire.amountCents,
        counterpartyName: wire.counterparty.name,
        counterpartyRoutingNumber: wire.counterparty.routingNumber,
        counterpartyAccountNumber: wire.counterparty.accountNumber,
    });
    return toPayment(parseResource(write("payments", wirePaymentBody(wire, account.type, program))), program);
}

// ---------------------------------------------------------------------------
// Sandbox seeding: creates and simulations, for making made-up demo data.
// ---------------------------------------------------------------------------

/**
 * Sandbox seeding: submit an individual application tagged with a program. Unit's sandbox
 * approves most applications at once, creating a customer that inherits the tag.
 * @param input A made-up person; see `IndividualApplicationInput`.
 * @returns The application, with `customerId` once there is a customer.
 * @capability unit.co/applications.createIndividual { program: string }
 */
export function createIndividualApplication(input: IndividualApplicationInput): Application {
    const program = requireProgram(input.program);
    const tags: Record<string, string> = { program };
    const body = JSON.stringify({
        data: {
            type: "individualApplication",
            attributes: {
                fullName: { first: input.firstName, last: input.lastName },
                email: input.email,
                phone: { countryCode: input.phoneCountryCode, number: input.phoneNumber },
                address: {
                    street: input.street,
                    city: input.city,
                    state: input.state,
                    postalCode: input.postalCode,
                    country: input.country,
                },
                dateOfBirth: input.dateOfBirth,
                ssn: input.ssn,
                occupation: input.occupation,
                tags,
                idempotencyKey: input.idempotencyKey,
            },
        },
    });
    check("unit.co/applications.createIndividual", { program });

    const record = parseResource(write("applications", body));
    return {
        id: record.id,
        status: statusOf(record),
        customerId: soleCustomerId(customerIdsOf(record)),
        program,
    };
}

/**
 * Sandbox seeding: two individual applications for the same person in the same program, so the
 * Applications desk's `isDuplicate` is true for them. Both carry the same email, which is what Unit's
 * live records are compared by (see `isDuplicateApplication` in applications.ts: same program tag and
 * same email, SSN or EIN). The second is created after the first, with a different application id. After
 * creating them, both are read back from Unit and run through that same `isDuplicateApplication` rule.
 * `isDuplicate` is true for BOTH (the rule is symmetric); the desk cancels the second.
 * Each creation is also checked as `unit.co/applications.createIndividual`.
 * Whether Unit's sandbox refuses a second application with the same SSN is UNVERIFIED: pass `secondSsn`
 * (for example a different reserved SSN) to avoid depending on it. Use `applicationInputFor` for `input`
 * to land in a status the desk can cancel (`PendingReview` or `AwaitingDocuments`).
 * @param input A made-up person; see `IndividualApplicationInput`.
 * @param secondSsn Optional different SSN for the second application, nine digits.
 * @returns Both applications, and whether the live records make them duplicates.
 * @throws Error when Unit returns the same id twice or the live records do not agree they are duplicates.
 * @capability unit.co/sandbox.duplicateApplicationPair { program: string }
 */
export function seedDuplicateApplicationPair(
    input: IndividualApplicationInput,
    secondSsn?: string,
): DuplicateApplicationPair {
    const program = requireProgram(input.program);
    if (input.email.trim() === "") {
        throw new RangeError("email is required: duplicates are found by email");
    }
    if (secondSsn !== undefined && !/^\d{9}$/.test(secondSsn)) {
        throw new RangeError("secondSsn must be nine digits");
    }
    check("unit.co/sandbox.duplicateApplicationPair", { program });
    const first = createIndividualApplication(input);
    const second = createIndividualApplication(
        copyApplicationInput(
            input,
            secondSsn ?? input.ssn,
            input.idempotencyKey === undefined ? undefined : input.idempotencyKey + "-2",
        ),
    );
    if (first.id === second.id) {
        throw new Error("Unit returned the same application twice; the pair is not distinct");
    }
    const firstLive = parseApplication(read("applications/" + requireId(first.id, "application id"))).data;
    const secondLive = parseApplication(read("applications/" + requireId(second.id, "application id"))).data;
    const isDuplicate = duplicatePairMatches(firstLive, secondLive, program);
    if (!isDuplicate) {
        throw new Error("the live records of the two applications do not match as duplicates (program tag or email)");
    }
    return { first, second, isDuplicate };
}

/**
 * Sandbox seeding: open a deposit account for a customer. The account is tagged with the
 * customer's program.
 * @param customerId Unit customer id.
 * @param options Deposit product, fraud-case tag and idempotency key.
 * @returns The new account.
 * @capability unit.co/accounts.createDeposit { program: string, customerId: string, fraudFlag: boolean }
 */
export function createDepositAccount(customerId: string, options?: DepositAccountOptions): Account {
    const id = requireId(customerId, "customerId");
    const depositProduct = options?.depositProduct ?? "checking";
    const idempotencyKey = options?.idempotencyKey;
    const fraudFlag = options?.openFraudCase ?? false;
    const program = programTagOf(fetchCustomer(id));
    const tags = ownedTags(program, fraudFlag);
    check("unit.co/accounts.createDeposit", { program, customerId: id, fraudFlag });

    const body = JSON.stringify({
        data: {
            type: "depositAccount",
            attributes: { depositProduct, tags, idempotencyKey },
            relationships: { customer: { data: { type: "customer", id } } },
        },
    });
    return toAccount(parseResource(write("accounts", body)), program);
}

/**
 * Sandbox seeding: issue a virtual debit card on an individual's deposit account. The card
 * is tagged with the owner's program.
 * @param accountId Unit account id.
 * @param options Fraud-case tag and idempotency key.
 * @returns The new card.
 * @capability unit.co/cards.createIndividualVirtualDebit { program: string, customerId: string, accountId: string, status: string, fraudFlag: boolean }
 */
export function createIndividualVirtualDebitCard(accountId: string, options?: VirtualCardOptions): Card {
    const id = requireId(accountId, "accountId");
    const idempotencyKey = options?.idempotencyKey;
    const fraudFlag = options?.openFraudCase ?? false;
    const account = fetchAccount(id);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const status = statusOf(account);
    const tags = ownedTags(program, fraudFlag);
    check("unit.co/cards.createIndividualVirtualDebit", {
        program,
        customerId,
        accountId: id,
        status,
        fraudFlag,
    });

    const body = JSON.stringify({
        data: {
            type: "individualVirtualDebitCard",
            attributes: { tags, idempotencyKey },
            relationships: { account: { data: { type: account.type, id } } },
        },
    });
    return toCard(parseResource(write("cards", body)), program);
}

/**
 * Sandbox seeding: simulate an incoming ACH credit and complete it, so the funds are on the
 * account. Two requests; if the second fails the payment stays "Pending".
 * @param accountId Account to fund.
 * @param input Amount in cents, and optional company name and description.
 * @returns The received payment after completion.
 * @capability unit.co/sandbox.receiveAch { program: string, customerId: string, accountId: string, amount: number, direction: string }
 */
export function receiveSandboxAch(accountId: string, input: SandboxAchInput): ReceivedPayment {
    const id = requireId(accountId, "accountId");
    const amountCents = requireCents(input.amountCents);
    const companyName = requireText(input.companyName ?? "Sandbox Seed", "companyName", 16);
    const description = requireText(input.description ?? "Seed ACH", "description", 10);
    const account = fetchAccount(id);
    const program = accountProgram(account, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(account));
    const amount = dollars(amountCents);
    check("unit.co/sandbox.receiveAch", {
        program,
        customerId,
        accountId: id,
        amount,
        direction: "Credit",
    });

    const completionDate = Temporal.Now.plainDateISO("UTC").toString();
    const body = JSON.stringify({
        data: {
            type: "achReceivedPayment",
            attributes: { amount: amountCents, description, companyName, completionDate },
            relationships: { account: { data: { type: account.type, id } } },
        },
    });
    const created = parseResource(write("sandbox/received-payments", body));
    const paymentId = requireId(created.id, "received payment id");
    const completed = parseResource(write(`sandbox/received-payments/${paymentId}/complete`, undefined));
    return { id: paymentId, status: statusOf(completed), accountId: id, amountCents };
}

/**
 * Sandbox seeding: simulate a card purchase, which posts a transaction.
 * @param cardId Card that "pays".
 * @param input Amount in cents and merchant.
 * @returns The transaction Unit created.
 * @capability unit.co/sandbox.cardPurchase { program: string, customerId: string, accountId: string, cardId: string, status: string, amount: number, direction: string, merchantName: string }
 */
export function simulateCardPurchase(cardId: string, input: SandboxCardInput): SimulationResult {
    const id = requireId(cardId, "cardId");
    const amountCents = requireCents(input.amountCents);
    const merchantName = requireText(input.merchantName, "merchantName", 100);
    const merchantType = input.merchantType;
    const merchantLocation = input.merchantLocation;
    const card = fetchCard(id);
    const program = ownerProgram(card, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(card));
    const accountId = requireId(accountIdOf(card), "the card's account id");
    const status = statusOf(card);
    const last4Digits = requireLast4(card);
    const amount = dollars(amountCents);
    check("unit.co/sandbox.cardPurchase", {
        program,
        customerId,
        accountId,
        cardId: id,
        status,
        amount,
        direction: "Debit",
        merchantName,
    });

    const body = JSON.stringify({
        data: {
            type: "purchaseTransaction",
            attributes: {
                amount: amountCents,
                direction: "Debit",
                merchantName,
                merchantType,
                merchantLocation,
                last4Digits,
                recurring: false,
            },
            relationships: { account: { data: { type: "depositAccount", id: accountId } } },
        },
    });
    const created = parseResource(write("sandbox/purchases", body));
    return { id: created.id, type: created.type, cardId: id, accountId, amountCents };
}

/**
 * Sandbox seeding: simulate a card authorization (a hold, before any transaction).
 * @param cardId Card that "pays".
 * @param input Amount in cents and merchant.
 * @returns The authorization Unit created.
 * @capability unit.co/sandbox.cardAuthorization { program: string, customerId: string, accountId: string, cardId: string, status: string, amount: number, direction: string, merchantName: string }
 */
export function simulateCardAuthorization(cardId: string, input: SandboxCardInput): SimulationResult {
    const id = requireId(cardId, "cardId");
    const amountCents = requireCents(input.amountCents);
    const merchantName = requireText(input.merchantName, "merchantName", 100);
    const merchantType = input.merchantType;
    const merchantLocation = input.merchantLocation;
    const card = fetchCard(id);
    const program = ownerProgram(card, new Map<string, string>());
    const customerId = soleCustomerId(customerIdsOf(card));
    const accountId = requireId(accountIdOf(card), "the card's account id");
    const status = statusOf(card);
    const cardLast4Digits = requireLast4(card);
    const amount = dollars(amountCents);
    check("unit.co/sandbox.cardAuthorization", {
        program,
        customerId,
        accountId,
        cardId: id,
        status,
        amount,
        direction: "Debit",
        merchantName,
    });

    const body = JSON.stringify({
        data: {
            type: "authorization",
            attributes: {
                amount: amountCents,
                cardLast4Digits,
                merchantName,
                merchantType,
                merchantLocation,
                recurring: false,
            },
            relationships: { account: { data: { type: "depositAccount", id: accountId } } },
        },
    });
    const created = parseResource(write("sandbox/authorizations", body));
    return { id: created.id, type: created.type, cardId: id, accountId, amountCents };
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
 * Throw unless two ids are equal.
 * @param actual What Unit returned.
 * @param expected What was asked for.
 * @param message Error message.
 */
function requireSame(actual: string, expected: string, message: string): void {
    if (actual !== expected) {
        throw new Error(message);
    }
}

/**
 * Fetch a record and refuse a response about a different one.
 * @param path Collection path ending in a slash.
 * @param id Validated record id.
 * @returns The record.
 */
function fetchById(path: string, id: string): Resource {
    const record = parseResource(read(path + id));
    requireSame(record.id, id, "Unit returned a different record than requested");
    return record;
}

/**
 * Fetch a customer.
 * @param id Validated id.
 * @returns The record.
 */
function fetchCustomer(id: string): Resource {
    return fetchById("customers/", id);
}

/**
 * Fetch an account.
 * @param id Validated id.
 * @returns The record.
 */
function fetchAccount(id: string): Resource {
    return fetchById("accounts/", id);
}

/**
 * Fetch a card.
 * @param id Validated id.
 * @returns The record.
 */
function fetchCard(id: string): Resource {
    return fetchById("cards/", id);
}

/**
 * Fetch an authorization request.
 * @param id Validated id.
 * @returns The record.
 */
function fetchAuthorizationRequest(id: string): Resource {
    return fetchById("authorization-requests/", id);
}

/**
 * Whether any card of an account has status SuspectedFraud, read live (first 100 cards).
 * @param accountId Validated account id.
 * @returns True when one does.
 */
function hasSuspectedFraudCard(accountId: string): boolean {
    const page = pageRequest(100, 0);
    const records = parseList(read("cards?" + listQuery(page, { accountId })));
    const cards: Resource[] = [];
    for (const record of records) {
        if (matchesIds(record, "", accountId, "")) {
            cards.push(record);
        }
    }
    return anySuspectedFraudCard(cards);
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
 * The card digits the sandbox simulations identify a card by.
 * @param card A card record.
 * @returns The last four digits.
 */
function requireLast4(card: Resource): string {
    const digits = card.attributes?.last4Digits;
    if (!digits) {
        throw new Error("Unit returned a card without its last four digits");
    }
    return digits;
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
            program = programTagOf(fetchCustomer(requireId(id, "customer id")));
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
function accountProgram(account: Resource, cache: Map<string, string>): string {
    const ids = customerIdsOf(account);
    return ids.length > 0 ? customersProgram(ids, cache) : programTagOf(account);
}

/**
 * The program owning any other record: through its customers, else through its account.
 * @param record The record.
 * @param cache Programs already read, by customer id.
 * @returns The program, or "".
 */
function ownerProgram(record: Resource, cache: Map<string, string>): string {
    const ids = customerIdsOf(record);
    if (ids.length > 0) {
        return customersProgram(ids, cache);
    }
    const accountId = accountIdOf(record);
    if (accountId === "") {
        return "";
    }
    return accountProgram(fetchAccount(requireId(accountId, "account id")), cache);
}

export {
    checkInterchange,
    getInterestTerms,
    getInterestTotal,
    getRevenueAccount,
    listReserveAccounts,
    listRevenueAccounts,
    listRevenueTransactions,
} from "./revenue";
export {
    AccountKind,
    InterchangeReport,
    InterchangeSummary,
    InterchangeTable,
    InterchangeTier,
    InterestPeriod,
    InterestTerms,
    InterestTotal,
    RevenueAccount,
    RevenueTransaction,
    RevenueTransactionOptions,
} from "./types";
// Applications desk: operations live in src/applications.ts.
export {
    approveSandboxApplication,
    approveSandboxDocument,
    cancelApplication,
    createBusinessApplication,
    denySandboxApplication,
    downloadApplicationDocument,
    getApplication,
    listApplicationDocuments,
    listApplications,
    rejectSandboxDocument,
    updateBeneficialOwner,
    uploadApplicationDocument,
} from "./applications";
export {
    ApplicationAddress,
    ApplicationContact,
    ApplicationDocumentDownload,
    ApplicationDocumentRecord,
    ApplicationDocumentUpload,
    ApplicationFullName,
    ApplicationListOptions,
    ApplicationOfficer,
    ApplicationPerson,
    ApplicationPhone,
    ApplicationRecord,
    BeneficialOwnerUpdateInput,
    BusinessApplicationInput,
    DocumentRejectInput,
} from "./types";

// Sandbox seeders for the Unit desks live in seed.ts.
export {
    advanceSandboxCheckPayment,
    applicationInputFor,
    approveSandboxCheckDeposit,
    approveSandboxWire,
    clearSandboxCheckDeposit,
    completeSandboxReceivedAch,
    createSandboxCheckPayment,
    createSandboxReceivedAch,
    markCardSuspectedFraud,
    receiveSandboxWire,
    returnSandboxCheckDeposit,
    setInterchange,
    transmitSandboxCheckDeposit,
    transmitSandboxWire,
} from "./seed";
export {
    ApplicationOutcome,
    CheckPaymentStep,
    SandboxMoneyInput,
    SandboxReceivedAchInput,
    SeedResult,
} from "./types";

// Payment review, cancels, returns and stop payments (src/payments-review.ts).
export { approveCheckPaymentVerification, cancelCheckDeposit, cancelCheckPayment, cancelWirePayment, createStopPayment, disableStopPayment, getCheckPayment, getReceivedPayment, getStopPayment, listCheckPayments, listReceivedPayments, listStopPayments, returnCheckPayment, returnReceivedAchPayment } from "./payments-review";
export { AchReturn, CheckPayment, CheckPaymentPayee, CheckPaymentListOptions, ReceivedAchPayment, ReceivedPaymentListOptions, StopPayment, StopPaymentInput, StopPaymentListOptions } from "./types";
