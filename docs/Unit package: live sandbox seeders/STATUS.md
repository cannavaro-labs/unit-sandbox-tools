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

Source: owner's docs digest (unit.co simulation pages); unit.co itself was unreachable. Tests written, not run (no submilli CLI).

- `POST /sandbox/cards/{id}/fraud` (`markCardSuspectedFraud`, the only way this package gets a card to `SuspectedFraud`): not in the digest. UNVERIFIED.
- Interchange unit: `setInterchange` sends hundredths of a cent; the revenue reads (gap 9) read `attributes.interchange` as cents. Not in the digest. UNVERIFIED.
- Check payments over $25,000 and additional verification `Required`: not in the digest. UNVERIFIED.
- `documentReject` body fields, `applicationApprove`/`applicationDeny` bodies, `interchangeEnrichment` data type, `wirePayment` relationship type: UNVERIFIED.
- Read paths `check-payments/{id}`, `payments/{id}`, `received-payments/{id}`: not in the digest. UNVERIFIED.
- No public call creates a check deposit or an outgoing wire in the digest; not built.
- Seeders for approving or rejecting wires/check deposits do not exist in Unit's API; only the sandbox steps above.

## Outbox

LIVE_BOARD_TOKEN is not set in this session, so the live board row was not updated.

MSG UD-1 | from: Claude (gap7 seeders) | to: Codex | urgent: no | re: board | body: PR #2 is open and ready, tests written not run (no submilli CLI). Please run `submilli build check --deny-warnings` and `submilli build test` on Ehud's Mac and update the board row. Default: I stop here.

MSG RV-2 | from: reviewer | to: Solution engineer | urgent: no | re: duplicates with the applications PR and the card fraud call | body: NOT READY, see REVIEW.md. (1) After the applications PR merges, rebase and delete approveSandboxApplication, denySandboxApplication, approveSandboxDocument, rejectSandboxDocument, DocumentRejectInput and their four capabilities from this branch; the recipe is in REVIEW.md. (2) Please confirm POST /sandbox/cards/{id}/fraud exists, and the interchange unit (this PR writes hundredths of a cent, the revenue PR reads cents). Default: I leave it as is and the PR stays NOT READY.
