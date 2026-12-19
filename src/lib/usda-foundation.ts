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
	basis: '100 g'
	nutrients: Record<string, UsdaFoundationNutrient>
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
	return matches.length === 1 ? matches[0] : undefined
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

export function resolveFoundationFood(
	foods: UsdaFoundationFood[],
	label: string,
) {
	return (
		findExactFoundationFood(foods, label) ??
		findExactFoundationFood(
			foods,
			FOUNDATION_CATALOG_INVERSIONS[normalizeFoundationLabel(label)] ?? '',
		)
	)
}

export function compareExactFoundationFoods(
	foods: UsdaFoundationFood[],
	firstLabel: string,
	secondLabel: string,
): UsdaFoundationPair | null {
	const first = resolveFoundationFood(foods, firstLabel)
	const second = resolveFoundationFood(foods, secondLabel)
	if (!first || !second || first.fdcId === second.fdcId) return null
	if (first.basis !== '100 g' || second.basis !== '100 g') return null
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
				row.first.unitName === row.second.unitName &&
				row.first.nutrientId === row.second.nutrientId,
		)
	return rows.length > 0 ? { first, second, rows } : null
}

export function nutrientDisplayState(nutrient: UsdaFoundationNutrient) {
	if (nutrient.amount === null || Number.isNaN(nutrient.amount))
		return 'unknown' as const
	if (nutrient.limitOfQuantification !== null) return 'loq' as const
	return nutrient.amount === 0
		? ('reportedZero' as const)
		: ('reported' as const)
}

export function formatFoundationAmount(nutrient: UsdaFoundationNutrient) {
	const state = nutrientDisplayState(nutrient)
	if (state === 'unknown') return 'unknown'
	if (state === 'loq') {
		return `< ${nutrient.limitOfQuantification ?? 'threshold'} ${nutrient.unitName}`
	}
	return `${nutrient.amount ?? '—'} ${nutrient.unitName}`
}
