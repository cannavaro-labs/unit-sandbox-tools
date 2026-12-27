// Node harness (not submilli's runtime): wire and check reviewer reads, outgoing wire creation and
// sandbox wire approve against a FAKE Unit. No network, no real secret, never the live sandbox.
// Run after tsc via docs/compile-fix/tools/run-all.sh. Swaps in an http stub with `post`.
const path = require("path");
require(path.join(process.env.H, "stubs/runtime.js"));
const Module = require("module");
const sim = globalThis.__sim;
const posts = [];
const prior = Module._load;
Module._load = function (request, ...rest) {
  if (request === "submilli:http") {
    return { __esModule: true,
      get(url, headers) { sim.requests.push(url); const r = sim.unit(url, headers); return { ok: r.status < 400, status: r.status, statusText: String(r.status), body: r.body }; },
      post(url, body, headers) { posts.push({ url, body }); const r = sim.post(url, body); return { ok: r.status < 400, status: r.status, statusText: String(r.status), body: r.body }; },
    };
  }
  return prior.call(this, request, ...rest);
};
const lib = require(process.env.UNIT_LIB);
let passed = 0;
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); passed++; console.log("  ok - " + m); };

const rel = { account: { data: { type: "account", id: "201" } }, customer: { data: { type: "customer", id: "101" } } };
const beneficiary = { name: "April Oniel", routingNumber: "812345678", accountNumber: "1000000001",
  address: { street: "20 Ingram St", street2: "Apt 4", city: "Forest Hills", state: "CA", postalCode: "11375", country: "US" } };
const wires = {
  "1135": { type: "wirePayment", id: "1135", attributes: { createdAt: "2026-12-20T12:19:18.639Z", amount: 2500000, direction: "Credit",
    description: "Invoice 4471 deposit", counterparty: beneficiary, status: "PendingReview", tags: { program: "unit" } }, relationships: rel },
  "1137": { type: "wirePayment", id: "1137", attributes: { createdAt: "2026-12-20T12:19:18.639Z", amount: 700, direction: "Credit",
    description: "Sent wire", counterparty: { name: "April Oniel", routingNumber: "812345678" }, status: "Sent",
    settlementDate: "2026-12-21", imadOmad: { imad: "123456", omad: "654321" } }, relationships: rel },
  "900": { type: "bookPayment", id: "900", attributes: { createdAt: "2026-12-20T12:19:18.639Z", amount: 1200, direction: "Debit",
    description: "Move", status: "Sent" }, relationships: { account: rel.account, counterpartyAccount: { data: { type: "account", id: "202" } } } },
};
const checks = [
  { type: "checkPayment", id: "1101", attributes: { createdAt: "2026-12-01T10:00:00.000Z", amount: 2600000, status: "PendingReview",
    memo: "Invoice 77", originated: false, checkNumber: "1042", pendingReviewReasons: ["NameMissMatch"], additionalVerificationStatus: "Required",
    counterparty: { name: "Casey Moore", address: { street: "5230 Newell Rd", city: "Palo Alto", state: "CA", postalCode: "94303" } },
    returnCutoffTime: "2026-12-02T16:50:00.000Z" }, relationships: rel },
  { type: "checkPayment", id: "1102", attributes: { createdAt: "2026-12-01T10:00:00.000Z", amount: 4000, status: "Processed", originated: true,
    checkNumber: "1043" }, relationships: rel },
];
let wireCreateFails = false;
sim.secrets = { UNIT_SANDBOX_TOKEN: "t" };
sim.unit = (url) => {
  const p = new URL(url).pathname;
  const json = (status, data) => ({ status, body: JSON.stringify(data) });
  if (p === "/payments") return json(200, { data: Object.values(wires) });
  let m = p.match(/^\/payments\/(\d+)$/);
  if (m) return wires[m[1]] ? json(200, { data: wires[m[1]] }) : json(404, { errors: [{ title: "Not found" }] });
  if (p === "/accounts/201") return json(200, { data: { type: "depositAccount", id: "201", attributes: { status: "Open", tags: { program: "unit" } },
    relationships: { customer: { data: { type: "customer", id: "101" } } } } });
  if (p === "/customers/101") return json(200, { data: { type: "individualCustomer", id: "101", attributes: { tags: { program: "unit" } } } });
  if (p === "/check-payments") return json(200, { data: checks });
  m = p.match(/^\/check-payments\/(\d+)$/);
  if (m) { const c = checks.find((x) => x.id === m[1]); return c ? json(200, { data: c }) : json(404, { errors: [{ title: "Not found" }] }); }
  return json(404, { errors: [{ title: "Not found " + p }] });
};
sim.post = (url, body) => {
  const p = new URL(url).pathname;
  if (p === "/payments") {
    if (wireCreateFails) return { status: 403, body: JSON.stringify({ errors: [{ title: "Wires are not enabled for this organization" }] }) };
    const a = JSON.parse(body).data.attributes;
    return { status: 201, body: JSON.stringify({ data: { type: "wirePayment", id: "1200", attributes: { createdAt: "2026-12-27T10:00:00.000Z",
      amount: a.amount, direction: "Credit", description: a.description, counterparty: a.counterparty, status: "PendingReview", tags: a.tags }, relationships: rel } }) };
  }
  if (p === "/sandbox/wire/approve") {
    wires["1135"].attributes.status = "Pending";
    return { status: 200, body: JSON.stringify({ data: { type: "wirePayment", id: "1135", attributes: { amount: 2500000 } } }) };
  }
  return { status: 404, body: "{}" };
};
const lastCheck = (name) => [...sim.checks].reverse().find((c) => c.name === name);
const reset = () => { sim.checks = []; sim.deny = () => false; };

console.log("wire and check review e2e (fake Unit)");

reset();
const page = lib.listPayments("unit");
const w = page.items.find((i) => i.id === "1135");
ok(w && w.counterparty && w.counterparty.name === "April Oniel" && w.counterparty.routingNumber === "812345678" && w.counterparty.accountNumber === "1000000001", "listPayments: wire beneficiary name, routing and account");
ok(w.counterparty.address.street2 === "Apt 4" && w.counterparty.address.postalCode === "11375", "listPayments: wire beneficiary address");
ok(w.status === "PendingReview" && w.counterpartyAccountId === "", "listPayments: existing fields unchanged");
const sent = page.items.find((i) => i.id === "1137");
ok(sent.settlementDate === "2026-12-21" && sent.imadOmad.imad === "123456" && sent.counterparty.accountNumber === "", "listPayments: sent wire settlement date and IMAD/OMAD, missing account number empty");
const book = page.items.find((i) => i.id === "900");
ok(book.counterparty === null && book.imadOmad === null && book.counterpartyAccountId === "202", "listPayments: book payment has no beneficiary");
ok(lastCheck("unit.co/payments.list").facts.program === "unit", "listPayments check payload program");

reset();
const got = lib.getPayment("1135");
ok(got.counterparty.name === "April Oniel" && got.counterparty.address.city === "Forest Hills", "getPayment: beneficiary");
const gc = lastCheck("unit.co/payments.get").facts;
ok(gc.program === "unit" && gc.accountId === "201" && gc.customerId === "101" && gc.status === "PendingReview" && gc.amount === 25000, "getPayment check payload unchanged (" + JSON.stringify(gc) + ")");

reset();
const cp = lib.listCheckPayments("unit");
const c1 = cp.items.find((i) => i.id === "1101");
ok(c1.counterparty && c1.counterparty.name === "Casey Moore" && c1.counterparty.address.street === "5230 Newell Rd" && c1.counterparty.address.country === "", "listCheckPayments: payee name and address");
ok(c1.returnCutoffTime === "2026-12-02T16:50:00.000Z" && c1.originated === false, "listCheckPayments: return cutoff and originated false");
const c2 = cp.items.find((i) => i.id === "1102");
ok(c2.counterparty === null && c2.returnCutoffTime === "" && c2.originated === true, "listCheckPayments: missing payee and cutoff");
reset();
const g1 = lib.getCheckPayment("1101");
ok(g1.counterparty.name === "Casey Moore" && g1.returnCutoffTime === "2026-12-02T16:50:00.000Z", "getCheckPayment: payee and cutoff");
ok(lastCheck("unit.co/checkPayments.get").facts.program === "unit", "getCheckPayment check payload program");

const input = () => ({ accountId: "201", amountCents: 2500000, description: "Invoice 4471 deposit",
  counterparty: { name: "April Oniel", routingNumber: "812345678", accountNumber: "1000000001",
    address: { street: "20 Ingram St", city: "Forest Hills", state: "CA", postalCode: "11375", country: "US" } },
  idempotencyKey: "seed-wire-1", tags: { batch: "demo" } });

reset();
let before = posts.length;
const created = lib.createWirePayment(input());
const post = posts[before];
ok(posts.length === before + 1 && post.url === "https://api.s.unit.sh/payments", "createWirePayment POSTs /payments");
const body = JSON.parse(post.body);
ok(body.data.type === "wirePayment" && body.data.attributes.amount === 2500000 && body.data.attributes.description === "Invoice 4471 deposit", "create body: type, amount in cents, description");
ok(body.data.attributes.counterparty.name === "April Oniel" && body.data.attributes.counterparty.address.country === "US", "create body: beneficiary");
ok(body.data.attributes.idempotencyKey === "seed-wire-1" && body.data.attributes.tags.program === "unit" && body.data.attributes.tags.batch === "demo", "create body: idempotency key and tags with program");
ok(body.data.relationships.account.data.id === "201" && body.data.relationships.account.data.type === "depositAccount", "create body: account relationship uses the live account type");
ok(created.id === "1200" && created.status === "PendingReview" && created.counterparty.name === "April Oniel" && created.tags.program === "unit", "created wire mapped with beneficiary and status");
const wc = lastCheck("unit.co/payment.createWire").facts;
ok(wc.program === "unit" && wc.customerId === "101" && wc.accountId === "201" && wc.status === "Open", "createWire check payload: program, customer, account, account status from live records (" + JSON.stringify(wc) + ")");
ok(wc.amount === 25000 && wc.amountCents === 2500000 && wc.counterpartyName === "April Oniel" && wc.counterpartyRoutingNumber === "812345678" && wc.counterpartyAccountNumber === "1000000001", "createWire check payload: amount and beneficiary");
ok(sim.checks.findIndex((c) => c.name === "unit.co/payment.createWire") >= 0 && posts.length === before + 1, "check ran before the POST");

reset();
sim.deny = (name) => name === "unit.co/payment.createWire";
before = posts.length;
let err = null; try { lib.createWirePayment(input()); } catch (e) { err = e; }
ok(err !== null && err.name === "PermissionDeniedError" && posts.length === before, "denied createWirePayment sends nothing (" + (err && err.message) + ")");

reset();
wireCreateFails = true;
err = null; try { lib.createWirePayment(input()); } catch (e) { err = e; }
ok(err !== null && err.message.includes("Wires are not enabled"), "Unit refusal surfaces Unit's error title (" + (err && err.message) + ")");
wireCreateFails = false;

reset();
before = posts.length;
err = null; try { lib.createWirePayment({ ...input(), counterparty: { ...input().counterparty, routingNumber: "12" } }); } catch (e) { err = e; }
ok(err !== null && err.constructor.name === "RangeError" && posts.length === before, "bad routing number refused before any request");

reset();
before = posts.length;
const approved = lib.approveSandboxWire("1135");
const apost = posts[before];
ok(apost && apost.url === "https://api.s.unit.sh/sandbox/wire/approve", "approveSandboxWire POSTs /sandbox/wire/approve");
const abody = JSON.parse(apost.body);
ok(abody.data.type === "approveWirePayment" && abody.data.relationships.payment.data.id === "1135", "approve body: approveWirePayment for the wire");
const ac = lastCheck("unit.co/sandbox.wireApprove").facts;
ok(ac.program === "unit" && ac.accountId === "201" && ac.customerId === "101" && ac.status === "PendingReview" && ac.amount === 25000 && ac.amountCents === 2500000, "approve check payload from the live wire (" + JSON.stringify(ac) + ")");
ok(approved.id === "1135" && approved.status === "Pending" && approved.program === "unit" && approved.amountCents === 2500000, "approve result read back after the call");

reset();
before = posts.length;
err = null; try { lib.approveSandboxWire("1137"); } catch (e) { err = e; }
ok(err !== null && err.message.includes("PendingReview") && posts.length === before, "approve refuses a wire that is not PendingReview (" + (err && err.message) + ")");
err = null; try { lib.approveSandboxWire("900"); } catch (e) { err = e; }
ok(err !== null && err.message.includes("wire payment") && posts.length === before, "approve refuses a non-wire payment");

reset();
sim.deny = (name) => name === "unit.co/sandbox.wireApprove";
before = posts.length;
wires["1135"].attributes.status = "PendingReview";
err = null; try { lib.approveSandboxWire("1135"); } catch (e) { err = e; }
ok(err !== null && err.name === "PermissionDeniedError" && posts.length === before, "denied approveSandboxWire (reviewer agent) sends nothing");

reset();
err = null; try { lib.getPayment("4040"); } catch (e) { err = e; }
ok(err !== null && err.message.includes("Not found"), "getPayment error handling: Unit 404 surfaces");

console.log("  " + passed + " wire/check review e2e checks passed");
