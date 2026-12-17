#!/usr/bin/env bash
# Offline harness: type-check packages/unit against stub submilli:* modules, then run
# tests/revenue.test.ts and spoof.test.js in Node. No network, no secret, no submilli CLI.
# Needs tsc and node. Usage, from anywhere:  bash "<repo>/docs/Unit package: revenue and interchange reads/harness/run.sh"
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
H="$ROOT/docs/Unit package: revenue and interchange reads/harness"
OUT="$(mktemp -d)"
cat > "$OUT/tsconfig.json" <<JSON
{ "compilerOptions": { "target": "ES2020", "module": "commonjs", "strict": true, "skipLibCheck": true, "types": [],
    "lib": ["ES2020"], "outDir": "$OUT/js", "rootDir": "$ROOT",
    "paths": { "@cannavaro-labs/unit": ["$ROOT/packages/unit/src/lib.ts"] } },
  "files": ["$H/stubs/submilli.d.ts", "$ROOT/packages/unit/tests/revenue.test.ts"] }
JSON
echo "== tsc --strict against stub submilli:* modules"
tsc -p "$OUT/tsconfig.json"
echo "   type-check clean"
export UNIT_LIB="$OUT/js/packages/unit/src/lib.js"
echo "exports.main = main;" >> "$OUT/js/packages/unit/tests/revenue.test.js"
echo "== packages/unit/tests/revenue.test.ts"
node -r "$H/stubs/runtime.js" -e 'require("'"$OUT"'/js/packages/unit/tests/revenue.test.js").main(); console.log("   revenue.test.ts passed")'
echo "== spoof.test.js (fake Unit, fake policy)"
node -r "$H/stubs/runtime.js" "$H/spoof.test.js"
