// Applications desk for Unit's sandbox API: applications, their documents, cancel,
// beneficial-owner update, business-application seeding and the sandbox
// approve/deny simulations. Same rules as src/lib.ts: every operation asks the
// blueprint with `check()` before it returns data or changes anything, with facts read
// from the live records (never taken from the caller).
//
// Endpoints (docs: https://unit.co/docs/api/applications/api.md,
// https://unit.co/docs/api/application-documents/api.md and
// https://unit.co/docs/api/applications/simulations.md):
//   GET  applications, GET applications/{id}          GET applications/{id}/documents
//   PUT  applications/{id}/documents/{docId}          GET applications/{id}/documents/{docId}/download
//   POST applications/{id}/cancel                     PATCH beneficial-owner/{id}
//   POST applications (businessApplication)
//   POST sandbox/applications/{id}/approve | deny
//   POST sandbox/applications/{id}/documents/{docId}/approve | reject
//
// This file has its own request helpers (a copy of lib.ts's) so that lib.ts can re-export
// it without an import cycle. Sandbox host only; the token is never returned or printed.
//
// UNVERIFIED (not in the docs digest, nothing here has run against the live sandbox):
//   - the cancel call (`POST applications/{id}/cancel`, body type `applicationCancel`) and the
//     beneficial-owner update (`PATCH beneficial-owner/{id}`, body type `beneficialOwner`): the
//     digest ends before both, so their path, verb and body could not be checked against it,
//   - the exact `submilli:http` put/patch signatures (assumed to mirror `post(url, body, headers)`),
//   - how a binary body travels as a string (upload and download),
//   - the document attribute names (`documentType`, `reason`, `reasonCode`) and the
//     "Required" document status,
//   - the shapes of `evaluationFlags` and `decisionReasonCodes` (passed through as JSON text),
//   - the officer, contact and beneficial-owner shapes and the sandbox deny/reject bodies.

import { get, patch, post, put, Response } from "submilli:http";
import secrets from "submilli:secrets";
import { check } from "submilli:security";
import { encodeQuery } from "submilli:url";
import {
    apiErrorMessage,
    nextOffset,
    pageRequest,
    PageRequest,
    requireId,
    requireProgram,
    requireText,
} from "./internal";
import {
    ApplicationDocumentDownload,
    ApplicationDocumentRecord,
    ApplicationDocumentUpload,
    ApplicationListOptions,
    ApplicationRecord,
    BeneficialOwnerUpdateInput,
    BusinessApplicationInput,
    DocumentRejectInput,
    Page,
} from "./types";

/** One pair of applications that look like the same applicant. */
export interface DuplicateApplicationPair {
    /** The id of the application that comes first in the records passed in. */
    firstId: string;
    /** The id of the application that comes later in the records passed in. */
    secondId: string;
    /** The program both applications belong to. */
    program: string;
    /** Why they match: "same email", "same name and date of birth" and/or "same name and phone", in that order. */
    reasons: string[];
}

// Unit's sandbox. Production is deliberately unreachable: no parameter changes this host.
const BASE = "https://api.s.unit.sh/";

/** The status of an application that is waiting for documents. */
const AWAITING_DOCUMENTS = "AwaitingDocuments";

/** The document status that means Unit is asking for the document. UNVERIFIED value. */
const DOCUMENT_REQUIRED = "Required";

/** The most pages of 100 scanned when looking for a duplicate application. */
const DUPLICATE_SCAN_PAGES = 5;

/** The biggest document Unit accepts, in bytes (20 MB). */
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

const DOCUMENT_TYPES = ["image/png", "image/jpeg", "application/pdf"];

// ---------------------------------------------------------------------------
// Wire shapes (only the fields this file reads).
// ---------------------------------------------------------------------------

/** A resource identifier. */
export interface AppRef {
    id: string;
    type?: string;
}

/** A to-one relationship. */
export interface AppToOne {
    data?: AppRef | null;
}

/** A to-many relationship. */
export interface AppToMany {
    data?: AppRef[] | null;
}

/** A person's name as Unit returns it (`fullName`). */
export interface AppFullName {
    first?: string | null;
    last?: string | null;
}

/** A phone number as Unit returns it. */
export interface AppPhone {
    countryCode?: string | null;
    number?: string | null;
}

/** A contact block on a business application. */
export interface AppContact {
    fullName?: AppFullName | null;
    email?: string | null;
    phone?: AppPhone | null;
}

/** The attributes of an application, document or beneficial owner. */
export interface AppAttributes {
    status?: string | null;
    createdAt?: string | null;
    tags?: Record<string, string> | null;
    email?: string | null;
    fullName?: AppFullName | null;
    phone?: AppPhone | null;
    dateOfBirth?: string | null;
    name?: string | null;
    ssn?: string | null;
    ein?: string | null;
    soleProprietorship?: boolean | null;
    message?: string | null;
    contact?: AppContact | null;
    evaluationFlags?: unknown;
    decisionReasonCodes?: unknown;
    documentType?: string | null;
    reason?: string | null;
    reasonCode?: string | null;
}

/** The relationships of an application. */
export interface AppRelationships {
    customer?: AppToOne | null;
    application?: AppToOne | null;
    documents?: AppToMany | null;
    beneficialOwners?: AppToMany | null;
}

/** Any application, document or beneficial-owner resource. */
export interface AppResource {
    id: string;
    type: string;
    attributes?: AppAttributes | null;
    relationships?: AppRelationships | null;
}

/** A single-application response, with its included resources. */
export interface AppDocument {
    data: AppResource;
    included?: AppResource[] | null;
}

/** A list response. */
export interface AppList {
    data: AppResource[];
}

// ---------------------------------------------------------------------------
// Pure helpers: parsing, facts, mappers, bodies. No network.
// ---------------------------------------------------------------------------

/**
 * Parse a single-application body.
 * @param body The response body.
 * @returns The document.
 */
export function parseApplication(body: string): AppDocument {
    return JSON.parse(body) as AppDocument;
}

/**
 * Parse a list body.
 * @param body The response body.
 * @returns The resources.
 */
export function parseApplications(body: string): AppResource[] {
    return (JSON.parse(body) as AppList).data;
}

/**
 * The value of `tags.program`, or "".
 * @param resource An application resource.
 * @returns The program, or "".
 */
export function applicationProgram(resource: AppResource): string {
    const tags = resource.attributes?.tags;
    if (tags === null || tags === undefined) {
        return "";
    }
    return tags["program"] ?? "";
}

/**
 * The application's status, or "".
 * @param resource An application resource.
 * @returns The status.
 */
export function applicationStatus(resource: AppResource): string {
    return resource.attributes?.status ?? "";
}

/**
 * The application type rule field: "business", "soleProprietor" or "individual".
 * @param resource An application resource.
 * @returns The type; "" for any other resource type.
 */
export function applicationTypeOf(resource: AppResource): string {
    if (resource.type === "businessApplication") {
        return "business";
    }
    if (resource.type === "individualApplication") {
        return resource.attributes?.soleProprietorship === true ? "soleProprietor" : "individual";
    }
    return "";
}

/**
 * Map a document resource.
 * @param r The wire resource.
 * @param applicationId The application it belongs to.
 * @returns The record.
 */
export function toApplicationDocument(r: AppResource, applicationId: string): ApplicationDocumentRecord {
    const a = r.attributes;
    return {
        id: r.id,
        applicationId,
        documentType: a?.documentType ?? "",
        status: a?.status ?? "",
        reasonCode: a?.reasonCode ?? "",
        reason: a?.reason ?? "",
    };
}

/**
 * The document resources among some included resources. A resource counts as a document
 * when its type contains "ocument" (Unit names it applicationDocument) and it is not an owner.
 * @param included The `included` array of a response, if any.
 * @returns The document resources.
 */
export function documentResources(included: AppResource[] | null | undefined): AppResource[] {
    const found: AppResource[] = [];
    if (included) {
        for (const r of included) {
            if (r.type.toLowerCase().includes("document")) {
                found.push(r);
            }
        }
    }
    return found;
}

/**
 * The beneficial-owner resources among some included resources.
 * @param included The `included` array of a response, if any.
 * @returns The beneficial owners.
 */
export function ownerResources(included: AppResource[] | null | undefined): AppResource[] {
    const found: AppResource[] = [];
    if (included) {
        for (const r of included) {
            if (r.type === "beneficialOwner") {
                found.push(r);
            }
        }
    }
    return found;
}

/**
 * The `documentRequested` rule field: the application is AwaitingDocuments and the document
 * (or, when `documentId` is "", any document) is one Unit is requesting.
 * @param status The application status.
 * @param documents The application's documents.
 * @param documentId One document to test, or "" for any.
 * @returns True when a requested document matches.
 */
export function isDocumentRequested(
    status: string,
    documents: ApplicationDocumentRecord[],
    documentId: string,
): boolean {
    if (status !== AWAITING_DOCUMENTS) {
        return false;
    }
    for (const doc of documents) {
        if ((documentId === "" || doc.id === documentId) && doc.status === DOCUMENT_REQUIRED) {
            return true;
        }
    }
    return false;
}

/**
 * Map an application resource.
 * @param r The wire resource.
 * @param included Its included resources, for the documents.
 * @returns The record.
 */
export function toApplicationRecord(r: AppResource, included: AppResource[] | null | undefined): ApplicationRecord {
    const a = r.attributes;
    const documents: ApplicationDocumentRecord[] = [];
    for (const doc of documentResources(included)) {
        documents.push(toApplicationDocument(doc, r.id));
    }
    // Explicit falsy test on an `unknown` JSON value: undefined, null, false, 0 and "" read as "not returned".
    const flags = a?.evaluationFlags;
    const codes = a?.decisionReasonCodes;
    const ownPhone = phoneText(a?.phone);
    return {
        id: r.id,
        type: r.type,
        applicationType: applicationTypeOf(r),
        program: applicationProgram(r),
        status: applicationStatus(r),
        customerId: r.relationships?.customer?.data?.id ?? "",
        createdAt: a?.createdAt ?? "",
        message: a?.message ?? "",
        evaluationFlags: flags !== undefined && flags !== null && flags !== false && flags !== 0 && flags !== "" ? JSON.stringify(flags) : "",
        decisionReasonCodes: codes !== undefined && codes !== null && codes !== false && codes !== 0 && codes !== "" ? JSON.stringify(codes) : "",
        documents,
        tags: a?.tags ?? {},
        applicantName: applicantNameOf(r),
        contactName: r.type === "businessApplication" ? fullNameText(a?.contact?.fullName) : "",
        email: a?.email ?? a?.contact?.email ?? "",
        phone: ownPhone !== "" ? ownPhone : phoneText(a?.contact?.phone),
        dateOfBirth: r.type === "individualApplication" ? a?.dateOfBirth ?? "" : "",
        possibleDuplicateOf: [],
    };
}

/** "First Last" from a name, trimmed; "" when neither part is returned. */
function fullNameText(name: AppFullName | null | undefined): string {
    if (name === null || name === undefined) {
        return "";
    }
    return ((name.first ?? "").trim() + " " + (name.last ?? "").trim()).trim();
}

/** "+<countryCode> <number>" from a phone; just the number when there is no country code; "" without a number. */
function phoneText(phone: AppPhone | null | undefined): string {
    if (phone === null || phone === undefined) {
        return "";
    }
    const number = (phone.number ?? "").trim();
    if (number === "") {
        return "";
    }
    const countryCode = (phone.countryCode ?? "").trim();
    return countryCode === "" ? number : "+" + countryCode + " " + number;
}

/** The business name of a business application, else the individual's "First Last". */
function applicantNameOf(r: AppResource): string {
    if (r.type === "businessApplication") {
        return (r.attributes?.name ?? "").trim();
    }
    return fullNameText(r.attributes?.fullName);
}

/**
 * The identity keys two applications are compared by: the lower-cased email (an individual's
 * `email`, or a business's `contact.email`) and the SSN or EIN as Unit returns it.
 * @param r An application resource.
 * @returns Keys such as "email:a@b.test" and "ssn:123456789"; the SSN/EIN key is left out when Unit
 *     does not return one.
 */
export function identityKeys(r: AppResource): string[] {
    const keys: string[] = [];
    const a = r.attributes;
    const email = (a?.email ?? a?.contact?.email ?? "").trim().toLowerCase();
    if (email !== "") {
        keys.push("email:" + email);
    }
    const ssn = (a?.ssn ?? "").trim();
    if (ssn !== "") {
        keys.push("ssn:" + ssn);
    }
    const ein = (a?.ein ?? "").trim();
    if (ein !== "") {
        keys.push("ein:" + ein);
    }
    return keys;
}

/**
 * The `isDuplicate` rule field. An application is a duplicate when ANOTHER application of the
 * same program (a different id, same `tags.program`) shares one identity key with it: the same
 * email (case-insensitive), the same SSN, or the same EIN. Two applications are never compared
 * across programs. SSN and EIN count only when Unit returns them on the record.
 * @param self The application.
 * @param others The program's applications (it may include `self`).
 * @returns True when another application matches.
 */
export function isDuplicateApplication(self: AppResource, others: AppResource[]): boolean {
    const mine = identityKeys(self);
    if (mine.length === 0) {
        return false;
    }
    for (const other of others) {
        if (other.id === self.id) {
            continue;
        }
        for (const key of identityKeys(other)) {
            if (mine.includes(key)) {
                return true;
            }
        }
    }
    return false;
}

/**
 * An email as compared for duplicates: trimmed and lower-cased.
 * @param value An email, or "".
 * @returns The normalized email.
 */
export function normalizeEmail(value: string): string {
    return value.trim().toLowerCase();
}

/**
 * A person or business name as compared for duplicates: trimmed, lower-cased, runs of white space
 * collapsed to one space.
 * @param value A name, or "".
 * @returns The normalized name.
 */
export function normalizeName(value: string): string {
    const lower = value.trim().toLowerCase();
    let out = "";
    let pendingSpace = false;
    for (let i = 0; i < lower.length; i++) {
        const ch = lower.slice(i, i + 1);
        if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
            pendingSpace = out !== "";
        } else {
            out += pendingSpace ? " " + ch : ch;
            pendingSpace = false;
        }
    }
    return out;
}

/**
 * A phone number as compared for duplicates: its digits only, so "+1 555-0100" and "1 5550100" match.
 * @param value A phone number, or "".
 * @returns The digits.
 */
export function normalizePhone(value: string): string {
    let out = "";
    for (let i = 0; i < value.length; i++) {
        const ch = value.slice(i, i + 1);
        if (ch >= "0" && ch <= "9") {
            out += ch;
        }
    }
    return out;
}

/**
 * Pairs of applications that look like the same applicant. Two records of the SAME program (a
 * record with no program is never paired) are a pair when they have the same email (trimmed,
 * case-insensitive), OR the same name (trimmed, case-insensitive, inner spaces collapsed) plus the
 * same date of birth or the same phone (digits only). The same name alone is never enough.
 * Empty values never match. SSN and EIN are not looked at (the records do not carry them).
 * Each unordered pair appears once, `firstId` being the earlier record; pairs come in record order.
 * @param records The applications to compare, such as one list page.
 * @returns The likely duplicate pairs.
 */
export function findLikelyDuplicates(records: ApplicationRecord[]): DuplicateApplicationPair[] {
    const emails: string[] = [];
    const names: string[] = [];
    const phones: string[] = [];
    for (const record of records) {
        emails.push(normalizeEmail(record.email));
        names.push(normalizeName(record.applicantName));
        phones.push(normalizePhone(record.phone));
    }
    const pairs: DuplicateApplicationPair[] = [];
    for (let i = 0; i < records.length; i++) {
        for (let j = i + 1; j < records.length; j++) {
            const a = records[i];
            const b = records[j];
            if (a.id === b.id || a.program === "" || a.program !== b.program) {
                continue;
            }
            const reasons: string[] = [];
            if (emails[i] !== "" && emails[i] === emails[j]) {
                reasons.push("same email");
            }
            if (names[i] !== "" && names[i] === names[j]) {
                if (a.dateOfBirth.trim() !== "" && a.dateOfBirth.trim() === b.dateOfBirth.trim()) {
                    reasons.push("same name and date of birth");
                }
                if (phones[i] !== "" && phones[i] === phones[j]) {
                    reasons.push("same name and phone");
                }
            }
            if (reasons.length > 0) {
                pairs.push({ firstId: a.id, secondId: b.id, program: a.program, reasons });
            }
        }
    }
    return pairs;
}

function addId(ids: Map<string, string[]>, key: string, value: string): void {
    const list = ids.get(key);
    if (list === undefined) {
        ids.set(key, [value]);
    } else {
        list.push(value);
    }
}

/**
 * Fill `possibleDuplicateOf` on each record with the ids of the other records it is a likely
 * duplicate of (see `findLikelyDuplicates`), in record order. Changes the records in place.
 * @param records The records of one result set, such as a list page.
 * @returns The same records.
 */
export function applyPossibleDuplicates(records: ApplicationRecord[]): ApplicationRecord[] {
    const ids = new Map<string, string[]>();
    for (const pair of findLikelyDuplicates(records)) {
        addId(ids, pair.firstId, pair.secondId);
        addId(ids, pair.secondId, pair.firstId);
    }
    for (const record of records) {
        record.possibleDuplicateOf = ids.get(record.id) ?? [];
    }
    return records;
}

/**
 * The status filter of a list: letters only, so nothing else reaches the query.
 * @param value The status, if any.
 * @returns The status, or "".
 * @throws RangeError for anything but letters.
 */
export function requireApplicationStatus(value: string | undefined): string {
    if (value === undefined || value === "") {
        return "";
    }
    if (!/^[A-Za-z]{1,32}$/.test(value)) {
        throw new RangeError("status must be an application status such as \"AwaitingDocuments\"");
    }
    return value;
}

/**
 * The query of an applications list, without the leading "?".
 * @param page Paging.
 * @param program Program tag to filter by.
 * @param status Status filter, or "".
 * @returns The encoded query.
 */
export function applicationsQuery(page: PageRequest, program: string, status: string): string {
    const query = new Map<string, string>();
    query.set("page[limit]", page.limit.toString());
    query.set("page[offset]", page.offset.toString());
    const tags: Record<string, string> = { program };
    query.set("filter[tags]", JSON.stringify(tags));
    if (status !== "") {
        query.set("filter[status][0]", status);
    }
    query.set("sort", "-createdAt");
    return encodeQuery(query);
}

/**
 * The query of an application read that asks for the optional evaluation fields.
 * @returns The encoded query.
 */
export function applicationGetQuery(): string {
    const query = new Map<string, string>();
    query.set("extraFields[application]", "evaluationFlags,decisionReasonCodes");
    return encodeQuery(query);
}

/**
 * A document content type Unit accepts.
 * @param value The type.
 * @returns The type.
 * @throws RangeError for any other type.
 */
export function requireDocumentContentType(value: string): string {
    if (!DOCUMENT_TYPES.includes(value)) {
        throw new RangeError("contentType must be one of: " + DOCUMENT_TYPES.join(", "));
    }
    return value;
}

/**
 * A document body Unit accepts: not empty, at most 20 MB.
 * @param content The file content.
 * @returns The content.
 * @throws RangeError for an empty or too-big body.
 */
export function requireDocumentContent(content: string): string {
    if (content.length === 0) {
        throw new RangeError("content must not be empty");
    }
    if (content.length > MAX_DOCUMENT_BYTES) {
        throw new RangeError("content must be at most 20 MB");
    }
    return content;
}

/**
 * The beneficial-owner percentage: a whole number from 25 to 100 (Unit's documented range).
 * @param value The percentage, if any.
 * @returns The percentage, or undefined.
 * @throws RangeError for a value outside the range.
 */
export function requirePercentage(value: number | undefined): number | undefined {
    if (value === undefined) {
        return undefined;
    }
    if (!Number.isSafeInteger(value) || value < 25 || value > 100) {
        throw new RangeError("percentage must be a whole number from 25 to 100");
    }
    return value;
}

/**
 * The body of a beneficial-owner update. The application id travels as a relationship, as Unit requires.
 * @param ownerId The beneficial owner id.
 * @param applicationId The application id.
 * @param input The fields to change.
 * @returns The JSON:API body.
 * @throws RangeError when nothing is changed or `percentage` is out of range.
 */
export function beneficialOwnerUpdateBody(
    ownerId: string,
    applicationId: string,
    input: BeneficialOwnerUpdateInput,
): string {
    const percentage = requirePercentage(input.percentage);
    if (
        input.occupation === undefined &&
        input.annualIncome === undefined &&
        input.sourceOfIncome === undefined &&
        percentage === undefined
    ) {
        throw new RangeError("give at least one field to update");
    }
    return JSON.stringify({
        data: {
            type: "beneficialOwner",
            id: ownerId,
            attributes: {
                occupation: input.occupation,
                annualIncome: input.annualIncome,
                sourceOfIncome: input.sourceOfIncome,
                percentage,
            },
            relationships: { application: { data: { type: "application", id: applicationId } } },
        },
    });
}

/**
 * The body of a business application. The `program` tag is always set from `input.program`;
 * callers cannot set other tags.
 * @param input The made-up business.
 * @returns The JSON:API body.
 * @throws RangeError for a missing required field.
 */
export function businessApplicationBody(input: BusinessApplicationInput): string {
    const program = requireProgram(input.program);
    const name = requireText(input.name, "name", 100);
    if (!/^[0-9]{9}$/.test(input.ein)) {
        throw new RangeError("ein must be 9 digits");
    }
    if (!/^[A-Z]{2}$/.test(input.stateOfIncorporation)) {
        throw new RangeError("stateOfIncorporation must be two capital letters");
    }
    if (!/^[0-9]{4}$/.test(input.yearOfIncorporation)) {
        throw new RangeError("yearOfIncorporation must be a 4-digit year");
    }
    const entityTypes = ["LLC", "Partnership", "PubliclyTradedCorporation", "PrivatelyHeldCorporation", "NotForProfitOrganization"];
    if (!entityTypes.includes(input.entityType)) {
        throw new RangeError("entityType must be one of: " + entityTypes.join(", "));
    }
    if (input.beneficialOwners.length === 0) {
        throw new RangeError("beneficialOwners needs at least one owner");
    }
    const tags: Record<string, string> = { program };
    return JSON.stringify({
        data: {
            type: "businessApplication",
            attributes: {
                name,
                dba: input.dba,
                address: input.address,
                phone: input.phone,
                stateOfIncorporation: input.stateOfIncorporation,
                ein: input.ein,
                entityType: input.entityType,
                website: input.website,
                contact: input.contact,
                officer: input.officer,
                beneficialOwners: input.beneficialOwners,
                yearOfIncorporation: input.yearOfIncorporation,
                businessVertical: input.businessVertical,
                tags,
                idempotencyKey: input.idempotencyKey,
            },
        },
    });
}

/**
 * The body of a sandbox document rejection (attributes UNVERIFIED: Unit documents a
 * `documentReject` data type; `reason` and `reasonText` are the names this package assumes).
 * @param input Optional reason fields.
 * @returns The JSON:API body.
 */
export function documentRejectBody(input: DocumentRejectInput | undefined): string {
    const reason = input?.reason === undefined ? undefined : requireText(input.reason, "reason", 64);
    const reasonText = input?.reasonText === undefined ? undefined : requireText(input.reasonText, "reasonText", 255);
    return JSON.stringify({ data: { type: "documentReject", attributes: { reason, reasonText } } });
}

// ---------------------------------------------------------------------------
// Requests (own copy; see the header). The runtime bounds each request.
// ---------------------------------------------------------------------------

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

function write(path: string, payload: string | undefined): string {
    const requestHeaders = headers();
    requestHeaders.set("Content-Type", "application/vnd.api+json");
    return body(post(BASE + path, payload, requestHeaders));
}

function update(path: string, payload: string): string {
    const requestHeaders = headers();
    requestHeaders.set("Content-Type", "application/vnd.api+json");
    return body(patch(BASE + path, payload, requestHeaders));
}

function upload(path: string, content: string, contentType: string): string {
    const requestHeaders = headers();
    requestHeaders.set("Content-Type", contentType);
    return body(put(BASE + path, content, requestHeaders));
}

// ---------------------------------------------------------------------------
// Live-record lookups behind the check fields.
// ---------------------------------------------------------------------------

/** What every operation learns about an application before it asks `check()`. */
interface Facts {
    document: AppDocument;
    program: string;
    status: string;
    applicationType: string;
    documents: ApplicationDocumentRecord[];
}

function fetchApplication(id: string): Facts {
    const document = parseApplication(read(`applications/${id}?` + applicationGetQuery()));
    if (document.data.id !== id) {
        throw new Error("Unit returned a different record than requested");
    }
    const documents: ApplicationDocumentRecord[] = [];
    for (const doc of documentResources(document.included)) {
        documents.push(toApplicationDocument(doc, id));
    }
    return {
        document,
        program: applicationProgram(document.data),
        status: applicationStatus(document.data),
        applicationType: applicationTypeOf(document.data),
        documents,
    };
}

function fetchDocuments(applicationId: string): ApplicationDocumentRecord[] {
    const documents: ApplicationDocumentRecord[] = [];
    for (const doc of parseApplications(read(`applications/${applicationId}/documents`))) {
        documents.push(toApplicationDocument(doc, applicationId));
    }
    return documents;
}

/** What the duplicate scan of one application found. */
interface DuplicateScan {
    /** The `isDuplicate` rule fact. */
    isDuplicate: boolean;
    /** The `possibleDuplicateOf` ids. */
    likelyIds: string[];
}

/**
 * Scan the program's applications, at most 500, newest first, for others that share an email,
 * SSN or EIN with this one (the `isDuplicate` rule fact) and for likely duplicates by name, email,
 * date of birth and phone (`possibleDuplicateOf`). The same reads as before; it now reads on past
 * the first match (at most DUPLICATE_SCAN_PAGES pages, as before) to collect the ids.
 */
function duplicateScan(self: AppResource, program: string): DuplicateScan {
    if (program === "") {
        return { isDuplicate: false, likelyIds: [] };
    }
    let isDuplicate = false;
    const selfRecord = toApplicationRecord(self, undefined);
    const compared: ApplicationRecord[] = [selfRecord];
    for (let i = 0; i < DUPLICATE_SCAN_PAGES; i++) {
        const page = pageRequest(100, i * 100);
        const records = parseApplications(read("applications?" + applicationsQuery(page, program, "")));
        const same: AppResource[] = [];
        for (const record of records) {
            if (applicationProgram(record) === program) {
                same.push(record);
                if (record.id !== self.id) {
                    compared.push(toApplicationRecord(record, undefined));
                }
            }
        }
        if (isDuplicateApplication(self, same)) {
            isDuplicate = true;
        }
        if (records.length < page.limit) {
            break;
        }
    }
    const likelyIds: string[] = [];
    for (const pair of findLikelyDuplicates(compared)) {
        if (pair.firstId === self.id) {
            likelyIds.push(pair.secondId);
        }
    }
    return { isDuplicate, likelyIds };
}

function documentFact(documents: ApplicationDocumentRecord[], documentId: string): ApplicationDocumentRecord {
    for (const doc of documents) {
        if (doc.id === documentId) {
            return doc;
        }
    }
    throw new Error("this document does not belong to the application");
}

// ---------------------------------------------------------------------------
// Reads.
// ---------------------------------------------------------------------------

/**
 * List the applications of one program (filtered by `tags.program`), newest first.
 * @param program The client program, such as "harbor".
 * @param options Optional status filter (such as "AwaitingDocuments") and paging.
 * @returns One page of applications; documents are not loaded on a list. Each record carries the
 *     applicant's name, email, phone and date of birth, and `possibleDuplicateOf` computed over this page only.
 * @capability unit.co/applications.list { program: string, status: string }
 */
export function listApplications(program: string, options?: ApplicationListOptions): Page<ApplicationRecord> {
    const wanted = requireProgram(program);
    const status = requireApplicationStatus(options?.status);
    const page = pageRequest(options?.limit, options?.offset);
    check("unit.co/applications.list", { program: wanted, status });

    const records = parseApplications(read("applications?" + applicationsQuery(page, wanted, status)));
    const items: ApplicationRecord[] = [];
    for (const record of records) {
        if (applicationProgram(record) === wanted) {
            items.push(toApplicationRecord(record, undefined));
        }
    }
    applyPossibleDuplicates(items);
    return { items, offset: page.offset, limit: page.limit, nextOffset: nextOffset(page, records.length) };
}

/**
 * Fetch one application with its documents, evaluation flags and decision reason codes
 * (`extraFields[application]=evaluationFlags,decisionReasonCodes`).
 * `isDuplicate` is true when another application of the same program has the same email, SSN
 * or EIN (see `isDuplicateApplication`). `possibleDuplicateOf` comes from the same scan
 * (the program's newest 500 applications; see `findLikelyDuplicates`).
 * @param applicationId Unit application id.
 * @returns The application.
 * @capability unit.co/applications.get { program: string, applicationId: string, status: string, applicationType: string, documentRequested: boolean, isDuplicate: boolean }
 */
export function getApplication(applicationId: string): ApplicationRecord {
    const id = requireId(applicationId, "applicationId");
    const facts = fetchApplication(id);
    const documentRequested = isDocumentRequested(facts.status, facts.documents, "");
    const scan = duplicateScan(facts.document.data, facts.program);
    const isDuplicate = scan.isDuplicate;
    check("unit.co/applications.get", {
        program: facts.program,
        applicationId: id,
        status: facts.status,
        applicationType: facts.applicationType,
        documentRequested,
        isDuplicate,
    });
    const record = toApplicationRecord(facts.document.data, facts.document.included);
    record.possibleDuplicateOf = scan.likelyIds;
    return record;
}

/**
 * List an application's documents and their status. The documents Unit is requesting are those
 * with status "Required" while the application is AwaitingDocuments.
 * @param applicationId Unit application id.
 * @returns The documents.
 * @capability unit.co/applicationDocuments.list { program: string, applicationId: string, status: string, applicationType: string, documentRequested: boolean }
 */
export function listApplicationDocuments(applicationId: string): ApplicationDocumentRecord[] {
    const id = requireId(applicationId, "applicationId");
    const facts = fetchApplication(id);
    const documents = fetchDocuments(id);
    const documentRequested = isDocumentRequested(facts.status, documents, "");
    check("unit.co/applicationDocuments.list", {
        program: facts.program,
        applicationId: id,
        status: facts.status,
        applicationType: facts.applicationType,
        documentRequested,
    });
    return documents;
}

/**
 * Download a document file (UNVERIFIED: a binary body is returned as the runtime's string body).
 * @param applicationId Unit application id.
 * @param documentId Unit document id.
 * @returns The file as the runtime returned it.
 * @capability unit.co/applicationDocument.download { program: string, applicationId: string, documentId: string, status: string, applicationType: string, documentType: string, documentRequested: boolean }
 */
export function downloadApplicationDocument(applicationId: string, documentId: string): ApplicationDocumentDownload {
    const id = requireId(applicationId, "applicationId");
    const docId = requireId(documentId, "documentId");
    const facts = fetchApplication(id);
    const documents = fetchDocuments(id);
    const doc = documentFact(documents, docId);
    const documentRequested = isDocumentRequested(facts.status, documents, docId);
    check("unit.co/applicationDocument.download", {
        program: facts.program,
        applicationId: id,
        documentId: docId,
        status: facts.status,
        applicationType: facts.applicationType,
        documentType: doc.documentType,
        documentRequested,
    });
    return { applicationId: id, documentId: docId, body: read(`applications/${id}/documents/${docId}/download`) };
}

// ---------------------------------------------------------------------------
// Changes.
// ---------------------------------------------------------------------------

/**
 * Upload a document file for a requested document (PUT, raw body with a Content-Type of
 * image/png, image/jpeg or application/pdf; at most 20 MB). UNVERIFIED: binary content is
 * sent as the string given.
 * @param applicationId Unit application id.
 * @param documentId Unit document id.
 * @param input The file content and its content type.
 * @returns The document after the upload.
 * @capability unit.co/applicationDocument.upload { program: string, applicationId: string, documentId: string, status: string, applicationType: string, documentType: string, documentRequested: boolean }
 */
export function uploadApplicationDocument(
    applicationId: string,
    documentId: string,
    input: ApplicationDocumentUpload,
): ApplicationDocumentRecord {
    const id = requireId(applicationId, "applicationId");
    const docId = requireId(documentId, "documentId");
    const contentType = requireDocumentContentType(input.contentType);
    const content = requireDocumentContent(input.content);
    const facts = fetchApplication(id);
    const documents = fetchDocuments(id);
    const doc = documentFact(documents, docId);
    const documentRequested = isDocumentRequested(facts.status, documents, docId);
    check("unit.co/applicationDocument.upload", {
        program: facts.program,
        applicationId: id,
        documentId: docId,
        status: facts.status,
        applicationType: facts.applicationType,
        documentType: doc.documentType,
        documentRequested,
    });

    const response = parseApplication(upload(`applications/${id}/documents/${docId}`, content, contentType));
    return toApplicationDocument(response.data, id);
}

/**
 * Cancel an application that is PendingReview or AwaitingDocuments.
 * @param applicationId Unit application id.
 * @returns The application after the cancel.
 * @capability unit.co/application.cancel { program: string, applicationId: string, status: string, applicationType: string, documentRequested: boolean, isDuplicate: boolean }
 */
export function cancelApplication(applicationId: string): ApplicationRecord {
    const id = requireId(applicationId, "applicationId");
    const facts = fetchApplication(id);
    const documentRequested = isDocumentRequested(facts.status, facts.documents, "");
    const scan = duplicateScan(facts.document.data, facts.program);
    const isDuplicate = scan.isDuplicate;
    check("unit.co/application.cancel", {
        program: facts.program,
        applicationId: id,
        status: facts.status,
        applicationType: facts.applicationType,
        documentRequested,
        isDuplicate,
    });

    const payload = JSON.stringify({ data: { type: "applicationCancel" } });
    const response = parseApplication(write(`applications/${id}/cancel`, payload));
    const record = toApplicationRecord(response.data, response.included);
    record.possibleDuplicateOf = scan.likelyIds;
    return record;
}

/**
 * Update a business application's beneficial owner (occupation, annual income, source of
 * income, percentage 25 to 100). Exists so that a rule can deny it; Unit marks this update
 * deprecated for applications in a final state.
 * @param applicationId The application the owner belongs to.
 * @param beneficialOwnerId Unit beneficial-owner id.
 * @param input The fields to change.
 * @returns The application as Unit reports it after the update.
 * @capability unit.co/application.updateBeneficialOwner { program: string, applicationId: string, beneficialOwnerId: string, status: string, applicationType: string }
 */
export function updateBeneficialOwner(
    applicationId: string,
    beneficialOwnerId: string,
    input: BeneficialOwnerUpdateInput,
): ApplicationRecord {
    const id = requireId(applicationId, "applicationId");
    const ownerId = requireId(beneficialOwnerId, "beneficialOwnerId");
    const payload = beneficialOwnerUpdateBody(ownerId, id, input);
    const facts = fetchApplication(id);
    let isOwner = false;
    for (const owner of ownerResources(facts.document.included)) {
        if (owner.id === ownerId) {
            isOwner = true;
        }
    }
    check("unit.co/application.updateBeneficialOwner", {
        program: facts.program,
        applicationId: id,
        beneficialOwnerId: ownerId,
        status: facts.status,
        applicationType: facts.applicationType,
    });
    if (!isOwner) {
        throw new Error("this beneficial owner does not belong to the application");
    }

    update(`beneficial-owner/${ownerId}`, payload);
    return getApplicationUnchecked(id);
}

// ---------------------------------------------------------------------------
// Sandbox seeding.
// ---------------------------------------------------------------------------

/**
 * Sandbox seeding: submit a business application tagged with a program. Unit's sandbox
 * approves most applications at once, creating a customer that inherits the tag.
 * @param input A made-up business; see `BusinessApplicationInput`.
 * @returns The application.
 * @capability unit.co/applications.createBusiness { program: string }
 */
export function createBusinessApplication(input: BusinessApplicationInput): ApplicationRecord {
    const payload = businessApplicationBody(input);
    check("unit.co/applications.createBusiness", { program: input.program });

    const response = parseApplication(write("applications", payload));
    return toApplicationRecord(response.data, response.included);
}

/**
 * Sandbox seeding: approve an application that is PendingReview or AwaitingDocuments.
 * @param applicationId Unit application id.
 * @returns The application after the approval.
 * @capability unit.co/sandbox.applicationApprove { program: string, applicationId: string, status: string, applicationType: string }
 */
export function approveSandboxApplication(applicationId: string): ApplicationRecord {
    return simulateApplication(applicationId, "approve", "applicationApprove");
}

/**
 * Sandbox seeding: deny an application that is PendingReview or AwaitingDocuments.
 * @param applicationId Unit application id.
 * @returns The application after the denial.
 * @capability unit.co/sandbox.applicationDeny { program: string, applicationId: string, status: string, applicationType: string }
 */
export function denySandboxApplication(applicationId: string): ApplicationRecord {
    return simulateApplication(applicationId, "deny", "applicationDeny");
}

/**
 * Sandbox seeding: approve an application document.
 * @param applicationId Unit application id.
 * @param documentId Unit document id.
 * @returns The document after the approval.
 * @capability unit.co/sandbox.documentApprove { program: string, applicationId: string, documentId: string, status: string, applicationType: string, documentType: string, documentRequested: boolean }
 */
export function approveSandboxDocument(applicationId: string, documentId: string): ApplicationDocumentRecord {
    return simulateDocument(applicationId, documentId, "approve", undefined, "unit.co/sandbox.documentApprove");
}

/**
 * Sandbox seeding: reject an application document.
 * @param applicationId Unit application id.
 * @param documentId Unit document id.
 * @param input Optional reason and explanation (UNVERIFIED attribute names).
 * @returns The document after the rejection.
 * @capability unit.co/sandbox.documentReject { program: string, applicationId: string, documentId: string, status: string, applicationType: string, documentType: string, documentRequested: boolean }
 */
export function rejectSandboxDocument(
    applicationId: string,
    documentId: string,
    input?: DocumentRejectInput,
): ApplicationDocumentRecord {
    return simulateDocument(applicationId, documentId, "reject", documentRejectBody(input), "unit.co/sandbox.documentReject");
}

function simulateApplication(applicationId: string, action: string, dataType: string): ApplicationRecord {
    const id = requireId(applicationId, "applicationId");
    const facts = fetchApplication(id);
    const capability = action === "approve" ? "unit.co/sandbox.applicationApprove" : "unit.co/sandbox.applicationDeny";
    check(capability, {
        program: facts.program,
        applicationId: id,
        status: facts.status,
        applicationType: facts.applicationType,
    });

    const payload = JSON.stringify({ data: { type: dataType } });
    const response = parseApplication(write(`sandbox/applications/${id}/${action}`, payload));
    return toApplicationRecord(response.data, response.included);
}

function simulateDocument(
    applicationId: string,
    documentId: string,
    action: string,
    payload: string | undefined,
    capability: string,
): ApplicationDocumentRecord {
    const id = requireId(applicationId, "applicationId");
    const docId = requireId(documentId, "documentId");
    const facts = fetchApplication(id);
    const documents = fetchDocuments(id);
    const doc = documentFact(documents, docId);
    const documentRequested = isDocumentRequested(facts.status, documents, docId);
    check(capability, {
        program: facts.program,
        applicationId: id,
        documentId: docId,
        status: facts.status,
        applicationType: facts.applicationType,
        documentType: doc.documentType,
        documentRequested,
    });

    const response = parseApplication(write(`sandbox/applications/${id}/documents/${docId}/${action}`, payload));
    return toApplicationDocument(response.data, id);
}

/** Read an application again after a change the caller was already permitted to make. */
function getApplicationUnchecked(id: string): ApplicationRecord {
    const facts = fetchApplication(id);
    return toApplicationRecord(facts.document.data, facts.document.included);
}
