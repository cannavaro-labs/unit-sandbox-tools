// Offline tests for the sandbox seeders (src/seed.ts): no network, no secret.
// Input validation and the pure helper run for real; every operation is shown
// to stop at the missing secret before any request. Live behaviour is UNVERIFIED.

import { label, expectException } from "submilli:test";
import {
    advanceSandboxCheckPayment,
    applicationInputFor,
    approveSandboxApplication,
    approveSandboxCheckDeposit,
    approveSandboxDocument,
    clearSandboxCheckDeposit,
    completeSandboxReceivedAch,
    createSandboxCheckPayment,
    createSandboxReceivedAch,
    denySandboxApplication,
    IndividualApplicationInput,
    markCardSuspectedFraud,
    receiveSandboxWire,
    rejectSandboxDocument,
    returnSandboxCheckDeposit,
    setInterchange,
    transmitSandboxCheckDeposit,
    transmitSandboxWire,
} from "@cannavaro-labs/unit";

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
    expectException(() => { approveSandboxApplication("a/b"); }, "RangeError");
    expectException(() => { denySandboxApplication(""); }, "RangeError");
    expectException(() => { approveSandboxDocument("1", "../2"); }, "RangeError");
    expectException(() => { rejectSandboxDocument("1", "2", { reason: " " }); }, "RangeError");
    expectException(() => { markCardSuspectedFraud("1 2"); }, "RangeError");
    expectException(() => { setInterchange("201", "401", 0); }, "RangeError");
    expectException(() => { setInterchange("201", "401", 1.5); }, "RangeError");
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

    label("without the secret every seeder stops before any request");
    const calls: Array<() => void> = [
        () => { approveSandboxApplication("901"); },
        () => { denySandboxApplication("901"); },
        () => { approveSandboxDocument("901", "1"); },
        () => { rejectSandboxDocument("901", "1"); },
        () => { markCardSuspectedFraud("301"); },
        () => { setInterchange("201", "401", 120); },
        () => { approveSandboxCheckDeposit("601"); },
        () => { transmitSandboxCheckDeposit("601"); },
        () => { clearSandboxCheckDeposit("601"); },
        () => { returnSandboxCheckDeposit("601"); },
        () => { createSandboxCheckPayment("201", { amountCents: 2600000 }); },
        () => { advanceSandboxCheckPayment("1001", "mail"); },
        () => { receiveSandboxWire("201", { amountCents: 500000 }); },
        () => { transmitSandboxWire("701"); },
        () => { createSandboxReceivedAch("201", { amountCents: 12500 }); },
        () => { completeSandboxReceivedAch("801"); },
    ];
    for (const call of calls) {
        const error = expectException(call);
        assert(error.message.includes("UNIT_SANDBOX_TOKEN"), "says which secret is missing");
    }
}
