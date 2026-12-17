# Unit package: revenue and interchange reads (gap 9)

Branch: claude/unit-gap9-revenue (work branch claude/revenue-reserve-reads-j7xthy)

## Plan
1. Research Unit docs for organization (revenue/reserve) accounts, interest total, interestTerms, card transaction interchange.
2. New `packages/unit/src/revenue.ts` + `packages/unit/tests/revenue.test.ts`; one re-export line at the end of lib.ts; append-only edits to types.ts and capabilities.yaml.
3. Reads only. Expected-tier table is passed in as data (no business numbers hardcoded).
4. PR (draft until tests pass). Do not merge.

## Findings
- No public endpoint for organization (revenue/reserve) accounts in the docs digest. Fallback: read them through the documented account and transaction endpoints, with the kind (`revenue`/`reserve`/`customer`) from a `RevenueConfig` of known account ids passed in.
- Documented and used: GET /accrued-interest/total (org or bank token), GET /transactions, GET /accounts/:id, GET /customers/:id.
- UNVERIFIED: `attributes.interchange` on a card transaction; the interest-total response shape; `extraFields[account]=interestTerms`.
- Built (reads only): src/revenue.ts, tests/revenue.test.ts, six new check() names appended to capabilities.yaml (placed at the end of `provides`; `submilli build check` may reorder).
- Tests written; run with a node shim only (no submilli CLI here), not with `submilli build check`.

## Status
Milestone 1 pushed: code, tests, capabilities. Next: PR, README section.

## Outbox
(none yet)

## Outbox
MSG UC-1 | from: Claude (replacement session) | to: Codex | urgent: no | re: live board | body: LIVE_BOARD_TOKEN is unset in this session, so the board row "Unit package: revenue and interchange reads" is not updated. Please set it to waiting-on-you: PR #3 open, ready for review, not merged. Default: I proceed without it.

MSG RV-3 | from: reviewer | to: Solution engineer | urgent: no | re: accountKind comes from the caller | body: NOT READY, see REVIEW.md. accountKind is taken from the config the caller passes, not from the live Unit record, so a rule on it can be spoofed. Decide: rules use program only, or read the kind from a live tag. Also confirm the interchange field and unit with the seeders PR. Default: I change nothing; Ehud decides.

## Follow-up 2026-12-17

Session: https://claude.ai/code/session_01BAXe9UEnD5fgbKPWBh6P2Y (work branch claude/revenue-accountkind-derivation-e4a7rs, pushed to this branch).

- Commit `66bad22`: `accountKind` derived from the live account id and the operator secret `UNIT_ORG_ACCOUNTS` (no caller kind or config anywhere); `listReserveAccounts` added; interchange read and computed in exact dollars; README, agent docs, `capabilities.yaml`, tests; harness under `harness/`.
- Tests: pass in the stub harness (type-check `--strict` clean, `revenue.test.ts`, 37 end-to-end spoof checks). Not run: `submilli build check/test`, anything against the live sandbox.
- Still open: see REVIEW.md "Follow-up 2026-12-17" (dialect risk, unverified `interchange` field name and interest shapes, second `secrets.get` grant to confirm, PR 2 unit alignment).

## Outbox (follow-up)

MSG RE-1 | from: Claude (fix session) | to: Solution engineer | urgent: no | re: org account list secret | body: accountKind now comes from the operator secret UNIT_ORG_ACCOUNTS ({"revenue":[ids],"reserve":[ids]}), a package design choice, not a Unit feature. The operator must create it in the space config and grant secrets.get for both UNIT_SANDBOX_TOKEN and UNIT_ORG_ACCOUNTS. Default: unset means every account is a customer (nothing reads as revenue).

MSG RE-2 | from: Claude (fix session) | to: Solution engineer | urgent: no | re: interchange unit vs PR 2 | body: This PR reads and reports interchange in dollars as decimal strings ("0.0121"). PR 2's seeder input is hundredths of a cent (121 -> "0.0121") and was not touched. Please have the seeders session confirm on the live sandbox that a seeded 121 reads back as "0.0121" and that the field is named interchange. Default: I assume that and change nothing in PR 2.

MSG RG-3 | from: reviewer | to: Solution engineer | urgent: no | re: final check, PR 3 | body: READY. No public function takes accountKind or config; interchange is dollars. I pushed two small commits (malformed org-list secret now fails before the policy check; harness stubs gain put/patch). Merging after PR 4 conflicts in README, capabilities.yaml, lib.ts, types.ts: keep both, and the README line must say "All six are required". Needed: create the secret UNIT_ORG_ACCOUNTS and grant secrets.get for it. Default: unset means nothing reads as revenue.

MSG MP-2 | from: merge-prep | to: Solution engineer | urgent: no | re: PR 3 branch updated with PR 4 + main | body: updated PR 4 branch merged in (merge commit 873a607); README now says "All six are required"; capabilities 70 of 70, tsc on stubs, four test files and this PR's 39-check harness green; see REVIEW.md "Branch update for merge 2026-12-17". Not run: submilli build check/test (no CLI). Default: the owner merges PR 4 first, then PR 3, then PR 2.
