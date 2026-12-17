# Unit package: applicant name, email and likely duplicates on applications

**Final head SHA: `b13456d081a0471a27cb5aaaf082140fd6136f60`** (the commit before this STATUS commit; a commit cannot contain its own SHA, so the branch tip is one commit later and changes only this file). Branch `claude/unit-applicant-identity-duplicates-k4j98o`, from `main` `14c0143`. One PR, not merged.

## Files changed

- `packages/unit/src/types.ts`: `ApplicationRecord` gains `applicantName`, `contactName`, `email`, `phone`, `dateOfBirth`, `possibleDuplicateOf` (each with a doc comment).
- `packages/unit/src/applications.ts`: wire types for Unit's `fullName`, `phone`, `dateOfBirth`, business `name` and `contact.fullName/phone`; `toApplicationRecord` fills the new fields; `findLikelyDuplicates` and helpers; `listApplications` fills `possibleDuplicateOf` from its page; `getApplication` / `cancelApplication` fill it from the duplicate scan.
- `packages/unit/tests/applications.test.ts`: five new test blocks (below).
- `packages/unit/README.md`, `packages/unit/docs/readme.md`: applicant fields and helper documented.
- `packages/unit/capabilities.yaml`: the `applications.get` description now mentions the applicant fields. Nothing else.
- `docs/applicant-fields/STATUS.md`, `ANSWERS.md`: this file and the mailbox.

## New exported names (all in `applications.ts`, each with a doc comment)

`findLikelyDuplicates`, `DuplicateApplicationPair` (`firstId`, `secondId`, `program`, `reasons`), `applyPossibleDuplicates` (the page helper), `normalizeEmail`, `normalizeName`, `normalizePhone`, `AppFullName`, `AppPhone`. `AppContact` and `AppAttributes` gained optional fields. None is re-exported from `lib.ts`: lib.ts re-exports only the operations and the public record types, never `applications.ts` helpers (`identityKeys`, `isDuplicateApplication`, ...), so I followed that. `ApplicationRecord` is already re-exported, so agents see the new fields.

## Capability changes

None. No capability or grant added; `applications.list` and `applications.get` already return these attributes. Only the `applications.get` description text was extended.

## Behaviour notes and decisions

- `isDuplicateApplication`, `identityKeys` and the `isDuplicate` rule fact are unchanged. `ssn` / `ein` are never on the record (a test checks the JSON text).
- `getApplication` / `cancelApplication`: `duplicateOf` is replaced by `duplicateScan`, which returns the same `isDuplicate` plus the likely ids from the same pages. Cost: it no longer stops reading at the first matching page, so when a duplicate exists it can read up to the same 5 pages (500 records) that it already read when none existed. No extra pages beyond that cap. The check still runs after the scan, as before. `possibleDuplicateOf` is [] on every other operation (create, approve, deny, update owner), stated in the field's doc comment.
- `contactName` kept: it tells the desk who to call on a business application.
- `phone`: `"+<cc> <number>"`. If Unit returns a number with no country code I return the bare number rather than "+ number"; no number gives "". A business uses its own `phone`, falling back to `contact.phone`.
- `findLikelyDuplicates`: records with no program are never paired (same as `duplicateOf`, which returns false without a program); empty email/name/phone/DOB never match. Business records match on email, or name plus phone (businesses have no date of birth).
- Regex-free normalizers (char loops with `slice`), no spread, no index by non-literal key, no `unknown` conditions, to stay inside the compiler rules.

## Scan (`docs/compile-fix/tools/scan.js`, Round 2), final code

```
(a) unknown/any (or union with unknown) used as a condition: 0
(b) non-literal index on an object without a string index signature: 0
(c) exported declaration mentions a non-exported type: 0
```

## Verification (`docs/compile-fix/tools/run-all.sh`)

- `tsc --strict` against the stub `submilli:*` modules, src + all five tests: clean (exit 0), before and after.
- `applications`, `payments-review`, `revenue`, `seed` tests: pass. `lib.test.ts` fails at the same Node-only assertion as on `main` (typed `JSON.parse`), output identical before and after. `spoof.test.js`: 39 harness checks passed.
- Test counts, `applications.test.ts` (lines with `assert(` or `expectException(`; `label` blocks): before 79 assertions / 12 blocks, after 124 / 17. Every previously passing test still passes. New blocks: applicant fields on individual and business records (incl. no SSN/EIN), missing/null fields read "", normalizers, `findLikelyDuplicates` (Riley Stone pair: same email, name and birth date, different SSNs; same name but different email/DOB/phone ignored; cross-program ignored; case/space-insensitive email; name alone ignored; name+phone; no program; business), page helper `applyPossibleDuplicates`.
- `seed.ts` does not use `ApplicationRecord`, so no seed test change. `listApplications` itself needs the token, so its page behaviour is tested through `toApplicationRecord` + `applyPossibleDuplicates` (the two calls it makes).
- No `submilli` CLI exists in this container, so `submilli build check` / `build test` were not run.

## Could NOT verify

- The real Submilli compiler (see above). The scan is my approximation of its three rules. Things I used that the baseline may not: C-style `for` loops (already in the package), `string.slice`, string comparison `ch >= "0"`, `Map<string, string[]>`.
- Unit's response field names were taken from the task text and the existing types; nothing ran against the live sandbox. unit.co was not fetched. No Big Brain or company context was read.
- Live board: `LIVE_BOARD_TOKEN` is not set, so skipped.

## Outbox

MSG AF-1 | from: applicant-fields | to: Solution engineer | urgent: no | re: run the real compiler | body: Please run `submilli build check --deny-warnings` and `submilli build test` on the PR head and paste any `file:line:col`. Default if I hear nothing: the PR stays open as is; I do not wait.

MSG AF-2 | from: applicant-fields | to: Solution engineer | urgent: no | re: getApplication reads more pages when a duplicate exists | body: `duplicateScan` reads all pages up to the existing 500-record cap instead of stopping at the first match, to fill `possibleDuplicateOf`. Default: kept. If you want the old early exit, set `possibleDuplicateOf` to [] on get/cancel and revert to `duplicateOf`.
