// Node harness (not submilli's runtime): list -> get -> return for received ACH payments against a FAKE Unit.
// Run after tsc via docs/compile-fix/tools/run-all.sh. Uses the stub runtime, then swaps in an http stub with `post`.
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
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("  ok - " + m); };
const rel = (txn) => ({ account: { data: { type: "depositAccount", id: "201" } }, customer: { data: { type: "customer", id: "101" } },
  ...(txn ? { receivePaymentTransaction: { data: { type: "transaction", id: txn } } } : {}) });
const pay = (id, status, amount, company, txn) => ({ type: "achReceivedPayment", id, attributes: { createdAt: "2026-12-03T09:00:00.000Z", status, amount, direction: "Credit", companyName: company, description: "d" }, relationships: rel(txn) });
const ALL = [pay("1211", "Completed", 12500, "Demo Utility Co", "1311"), pay("1212", "Completed", 320000, "Demo Rent Co", "1312"), pay("1213", "Pending", 500, "Demo Pending Co", "")];
sim.secrets = { UNIT_SANDBOX_TOKEN: "t" };
sim.unit = (url) => {
  const u = new URL(url); const p = u.pathname; const q = u.searchParams;
  if (p === "/received-payments") {
    const hasStatus = q.has("filter[status][0]");
    if (hasStatus && q.has("filter[includeCompleted]")) return { status: 400, body: JSON.stringify({ errors: [{ title: "both filters" }] }) };
    let rows = ALL;
    if (hasStatus) rows = ALL.filter((r) => r.attributes.status === q.get("filter[status][0]"));
    else if (q.get("filter[includeCompleted]") !== "true") rows = ALL.filter((r) => r.attributes.status !== "Completed"); // Unit's default
    return { status: 200, body: JSON.stringify({ data: rows }) };
  }
  const m = p.match(/^\/received-payments\/(\d+)$/);
  if (m) { const r = ALL.find((x) => x.id === m[1]); return r ? { status: 200, body: JSON.stringify({ data: r }) } : { status: 404, body: "{}" }; }
  if (p === "/customers/101") return { status: 200, body: JSON.stringify({ data: { type: "individualCustomer", id: "101", attributes: { tags: { program: "unit" } } } }) };
  return { status: 404, body: JSON.stringify({ errors: [{ title: "Not found " + p }] }) };
};
sim.post = (url, body) => ({ status: 200, body: JSON.stringify({ data: { type: "returnedReceivedAchTransaction", id: "1501", attributes: { amount: 12500, reason: JSON.parse(body).data.attributes.reason }, relationships: { account: { data: { type: "depositAccount", id: "201" } } } } }) });

console.log("received payments e2e (fake Unit)");
let page = lib.listReceivedPayments("unit");
ok(sim.requests[sim.requests.length - 1].includes("filter%5BincludeCompleted%5D=true") || sim.requests.some((r) => r.includes("includeCompleted")), "default list sends includeCompleted");
ok(page.items.length === 3, "default list returns Completed and Pending (3)");
const rent = page.items.find((i) => i.companyName === "Demo Rent Co");
ok(rent.amountCents === 320000 && rent.transactionId === "1312" && rent.status === "Completed", "Demo Rent Co mapped");
ok(page.items.find((i) => i.companyName === "Demo Utility Co").amountCents === 12500, "Demo Utility Co mapped");
page = lib.listReceivedPayments("unit", { includeCompleted: false });
ok(page.items.length === 1 && page.items[0].status === "Pending", "includeCompleted:false is Unit's default: open payments only");
page = lib.listReceivedPayments("unit", { status: "Pending", includeCompleted: true });
ok(page.items.length === 1 && !sim.requests[sim.requests.length - 1].includes("includeCompleted"), "status Pending: no includeCompleted, no 400");

const got = lib.getReceivedPayment("1212");
ok(got.transactionId === "1312", "get: Completed payment has its transaction");
const before = posts.length;
const ret = lib.returnReceivedAchPayment("1212", "UnauthorizedDebitToConsumer");
const post = posts[before];
ok(posts.length === before + 1 && post.url === "https://api.s.unit.sh/returns/1312", "return POSTs returns/<transactionId> (" + post.url + ")");
const body = JSON.parse(post.body);
ok(body.data.type === "returnAch" && body.data.attributes.reason === "UnauthorizedDebitToConsumer" && body.data.relationships.account.data.id === "201" && body.data.relationships.account.data.type === "depositAccount", "return body: returnAch, reason, account");
ok(ret.id === "1501" && ret.receivedPaymentId === "1212", "return result mapped");
let threw = null; try { lib.returnReceivedAchPayment("1213", "UnauthorizedDebitToConsumer"); } catch (e) { threw = e; }
ok(threw !== null && posts.length === before + 1, "Pending payment without a transaction is refused, nothing POSTed (" + (threw && threw.message) + ")");
