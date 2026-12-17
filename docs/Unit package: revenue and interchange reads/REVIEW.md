# Review: revenue and reserve reads (PR 3)

Reviewer: Claude review session, 2026-12-17. Reviewed against the docs digest and the desk rules.

## Verdict: READY after the fixes below (2026-12-17 follow-up; the first review said NOT READY)

The follow-up session fixed issues 1 to 3 (see "Follow-up 2026-12-17" at the end). A fresh review of the new code is still recommended, because the same session that fixed it wrote this verdict. Original finding, kept for the record: one thing breaks your rule that governed facts come from the live Unit record: `accountKind` comes from the caller. It needs one decision from you (below). Nothing else blocks it.

## What I checked

- **Reads only.** The file imports only `get`; no transfer, no fee, no write. Requires only `http.get`.
- **Endpoints against the digest.** `GET /accrued-interest/total` (the `filter[since]`/`until` or `sinceInterestMonth`/`untilInterestMonth` pair, plus `accountId` or `customerId`; "exactly one range" is enforced before sending), `GET /transactions` with `filter[accountId]`, `since`, `until`, `GET /accounts/{id}`, `GET /customers/{id}`, `extraFields[account]=interestTerms`. All in the digest. Sandbox host only, secret by name only.
- **Live facts.** `program`, `customerId`, `accountId` and `status` are read from the live account or customer. An account with no customer uses its own `program` tag.
- **Capabilities file** matches the `@capability` lines (43 of 43, same fields).
- **Tests** type-check and pass in my Node harness (see below).

## Issues fixed

None. (The one real problem is a design decision, so I left it.)

## Issues still open

1. **`accountKind` is taken from the caller, not from Unit (blocks).** The caller passes a `RevenueConfig` (list of account ids with a kind) and, for `listRevenueAccounts`, the kind itself. `check()` then gets that `accountKind`. I proved it with a fake Unit: an ordinary customer account of program `unit` was read as `accountKind: "revenue"` just because the caller's config said so. `program` is live, so a rule on `program` alone is safe. A rule like "only revenue or reserve accounts" is **not**. Unit's docs show no way to list or tell apart organization accounts. Pick one:
   - Make the rule use `program` only and stop treating `accountKind` as a governed fact (simplest; say so in the README), or
   - Read the kind from the live account, for example a tag you set on those accounts, and drop the config argument.
   A smaller fix that keeps the design: an account that has a customer is always `customer`, whatever the config says. That closes the worst spoof (customer account passed off as revenue) but not revenue-versus-reserve.
2. **Interchange field and unit are guesses, and they disagree with PR 2.** This PR reads `attributes.interchange` as cents. PR 2's `setInterchange` writes hundredths of a cent. Neither is in the digest. If PR 2's 15000 is read here as cents it shows as $150, not $1.50. Check on the live sandbox.
3. **No README or agent-docs section** for the six new capabilities (the author's STATUS lists it as "next"). Agents will not see these functions in `docs/readme.md`.
4. **Organization-wide interest total has `program: ""`.** A `program == "unit"` rule will deny it. Only totals narrowed to an account or a customer can be allowed. That may be what you want; say so.
5. **Dialect risk.** The file uses `unknown` and `as unknown as` casts; the base code uses neither. Unknown whether `submilli build check` accepts them.
6. Merging will conflict at the end of `lib.ts`, `types.ts` and in `capabilities.yaml` with every other PR (keep both sides).
7. FYI: this branch's STATUS has a message (SE-1217-1) about a second session that was started by mistake. The history shows one line of work and the branch has not moved since 11:41 UTC, so I treated it as settled.

## Unverified (not in the digest, nothing run against Unit)

- `attributes.interchange` on a card transaction (name and cents).
- The shape of the interest-total answer: the code takes the one numeric attribute as the total and throws if there is not exactly one.
- The shape of `attributes.interestTerms` (the query parameter itself is in the digest).
- Whether Unit exposes organization (revenue/reserve) accounts through the normal account call at all.

## What I could not run

- `submilli build check` and `submilli build test` (no `submilli` command here). I type-checked with `tsc` against stub `submilli:*` modules and ran `revenue.test.ts` in Node with stubs.
- The real runtime checks `JSON.parse` results against the declared types; Node does not. Anything that depends on that is untested.
- Nothing was run against the live sandbox.

## Follow-up 2026-12-17

Owner decision: `accountKind` must never come from the caller or agent input. Fixed in commit `66bad22` on this branch.

### What changed

- **`accountKind` is derived, not passed (issue 1).** Option 1 (a field or tag on the live account) was not available: the digest shows a deposit account with only `tags`, which the program sets, and no org-account endpoint. So option 2: an operator-set list in the secret **`UNIT_ORG_ACCOUNTS`**, JSON `{"revenue":[ids],"reserve":[ids]}`, read at call time with `secrets.get` (same way as `UNIT_SANDBOX_TOKEN`). The account is fetched live (`GET /accounts/{id}`); the kind passed to `check()` is the list's classification of the live record's id; an id not in the list is `"customer"`. Unset secret: everything is `"customer"`. Malformed secret (bad JSON, wrong shape, bad id, id in both lists): the call throws before any `check()` or data read, and the error never echoes the value. The secret's name and shape are a design choice of this package, not a Unit feature (said in README, types and code).
- **Caller-supplied kind and config removed.** `RevenueConfig`, `KnownAccount` and every `config` / `accountKind` parameter are gone from the public functions and types. `listRevenueAccounts(program)` now lists revenue accounts only; new `listReserveAccounts(program)` (new capability `unit.co/reserveAccounts.list`) lists reserve accounts, so the kind of a list call is fixed by the function and the policy still sees it.
- **Interchange is dollars (issue 2).** The record's `interchange` is read as a decimal string in dollars (Unit's cards/transaction docs, e.g. `"0.0121"`; the sandbox enrichment input is hundredths of a cent, `121` becomes `"0.0121"`). Output fields: `interchange`, `expectedInterchange`, `interchangeGap` (exact decimal strings in dollars) and summary `actual`, `expected`, `gap`. Math is in whole micro-dollars, so there is no float drift and no rounding; a number, a value with more than 6 decimals or any non-decimal string throws. Tier inputs stay `rateBps` and `fixedCents`; `amountCents` stays cents. The seeders were not touched.
- **Docs (issue 3).** README: the second secret, policy grant, the new reads in the capability table, a section on how the kind is derived and why, and the dollars rule. `docs/readme.md` (agent docs): a section for the seven reads. `capabilities.yaml`: updated signatures, new `reserveAccounts.list`, and a second `secrets.get` requirement for `UNIT_ORG_ACCOUNTS`.
- **Issue 4 (org-wide interest total has `program: ""`)** is now stated in the README. Narrowed to a customer, `accountKind` is `"customer"`.

### Tests (run in my stub harness; see below)

- `packages/unit/tests/revenue.test.ts`: org-list parsing and errors (including "error never echoes the value"), `kindOf`, exact interchange parse/format/math (`0.0121 - 0.0105 = 0.0016`, no float drift), the `121` to `"0.0121"` case, gap and summary strings, and input validation. Passes.
- **Proof that a caller cannot make an ordinary account read as revenue:** `harness/spoof.test.js` runs the real package code against a fake Unit and a fake policy (allow only `program == "unit" && accountKind == "revenue"`). Account 201 is an ordinary customer account of program `unit`. Passing the old config shape, a kind string or extra arguments to every read function still gives `accountKind: "customer"`, the policy denies it, and no transactions or interest are read afterwards. Listed ids read as revenue/reserve; the lists return only listed accounts of the program asked for; unset secret means all customers; a malformed secret fails closed. 37 checks pass. I also broke `kindOf` on purpose (always revenue) and the tests failed, then restored it.
- How to run: `bash "docs/Unit package: revenue and interchange reads/harness/run.sh"` (needs `tsc` and `node`). It type-checks `--strict` against stub `submilli:*` declarations and runs both test files with stub modules.

### Still open

1. **Not run:** `submilli build check` / `submilli build test` (no `submilli` CLI here), and nothing against the live sandbox. The real runtime checks `JSON.parse` results against declared types; Node does not.
2. **Dialect risk (issue 5) remains:** the file still uses `as` casts, `unknown` (via `as unknown as`) and `Record<string, string[] | undefined>`; whether `submilli build check` accepts them is unknown.
3. **Unverified, not in the digest:** the field name `attributes.interchange` (its dollar-string format is from Unit's cards/transaction docs); the interest-total response shape; `extraFields[account]=interestTerms` and its response; whether Unit's `/accounts/{id}` returns org accounts at all.
4. **Secret grant:** `capabilities.yaml` now requires a second `secrets.get` with filter `name == "UNIT_ORG_ACCOUNTS"`. I wrote it by hand; the build may derive or reorder it differently (the first filter is `name == "UNIT_SANDBOX_TOKEN"`). Whoever builds must confirm, and the operator must grant both names (README policy block updated).
5. **The list is trusted.** An id the operator puts in `UNIT_ORG_ACCOUNTS` is treated as revenue or reserve even if the live record has a customer; the package does not second-guess it, because Unit's docs do not say org accounts never have a customer.
6. **PR 2 alignment:** PR 2 (seeders) was not touched. Its `setInterchange` should write hundredths of a cent as its input says; this PR now reads the record as dollars, so a seeded `121` should show as `"0.0121"`. Confirm on the live sandbox.
7. Merge conflicts at the end of `lib.ts`, `types.ts`, `capabilities.yaml` and `docs/readme.md` with other PRs (keep both sides) are unchanged.
