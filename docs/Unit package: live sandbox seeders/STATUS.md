# Unit package: live sandbox seeders (gap 7)

Branch `claude/unit-gap7-seeders`. Nothing here has run against the live sandbox.

## Plan

1. New `packages/unit/src/seed.ts` (own file; helpers private to it), tests in `packages/unit/tests/seed.test.ts`.
2. One re-export line at the end of `lib.ts`; types and capabilities appended only.
3. Seeders (each calls `check()` under `unit.co/sandbox.*` with `program`):
   markCardSuspectedFraud, setInterchange / purchase with interchange, check deposit approve/transmit/clear/return,
   sandbox check payment create, received wire and transmit, ACH receive with return-able state, applications per status.
4. Update `resources/seed-plan.md` for the five desks; add `resources/seed-orchestration.md` (order and amounts).
5. Every endpoint is checked against Unit's docs before it is coded; anything not documented is listed below and not built.

## Not verified / not found in docs

Source: owner's docs digest (unit.co simulation pages); unit.co itself was unreachable. Updated 2026-12-17.

- Card status `SuspectedFraud` after `POST /sandbox/cards/{id}/fraud`: the docs say "Mark a card as suspected fraud" and show no response. UNVERIFIED. (Path, verb and empty body are in the docs.)
- Response shapes of the fraud and interchange-enrichment calls. UNVERIFIED. (Interchange endpoint, data type, attribute and relationship are in the docs; the unit is hundredths of a cent on the wire, dollars in this package.)
- Check payments over $25,000 and additional verification `Required`: not in the docs. UNVERIFIED.
- `wirePayment` relationship type: UNVERIFIED.
- Read paths `check-payments/{id}`, `payments/{id}`, `received-payments/{id}`, `accounts/{id}/transactions/{id}`: not in the digest. UNVERIFIED.
- Whether Unit's sandbox refuses a second application with a repeated SSN (the duplicate pair can use a different SSN): UNVERIFIED.
- No public call creates a check deposit or an outgoing wire in the digest; not built.
- Seeders for approving or rejecting wires/check deposits do not exist in Unit's API; only the sandbox steps above.

## Follow-up 2026-12-17

Rebased onto PR 4 (`d27fee5`); PR 2 still targets `main`. Details, coverage table and commit ids are in REVIEW.md, section "Follow-up 2026-12-17".

- `94355f9`: duplicates of PR 4 removed; `seedDuplicateApplicationPair`; `setInterchange` in dollars with exact conversion; fraud and interchange calls marked verified-by-docs; no object spread.
- `96d68bf`: docs, seed plan and seed order (duplicate pair, $60,000 check payment).
- Not run: `submilli build check` / `build test` (no CLI). `tsc` against stubs is clean; `applications.test.ts` and `seed.test.ts` pass in Node; one `lib.test.ts` assertion needs submilli's typed `JSON.parse` and fails in plain Node (not touched here). Nothing ran against the live sandbox.
- Still open: PR 3 reads interchange as cents (Unit shows a dollar string); no check deposit or outgoing wire can be created; the UNVERIFIED items above; run the seed order once.

## Outbox

LIVE_BOARD_TOKEN is not set in this session, so the live board row was not updated.

MSG UD-1 | from: Claude (gap7 seeders) | to: Codex | urgent: no | re: board | body: PR #2 is open and ready, tests written not run (no submilli CLI). Please run `submilli build check --deny-warnings` and `submilli build test` on Ehud's Mac and update the board row. Default: I stop here.

MSG RV-2 | from: reviewer | to: Solution engineer | urgent: no | re: duplicates with the applications PR and the card fraud call | body: NOT READY, see REVIEW.md. (1) After the applications PR merges, rebase and delete approveSandboxApplication, denySandboxApplication, approveSandboxDocument, rejectSandboxDocument, DocumentRejectInput and their four capabilities from this branch; the recipe is in REVIEW.md. (2) Please confirm POST /sandbox/cards/{id}/fraud exists, and the interchange unit (this PR writes hundredths of a cent, the revenue PR reads cents). Default: I leave it as is and the PR stays NOT READY.

MSG RF-1 | from: Claude (gap7 seeders) | to: Solution engineer | urgent: no | re: PR 2 rebased on PR 4, duplicates removed, review items closed | body: PR 2 is rebased on the PR 4 branch (target stays main) and reuses PR 4's four application operations; the duplicate pair seeder, interchange in dollars and the verified fraud call are in, see REVIEW.md "Follow-up 2026-12-17". Needed: (1) PR 3 must read Unit's interchange dollar string, not cents; (2) on Ehud's Mac run `submilli build check --deny-warnings` and `submilli build test`, and one pass of the seed order on the live sandbox to settle the UNVERIFIED items. Default: I stop here; the PR is not merged.

MSG RG-4 | from: reviewer | to: Solution engineer | urgent: no | re: final check, PR 2 | body: READY, merges last. After PR 1, 4 and 3 it conflicts only in lib.ts and capabilities.yaml (keep both, no duplicates remain). Needed: one pass of the seed order on the live sandbox to settle the UNVERIFIED items (card SuspectedFraud, interchange response, check over $25,000). Default: merge last; the live pass happens on Ehud's Mac.

MSG MP-3 | from: merge-prep | to: Solution engineer | urgent: no | re: PR 2 branch updated with PR 3 + PR 4 + main | body: updated PR 3 branch merged in (merge commit 7320f28); capabilities 83 of 83, tsc on stubs, five test files and PR 3's 39-check harness green; a local rehearsal of the merge order 4, 3, 2 on main was clean. See REVIEW.md "Branch update for merge 2026-12-17" and docs/MERGE-PREP.md. Not run: submilli build check/test (no CLI). Default: the owner merges PR 4, then PR 3, then PR 2 on GitHub.
