# Unit package: Submilli compile fix

Branch: `claude/unit-submilli-compile-fix-lgk5ty` (the task named `claude/unit-submilli-compile-fix`; the session was pinned to this branch, same base `17d25dad`). One PR to `main`: "Make the package compile on Submilli". Not merged.

## Cause

Submilli's package compiler refused `packages/unit/src/types.ts:891:32`, `officer: ApplicationPerson & { title?: string };` (an intersection type in an interface member). The follow-on errors at 893, 895, 897 and 899 are the parser recovering after the first one (they are the next four members of the same interface). The baseline (`83e2e7d`, compiled and pinned) has no intersection types, no inline object type literals in interface members, no type aliases, no `unknown`, no `as` casts to anything but a named interface, and no `?.[...]`.

## Method

1. Parsed baseline (`83e2e7d`: `internal.ts`, `lib.ts`, `types.ts`, `tests/lib.test.ts`) and the current tree with the TypeScript compiler API and listed every syntax kind used per file. Every kind the current tree uses and the baseline never does was then looked at by hand (list below).
2. Rewrote the ones the Submilli guide does not document or the task listed as suspect; kept (and list below) the ones the guide documents or that are plain operators and statements.
3. After each step: `tsc --strict` against stub `submilli:*` modules for all `src/` and all five `tests/`, then every test in Node, then `spoof.test.js` (39 checks). Same results as on `main` before the change (see "Verification").

No `submilli` CLI was found. PyPI has a package called `submilli` (0.1.4); it is an HTTP client SDK for `submilli-server` (no compiler, no `build check`), so it cannot check this package. npm has none. I did not run it.

## Changes (file:line on `main` 17d25dad; before -> after)

| # | Where | Before | After |
| --- | --- | --- | --- |
| 1 | `types.ts:891` | `officer: ApplicationPerson & { title?: string };` | `officer: ApplicationOfficer;` with `export interface ApplicationOfficer extends ApplicationPerson { title?: string }` |
| 2 | `types.ts:889` | `contact: { fullName: { first: string; last: string }; email: string; phone: ApplicationPhone };` | `contact: ApplicationContact;` new `ApplicationContact { fullName; email; phone }` |
| 3 | `types.ts:863` (and inside 2) | `fullName: { first: string; last: string };` | `fullName: ApplicationFullName;` new `ApplicationFullName { first; last }` |
| 4 | `lib.ts` (export list) | n/a | `ApplicationContact`, `ApplicationFullName`, `ApplicationOfficer` exported from `./types` next to `ApplicationPerson` |
| 5 | `tests/applications.test.ts:215-269` | local `BusinessInput` / `PersonInput` interfaces with 8 inline object type literals | the exported library types (`BusinessApplicationInput`, `ApplicationPerson`, `ApplicationAddress`, `ApplicationPhone`, `ApplicationFullName`) |
| 6 | `payments-review-internal.ts:59`, `:68` | `JSON.parse(body) as { data: ReviewResource }` and `as { data: ReviewResource[] }` | `as ReviewDocument` and `as ReviewListDocument` (new named interfaces, same file) |
| 7 | `revenue.ts:435` | `JSON.parse(body) as { data: { attributes?: Record<string, unknown> \| null } }` | `as InterestTotalDocument` (named interfaces; value type `string \| number \| boolean \| null`, the same type `interestTerms` already uses; the `typeof value === "number"` check is unchanged) |
| 8 | `revenue.ts:622` | `(r as unknown as RevenueResource).attributes` with `r: Resource` | `r: RevenueResource`, `r.attributes`; `RevenueResource` gained `relationships?: Relationships \| null` so it can be passed where a `Resource` is read |
| 9 | `revenue.ts:688` | `accountIdOf(record as unknown as Resource)` | `accountIdOf(record)` (same reason as 8) |
| 10 | `applications.ts:109`, `:110` | `evaluationFlags?: object \| null;` `decisionReasonCodes?: object \| null;` | `?: unknown;` (only ever tested for truthiness and passed to `JSON.stringify`) |
| 11 | `applications.ts:171` | `resource.attributes?.tags?.["program"] ?? ""` | `const tags = resource.attributes?.tags;` explicit `null`/`undefined` check, then `tags["program"] ?? ""` |
| 12 | `seed.ts:156` | `card.attributes?.tags?.["fraudCase"] === "open"` | `(tagsOf(card)["fraudCase"] ?? "") === "open"` (the baseline's own pattern; same as `hasOpenFraudCase`) |
| 13 | `seed.ts:466` | `function moneyFacts(...): { program: string; ...; amount: number } {` (inline object type in a return) used as `check(name, moneyFacts(record, program))` | `function checkMoney(capability, record, program): void` that calls `check(capability, { ... })` with the object literal inline, as everywhere else |
| 14 | `seed.ts:172-176` | `const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(text);` and `match[1]`, `match[2]` | `/^\d+(\.\d{1,4})?$/.test(text)` then `indexOf(".")` and `slice` (the baseline uses `regex.test`, never `exec` or capture groups) |
| 15 | `seed.test.ts:119` | `const calls: Array<() => void> = [ ... ]` loop (function type) | 13 direct `requireTokenError(expectException(() => { ... }))` calls |
| 16 | `payments-review-internal.ts:304` | `accountType = "depositAccount"` default parameter (unannotated) | `accountType?: string` and `accountType ?? "depositAccount"` |

Behaviour is unchanged in every case (types erase; the runtime expressions are equivalent). One type-level difference: items 10 and 7 widen `object` to `unknown` and `unknown` to a JSON scalar union; neither is a public type.

## Constructs the baseline never uses that I KEPT (not in the task's suspect list, or the guide documents them)

Say if the next Submilli error names one of these and I will rewrite it the same way.

- **Type aliases** (the biggest risk): `types.ts:598 AccountKind`, `:933 ApplicationOutcome`, `:976 CheckPaymentStep`, all string-literal unions. The guide documents literal unions (`Record<"a" | "b", V>`) and a `type` contextual keyword, so I kept them. `AccountKind` is only exported (no function uses it); `ApplicationOutcome` and `CheckPaymentStep` are parameter types of `applicationInputFor` and `advanceSandboxCheckPayment`, which also check the value at run time (`seed.ts:81`, `CHECK_STEPS`). Fallback if rejected: `string` with the allowed values in the doc comment.
- `unknown` as the type of two fields (item 10), chosen because the guide documents `unknown` and does not mention `object`.
- `typeof x` expressions, `Array.isArray`, `Object.keys` (`revenue.ts:152`, `:449`), `Number.isFinite`, `Math.abs`/`Math.floor`, `Map.keys()`/`has()`, regex literals with `.test` (the baseline has `/^[A-Za-z0-9_-]{1,64}$/.test`).
- Statements and operators never used in the baseline: C-style `for (let i = 0; ...; i++)` (`applications.ts:637`), `while` (`revenue.ts:270`, `:273`), `continue`, `+=`, `*`, `%`, unary minus.
- `check(capability, ...)` with a variable name (`revenue.ts`, `applications.ts`, `seed.ts`): the baseline always passes a literal. If the compiler extracts capability names from `check("...")` call sites this would matter; `capabilities.yaml` is the declared list, so I assumed not.
- `JSON.parse(raw) as Record<string, string[] | undefined>` (`revenue.ts:135`) and `interestTerms?: Record<string, string | number | boolean | null>`: `Record` with a non-string value. The guide documents `Record<string, V>`.
- Optional chaining on properties (`a?.b`) and `??`: the baseline uses them heavily.

## Verification

- `tsc --strict` (TypeScript 6.0.2 in this container) against stub `submilli:*` modules (`docs/Unit package: revenue and interchange reads/harness/stubs/submilli.d.ts`): `packages/unit/src/*` plus all five `tests/*.ts`: clean, before and after.
- Node run of the five tests with the repo's stub runtime, plus `spoof.test.js` (39 checks): `applications`, `payments-review`, `revenue`, `seed` pass; `lib` passes except the same two assertions that already fail on `main` in Node and are Node-only (`parseResource` TypeError needs the real typed `JSON.parse`; `fraud case tag` expects sorted JSON keys). The harness script is not in the repo.
- Syntax-kind diff against the baseline (TypeScript compiler API): intersection types, inline object type literals in interface members, `as` casts to inline types, `as unknown as`, `object`, function types, `?.[]` and `exec` are gone from the package.

## Could NOT verify

- `submilli build check --deny-warnings` and `submilli build test`: not available here. The compiler may reject constructs listed under "KEPT", or ones I read as fine. The compiler stops at the first error per file, so more may surface one at a time.
- Whether typed `JSON.parse(x) as T` validates the new named document interfaces the way the old inline types were validated (the same field names and optionality are kept).
- Nothing was run against the live sandbox. No Big Brain or company context was read; unit.co was not fetched.

## Outbox

MSG CF-1 | from: compile-fix | to: Solution engineer | urgent: no | re: run the real check on this branch | body: Please run `submilli build check --deny-warnings` and `submilli build test` on the PR branch and paste any remaining error (file:line:col). Default if I hear nothing: the PR stays open as is; I do not wait.

MSG CF-2 | from: compile-fix | to: Solution engineer | urgent: no | re: type aliases | body: `AccountKind`, `ApplicationOutcome`, `CheckPaymentStep` (string-literal unions) are the one remaining construct the baseline never used that I could not decide. Default: kept. If the compiler rejects them, replace each with `string` and keep the allowed values in the doc comment.

## Round 2

**Final head SHA: `68109d4b4bccedd3f58c04d03369fe028a5d5aeb`** (the commit before this one-line SHA edit; a commit cannot contain its own SHA, so the branch tip is one commit later and changes only this line and two sentences of wording). Code fixes: `1c1953e`. Branch `claude/unit-submilli-compile-fix-lgk5ty`, PR 5, not merged.

The Submilli console compiler ran on `06da601` and reported 4 errors. All four are fixed; a TypeScript-compiler-API scan of the whole package (below) found no other instance of the three patterns. No `submilli` CLI exists in this container (checked `which submilli`), so the real compiler was not run.

### Changes (file:line on `06da601` -> after; before -> after)

| # | Error | Where | Before | After |
| --- | --- | --- | --- | --- |
| 1 | `unknown` as condition | `applications.ts:300` (now `:303`) | `evaluationFlags: a?.evaluationFlags ? JSON.stringify(a.evaluationFlags) : "",` | `const flags = a?.evaluationFlags;` (new, before the `return`), then `flags !== undefined && flags !== null && flags !== false && flags !== 0 && flags !== "" ? JSON.stringify(flags) : ""` |
| 2 | same | `applications.ts:301` (now `:304`) | `decisionReasonCodes: a?.decisionReasonCodes ? JSON.stringify(a.decisionReasonCodes) : "",` | `const codes = a?.decisionReasonCodes;` then the same five-way test on `codes` |
| 3 | index by non-literal key | `revenue.ts:446` (the error was reported at `:450`, `attributes[key]`) | `const attributes = document.data.attributes ?? {};` | `const attributes: Record<string, string \| number \| boolean \| null> = document.data.attributes ?? {};` |
| 4 | exported signature uses private type | `revenue.ts:96` | `interface RevenueResource {` | `export interface RevenueResource {` |
| 4b | transitive | `revenue.ts:86` | `interface RevenueAttributes {` | `export interface RevenueAttributes {` |
| 4c | transitive | `revenue.ts:80` | `interface MerchantWire {` | `export interface MerchantWire {` |

Behaviour is identical. Items 1 and 2: the old truthiness test on a JSON value is false exactly for `undefined`, `null`, `false`, `0`, `""` (and `NaN`, which JSON cannot carry); the new test lists the same five, so the output is `""` for those and `JSON.stringify(value)` otherwise. I did not use the "simpler" `=== undefined || === null` form: it would turn a returned `false`, `0` or `""` into `"false"`, `"0"` or `"\"\""` instead of `""`. Items 3 to 4c are type-only and erase.

`lib.ts` is unchanged: it re-exports only the seven public revenue functions (`checkInterchange` and the rest, `lib.ts:~1462-1471`), never revenue.ts's helper or wire types (the helpers are "exported for the tests; not re-exported by lib.ts"), so the three newly exported interfaces follow that pattern and stay in `revenue.ts`.

### Extra instances found and checked

None beyond the four. Specifically:

- `parseOrgAccounts` (`revenue.ts:~158`, `parsed[kind]`): `parsed` is annotated `Record<string, string[] | undefined>` and `kind` is `string` (from an array literal); fine, no change.
- `interestTerms` (`revenue.ts:~600-615`): `empty` is annotated `Record<string, string | number | boolean | null>` and `terms` is read with `?? empty`; there is no index expression; no change.
- `applications.ts:306` `tags: a?.tags ?? {}` is an object literal fallback with no index expression; no change.
- `seed.ts:79` `OUTCOME_SSN[outcome]`: `OUTCOME_SSN` is `Record<string, string>`; no change.
- No other `unknown` appears in `src/` or `tests/` besides the two fields in `applications.ts:109-110` (items 1 and 2).
- The other private types in the package (`InterestTotalResource`, `InterestTotalDocument`, `RevenueDocument`, `RevenueListDocument` in `revenue.ts`; `Facts` in `applications.ts`) are not reachable from any exported signature, so they stay private (the scan's part (c) confirms it).

### The scan (`docs/compile-fix/tools/scan.js`, TypeScript compiler API)

Run: `NODE_PATH=$(npm root -g) node docs/compile-fix/tools/scan.js .` over `packages/unit/src/*.ts` and `packages/unit/tests/*.ts` against the stub `submilli:*` declarations. (a) flags `if`/`while`/`for`/ternary/`!`/left operand of `&&`/`||` whose type is `unknown`, `any` or a union with one; (b) flags `x[expr]` with a non-literal `expr` when `x` has no string index signature, **and** when `x` is a local with no type annotation (the case `tsc` hides: it narrows `attributes ?? {}` back to `Record`, so `tsc` accepted line 450 while Submilli did not); (c) walks every exported function, const, interface, type and class and lists non-exported types its signature or members mention, following them transitively.

Before (`06da601`):

```
(a) unknown/any (or union with unknown) used as a condition: 2
  packages/unit/src/applications.ts:300:26  ternary: type unknown  `a?.evaluationFlags`
  packages/unit/src/applications.ts:301:30  ternary: type unknown  `a?.decisionReasonCodes`
(b) non-literal index on an object without a string index signature: 1
  packages/unit/src/revenue.ts:450:23  object `attributes` has no type annotation (inferred Record<string, string | number | boolean | null>); indexed by string  `attributes[key]`
(c) exported declaration mentions a non-exported type: 3
  packages/unit/src/revenue.ts:319  exported `toRevenueTransaction` mentions non-exported `RevenueResource`
  packages/unit/src/revenue.ts:106  exported `toRevenueTransaction->RevenueResource` mentions non-exported `RevenueAttributes` (packages/unit/src/revenue.ts:86)
  packages/unit/src/revenue.ts:96  exported `toRevenueTransaction->RevenueResource->RevenueAttributes` mentions non-exported `MerchantWire` (packages/unit/src/revenue.ts:80)
```

These are exactly the four compiler errors (the three `(c)` lines are one error, the transitive chain of `RevenueResource`).

After:

```
(a) unknown/any (or union with unknown) used as a condition: 0
(b) non-literal index on an object without a string index signature: 0
(c) exported declaration mentions a non-exported type: 0
```

The scan is my own approximation of the three rules; it is not the Submilli compiler and can miss a case the compiler rejects (for example a rule I did not know to look for, or a compiler that stops at the first error per file).

### Verification (`docs/compile-fix/tools/run-all.sh`, same before and after)

| Check | `06da601` | after |
| --- | --- | --- |
| `tsc --strict` (TypeScript 6.0.2), `src/*.ts` + all five `tests/*.ts`, stub `submilli:*` | clean | clean |
| `applications`, `payments-review`, `revenue`, `seed` tests (Node 22, `--harmony-temporal`: Node 22 has no `Temporal` and `seed.ts` needs it; with Node 24 or later the flag is not needed) | pass | pass |
| `lib.test.ts` | fails at the same Node-only assertion as on `main` (the typed-`JSON.parse` `TypeError`) | same failure, same output |
| `spoof.test.js` | 39 harness checks passed | 39 harness checks passed |

The `run-all.sh` output was identical before and after (`diff` empty, apart from temp-dir paths). `lib.test.ts` stops at its first failing assertion, so the second Node-only failure from round 1 (`fraud case tag` sorted keys) is not reached by this runner; this runner's `lib` result is the same before and after.

### Could NOT verify

- `submilli build check --deny-warnings` and `submilli build test`: no CLI. The compiler may report further errors that tsc and my scan cannot see (it stops at the first error per file, so a clean round 1 to round 2 step does not prove the file is clean).
- Whether Submilli accepts `flags !== false` and `flags !== 0` comparisons on an `unknown` value. The compiler hint offered `typeof`, `=== null` and `Array.isArray` narrowing; if it rejects equality against `false`, `0` or `""`, the fallback with identical behaviour is `typeof flags === "boolean" ? flags : typeof flags === "number" ? flags !== 0 : typeof flags === "string" ? flags !== "" : flags !== undefined && flags !== null`.
- Nothing was run against the live sandbox. No Big Brain or company context was read; unit.co was not fetched.

### Outbox (round 2)

MSG CF2-1 | from: compile-fix-2 | to: Solution engineer | urgent: no | re: rerun the Submilli compiler on this branch | body: Please rerun the console package compile on the PR head and paste any remaining `file:line:col`. If it rejects `flags !== false` / `flags !== 0` on `unknown`, use the `typeof` fallback in "Could NOT verify" above. Default if I hear nothing: the PR stays open as is; I do not wait.
