#!/usr/bin/env bash
# Offline harness for the whole package: tsc --strict (src + all tests) against stub submilli:* modules,
# then the five tests and spoof.test.js in Node. Needs tsc and node (22 needs --harmony-temporal, set below).
# Usage: bash docs/compile-fix/tools/run-all.sh
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
H="$ROOT/docs/Unit package: revenue and interchange reads/harness"
OUT=$(mktemp -d)
cat > "$OUT/tsconfig.json" <<JSON
{ "compilerOptions": { "target": "ES2020", "module": "commonjs", "strict": true, "skipLibCheck": true, "types": [],
    "lib": ["ES2020"], "outDir": "$OUT/js", "rootDir": "$ROOT",
    "paths": { "@cannavaro-labs/unit": ["$ROOT/packages/unit/src/lib.ts"] } },
  "files": ["$H/stubs/submilli.d.ts"], "include": ["$ROOT/packages/unit/src/*.ts","$ROOT/packages/unit/tests/*.ts"] }
JSON
echo "== tsc --strict src + tests"; tsc -p "$OUT/tsconfig.json"; echo "tsc exit $?"
export UNIT_LIB="$OUT/js/packages/unit/src/lib.js"
for t in applications lib payments-review revenue seed wire-check-review; do
  echo "exports.main = main;" >> "$OUT/js/packages/unit/tests/$t.test.js"
  echo "== $t.test.ts"
  node --harmony-temporal -r "$H/stubs/runtime.js" -e 'require("'"$OUT"'/js/packages/unit/tests/'$t'.test.js").main(); console.log("   passed")' 2>&1 | grep -v "^    at " | tail -12
done
echo "== spoof.test.js"; node --harmony-temporal -r "$H/stubs/runtime.js" "$H/spoof.test.js" 2>&1 | grep -v "^    at " | tail -12
echo "== received-payments.e2e.test.js"; H="$H" node --harmony-temporal "$ROOT/docs/unit-interchange-received/received-payments.e2e.test.js" 2>&1 | grep -v "^    at " | tail -20
echo "== wire-check-review.e2e.test.js"; H="$H" node --harmony-temporal "$ROOT/docs/wire-check-review/wire-check-review.e2e.test.js" 2>&1 | grep -v "^    at " | tail -40
