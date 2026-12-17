# Unit package: revenue and interchange reads (gap 9)

Branch: claude/unit-gap9-revenue (work branch claude/revenue-reserve-reads-j7xthy)

## Plan
1. Research Unit docs for organization (revenue/reserve) accounts, interest total, interestTerms, card transaction interchange.
2. New `packages/unit/src/revenue.ts` + `packages/unit/tests/revenue.test.ts`; one re-export line at the end of lib.ts; append-only edits to types.ts and capabilities.yaml.
3. Reads only. Expected-tier table is passed in as data (no business numbers hardcoded).
4. PR (draft until tests pass). Do not merge.

## Findings
(in progress)

## Outbox
(none yet)
