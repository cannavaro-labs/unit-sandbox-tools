// Usage: NODE_PATH=$(npm root -g) node docs/compile-fix/tools/scan.js <repo root>
// Lists (a) unknown/any used as a condition, (b) non-literal index on objects without a string index signature or without a type annotation,
// (c) exported declarations whose signature mentions a non-exported type (transitively). Uses the TypeScript compiler API, no grep.
const ts = require("typescript"); const path = require("path"); const fs = require("fs");
const root = path.resolve(process.argv[2]);
const H = path.join(root, "docs/Unit package: revenue and interchange reads/harness/stubs/submilli.d.ts");
const files = ["src", "tests"].flatMap(d => fs.readdirSync(path.join(root, "packages/unit", d)).filter(f => f.endsWith(".ts")).map(f => path.join(root, "packages/unit", d, f)));
const program = ts.createProgram([H, ...files], { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, strict: true, skipLibCheck: true, types: [], lib: ["lib.es2020.d.ts"], baseUrl: root, paths: { "@cannavaro-labs/unit": [path.join(root, "packages/unit/src/lib.ts")] } });
const checker = program.getTypeChecker();
const rel = f => path.relative(root, f);
const pos = n => { const sf = n.getSourceFile(); const p = sf.getLineAndCharacterOfPosition(n.getStart()); return `${rel(sf.fileName)}:${p.line + 1}:${p.character + 1}`; };
const out = { a: [], b: [], c: [] };
const isUnknownish = t => (t.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any)) !== 0 || (t.isUnion() && t.types.some(isUnknownish));
const hasStringIndex = t => { if (t.isUnion()) return t.types.every(hasStringIndex); if (t.isIntersection()) return t.types.some(hasStringIndex); return !!checker.getIndexInfoOfType(t, ts.IndexKind.String) || (t.flags & ts.TypeFlags.Any) !== 0; };
function cond(e, why, sf) { // flag an expression used as a condition
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  const t = checker.getTypeAtLocation(e);
  if (e.kind === ts.SyntaxKind.Unknown) return;
  if (isUnknownish(t)) out.a.push(`${pos(e)}  ${why}: type ${checker.typeToString(t)}  \`${e.getText().slice(0, 70)}\``);
}
// exported-ness
const exportedNames = new Set();
function isExported(d) { const f = ts.getCombinedModifierFlags(d); return !!(f & ts.ModifierFlags.Export); }
function visitC(sf) {
  const seen = new Set();
  const leaks = [];
  function refs(node, from) {
    function walk(n) {
      if (ts.isTypeReferenceNode(n) || ts.isExpressionWithTypeArguments(n)) {
        const nm = ts.isTypeReferenceNode(n) ? n.typeName : n.expression;
        let s = checker.getSymbolAtLocation(nm);
        if (s && (s.flags & ts.SymbolFlags.Alias)) s = checker.getAliasedSymbol(s);
        const d = s && s.declarations && s.declarations[0];
        if (d && d.getSourceFile().fileName.startsWith(path.join(root, "packages")) && (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d) || ts.isClassDeclaration(d) || ts.isEnumDeclaration(d)) && !isExported(d)) {
          const key = from + "->" + d.name.text; if (!seen.has(key)) { seen.add(key); leaks.push(`${rel(sf.fileName)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}  exported \`${from}\` mentions non-exported \`${d.name.text}\` (${rel(d.getSourceFile().fileName)}:${d.getSourceFile().getLineAndCharacterOfPosition(d.getStart()).line + 1})`); }
          refs(d, from + "→" + d.name.text); // transitive (members of the private type)
        }
      }
      ts.forEachChild(n, walk);
    }
    ts.forEachChild(node, walk);
  }
  ts.forEachChild(sf, n => {
    if (!isExported(n)) return;
    if (ts.isFunctionDeclaration(n)) { const sig = []; n.parameters.forEach(p => p.type && sig.push(p.type)); n.type && sig.push(n.type); const fake = { forEachChild: null }; sig.forEach(s => { walkOne(s, n.name.text); }); }
    else if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isClassDeclaration(n)) refs(n, n.name.text);
    else if (ts.isVariableStatement(n)) n.declarationList.declarations.forEach(d => { if (d.type) walkOne(d.type, d.name.getText()); });
  });
  function walkOne(typeNode, from) { // check the node itself too
    const wrapper = { kind: 0 };
    (function w(n) {
      if (ts.isTypeReferenceNode(n)) { const tmp = ts.factory; }
      ts.forEachChild(n, w);
    })(typeNode);
    // reuse refs on a synthetic parent: refs walks children, so handle the node itself
    refsSelf(typeNode, from);
  }
  function refsSelf(n, from) {
    const holder = { forEachChild: 0 };
    // emulate: walk n and its descendants
    const stack = [n];
    while (stack.length) {
      const x = stack.pop();
      if (ts.isTypeReferenceNode(x)) {
        let s = checker.getSymbolAtLocation(x.typeName);
        if (s && (s.flags & ts.SymbolFlags.Alias)) s = checker.getAliasedSymbol(s);
        const d = s && s.declarations && s.declarations[0];
        if (d && d.getSourceFile().fileName.startsWith(path.join(root, "packages")) && (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d) || ts.isClassDeclaration(d)) && !isExported(d)) {
          const key = from + "->" + d.name.text; if (!seen.has(key)) { seen.add(key); leaks.push(`${rel(sf.fileName)}:${sf.getLineAndCharacterOfPosition(x.getStart()).line + 1}  exported \`${from}\` mentions non-exported \`${d.name.text}\``); refs(d, from + "→" + d.name.text); }
        }
      }
      ts.forEachChild(x, c => stack.push(c));
    }
  }
  out.c.push(...leaks);
}
for (const sf of program.getSourceFiles()) {
  if (!files.includes(sf.fileName)) continue;
  visitC(sf);
  (function v(n) {
    if (ts.isElementAccessExpression(n) && n.argumentExpression.kind !== ts.SyntaxKind.StringLiteral && n.argumentExpression.kind !== ts.SyntaxKind.NoSubstitutionTemplateLiteral && n.argumentExpression.kind !== ts.SyntaxKind.NumericLiteral) {
      const ot = checker.getTypeAtLocation(n.expression); const kt = checker.getTypeAtLocation(n.argumentExpression);
      const isArr = checker.isArrayType(ot) || checker.isTupleType(ot) || (ot.flags & ts.TypeFlags.StringLike);
      const numericKey = (kt.flags & ts.TypeFlags.NumberLike) !== 0;
      const literalKey = kt.isStringLiteral && kt.isStringLiteral(); const unionLit = kt.isUnion() && kt.types.every(x => x.isStringLiteral());
      // inferred-only: the object is a local whose declaration has no type annotation (the real compiler does not widen `x ?? {}` back to Record)
      let inferred = false;
      if (ts.isIdentifier(n.expression) && !(isArr && numericKey)) { const sym = checker.getSymbolAtLocation(n.expression); const d = sym && sym.declarations && sym.declarations[0]; if (d && ts.isVariableDeclaration(d) && !d.type && !(ot.flags & ts.TypeFlags.StringLike)) inferred = true; if (d && ts.isParameter(d) && !d.type) inferred = true; }
      if (inferred && !literalKey && !unionLit) out.b.push(`${pos(n)}  object \`${n.expression.getText()}\` has no type annotation (inferred ${checker.typeToString(ot)}); indexed by ${checker.typeToString(kt)}  \`${n.getText().slice(0, 60)}\``);
      else if (!((isArr && numericKey)) && !literalKey && !unionLit && !hasStringIndex(ot))
        out.b.push(`${pos(n)}  object \`${n.expression.getText()}\`: ${checker.typeToString(ot)}  indexed by ${checker.typeToString(kt)}  \`${n.getText().slice(0, 60)}\``);
    }
    if (ts.isIfStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)) cond(n.expression, "if/while");
    else if (ts.isForStatement(n) && n.condition) cond(n.condition, "for");
    else if (ts.isConditionalExpression(n)) cond(n.condition, "ternary");
    else if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) cond(n.operand, "!");
    else if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || n.operatorToken.kind === ts.SyntaxKind.BarBarToken)) { cond(n.left, "&&/||"); }
    ts.forEachChild(n, v);
  })(sf);
}
for (const [k, label] of [["a", "(a) unknown/any (or union with unknown) used as a condition"], ["b", "(b) non-literal index on an object without a string index signature"], ["c", "(c) exported declaration mentions a non-exported type"]]) {
  console.log(`${label}: ${out[k].length}`); out[k].forEach(x => console.log("  " + x));
}
