// Build a source lookup from the pinned graph identities and existing USDA
// rules. This never creates or broadens a USDA reference or a form match.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const Module = require('node:module')
const ts = require('typescript')
const root = path.resolve(__dirname, '..')
const catalogPath = process.argv[2] || path.resolve(root, '../chefkix-monolith/culinary/src/main/resources/knowledge/chefkix-ingredient-identities-v2-draft.json')
const rulesPath = path.join(root, 'src/features/graph-explorer/data/ingredientSourceRules.json')
const out = path.join(root, 'src/features/graph-explorer/data/graphUsdaCkiBindings.json')
// Git may check out JSON with CRLF on Windows. Pin its LF representation.
const normalizeLines = data => data.toString('utf8').replace(/\r\n/g, '\n')
const hash = data => crypto.createHash('sha256').update(normalizeLines(data)).digest('hex')
const catalogBytes = fs.readFileSync(catalogPath), rulesBytes = fs.readFileSync(rulesPath)
const catalog = JSON.parse(catalogBytes), rules = JSON.parse(rulesBytes)
if (catalog.schema !== 'chefkix.ingredient-identity-draft.v2') throw Error('Unexpected CKI catalog')
const parserPath = path.join(root, 'src/lib/ingredient-reference.ts')
const compiled = ts.transpileModule(fs.readFileSync(parserPath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const parser = new Module(parserPath, module)
parser.filename = parserPath
parser.require = name => name === '@/features/graph-explorer/data/ingredientSourceRules.json' ? rules : require(name)
parser._compile(compiled, parserPath)
const { parseIngredientReference } = parser.exports
const seen = new Set()
const bindings = catalog.graphBindings.map(({ graphName, ckiId, status }) => {
  if (!/^CKI-\d{4}$/.test(ckiId) || seen.has(graphName)) throw Error('Invalid graph binding')
  seen.add(graphName)
  const parsed = parseIngredientReference(graphName)
  const kind = Object.hasOwn(rules.recipes, parsed.name) ? 'recipe'
    : !parsed.components.length && Object.hasOwn(rules.usda, parsed.name) ? 'food' : 'unmapped'
  return { graphName, ckiId, status, kind, ruleKey: kind === 'unmapped' ? null : parsed.name }
})
const result = { schema: 'chefkix.graph-usda-cki/1', catalogSha256: hash(catalogBytes),
  sourceRulesSha256: hash(rulesBytes), bindings }
const output = JSON.stringify(result, null, 2) + '\n'
if (process.env.CHEFKIX_CHECK_CKI_BINDINGS === '1') {
  if (normalizeLines(fs.readFileSync(out)) !== output) throw Error('CKI source bindings are out of date')
} else fs.writeFileSync(out, output)
console.log(JSON.stringify({ bindings: bindings.length, food: bindings.filter(x => x.kind === 'food').length,
  recipe: bindings.filter(x => x.kind === 'recipe').length, unmapped: bindings.filter(x => x.kind === 'unmapped').length }))
