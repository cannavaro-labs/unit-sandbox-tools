// Offline tests for the applications desk and the F2 fraud fields: no network, no secret.
// Unit's responses are mocked as JSON:API documents shaped after the public docs, and run
// through the same parsers, mappers and fact builders the operations use. Operations
// themselves are only exercised up to the point where they would need the token.

import { label, expectException } from "submilli:test";
import {
    approveSandboxApplication,
    approveSandboxDocument,
    cancelApplication,
    createBusinessApplication,
    getApplication,
    listApplications,
    rejectSandboxDocument,
    updateBeneficialOwner,
    uploadApplicationDocument,
} from "@cannavaro-labs/unit";
import {
    applicationGetQuery,
    applicationProgram,
    applicationsQuery,
    applicationStatus,
    applicationTypeOf,
    beneficialOwnerUpdateBody,
    businessApplicationBody,
    documentRejectBody,
    documentResources,
    identityKeys,
    isDocumentRequested,
    isDuplicateApplication,
    ownerResources,
    parseApplication,
    parseApplications,
    requireApplicationStatus,
    requireDocumentContent,
    requireDocumentContentType,
    requirePercentage,
    toApplicationDocument,
    toApplicationRecord,
} from "../src/applications";
import {
    accountFreezeReason,
    anySuspectedFraudCard,
    pageRequest,
    parseList,
    parseResource,
} from "../src/internal";

// ---------------------------------------------------------------------------
// Mocked responses.
// ---------------------------------------------------------------------------

const APPLICATION = `{"data":{"type":"individualApplication","id":"701","attributes":{
  "createdAt":"2026-12-01T09:00:00.000Z","status":"AwaitingDocuments","message":"Documents required",
  "email":"Dana@Example.test","ssn":"000000003","tags":{"program":"harbor"},
  "evaluationFlags":["Address Mismatch"],"decisionReasonCodes":["DocsNeeded"]},
  "relationships":{"documents":{"data":[{"type":"document","id":"801"}]}}},
  "included":[{"type":"applicationDocument","id":"801","attributes":{
    "status":"Required","documentType":"IdDocument"}},
   {"type":"applicationDocument","id":"802","attributes":{
    "status":"Invalid","documentType":"AddressVerification","reasonCode":"ExpiredId","reason":"The ID is expired"}}]}`;

const BUSINESS = `{"data":{"type":"businessApplication","id":"702","attributes":{
  "status":"PendingReview","contact":{"email":"ops@acme.test"},"ein":"123456789",
  "tags":{"program":"harbor"}},
  "relationships":{"customer":{"data":{"type":"customer","id":"101"}}}},
  "included":[{"type":"beneficialOwner","id":"901","attributes":{}}]}`;

const SOLE = `{"data":{"type":"individualApplication","id":"703","attributes":{
  "status":"Approved","soleProprietorship":true,"email":"solo@example.test","tags":{"program":"harbor"}}}}`;

const LIST = `{"data":[
  {"type":"individualApplication","id":"701","attributes":{"status":"AwaitingDocuments","email":"dana@example.test","tags":{"program":"harbor"}}},
  {"type":"individualApplication","id":"704","attributes":{"status":"Approved","email":"DANA@example.test","tags":{"program":"harbor"}}},
  {"type":"individualApplication","id":"705","attributes":{"status":"Approved","email":"dana@example.test","tags":{"program":"lantern"}}}]}`;

const CARDS = `{"data":[
  {"type":"individualVirtualDebitCard","id":"301","attributes":{"status":"Active"}},
  {"type":"individualVirtualDebitCard","id":"302","attributes":{"status":"SuspectedFraud"}}]}`;

const FROZEN_ACCOUNT = `{"data":{"type":"depositAccount","id":"201","attributes":{"status":"Frozen","freezeReason":"Fraud"}}}`;
const OPEN_ACCOUNT = `{"data":{"type":"depositAccount","id":"202","attributes":{"status":"Open"}}}`;

function main(): void {
    label("application type, status and program come from the live record");
    const app = parseApplication(APPLICATION);
    assert(applicationTypeOf(app.data) === "individual", "individual");
    assert(applicationTypeOf(parseApplication(SOLE).data) === "soleProprietor", "sole proprietor");
    assert(applicationTypeOf(parseApplication(BUSINESS).data) === "business", "business");
    assert(applicationStatus(app.data) === "AwaitingDocuments", "status");
    assert(applicationProgram(app.data) === "harbor", "program tag");
    assert(applicationProgram(parseApplication(SOLE).data) === "harbor", "program tag, sole");

    label("documents are read from included, and documentRequested needs AwaitingDocuments and a Required document");
    const docs = [];
    for (const d of documentResources(app.included)) {
        docs.push(toApplicationDocument(d, "701"));
    }
    assert(docs.length === 2, "two documents");
    assert(docs[0].documentType === "IdDocument" && docs[0].status === "Required", "first document");
    assert(docs[1].reasonCode === "ExpiredId", "reason code carried");
    assert(isDocumentRequested("AwaitingDocuments", docs, "") === true, "any requested document");
    assert(isDocumentRequested("AwaitingDocuments", docs, "801") === true, "that document is requested");
    assert(isDocumentRequested("AwaitingDocuments", docs, "802") === false, "invalid is not requested");
    assert(isDocumentRequested("PendingReview", docs, "801") === false, "wrong application status");
    assert(isDocumentRequested("AwaitingDocuments", docs, "999") === false, "unknown document");
    assert(ownerResources(parseApplication(BUSINESS).included).length === 1, "one beneficial owner");

    label("the record maps evaluation fields to JSON text and never carries an identity number");
    const record = toApplicationRecord(app.data, app.included);
    assert(record.evaluationFlags === "[\"Address Mismatch\"]", "flags as JSON text");
    assert(record.decisionReasonCodes === "[\"DocsNeeded\"]", "codes as JSON text");
    assert(record.documents.length === 2, "documents on a get");
    assert(record.applicationType === "individual" && record.program === "harbor", "type and program");
    assert(JSON.stringify(record).includes("000000003") === false, "no SSN in the record");
    assert(toApplicationRecord(parseApplication(BUSINESS).data, undefined).customerId === "101", "customer once approved");
    assert(toApplicationRecord(parseApplication(SOLE).data, undefined).evaluationFlags === "", "no flags unless asked");

    label("isDuplicate: same email (any case), SSN or EIN on another application of the program");
    const others = parseApplications(LIST);
    assert(identityKeys(app.data).includes("email:dana@example.test"), "email is lower-cased");
    assert(identityKeys(app.data).includes("ssn:000000003"), "ssn key");
    assert(identityKeys(parseApplication(BUSINESS).data).includes("ein:123456789"), "ein key");
    assert(identityKeys(parseApplication(BUSINESS).data).includes("email:ops@acme.test"), "contact email");
    const sameProgram = [];
    for (const o of others) {
        if (applicationProgram(o) === "harbor") {
            sameProgram.push(o);
        }
    }
    assert(isDuplicateApplication(app.data, sameProgram) === true, "704 shares the email");
    assert(isDuplicateApplication(app.data, [app.data]) === false, "never a duplicate of itself");
    assert(isDuplicateApplication(parseApplication(SOLE).data, sameProgram) === false, "different email");
    assert(isDuplicateApplication(parseApplication(BUSINESS).data, sameProgram) === false, "different identity");
    const twin = parseApplication(`{"data":{"type":"businessApplication","id":"710","attributes":{"ein":"123456789","tags":{"program":"harbor"}}}}`).data;
    assert(isDuplicateApplication(parseApplication(BUSINESS).data, [twin]) === true, "same EIN");
    const bare = parseApplication(`{"data":{"type":"individualApplication","id":"711","attributes":{}}}`).data;
    assert(isDuplicateApplication(bare, sameProgram) === false, "no identity means no duplicate");

    label("queries");
    assert(
        applicationsQuery(pageRequest(), "harbor", "") ===
            "page%5Blimit%5D=50&page%5Boffset%5D=0&filter%5Btags%5D=%7B%22program%22%3A%22harbor%22%7D&sort=-createdAt",
        "program filter and newest first",
    );
    assert(
        applicationsQuery(pageRequest(10, 20), "harbor", "AwaitingDocuments").includes("filter%5Bstatus%5D%5B0%5D=AwaitingDocuments"),
        "status filter",
    );
    assert(
        applicationGetQuery() === "extraFields%5Bapplication%5D=evaluationFlags%2CdecisionReasonCodes",
        "optional evaluation fields",
    );
    assert(requireApplicationStatus(undefined) === "", "no status");
    expectException(() => { requireApplicationStatus("Pending&x=1"); }, "RangeError");

    label("document uploads are validated before anything is sent");
    assert(requireDocumentContentType("application/pdf") === "application/pdf", "pdf");
    expectException(() => { requireDocumentContentType("text/html"); }, "RangeError");
    expectException(() => { requireDocumentContent(""); }, "RangeError");
    expectException(() => { uploadApplicationDocument("701", "801", { content: "x", contentType: "image/gif" }); }, "RangeError");
    expectException(() => { uploadApplicationDocument("../701", "801", { content: "x", contentType: "image/png" }); }, "RangeError");

    label("beneficial-owner update body carries the application as a relationship");
    const update = JSON.parse(beneficialOwnerUpdateBody("901", "702", { percentage: 40, occupation: "Engineer" }));
    assert(update.data.type === "beneficialOwner" && update.data.id === "901", "type and id");
    assert(update.data.relationships.application.data.id === "702", "application relationship");
    assert(update.data.attributes.percentage === 40, "percentage");
    assert(requirePercentage(undefined) === undefined, "percentage optional");
    expectException(() => { requirePercentage(24); }, "RangeError");
    expectException(() => { requirePercentage(101); }, "RangeError");
    expectException(() => { requirePercentage(30.5); }, "RangeError");
    expectException(() => { beneficialOwnerUpdateBody("901", "702", {}); }, "RangeError");
    expectException(() => { updateBeneficialOwner("702", "9/1", { percentage: 30 }); }, "RangeError");
    expectException(() => { updateBeneficialOwner("702", "901", {}); }, "RangeError");

    label("a business application is tagged with the program and validated");
    const input = businessInput();
    const body = JSON.parse(businessApplicationBody(input));
    assert(body.data.type === "businessApplication", "type");
    assert(body.data.attributes.tags.program === "harbor", "program tag");
    assert(Object.keys(body.data.attributes.tags).length === 1, "no other tags");
    expectException(() => { const bad = businessInput(); bad.program = ""; businessApplicationBody(bad); }, "RangeError");
    expectException(() => { const bad = businessInput(); bad.ein = "12-345"; businessApplicationBody(bad); }, "RangeError");
    expectException(() => { const bad = businessInput(); bad.entityType = "Sole"; businessApplicationBody(bad); }, "RangeError");
    expectException(() => { const bad = businessInput(); bad.beneficialOwners = []; businessApplicationBody(bad); }, "RangeError");
    expectException(() => { const bad = businessInput(); bad.stateOfIncorporation = "ny"; createBusinessApplication(bad); }, "RangeError");

    label("document rejection body");
    const reject = JSON.parse(documentRejectBody({ reason: "Unreadable", reasonText: "Blurry" }));
    assert(reject.data.type === "documentReject" && reject.data.attributes.reason === "Unreadable", "reject body");
    expectException(() => { documentRejectBody({ reasonText: "" }); }, "RangeError");

    label("operations validate ids and programs before any request");
    expectException(() => { listApplications(""); }, "RangeError");
    expectException(() => { listApplications("harbor", { status: "a b" }); }, "RangeError");
    expectException(() => { listApplications("harbor", { limit: 0 }); }, "RangeError");
    expectException(() => { getApplication("701/documents"); }, "RangeError");
    expectException(() => { cancelApplication(""); }, "RangeError");
    expectException(() => { approveSandboxApplication("7 1"); }, "RangeError");
    expectException(() => { approveSandboxDocument("701", "8?1"); }, "RangeError");
    expectException(() => { rejectSandboxDocument("701", "801", { reason: "" }); }, "RangeError");

    label("without the secret an operation stops before any request");
    const missing = expectException(() => { getApplication("701"); });
    assert(missing.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
    const missingWrite = expectException(() => { cancelApplication("701"); });
    assert(missingWrite.message.includes("UNIT_SANDBOX_TOKEN"), "writes stop there too");

    label("F2: suspectedFraudCard and freezeReason are read from live records");
    assert(anySuspectedFraudCard(parseList(CARDS)) === true, "one card is SuspectedFraud");
    assert(anySuspectedFraudCard([]) === false, "no cards");
    assert(anySuspectedFraudCard([parseList(CARDS)[0]]) === false, "only an active card");
    assert(accountFreezeReason(parseResource(FROZEN_ACCOUNT)) === "Fraud", "real Unit freezeReason");
    assert(accountFreezeReason(parseResource(OPEN_ACCOUNT)) === "", "empty when not frozen");
}

function businessInput(): BusinessInput {
    const address = { street: "1 Test St", city: "New York", state: "NY", postalCode: "10001", country: "US" };
    const phone = { countryCode: "1", number: "5555550100" };
    const person = {
        fullName: { first: "Olive", last: "Owner" },
        ssn: "000000009",
        dateOfBirth: "1980-01-01",
        address,
        phone,
        email: "olive@acme.test",
    };
    return {
        program: "harbor",
        name: "Acme Test LLC",
        address,
        phone,
        stateOfIncorporation: "NY",
        ein: "123456789",
        entityType: "LLC",
        website: "https://acme.test",
        contact: { fullName: { first: "Olive", last: "Owner" }, email: "ops@acme.test", phone },
        officer: person,
        beneficialOwners: [person],
        yearOfIncorporation: "2014",
        businessVertical: "TechnologyMediaOrTelecom",
    };
}

interface BusinessInput {
    program: string;
    name: string;
    address: { street: string; city: string; state: string; postalCode: string; country: string };
    phone: { countryCode: string; number: string };
    stateOfIncorporation: string;
    ein: string;
    entityType: string;
    website: string;
    contact: { fullName: { first: string; last: string }; email: string; phone: { countryCode: string; number: string } };
    officer: PersonInput;
    beneficialOwners: PersonInput[];
    yearOfIncorporation: string;
    businessVertical: string;
}

interface PersonInput {
    fullName: { first: string; last: string };
    ssn: string;
    dateOfBirth: string;
    address: { street: string; city: string; state: string; postalCode: string; country: string };
    phone: { countryCode: string; number: string };
    email: string;
}
