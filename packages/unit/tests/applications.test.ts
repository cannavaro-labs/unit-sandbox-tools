// Offline tests for the applications desk and the F2 fraud fields: no network, no secret.
// Unit's responses are mocked as JSON:API documents shaped after the public docs, and run
// through the same parsers, mappers and fact builders the operations use. Operations
// themselves are only exercised up to the point where they would need the token.

import { label, expectException } from "submilli:test";
import {
    ApplicationAddress,
    ApplicationFullName,
    ApplicationPerson,
    ApplicationPhone,
    ApplicationRecord,
    BusinessApplicationInput,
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
    applyPossibleDuplicates,
    findLikelyDuplicates,
    normalizeEmail,
    normalizeName,
    normalizePhone,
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

const INDIVIDUAL_FULL = `{"data":{"type":"individualApplication","id":"720","attributes":{
  "status":"Approved","email":"Riley.Stone@Example.test","ssn":"000000004","dateOfBirth":"1990-02-03",
  "fullName":{"first":"Riley","last":"Stone"},"phone":{"countryCode":"1","number":"5555550123"},
  "tags":{"program":"harbor"}}}}`;

const BUSINESS_FULL = `{"data":{"type":"businessApplication","id":"721","attributes":{
  "status":"PendingReview","name":"Acme Test LLC","ein":"123456789","phone":{"countryCode":"1","number":"5555550100"},
  "contact":{"fullName":{"first":"Olive","last":"Owner"},"email":"Ops@Acme.test","phone":{"countryCode":"1","number":"5555550111"}},
  "tags":{"program":"harbor"}}}}`;

const BUSINESS_CONTACT_PHONE = `{"data":{"type":"businessApplication","id":"722","attributes":{
  "name":"  Contact Phone Co ","contact":{"fullName":{"first":"Pat"},"email":null,"phone":{"countryCode":null,"number":"5550101"}},
  "tags":{"program":"harbor"}}}}`;

/** The Riley Stone pair that seedDuplicateApplicationPair makes (same name, birth date and email; different SSNs), plus others. */
const RILEY_LIST = `{"data":[
  {"type":"individualApplication","id":"801","attributes":{"email":"riley.stone@example.com","ssn":"000000004","dateOfBirth":"1990-02-03","fullName":{"first":"Riley","last":"Stone"},"phone":{"countryCode":"1","number":"5555550101"},"tags":{"program":"harbor"}}},
  {"type":"individualApplication","id":"802","attributes":{"email":"riley.stone@example.com","ssn":"000000005","dateOfBirth":"1990-02-03","fullName":{"first":"Riley","last":"Stone"},"phone":{"countryCode":"1","number":"5555550101"},"tags":{"program":"harbor"}}},
  {"type":"individualApplication","id":"803","attributes":{"email":"other.riley@example.org","dateOfBirth":"1975-07-07","fullName":{"first":"Riley","last":"Stone"},"phone":{"countryCode":"1","number":"5555559999"},"tags":{"program":"harbor"}}},
  {"type":"individualApplication","id":"804","attributes":{"email":"riley.stone@example.com","dateOfBirth":"1990-02-03","fullName":{"first":"Riley","last":"Stone"},"tags":{"program":"lantern"}}},
  {"type":"individualApplication","id":"805","attributes":{"email":" RILEY.STONE@example.com ","fullName":{"first":"R.","last":"S."},"tags":{"program":"harbor"}}}]}`;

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
    label("the record carries the applicant's name, email, phone and birth date, never the SSN or EIN");
    const full = toApplicationRecord(parseApplication(INDIVIDUAL_FULL).data, undefined);
    assert(full.applicantName === "Riley Stone", "individual name");
    assert(full.contactName === "", "no contact name on an individual");
    assert(full.email === "Riley.Stone@Example.test", "email as returned, not lower-cased");
    assert(full.phone === "+1 5555550123", "phone with country code");
    assert(full.dateOfBirth === "1990-02-03", "date of birth as returned");
    assert(full.possibleDuplicateOf.length === 0, "no duplicates until a result set is compared");
    assert(JSON.stringify(full).includes("000000004") === false, "no SSN in the individual record");
    const biz = toApplicationRecord(parseApplication(BUSINESS_FULL).data, undefined);
    assert(biz.applicantName === "Acme Test LLC", "business name");
    assert(biz.contactName === "Olive Owner", "contact name");
    assert(biz.email === "Ops@Acme.test", "contact email");
    assert(biz.phone === "+1 5555550100", "the business's own phone first");
    assert(biz.dateOfBirth === "", "no birth date on a business");
    assert(JSON.stringify(biz).includes("123456789") === false, "no EIN in the business record");
    const bizContactPhone = toApplicationRecord(parseApplication(BUSINESS_CONTACT_PHONE).data, undefined);
    assert(bizContactPhone.applicantName === "Contact Phone Co", "business name trimmed");
    assert(bizContactPhone.contactName === "Pat", "one-part contact name");
    assert(bizContactPhone.email === "", "null email reads as empty");
    assert(bizContactPhone.phone === "5550101", "the contact's phone when the business has none; no country code");

    label("fields Unit does not return read as empty strings");
    const bare2 = toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"730","attributes":{}}}`).data, undefined);
    assert(bare2.applicantName === "" && bare2.contactName === "" && bare2.email === "" && bare2.phone === "" && bare2.dateOfBirth === "", "all empty");
    const nulls = toApplicationRecord(parseApplication(`{"data":{"type":"businessApplication","id":"731","attributes":{"name":null,"phone":null,"contact":null,"fullName":null,"dateOfBirth":null}}}`).data, undefined);
    assert(nulls.applicantName === "" && nulls.contactName === "" && nulls.email === "" && nulls.phone === "", "nulls read as empty");
    const noNumber = toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"732","attributes":{"phone":{"countryCode":"1"},"fullName":{"last":"Solo"}}}}`).data, undefined);
    assert(noNumber.phone === "" && noNumber.applicantName === "Solo", "country code without a number is no phone; last name only");
    assert(toApplicationRecord(parseApplication(SOLE).data, undefined).email === "solo@example.test", "email of the existing mock");

    label("normalizing for the duplicate check");
    assert(normalizeEmail("  Riley@Example.TEST ") === "riley@example.test", "email trimmed and lower-cased");
    assert(normalizeName("  Riley   STONE\t") === "riley stone", "name collapsed");
    assert(normalizePhone("+1 (555) 555-0123") === "15555550123", "phone digits only");
    assert(normalizeName("") === "" && normalizePhone("") === "", "empty stays empty");

    label("findLikelyDuplicates: the Riley Stone pair, nothing else");
    const riley: ApplicationRecord[] = [];
    for (const r of parseApplications(RILEY_LIST)) {
        riley.push(toApplicationRecord(r, undefined));
    }
    const pairs = findLikelyDuplicates(riley);
    assert(pairs.length === 3, "801-802, 801-805 and 802-805 (805 shares the email only)");
    assert(pairs[0].firstId === "801" && pairs[0].secondId === "802" && pairs[0].program === "harbor", "Riley Stone pair first, in record order");
    assert(pairs[0].reasons.length === 3, "email, name and date of birth, name and phone");
    assert(pairs[0].reasons[0] === "same email" && pairs[0].reasons[1] === "same name and date of birth" && pairs[0].reasons[2] === "same name and phone", "reasons in order");
    assert(pairs[1].firstId === "801" && pairs[1].secondId === "805" && pairs[1].reasons.length === 1 && pairs[1].reasons[0] === "same email", "email match is case and space insensitive");
    assert(pairs[2].firstId === "802" && pairs[2].secondId === "805", "pairs follow record order");
    assert(findLikelyDuplicates([riley[0], riley[2]]).length === 0, "same name, different email, birth date and phone: not a duplicate");
    assert(findLikelyDuplicates([riley[0], riley[3]]).length === 0, "different programs are never paired");
    assert(findLikelyDuplicates([riley[0]]).length === 0 && findLikelyDuplicates([]).length === 0, "nothing to compare");
    assert(findLikelyDuplicates([riley[0], riley[0]]).length === 0, "a record is never paired with itself");
    const nameOnly = [toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"810","attributes":{"fullName":{"first":"Sam","last":"Lee"},"tags":{"program":"harbor"}}}}`).data, undefined),
        toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"811","attributes":{"fullName":{"first":" sam","last":"LEE "},"tags":{"program":"harbor"}}}}`).data, undefined)];
    assert(findLikelyDuplicates(nameOnly).length === 0, "name alone is not enough");
    const withPhone = [toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"812","attributes":{"fullName":{"first":"Sam","last":"Lee"},"phone":{"countryCode":"1","number":"555 0100"},"tags":{"program":"harbor"}}}}`).data, undefined),
        toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"813","attributes":{"fullName":{"first":"sam","last":"lee"},"phone":{"countryCode":"1","number":"5550100"},"tags":{"program":"harbor"}}}}`).data, undefined)];
    const phonePairs = findLikelyDuplicates(withPhone);
    assert(phonePairs.length === 1 && phonePairs[0].reasons.length === 1 && phonePairs[0].reasons[0] === "same name and phone", "same name and phone");
    const noProgram = [toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"814","attributes":{"email":"x@y.test"}}}`).data, undefined),
        toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"815","attributes":{"email":"x@y.test"}}}`).data, undefined)];
    assert(findLikelyDuplicates(noProgram).length === 0, "records with no program are not paired");
    const emptyEmails = [toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"816","attributes":{"tags":{"program":"harbor"}}}}`).data, undefined),
        toApplicationRecord(parseApplication(`{"data":{"type":"individualApplication","id":"817","attributes":{"tags":{"program":"harbor"}}}}`).data, undefined)];
    assert(findLikelyDuplicates(emptyEmails).length === 0, "empty values never match");
    const bizPair = [biz, toApplicationRecord(parseApplication(`{"data":{"type":"businessApplication","id":"723","attributes":{"name":"ACME  test llc","phone":{"countryCode":"1","number":"555-555-0100"},"tags":{"program":"harbor"}}}}`).data, undefined)];
    assert(findLikelyDuplicates(bizPair).length === 1 && bizPair[0].possibleDuplicateOf.length === 0, "business name and phone");

    label("a list page gets possibleDuplicateOf from its own records only");
    const page = applyPossibleDuplicates(riley);
    assert(page[0].possibleDuplicateOf.join(",") === "802,805", "801 matches 802 and 805, in record order");
    assert(page[1].possibleDuplicateOf.join(",") === "801,805", "802 points back at 801 and on to 805");
    assert(page[2].possibleDuplicateOf.length === 0 && page[3].possibleDuplicateOf.length === 0, "the other Riley and the other program have none");
    assert(page[4].possibleDuplicateOf.join(",") === "801,802", "805 points back at 801 and 802");
    assert(JSON.stringify(page).includes("000000005") === false, "still no SSN on any record");
}

function businessInput(): BusinessApplicationInput {
    const address: ApplicationAddress = { street: "1 Test St", city: "New York", state: "NY", postalCode: "10001", country: "US" };
    const phone: ApplicationPhone = { countryCode: "1", number: "5555550100" };
    const name: ApplicationFullName = { first: "Olive", last: "Owner" };
    const person: ApplicationPerson = {
        fullName: name,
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
        contact: { fullName: name, email: "ops@acme.test", phone },
        officer: person,
        beneficialOwners: [person],
        yearOfIncorporation: "2014",
        businessVertical: "TechnologyMediaOrTelecom",
    };
}
