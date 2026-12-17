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
