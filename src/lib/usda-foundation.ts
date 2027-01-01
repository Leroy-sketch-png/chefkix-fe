export type UsdaFoundationNutrient = {
	foodNutrientId: number
	nutrientId: number
	name: string
	unitName: string
	amount: number | null
	dataPoints: number | null
	min: number | null
	max: number | null
	median: number | null
	derivation: string | null
	limitOfQuantification: number | null
}

export type UsdaFoundationFood = {
	fdcId: number
	description: string
	basis: '100 g' | '100 ml' | 'unknown'
	nutrients: Record<string, UsdaFoundationNutrient>
	source?: {
		url: string
		release: string
		archiveSha256: string
		recordSha256?: string
		dataType?: string
		jsonSha256?: string
		publicationDate?: string | null
	}
	product?: {
		brandOwner?: string | null
		brandName?: string | null
		gtinUpc?: string | null
		gtinValidation?: { valid: boolean; method: string }
		ingredients?: string | null
		servingSize?: number | null
		servingSizeUnit?: string | null
	}
}

export type UsdaFoundationIndex = {
	source: {
		url: string
		release: string
		archiveSha256: string
		jsonSha256: string
		foodCount: number
		nutrientIds: number[]
		basis: '100 g'
		loqPolicy: string
	}
	foods: UsdaFoundationFood[]
}

export type UsdaFoundationPair = {
	first: UsdaFoundationFood
	second: UsdaFoundationFood
	rows: Array<{
		first: UsdaFoundationNutrient
		second: UsdaFoundationNutrient
	}>
}

/** Display source values independently; differing energy methods must not become a delta. */
export function usdaMacroRows(first: UsdaFoundationFood, second: UsdaFoundationFood) {
	const valid = (food: UsdaFoundationFood, id: number, unit: string) => {
		const value = food.nutrients[String(id)]
		return value && value.nutrientId === id &&
			Number.isSafeInteger(value.foodNutrientId) && value.foodNutrientId > 0 &&
			value.unitName.trim().toLowerCase() === unit ? value : undefined
	}
	const energyIds = [1008, 2048, 2047]
	const usable = (value: UsdaFoundationNutrient | undefined) =>
		value && ['reported', 'reportedZero', 'loq'].includes(nutrientDisplayState(value))
	const commonEnergy = energyIds.find(id =>
		usable(valid(first, id, 'kcal')) && usable(valid(second, id, 'kcal')),
	)
	const energy = (food: UsdaFoundationFood) => {
		const values = energyIds.map(id => valid(food, id, 'kcal'))
		return (commonEnergy ? valid(food, commonEnergy, 'kcal') : undefined) ||
			values.find(usable) || values.find(Boolean)
	}
	return [
		{ key: 'calories', first: energy(first), second: energy(second) },
		{ key: 'protein', first: valid(first, 1003, 'g'), second: valid(second, 1003, 'g') },
		{ key: 'carbs', first: valid(first, 1005, 'g'), second: valid(second, 1005, 'g') },
		{ key: 'fat', first: valid(first, 1004, 'g'), second: valid(second, 1004, 'g') },
	]
}

export function normalizeFoundationLabel(value: string) {
	return value.trim().toLocaleLowerCase('en-US')
}

export function findExactFoundationFood(
	foods: UsdaFoundationFood[],
	label: string,
) {
	const normalized = normalizeFoundationLabel(label)
	if (!normalized) return undefined
	const matches = foods.filter(
		food => normalizeFoundationLabel(food.description) === normalized,
	)
	const match = matches.length === 1 ? matches[0] : undefined
	return match &&
		Number.isSafeInteger(match.fdcId) &&
		match.fdcId > 0 &&
		foods.filter(food => food.fdcId === match.fdcId).length === 1
		? match
		: undefined
}

// These are exact, reversible catalog inversions observed between maintained
// ChefKix ingredient labels and USDA Foundation descriptions. They are whole-
// label mappings only: qualifiers are not stripped, tokens are not sorted, and
// collisions still fail closed through findExactFoundationFood.
const FOUNDATION_CATALOG_INVERSIONS: Readonly<Record<string, string>> = {
	'heavy cream': 'Cream, heavy',
	'extra virgin olive oil': 'Oil, olive, extra virgin',
	'coconut oil': 'Oil, coconut',
}

export function hasMeasuredRawGarlicContext(context?: string) {
	if (!context) return false
	const normalizedContext = normalizeFoundationLabel(context)
	const measuredGarlic =
		/\b(?:\d+(?:\.\d+)?\s+cloves?\s+(?:of\s+)?garlic|garlic\s+(?:\d+(?:\.\d+)?\s+)?cloves?)\b/.exec(
			normalizedContext,
		)
	if (!measuredGarlic || measuredGarlic.index == null) return false
	const localContext = normalizedContext.slice(
		Math.max(0, measuredGarlic.index - 80),
		measuredGarlic.index + 120,
	)
	return (
		/\b(?:minc|chop|crush|grate|slice|saute|sauté|cook|add)\w*/.test(
			localContext,
		) &&
		!/\b(?:roast|roasted|preserv|pickl|dried|dry|powder|granulat|jarred|whole|cooked|boiled|steamed|fried|sauteed|sautéed)\w*/.test(
			localContext,
		) &&
		!/\b(?:not|never|avoid|without|don't|instead of|rather than|or|either|optional|as needed|to taste|paste)\b/.test(
			localContext,
		)
	)
}

export function resolveFoundationFood(
	foods: UsdaFoundationFood[],
	label: string,
	context?: string,
) {
	const exact = findExactFoundationFood(foods, label)
	if (exact) return exact

	// A generic recipe label may be promoted only when its own measured form
	// and preparation context identify the USDA source-native form. This is not
	// a synonym table: drying, preserving, roasting, powdering, and ambiguous
	// references deliberately remain unmapped.
	const normalizedLabel = normalizeFoundationLabel(label)
	if (normalizedLabel === 'garlic' && hasMeasuredRawGarlicContext(context)) {
		return findExactFoundationFood(foods, 'Garlic, raw')
	}

	return findExactFoundationFood(
		foods,
		FOUNDATION_CATALOG_INVERSIONS[normalizedLabel] ?? '',
	)
}

export function compareExactFoundationFoods(
	foods: UsdaFoundationFood[],
	firstLabel: string,
	secondLabel: string,
	context?: string,
): UsdaFoundationPair | null {
	const first = resolveFoundationFood(foods, firstLabel, context)
	const second = resolveFoundationFood(foods, secondLabel)
	return first && second ? compareResolvedUsdaFoods(first, second) : null
}

export function compareResolvedUsdaFoods(
	first: UsdaFoundationFood,
	second: UsdaFoundationFood,
): UsdaFoundationPair | null {
	if (first.fdcId === second.fdcId) return null
	if (first.basis === 'unknown' || first.basis !== second.basis) return null
	const rows = Object.keys(first.nutrients)
		.map(nutrientId => ({
			first: first.nutrients[nutrientId],
			second: second.nutrients[nutrientId],
		}))
		.filter(
			(
				row,
			): row is {
				first: UsdaFoundationNutrient
				second: UsdaFoundationNutrient
			} =>
				Boolean(row.second) &&
				Number.isSafeInteger(row.first.foodNutrientId) &&
				row.first.foodNutrientId > 0 &&
				Number.isSafeInteger(row.second.foodNutrientId) &&
				row.second.foodNutrientId > 0 &&
				Number.isSafeInteger(row.first.nutrientId) &&
				row.first.nutrientId > 0 &&
				Boolean(row.first.unitName.trim()) &&
				normalizeNutrientUnit(row.first.unitName) ===
					normalizeNutrientUnit(row.second.unitName) &&
				row.first.nutrientId === row.second.nutrientId,
		)
	return rows.length > 0 ? { first, second, rows } : null
}

function normalizeNutrientUnit(unit: string) {
	const lower = unit.trim().toLowerCase()
	return ['g', 'mg', 'kcal'].includes(lower) ? lower : unit
}

export function nutrientDisplayState(nutrient: UsdaFoundationNutrient) {
	if (typeof nutrient.amount !== 'number' || !Number.isFinite(nutrient.amount))
		return 'unknown' as const
	if (nutrient.limitOfQuantification !== null) {
		return Number.isFinite(nutrient.limitOfQuantification) &&
			nutrient.limitOfQuantification > 0 &&
			nutrient.amount === 0
			? ('loq' as const)
			: ('unknown' as const)
	}
	if (nutrient.amount < 0) return 'reportedNegative' as const
	return nutrient.amount === 0
		? ('reportedZero' as const)
		: ('reported' as const)
}

/** Exact differences require compatible, uncensored measurements of the same nutrient. */
export function usdaNutrientDelta(
	first: UsdaFoundationNutrient,
	second: UsdaFoundationNutrient,
) {
	const usable = (value: UsdaFoundationNutrient) =>
		['reported', 'reportedZero'].includes(nutrientDisplayState(value))
	if (
		first.nutrientId !== second.nutrientId ||
		!first.unitName.trim() ||
		normalizeNutrientUnit(first.unitName) !==
			normalizeNutrientUnit(second.unitName) ||
		!usable(first) ||
		!usable(second)
	)
		return null
	const delta = second.amount! - first.amount!
	return Number.isFinite(delta) ? delta : null
}

export function formatFoundationDelta(
	first: UsdaFoundationNutrient,
	second: UsdaFoundationNutrient,
) {
	const delta = usdaNutrientDelta(first, second)
	if (delta === null) return null
	const rounded = Number(delta.toFixed(4))
	return `${rounded > 0 ? '+' : ''}${rounded}`
}

export function formatFoundationAmount(
	nutrient: UsdaFoundationNutrient,
	unknown = 'unknown',
) {
	const state = nutrientDisplayState(nutrient)
	if (state === 'unknown') return unknown
	if (state === 'loq') {
		return `< ${nutrient.limitOfQuantification ?? 'threshold'} ${nutrient.unitName}`
	}
	return `${nutrient.amount ?? '—'} ${nutrient.unitName}`
}
