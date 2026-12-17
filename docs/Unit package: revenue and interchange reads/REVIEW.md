# Review: revenue and reserve reads (PR 3)

Reviewer: Claude review session, 2026-12-17. Reviewed against the docs digest and the desk rules.

## Verdict: NOT READY

One thing breaks your rule that governed facts come from the live Unit record: `accountKind` comes from the caller. It needs one decision from you (below). Nothing else blocks it.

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
