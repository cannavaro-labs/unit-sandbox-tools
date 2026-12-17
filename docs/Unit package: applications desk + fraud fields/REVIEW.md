# Review: applications operations and real fraud fields (PR 4)

Reviewer: Claude review session, 2026-12-17. Reviewed against the docs digest and the desk rules.

## Verdict: READY

It can merge as it is, after PR 1. Two things to know first: it adds two new needs to the whole package (`http.put` and `http.patch`), and a few calls are unverified (below).

## What I checked

I ran every operation against a fake Unit with the demo rules written as code, and looked at what `check()` received and what was sent.

**Fraud desk**
- Freeze with reason `Fraud` while one of the account's cards is `SuspectedFraud`: **allowed**. The card list is read inside the operation (`GET cards?filter[accountId]=…`), not taken from the caller.
- Freeze with reason `Other`: **blocked**, nothing sent.
- Freeze with reason `Fraud` when no card is `SuspectedFraud`: **blocked**.
- Close (either reason): **blocked**, nothing sent. The fraud agent file also has `account.close` on deny.
- On close, `freezeReason` is the account's real Unit freeze reason; on freeze it is the reason asked for. `fraudFlag` (the old demo tag) is still passed, for compatibility.

**Applications desk** (program unit)
- Upload a document: **allowed** only when the application is `AwaitingDocuments` and that document is `Required` (`documentRequested: true`). **Blocked** when the application is `PendingReview`, or when the document is already received. The PUT goes to the sandbox host with the file's content type.
- Cancel an application that is a duplicate: **allowed** (`isDuplicate: true`).
- Edit a beneficial owner: **blocked** by default (nothing sent). If a rule did allow it, the call still refuses an owner that does not belong to the application.
- Approve / deny an application and approve / reject a document are separate `sandbox.*` capabilities, for seeding only.
- All five governed fields (`program`, `status`, `applicationType`, `documentRequested`, `isDuplicate`) are read from the live application and its documents inside the operation.

**Endpoints against the digest.** In the digest and matching: applications create (business), get with `extraFields[application]=evaluationFlags,decisionReasonCodes`, list with `filter[tags]` and `filter[status][0]`, documents list, upload (`PUT`, `image/png`, `image/jpeg` or `application/pdf`, 20 MB), download, and sandbox approve / deny (`applicationApprove`, `applicationDeny`) / document approve / reject. Sandbox host only, secret by name only. The capabilities file matches the code (49 of 49, same fields).

## Issues fixed

- `ecb6be3`: comment only. The header listed some unverified items but not the **cancel** call (`POST applications/{id}/cancel`, body `applicationCancel`) and the **beneficial-owner update** (`PATCH beneficial-owner/{id}`). The digest ends before both. Now listed.

## Issues still open

1. **New package-wide needs: `http.put` and `http.patch`.** Every agent that uses the package must now grant all five (get, post, put, patch, secrets). The author updated `resources/fraud-agents.yaml`. Anything else deployed will fail to register until it grants them. It is also unverified that `submilli:http` exports `put` and `patch` with the same shape as `post`, and that the capability names are `http.put` and `http.patch`. If either is wrong, `submilli build check` will fail on this PR. This is the biggest build risk of the four PRs.
2. **`isDuplicate` is a judgment call.** Two applications that share an email (case-insensitive), SSN or EIN of the same program are both "duplicates" of each other, so the original can be cancelled too. It scans the program's 500 newest applications. Unit probably does not return the SSN, so in practice it is the email only. The seeding PR does not create a duplicate pair; make two applications with the same email.
3. **The "Required" document status is a guess** (flagged by the author). If Unit uses another word, `documentRequested` is never true and the upload is always blocked.
4. Freeze accepts only `Fraud` and `Other`; Unit's own `ByBank` is not offered. Fine for the demo.
5. `suspectedFraudCard` looks at the first 100 cards of the account only.
6. `resources/seed-plan.md` now says "freeze A1 for fraud" needs a `SuspectedFraud` card. That card comes from PR 2's `markCardSuspectedFraud`, whose endpoint is unverified.
7. PR 2 duplicates four of these operations (see its REVIEW). PR 4 should keep them; PR 2 rebases.
8. Merging will conflict at the end of `lib.ts`, `types.ts`, `capabilities.yaml` with the other PRs, and in `packages/unit/docs/readme.md` with PR 2.

## Unverified (not in the digest, nothing run against Unit)

- The cancel call and the beneficial-owner update (see above).
- `submilli:http` `put` / `patch`, and how a binary file travels as a string (upload and download).
- Document attribute names (`documentType`, `reason`, `reasonCode`) and the `Required` status.
- The shapes of `evaluationFlags` and `decisionReasonCodes`, the officer / contact / beneficial-owner shapes in the business application, and the sandbox deny / reject bodies.
- Whether Unit returns `ssn` / `ein` on an application read.

## What I could not run

- `submilli build check` and `submilli build test` (no `submilli` command here). I type-checked with `tsc` against stub `submilli:*` modules and ran `applications.test.ts` and the base test in Node with stubs.
- Two behaviours of the real runtime cannot be copied in Node: typed `JSON.parse` (the file uses `object` for the flag fields; unknown if that is accepted) and anything that needs the live API.
- Nothing was run against the live sandbox.
