import {
	parseIngredientReference,
	sourceHasQualifiers,
} from '../ingredient-reference'
import {
	createUsdaReferenceSelection,
	resolveUsdaReference,
} from '../usda-reference'
import foundation from '@/features/graph-explorer/data/usdaFoundationIndex.json'
import legacy from '@/features/graph-explorer/data/usdaSrLegacySeedIndex.json'
import reviewed from '@/features/graph-explorer/data/usdaReviewedReferenceIndex.json'
import rules from '@/features/graph-explorer/data/ingredientSourceRules.json'
import graphCkiBindings from '@/features/graph-explorer/data/graphUsdaCkiBindings.json'
import type { UsdaFoundationFood } from '../usda-foundation'
import { compareExactFoundationFoods } from '../usda-foundation'

const foods = [
	...foundation.foods,
	...legacy.foods,
	...reviewed.foods,
] as UsdaFoundationFood[]

it('preserves the existing USDA resolver for every graph CKI binding', () => {
	for (const { graphName, ckiId } of graphCkiBindings.bindings) {
		expect(resolveUsdaReference(foods, graphName, undefined, undefined, ckiId)).toEqual(
			resolveUsdaReference(foods, graphName),
		)
	}
})

it('keeps USDA forms and pinned records when the CKI matches', () => {
	for (const [label, cki] of [
		['chicken', 'CKI-0014'], ['rice', 'CKI-0058'],
		['unsalted butter', 'CKI-0008'], ['cooked rice noodles', 'CKI-0059'],
	]) {
		expect(resolveUsdaReference(foods, label, undefined, undefined, cki)).toEqual(
			resolveUsdaReference(foods, label),
		)
	}
})

it('never falls back by name for a conflicting or unknown CKI', () => {
	for (const [label, cki] of [['rice', 'CKI-0014'], ['chicken breast', 'CKI-0014'], ['butter', 'CKI-9999']]) {
		const result = resolveUsdaReference(foods, label, undefined, undefined, cki)
		expect(result).toMatchObject({ status: 'unavailable', identityConflict: true, candidates: [] })
		expect(result.food).toBeUndefined()
	}
})

it('keeps repaired target forms distinct from their former parent CKIs', () => {
	for (const [label, correct, parent] of [
		['lemon juice', 'CKI-0230', 'CKI-0039'],
		['lemon zest', 'CKI-0231', 'CKI-0039'],
		['red onion', 'CKI-0232', 'CKI-0050'],
		['all-purpose flour', 'CKI-0233', 'CKI-0026'],
		['white sugar', 'CKI-0234', 'CKI-0066'],
		['red miso', 'CKI-0235', 'CKI-0162'],
		['lamb', 'CKI-0229', 'CKI-0139'],
	]) {
		expect(resolveUsdaReference(foods, label, undefined, undefined, correct)).toEqual(
			resolveUsdaReference(foods, label),
		)
		// A parent still describes another graph record even if the old parser
		// recognized this exact source form.
		expect(resolveUsdaReference(foods, label, undefined, undefined, parent).identityConflict).toBe(true)
	}
})

it('keeps a truncated source barcode visible without treating it as a validated GTIN', () => {
	const candidates = resolveUsdaReference(foods, 'coconut aminos').candidates
	const truncated = candidates.find(food => food.fdcId === 2412517)!
	expect(truncated.product?.gtinUpc).toBe('07789050321')
	expect(truncated.product?.gtinValidation?.valid).toBe(false)
	expect(
		candidates.find(food => food.fdcId === 2606604)?.product?.gtinValidation
			?.valid,
	).toBe(true)
	const selection = createUsdaReferenceSelection(truncated, 'coconut aminos')
	expect(
		resolveUsdaReference(foods, 'coconut aminos', undefined, selection).food
			?.fdcId,
	).toBe(2412517)
})

it('preserves the more specific meaning of an alias instead of widening its source choices', () => {
	for (const label of ['all-purpose flour', '1 cup all purpose flour']) {
		expect(parseIngredientReference(label)).toMatchObject({
			name: 'flour',
			qualifiers: ['all purpose'],
		})
		expect(
			resolveUsdaReference(foods, label).candidates.map(f => f.fdcId),
		).toEqual([168894])
	}
	expect(parseIngredientReference('fresh garlic')).toMatchObject({
		name: 'garlic',
		qualifiers: ['fresh'],
	})
	expect(
		resolveUsdaReference(foods, 'Tomato paste, without salt added').candidates
			.length,
	).toBeGreaterThan(0)
})

it('rejects contradictory forms and does not equate unsalted tops with an unsalted food', () => {
	expect(
		sourceHasQualifiers('Crackers, saltines, unsalted tops', ['unsalted']),
	).toBe(false)
	expect(sourceHasQualifiers('Butter, without salt', ['salted'])).toBe(false)
	expect(sourceHasQualifiers('Butter, salted', ['unsalted'])).toBe(false)
	expect(sourceHasQualifiers('Rice, raw, cooked', ['raw', 'cooked'])).toBe(
		false,
	)
	expect(sourceHasQualifiers('Parsley, freeze-dried', ['fresh'])).toBe(false)
	expect(
		resolveUsdaReference(foods, 'unsalted crushed crackers').candidates,
	).toEqual([])
})

it.each([
	'Do not add 2 cloves garlic; mince the onion instead.',
	'Add 2 cloves garlic, already cooked and peeled.',
	'Add 2 cloves garlic, boiled and sliced.',
])(
	'does not infer raw garlic from a negated or cooked clove instruction: %s',
	context => {
		expect(resolveUsdaReference(foods, 'garlic', context).food).toBeUndefined()
	},
)

it('compares Foundation and SR Legacy with source unit case preserved', () => {
	const result = compareExactFoundationFoods(
		foods,
		'Butter, Clarified butter (ghee)',
		'Oil, coconut',
	)
	expect(result).not.toBeNull()
	expect(result!.rows.length).toBeGreaterThan(0)
	expect(result!.rows[0].first.unitName.toLowerCase()).toBe(
		result!.rows[0].second.unitName.toLowerCase(),
	)
})

it.each([
	['1/2 cup ghee', 'ghee'],
	['1 1/2 tbsp of black pepper', 'black pepper'],
	['½ cup dầu dừa', 'coconut oil'],
	['2 cloves garlic, minced', 'garlic'],
	['SHALLOT', 'shallots'],
	['sun-dried tomatoes', 'sun-dried tomatoes'],
])('parses the ingredient in %s', (label, expected) => {
	expect(parseIngredientReference(label).name).toBe(expected)
})

it.each([
	['ghee', 171314],
	['black pepper', 170931],
	['garlic powder', 171325],
	['ground ginger', 170926],
	['maple syrup', 169661],
	['honey', 169640],
	['almond flour', 2261420],
	['coconut flour', 2515382],
	['1/2 cup ghee', 171314],
	['melted coconut oil', 330458],
])('resolves %s to the actual source record', (label, id) => {
	const result = resolveUsdaReference(foods, label)
	expect(result.status).toBe('resolved')
	expect(result.food?.fdcId).toBe(id)
})

it('keeps unspecified food forms as choices and resolves explicit dry/cooked forms', () => {
	const generic = resolveUsdaReference(foods, 'rice noodles')
	expect(generic.status).toBe('needs_form')
	expect(generic.food).toBeUndefined()
	expect(generic.candidates.map(food => food.fdcId)).toEqual([169742, 168914])
	expect(resolveUsdaReference(foods, 'rice noodles, dry').food?.fdcId).toBe(
		169742,
	)
	expect(resolveUsdaReference(foods, 'cooked rice noodles').food?.fdcId).toBe(
		168914,
	)
	expect(resolveUsdaReference(foods, 'Butter').food).toBeUndefined()
	expect(resolveUsdaReference(foods, 'unsalted butter').food?.fdcId).toBe(
		173430,
	)
})

it('retains mixtures and refuses to use one component as the whole food', () => {
	const flax = resolveUsdaReference(foods, 'flax eggs')
	expect(flax).toMatchObject({
		status: 'mixture',
		components: ['flaxseed', 'water'],
	})
	expect(flax.food).toBeUndefined()
	expect(resolveUsdaReference(foods, 'milk + lemon juice').status).toBe(
		'mixture',
	)
	expect(resolveUsdaReference(foods, 'butter or olive oil').status).toBe(
		'mixture',
	)
})

it('uses only food-form context attached to the target ingredient', () => {
	expect(
		resolveUsdaReference(foods, 'butter', 'Melt 1 tbsp unsalted butter.').food
			?.fdcId,
	).toBe(173430)
	expect(
		resolveUsdaReference(
			foods,
			'butter',
			'Add raw garlic then melt the butter.',
		).food,
	).toBeUndefined()
	expect(
		resolveUsdaReference(foods, 'butter', 'Do not use salted butter.').food,
	).toBeUndefined()
	expect(
		resolveUsdaReference(
			foods,
			'butter',
			'Use salted butter or unsalted butter.',
		).food,
	).toBeUndefined()
	expect(
		resolveUsdaReference(
			foods,
			'rice noodles',
			'Drain the cooked rice noodles.',
		).food?.fdcId,
	).toBe(168914)
})

it.each([
	'almond meal',
	'cauliflower rice',
	'coconut aminos',
	'coconut sugar',
	'garlic paste',
	'gluten-free flour blend',
	'liquid aminos',
	'nutritional yeast',
	'panko',
	'pecorino romano',
	'roasted red peppers',
	'zucchini noodles',
])('requires a product selection for %s', label => {
	const result = resolveUsdaReference(foods, label)
	expect(result.status).toBe('needs_product')
	expect(result.food).toBeUndefined()
	expect(result.candidates.length).toBeGreaterThan(0)
	const chosen = result.candidates[0]
	const selection = createUsdaReferenceSelection(chosen, label)
	expect(
		resolveUsdaReference(foods, label, undefined, selection),
	).toMatchObject({
		status: 'resolved',
		matchKind: 'confirmed_reference',
		food: { fdcId: chosen.fdcId },
	})
})

it('uses a product ID and source hashes even when two brands have the same title', () => {
	const result = resolveUsdaReference(foods, 'coconut sugar')
	expect(new Set(result.candidates.map(f => f.description)).size).toBe(1)
	const chosen = result.candidates[1]
	const selection = createUsdaReferenceSelection(
		chosen,
		'coconut sugar',
		'recipe A',
	)!
	expect(
		resolveUsdaReference(foods, 'coconut sugar', 'recipe A', selection).food
			?.fdcId,
	).toBe(chosen.fdcId)
	expect(
		resolveUsdaReference(foods, 'coconut sugar', 'recipe B', selection).food,
	).toBeUndefined()
	expect(
		resolveUsdaReference(foods, 'panko', 'recipe A', selection).food,
	).toBeUndefined()
	expect(
		resolveUsdaReference(foods, 'coconut sugar', 'recipe A', {
			...selection,
			recordSha256: 'wrong',
		}).food,
	).toBeUndefined()
	expect(
		resolveUsdaReference(foods, 'LIQUID AMINOS SOY PROTEIN SEASONING').food,
	).toBeUndefined()
})

it('preserves missing nutrients and the submitted mass or volume basis', () => {
	const liquid = resolveUsdaReference(foods, 'liquid aminos').candidates[0]
	expect(liquid.basis).toBe('100 ml')
	expect(liquid.nutrients['1089']).toBeUndefined()
	const coconut = resolveUsdaReference(foods, 'coconut aminos').candidates
	expect(coconut.map(f => f.basis)).toEqual(['100 g', '100 ml'])
})

it('keeps all seven mixtures as recipes with sources for their components', () => {
	for (const [label, rule] of Object.entries(rules.recipes)) {
		const result = resolveUsdaReference(foods, label)
		expect(result.status).toBe('mixture')
		expect(result.food).toBeUndefined()
		expect(result.recipe?.components).toHaveLength(rule.components.length)
		expect(result.recipe?.components.every(c => c.candidates.length > 0)).toBe(
			true,
		)
	}
	expect(
		resolveUsdaReference(foods, 'flax eggs').recipe?.components.map(
			c => c.quantity,
		),
	).toEqual([
		{ amount: 1, unit: 'tbsp' },
		{ amount: 3, unit: 'tbsp' },
	])
	expect(
		resolveUsdaReference(foods, 'cashew cream').recipe?.components.every(
			c => c.quantity === null,
		),
	).toBe(true)
})

it('keeps related basil and unreduced sauce outside actual ingredient reference choices', () => {
	for (const [label, status] of [
		['thai basil', 'related_only'],
		['tomato sauce (reduced)', 'requires_yield'],
	]) {
		const result = resolveUsdaReference(foods, label)
		expect(result.status).toBe(status)
		expect(result.food).toBeUndefined()
		expect(result.candidates).toEqual([])
		expect(result.baseCandidates).toHaveLength(1)
		const selection = createUsdaReferenceSelection(
			result.baseCandidates![0],
			label,
		)
		expect(
			resolveUsdaReference(foods, label, undefined, selection).food,
		).toBeUndefined()
	}
})

it('does not promote a unique surviving candidate or accept changed source provenance', () => {
	expect(resolveUsdaReference(foods, 'raw onion').food).toBeUndefined()
	const ghee = foods.find(f => f.fdcId === 171314)!
	for (const changed of [
		{ ...ghee, basis: '100 ml' as const },
		{ ...ghee, source: { ...ghee.source!, archiveSha256: 'wrong' } },
		{ ...ghee, source: { ...ghee.source!, recordSha256: 'wrong' } },
	])
		expect(resolveUsdaReference([changed], 'ghee').food).toBeUndefined()
})

it('has reviewed reference choices for 70 of the 79 canonical seeds', () => {
	const results = rules.coverage.map(row =>
		resolveUsdaReference(foods, row.name),
	)
	expect(results).toHaveLength(79)
	expect(results.filter(r => r.candidates.length)).toHaveLength(70)
	expect(results.filter(r => r.status === 'resolved')).toHaveLength(16)
	expect(results.filter(r => r.status === 'unavailable')).toHaveLength(0)
})

it('rejects incompatible preparations, extra ingredients and duplicate source records', () => {
	for (const label of [
		'roasted garlic powder',
		'garlic powder and onion',
		'raw cooked rice noodles',
	]) {
		expect(resolveUsdaReference(foods, label).food).toBeUndefined()
	}
	const ghee = foods.find(food => food.fdcId === 171314)!
	expect(resolveUsdaReference([ghee, ghee], 'ghee').food).toBeUndefined()
	expect(resolveUsdaReference(foods, 'wild leek').food).toBeUndefined()
})
