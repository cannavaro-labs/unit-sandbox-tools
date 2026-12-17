# Unit package: applications desk + fraud fields

Branch: claude/applications-fraud-fields-eb2mr3 (the task named claude/unit-gap1-applications; the session was pinned to this branch, so work lands here).

## Plan

1. `packages/unit/src/applications.ts` (own file; re-exported by one line at the end of `lib.ts`): applications list/get, documents list/upload/download, request/required documents, cancel, updateBeneficialOwner, business application create, sandbox approve/deny and document approve/reject.
2. `packages/unit/tests/applications.test.ts`.
3. Append-only: `types.ts`, `capabilities.yaml` (new capabilities, `http.put` and `http.patch` requires).
4. F2: `freezeReason` and `suspectedFraudCard` on `account.freeze` and `account.close`; README examples and `resources/fraud-agents.yaml` stop using the demo tag as the allow condition.
5. Docs: package README, `docs/readme.md`.

## Done on this branch

- `src/applications.ts` (list/get with evaluation fields, documents list/upload/download, cancel, updateBeneficialOwner, createBusiness, sandbox approve/deny and document approve/reject), re-exported at the end of `lib.ts`.
- `tests/applications.test.ts`. F2 fields on `account.freeze` and `account.close`. `http.put` and `http.patch` in `capabilities.yaml`, README and `resources/fraud-agents.yaml`.
- Built from the owner's docs digest (unit.co itself was blocked). No separate "required documents" endpoint exists in the digest: required documents are the documents with status "Required" (UNVERIFIED value), shown by `listApplicationDocuments` and `documentRequested`.

## Blockers / UNVERIFIED

- No `submilli` CLI here: tests written, not run with `submilli build test`. Type-checked with tsc against stubbed `submilli:*` modules, and the new test file ran green under Node with stubs.
- Nothing ran against the live sandbox.
- `submilli:http` `put`/`patch` signatures assumed to mirror `post(url, body, headers)`; binary upload/download as strings.
- Document attribute names (`documentType`, `reason`, `reasonCode`), the "Required" status, `evaluationFlags`/`decisionReasonCodes` shapes, officer/contact/beneficial-owner shapes, sandbox deny/reject bodies.
- Whether Unit returns `ssn`/`ein` on application reads (`isDuplicate` uses them only when present; email always).
- Freeze accepts only "Fraud" and "Other" in this package; Unit also documents "ByBank" (needs a subReason): not added.
- `resources/seed-plan.md` still says "Freeze account A1 for fraud" is allowed: it now needs a card of A1 in `SuspectedFraud` (gap 7 `markCardSuspectedFraud`).

## Outbox

MSG UA-1 | from: Claude (applications session) | to: Codex | urgent: no | re: PR for applications desk + fraud fields | body: PR to main is open as ready for review, not merged. Tests written, not run with the submilli CLI. Proceeding on that default.

MSG RV-4 | from: reviewer | to: Solution engineer | urgent: no | re: http.put and http.patch | body: READY, see REVIEW.md. The biggest build risk is that submilli:http may not export put and patch, or the capability names may differ. Please confirm with submilli build check when a CLI is available. Also: the cancel and beneficial-owner calls are not in the docs digest (now marked UNVERIFIED). Default: merge after PR 1; fix the build if the check fails.

MSG RG-2 | from: reviewer | to: Solution engineer | urgent: no | re: final check, PR 4 | body: READY, merges second; conflicts with PR 1 in lib.ts, types.ts and capabilities.yaml are append collisions (keep both), see REVIEW.md. Needed after merge: confirm submilli:http exports put and patch (submilli build check). Default: merge it after PR 1; if the build check fails on put/patch, fix the grant names.

MSG MP-1 | from: merge-prep | to: Solution engineer | urgent: no | re: PR 4 branch updated with main (PR 1) | body: `origin/main` merged into this branch (merge commit 9369c44); conflicts in capabilities.yaml, lib.ts, types.ts kept both sides; tsc on stubs, three test files and the capabilities check are green, see REVIEW.md "Branch update for merge 2026-12-17". Not run: submilli build check/test (no CLI). Default: the owner merges PR 4 on GitHub next; PR 3 and PR 2 branches follow this one.
