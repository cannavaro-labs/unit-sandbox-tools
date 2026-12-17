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

(filled in as research completes)

## Outbox

(none yet)
