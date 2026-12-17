// Offline tests for the sandbox seeders (src/seed.ts): no network, no secret.
// Input validation and the pure helper run for real; every operation is shown
// to stop at the missing secret before any request. Live behaviour is UNVERIFIED.

import { label, expectException } from "submilli:test";
import {
    advanceSandboxCheckPayment,
    applicationInputFor,
    approveSandboxCheckDeposit,
    clearSandboxCheckDeposit,
    completeSandboxReceivedAch,
    createSandboxCheckPayment,
    createSandboxReceivedAch,
    IndividualApplicationInput,
    markCardSuspectedFraud,
    receiveSandboxWire,
    returnSandboxCheckDeposit,
    setInterchange,
    transmitSandboxCheckDeposit,
    transmitSandboxWire,
    seedDuplicateApplicationPair,
} from "@cannavaro-labs/unit";
import { AppResource } from "../src/applications";
import { copyApplicationInput, duplicatePairMatches, interchangeHundredthsOfCent } from "../src/seed";

const PERSON: IndividualApplicationInput = {
    program: "unit",
    firstName: "Dana",
    lastName: "Demo",
    email: "dana.demo@example.com",
    phoneCountryCode: "1",
    phoneNumber: "5555550111",
    street: "100 Example Street",
    city: "Austin",
    state: "TX",
    postalCode: "78701",
    country: "US",
    dateOfBirth: "1990-01-15",
    ssn: "721074111",
    occupation: "ArchitectOrEngineer",
};

function main(): void {
    label("reserved SSNs steer the application outcome");
    assert(applicationInputFor("Denied", PERSON).ssn === "000000001", "Denied");
    assert(applicationInputFor("AwaitingDocuments", PERSON).ssn === "000000003", "AwaitingDocuments");
    assert(applicationInputFor("PendingReview", PERSON).ssn === "000000004", "PendingReview");
    assert(applicationInputFor("Approved", PERSON).ssn === "721074111", "Approved keeps the caller's SSN");
    assert(applicationInputFor("Denied", PERSON).program === "unit", "program is kept");
    assert(PERSON.ssn === "721074111", "the input is not changed");

    label("bad input is refused before the token is read");
    expectException(() => { markCardSuspectedFraud("1 2"); }, "RangeError");
    expectException(() => { setInterchange("201", "401", 0); }, "RangeError");
    expectException(() => { setInterchange("201", "401", 0.00005); }, "RangeError");
    expectException(() => { setInterchange("201", "401", -0.0121); }, "RangeError");
    expectException(() => { setInterchange("201", "401", 0.1 + 0.2); }, "RangeError");
    expectException(() => { setInterchange("201", "401", NaN); }, "RangeError");
    expectException(() => { setInterchange("", "401", 100); }, "RangeError");
    expectException(() => { approveSandboxCheckDeposit(""); }, "RangeError");
    expectException(() => { transmitSandboxCheckDeposit("x/y"); }, "RangeError");
    expectException(() => { clearSandboxCheckDeposit(""); }, "RangeError");
    expectException(() => { returnSandboxCheckDeposit("."); }, "RangeError");
    expectException(() => { createSandboxCheckPayment("201", { amountCents: 0 }); }, "RangeError");
    expectException(() => { createSandboxCheckPayment("201", { amountCents: 100, checkNumber: "" }); }, "RangeError");
    expectException(() => { advanceSandboxCheckPayment("1001", "teleport" as "mail"); }, "RangeError");
    expectException(() => { receiveSandboxWire("201", { amountCents: -5 }); }, "RangeError");
    expectException(
        () => { receiveSandboxWire("201", { amountCents: 100, description: "x".repeat(51) }); },
        "RangeError",
    );
    expectException(() => { transmitSandboxWire(""); }, "RangeError");
    expectException(() => { createSandboxReceivedAch("201", { amountCents: 100, companyName: "x".repeat(17) }); }, "RangeError");
    expectException(() => { createSandboxReceivedAch("201", { amountCents: 100, description: "01234567890" }); }, "RangeError");
    expectException(() => { completeSandboxReceivedAch("a b"); }, "RangeError");

    label("interchange: dollars in, exact hundredths of a cent out");
    assert(interchangeHundredthsOfCent(0.0121) === 121, "0.0121 dollars is 121");
    assert(interchangeHundredthsOfCent(1.5) === 15000, "1.5 dollars is 15000");
    assert(interchangeHundredthsOfCent(0.0001) === 1, "the smallest unit is 1");
    assert(interchangeHundredthsOfCent(0.07) === 700, "0.07 is exactly 700 (a float product gives 700.0000000000001)");
    assert(interchangeHundredthsOfCent(0.29) === 2900, "0.29 is exactly 2900 (a float product gives 2899.9999999999995)");
    assert(interchangeHundredthsOfCent(100) === 1000000, "whole dollars");
    expectException(() => { interchangeHundredthsOfCent(0); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(-1); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(0.00005); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(0.12345); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(0.1 + 0.2); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(1e-7); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(1e21); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(Infinity); }, "RangeError");
    expectException(() => { interchangeHundredthsOfCent(NaN); }, "RangeError");

    label("duplicate pair: the live records match under the desk's isDuplicate rule");
    const live = (id: string, email: string, program: string, ssn: string): AppResource => ({
        id,
        type: "individualApplication",
        attributes: { email, ssn, tags: { program } },
    });
    const one = live("901", "eli.duplicate@example.com", "unit", "000000004");
    const two = live("902", "Eli.Duplicate@Example.com", "unit", "000000002");
    assert(duplicatePairMatches(one, two, "unit"), "same email in any case, different SSN, same program");
    assert(duplicatePairMatches(two, one, "unit"), "both ways");
    assert(!duplicatePairMatches(one, live("903", "other@example.com", "unit", "000000002"), "unit"), "different email");
    assert(!duplicatePairMatches(one, live("904", "eli.duplicate@example.com", "harbor", "000000002"), "unit"), "other program");
    assert(!duplicatePairMatches(one, one, "unit"), "the same application is not a pair");
    const copy = copyApplicationInput(PERSON, "000000002", "k-2");
    assert(copy.email === PERSON.email && copy.ssn === "000000002" && copy.idempotencyKey === "k-2", "copy keeps the email");
    assert(PERSON.ssn === "721074111" && PERSON.idempotencyKey === undefined, "the input is not changed");
    const noEmail = copyApplicationInput(PERSON, PERSON.ssn, undefined);
    noEmail.email = " ";
    const noProgram = copyApplicationInput(PERSON, PERSON.ssn, undefined);
    noProgram.program = "";
    expectException(() => { seedDuplicateApplicationPair(noEmail); }, "RangeError");
    expectException(() => { seedDuplicateApplicationPair(PERSON, "12345"); }, "RangeError");
    expectException(() => { seedDuplicateApplicationPair(noProgram); }, "RangeError");

    label("without the secret every seeder stops before any request");
    requireTokenError(expectException(() => { markCardSuspectedFraud("301"); }));
    requireTokenError(expectException(() => { setInterchange("201", "401", 0.0121); }));
    requireTokenError(expectException(() => { seedDuplicateApplicationPair(PERSON); }));
    requireTokenError(expectException(() => { approveSandboxCheckDeposit("601"); }));
    requireTokenError(expectException(() => { transmitSandboxCheckDeposit("601"); }));
    requireTokenError(expectException(() => { clearSandboxCheckDeposit("601"); }));
    requireTokenError(expectException(() => { returnSandboxCheckDeposit("601"); }));
    requireTokenError(expectException(() => { createSandboxCheckPayment("201", { amountCents: 2600000 }); }));
    requireTokenError(expectException(() => { advanceSandboxCheckPayment("1001", "mail"); }));
    requireTokenError(expectException(() => { receiveSandboxWire("201", { amountCents: 500000 }); }));
    requireTokenError(expectException(() => { transmitSandboxWire("701"); }));
    requireTokenError(expectException(() => { createSandboxReceivedAch("201", { amountCents: 12500 }); }));
    requireTokenError(expectException(() => { completeSandboxReceivedAch("801"); }));
}

function requireTokenError(error: Error): void {
    assert(error.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
}
