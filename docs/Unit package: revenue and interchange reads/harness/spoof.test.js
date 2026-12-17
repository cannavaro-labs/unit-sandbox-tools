// End-to-end checks against a FAKE Unit and a FAKE policy (Node harness, not submilli's runtime).
// Claim under test: no caller input can make an ordinary account read as revenue or reserve.
const sim = globalThis.__sim;
const lib = require(process.env.UNIT_LIB);

const account = (id, customerId, tags) => ({
  data: { id, type: "depositAccount", attributes: { name: "acct " + id, status: "Open", balance: 1000, available: 1000, hold: 0, tags: tags || {} },
    relationships: customerId ? { customer: { data: { id: customerId, type: "customer" } } } : {} },
});
const customer = (id, program) => ({ data: { id, type: "individualCustomer", attributes: { tags: { program } } } });
const DB = {
  "/accounts/201": account("201", "c1"),            // an ordinary customer account, program unit
  "/accounts/9001": account("9001", null, { program: "unit" }), // org revenue account
  "/accounts/9002": account("9002", null, { program: "unit" }), // org reserve account
  "/accounts/9003": account("9003", null, { program: "other" }),// org revenue account of another program
  "/customers/c1": customer("c1", "unit"),
};
sim.unit = (url) => {
  const path = new URL(url).pathname;
  if (new URL(url).host !== "api.s.unit.sh") throw new Error("non-sandbox host " + url);
  if (DB[path]) return { status: 200, body: JSON.stringify(DB[path]) };
  if (path === "/transactions") return { status: 200, body: JSON.stringify({ data: [] }) };
  return { status: 404, body: JSON.stringify({ errors: [{ title: "Not found" }] }) };
};
sim.secrets = { UNIT_SANDBOX_TOKEN: "t", UNIT_ORG_ACCOUNTS: JSON.stringify({ revenue: ["9001", "9003"], reserve: ["9002"] }) };
// Policy: only revenue accounts of program unit may be read (an ordinary account is denied).
sim.deny = (name, f) => !(f.program === "unit" && f.accountKind === "revenue");
const last = () => sim.checks[sim.checks.length - 1];
const reset = () => { sim.checks.length = 0; sim.requests.length = 0; };
let n = 0;
const ok = (c, m) => { n++; if (!c) throw new Error("FAIL: " + m); };
const throws = (fn) => { try { fn(); } catch (e) { return e; } throw new Error("expected a throw"); };

console.log("spoof harness");
// 1. A listed account reads as revenue and passes; the facts come from the live id.
reset(); let a = lib.getRevenueAccount("9001");
ok(a.accountKind === "revenue" && last().facts.accountKind === "revenue" && last().facts.program === "unit", "listed revenue account");

// 2. An ordinary account is a customer, whatever the caller passes (old config argument, extra args, kind-like fields).
for (const args of [["201"], ["201", { accounts: [{ accountId: "201", accountKind: "revenue" }] }], ["201", "revenue"], [{ id: "201" }]]) {
  reset(); sim.deny = () => false;
  let r; try { r = lib.getRevenueAccount(...args); } catch (e) { if (!(e instanceof RangeError)) throw e; continue; }
  ok(r.accountKind === "customer" && last().facts.accountKind === "customer", "caller cannot make 201 revenue via " + JSON.stringify(args));
}
// 3. With the revenue-only policy, the ordinary account is DENIED on every read function.
sim.deny = (name, f) => !(f.program === "unit" && f.accountKind === "revenue");
const calls = [
  () => lib.getRevenueAccount("201"),
  () => lib.getRevenueAccount("201", { accounts: [{ accountId: "201", accountKind: "revenue" }] }),
  () => lib.listRevenueTransactions("201", undefined, undefined),
  () => lib.listRevenueTransactions("201", { accounts: [{ accountId: "201", accountKind: "revenue" }] }, { tiers: [] }),
  () => lib.checkInterchange("201", { tiers: [{ name: "t", rateBps: 1, fixedCents: 0 }] }),
  () => lib.getInterestTerms("201"),
  () => lib.getInterestTotal({ sinceInterestMonth: "2026-01", untilInterestMonth: "2026-02", accountId: "201" }),
];
for (const c of calls) {
  reset(); const e = throws(c);
  // Denied by the policy, or (old call shapes passing a config where the table now goes) refused as bad input.
  ok(e.name === "PermissionDeniedError" || e instanceof TypeError || e instanceof RangeError, "ordinary account is not read: " + e.message);
  ok(!sim.requests.some((u) => u.includes("/transactions") || u.includes("accrued-interest")), "no data read after denial");
  if (sim.checks.length) ok(last().facts.accountKind === "customer", "kind is customer");
}
// 4. Customer-level interest total is "customer"; org-wide has no kind.
sim.deny = () => false; reset();
try { lib.getInterestTotal({ sinceInterestMonth: "2026-01", untilInterestMonth: "2026-02", customerId: "c1" }); } catch (e) { /* the fake has no interest endpoint: only the check facts matter */ }
ok(last().facts.accountKind === "customer", "customer narrowing is customer");
// 5. Interest total on a listed account carries the list's kind.
reset(); try { lib.getInterestTotal({ sinceInterestMonth: "2026-01", untilInterestMonth: "2026-02", accountId: "9002" }); } catch (e) {}
ok(last().facts.accountKind === "reserve", "listed reserve account in interest total");

// 6. Lists: kind is fixed by the function; only listed accounts of the asked program come back.
reset(); let rev = lib.listRevenueAccounts("unit");
ok(rev.length === 1 && rev[0].id === "9001" && rev[0].accountKind === "revenue", "revenue list is the listed revenue account of program unit");
ok(last().facts.accountKind === "revenue" && last().name === "unit.co/revenueAccounts.list", "list check carries revenue");
let res = lib.listReserveAccounts("unit");
ok(res.length === 1 && res[0].id === "9002" && res[0].accountKind === "reserve", "reserve list");
ok(lib.listRevenueAccounts("other").map((x) => x.id).join() === "9003", "program filter");
ok(lib.listRevenueAccounts("nobody").length === 0, "other program gets nothing");
ok(lib.listRevenueAccounts("unit", "reserve").every((x) => x.accountKind === "revenue"), "a kind argument changes nothing");
// the customer account is never in a list
ok(![...lib.listRevenueAccounts("unit"), ...lib.listReserveAccounts("unit")].some((x) => x.id === "201"), "customer account never listed");

// 7. The secret unset: nothing is revenue; a malformed secret fails closed before any check.
sim.deny = () => false; sim.secrets.UNIT_ORG_ACCOUNTS = undefined; reset();
ok(lib.getRevenueAccount("9001").accountKind === "customer" && lib.listRevenueAccounts("unit").length === 0, "unset secret: everything is customer");
sim.secrets.UNIT_ORG_ACCOUNTS = "{bad"; reset();
const bad = throws(() => lib.getRevenueAccount("9001"));
ok(/UNIT_ORG_ACCOUNTS/.test(bad.message) && sim.checks.length === 0, "malformed secret fails closed, no check call");
for (const list of [() => lib.listRevenueAccounts("unit"), () => lib.listReserveAccounts("unit")]) {
  reset();
  ok(/UNIT_ORG_ACCOUNTS/.test(throws(list).message) && sim.checks.length === 0 && sim.requests.length === 0, "malformed secret: the list reads throw before any check and any request");
}

// 8. Fetch is live: the id in the list but missing in Unit is an error, not a guess.
sim.secrets.UNIT_ORG_ACCOUNTS = JSON.stringify({ revenue: ["9999"] });
ok(/404|Not found/.test(throws(() => lib.listRevenueAccounts("unit")).message), "a listed id that Unit does not know throws");

// 9. Sandbox host only (the fake throws for any other host); secrets read by name only.
ok(sim.requests.every((u) => u.startsWith("https://api.s.unit.sh/")), "sandbox host only");
console.log("  " + n + " harness checks passed");
