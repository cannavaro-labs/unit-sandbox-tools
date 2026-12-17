# Unit package: applications desk + fraud fields

Branch: claude/applications-fraud-fields-eb2mr3 (the task named claude/unit-gap1-applications; the session was pinned to this branch, so work lands here).

## Plan

1. `packages/unit/src/applications.ts` (own file; re-exported by one line at the end of `lib.ts`): applications list/get, documents list/upload/download, request/required documents, cancel, updateBeneficialOwner, business application create, sandbox approve/deny and document approve/reject.
2. `packages/unit/tests/applications.test.ts`.
3. Append-only: `types.ts`, `capabilities.yaml` (new capabilities, `http.put` and `http.patch` requires).
4. F2: `freezeReason` and `suspectedFraudCard` on `account.freeze` and `account.close`; README examples and `resources/fraud-agents.yaml` stop using the demo tag as the allow condition.
5. Docs: package README, `docs/readme.md`.

## Blockers

- The session cannot reach unit.co (proxy 403), so Unit's docs cannot be read yet. Nothing will be invented: anything not confirmed in the docs or the OpenAPI spec is listed here and in the PR.
- The `submilli` CLI is not installed in this container; tests may not be runnable here.

## Outbox

(none yet)
