/* Run with node scripts/audit-ingredient-source-coverage.cjs [output-directory]. */
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const ts = require('typescript')

const root = path.resolve(__dirname, '..')
const mono = path.resolve(root, '../chefkix-monolith')
const cache = new Map()
function loadSource(file) {
	if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'))
	if (cache.has(file)) return cache.get(file).exports
	const mod = new Module(file, module)
	cache.set(file, mod)
	mod.require = request => {
		const base = request.startsWith('@/')
			? path.join(root, 'src', request.slice(2))
			: request.startsWith('.')
				? path.resolve(path.dirname(file), request)
				: null
		if (!base) return require(request)
		const target = [base, base + '.ts', base + '.json'].find(p =>
			fs.existsSync(p),
		)
		if (!target) throw new Error('Missing source dependency ' + request)
		return loadSource(target)
	}
	const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
			esModuleInterop: true,
			resolveJsonModule: true,
		},
	}).outputText
	mod._compile(compiled, file)
	return mod.exports
}
const { resolveUsdaReference } = loadSource(
	path.join(root, 'src/lib/usda-reference.ts'),
)
const { resolveFoundationFood } = loadSource(
	path.join(root, 'src/lib/usda-foundation.ts'),
)
const json = filename => JSON.parse(fs.readFileSync(filename, 'utf8'))
const identities = json(
	path.join(
		mono,
		'culinary/src/main/resources/knowledge/chefkix-ingredient-identities-v1.json',
	),
).identities
const foodb = json(
	path.join(
		mono,
		'culinary/src/main/resources/knowledge/ingredient-foodb-references-v2.json',
	),
).mappings
const foundation = json(
	path.join(root, 'src/features/graph-explorer/data/usdaFoundationIndex.json'),
)
const legacy = json(
	path.join(
		root,
		'src/features/graph-explorer/data/usdaSrLegacySeedIndex.json',
	),
)
const reviewed = json(
	path.join(
		root,
		'src/features/graph-explorer/data/usdaReviewedReferenceIndex.json',
	),
)
const forms = json(
	path.join(root, 'src/features/graph-explorer/data/foodbFormReferences.json'),
)
const foods = [...foundation.foods, ...legacy.foods, ...reviewed.foods]
const { nutrientDisplayState, compareResolvedUsdaFoods, usdaNutrientDelta } =
	loadSource(path.join(root, 'src/lib/usda-foundation.ts'))
const completeProfile = food => {
	const usable = id =>
		food.nutrients[id] &&
		['reported', 'reportedZero'].includes(
			nutrientDisplayState(food.nutrients[id]),
		)
	return (
		['1003', '1004', '1005', '1089', '1093'].every(usable) &&
		['1008', '2047', '2048'].some(usable)
	)
}
const rows = identities.map(identity => {
	const name = identity.canonicalName
	const after = resolveUsdaReference(foods, name)
	return {
		name,
		foodbBefore: identity.foodb?.foodId ?? null,
		foodbAfter:
			foodb.find(r => r.acceptCanonical && r.canonicalName === name)?.foodId ??
			null,
		usdaBefore: resolveFoundationFood(foundation.foods, name)?.fdcId ?? null,
		usdaStatus: after.status,
		usdaAutomaticId: after.food?.fdcId ?? null,
		usdaCandidateIds: after.candidates.map(f => f.fdcId),
		usdaCompleteChoice: after.candidates.some(completeProfile),
		usdaCandidateBases: [...new Set(after.candidates.map(f => f.basis))],
		usdaRecipe: after.recipe ?? null,
		usdaRelatedIds: (after.baseCandidates ?? []).map(f => f.fdcId),
		foodbFormIds: forms.forms
			.filter(f => f.ingredients.includes(name))
			.map(f => f.formId),
		foodbPositiveFormIds: forms.forms
			.filter(f => f.ingredients.includes(name) && f.status === 'available')
			.map(f => f.formId),
		components: after.components,
	}
})
const javaDir = path.join(
	mono,
	'culinary/src/main/java/com/chefkix/culinary/features/knowledge/service',
)
const java =
	fs
		.readFileSync(path.join(javaDir, 'KnowledgeGraphSeeder.java'), 'utf8')
		.split('new KnowledgeIngredientSeedReconciler')[0] +
	fs
		.readFileSync(
			path.join(javaDir, 'KnowledgeIngredientSeedCatalog.java'),
			'utf8',
		)
		.split('public static KnowledgeIngredient.TechniqueEvidence')[0]
const pairs = []
for (const block of java.split('KnowledgeIngredient.builder()').slice(1)) {
	const name = block.match(/\.canonicalName\("([^"]+)"\)/)?.[1]
	if (name)
		for (const match of block.matchAll(/\.alternative\("([^"]+)"\)/g))
			pairs.push([name, match[1]])
}
const pairCount = predicate =>
	pairs.filter(([a, b]) => predicate(a) && predicate(b)).length
const usdaSupported = name =>
	resolveUsdaReference(foods, name).candidates.length > 0
const comparablePairs = pairs.filter(([a, b]) =>
	resolveUsdaReference(foods, a).candidates.some(first =>
		resolveUsdaReference(foods, b).candidates.some(second =>
			compareResolvedUsdaFoods(first, second)?.rows.some(
				row => usdaNutrientDelta(row.first, row.second) !== null,
			),
		),
	),
)
const summary = {
	scope:
		'Current authored seed catalog. USDA candidates require selecting the matching source form.',
	ingredients: rows.length,
	seedPairs: pairs.length,
	foodbBefore: rows.filter(r => r.foodbBefore).length,
	foodbAfter: rows.filter(r => r.foodbAfter).length,
	foodbPairsBefore: pairCount(name =>
		identities.some(r => r.canonicalName === name && r.foodb),
	),
	foodbPairsAfter: pairCount(name =>
		foodb.some(r => r.acceptCanonical && r.canonicalName === name),
	),
	usdaAutomaticBefore: rows.filter(r => r.usdaBefore).length,
	usdaAutomaticAfter: rows.filter(r => r.usdaAutomaticId).length,
	usdaWithReferences: rows.filter(r => r.usdaCandidateIds.length).length,
	usdaWithCompleteReferenceChoice: rows.filter(r => r.usdaCompleteChoice)
		.length,
	usdaNeedsProduct: rows.filter(r => r.usdaStatus === 'needs_product').length,
	usdaNeedsForm: rows.filter(r => r.usdaStatus === 'needs_form').length,
	foodbWithFormRows: rows.filter(r => r.foodbFormIds.length).length,
	foodbWithVerifiedPositiveFormChoice: rows.filter(
		r => r.foodbPositiveFormIds.length,
	).length,
	foodbFormGroups: forms.forms.length,
	foodbVerifiedPositiveFormGroups: forms.forms.filter(
		f => f.status === 'available',
	).length,
	foodbDanglingCompoundRowsExcluded: forms.forms.reduce(
		(n, f) => n + (f.quality.unknownCompoundIdRows ?? 0),
		0,
	),
	usdaPairsWithReferences: pairCount(usdaSupported),
	usdaPairsWithSomeComparableReferenceChoice: comparablePairs.length,
	mixtures: rows.filter(r => r.usdaStatus === 'mixture').length,
	relatedOnly: rows
		.filter(r => r.usdaStatus === 'related_only')
		.map(r => r.name),
	requiresYield: rows
		.filter(r => r.usdaStatus === 'requires_yield')
		.map(r => r.name),
	unavailable: rows
		.filter(r => r.usdaStatus === 'unavailable')
		.map(r => r.name),
}
if (process.argv[2]) {
	const output = path.resolve(process.argv[2])
	fs.mkdirSync(output, { recursive: true })
	fs.writeFileSync(
		path.join(output, 'coverage-after.json'),
		JSON.stringify({ summary, rows }, null, 2) + '\n',
	)
	const columns = [
		'name',
		'foodbBefore',
		'foodbAfter',
		'foodbFormIds',
		'foodbPositiveFormIds',
		'usdaStatus',
		'usdaAutomaticId',
		'usdaCandidateIds',
		'usdaCandidateBases',
		'usdaCompleteChoice',
		'components',
		'usdaRelatedIds',
	]
	const cell = value =>
		'"' +
		String(Array.isArray(value) ? value.join(' | ') : (value ?? '')).replaceAll(
			'"',
			'""',
		) +
		'"'
	fs.writeFileSync(
		path.join(output, 'coverage-after.csv'),
		'\ufeff' +
			[
				columns.map(cell).join(','),
				...rows.map(row => columns.map(key => cell(row[key])).join(',')),
			].join('\n') +
			'\n',
	)
}
console.log(JSON.stringify(summary, null, 2))
