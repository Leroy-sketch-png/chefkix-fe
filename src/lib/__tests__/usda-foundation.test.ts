import {
	compareExactFoundationFoods,
	findExactFoundationFood,
	formatFoundationAmount,
	nutrientDisplayState,
	resolveFoundationFood,
	type UsdaFoundationFood,
} from '@/lib/usda-foundation'
import foundationIndex from '@/features/graph-explorer/data/usdaFoundationIndex.json'

const food = (
	fdcId: number,
	description: string,
	amount: number | null,
): UsdaFoundationFood => ({
	fdcId,
	description,
	basis: '100 g',
	nutrients: {
		'1003': {
			foodNutrientId: fdcId * 10,
			nutrientId: 1003,
			name: 'Protein',
			unitName: 'g',
			amount,
			dataPoints: 2,
			min: null,
			max: null,
			median: null,
			derivation: 'Analytical',
			limitOfQuantification: null,
		},
	},
})

it('requires the complete source-native form and rejects generic-to-specific matching', () => {
	const foods = [
		food(1, 'Butter, stick, unsalted', 0),
		food(2, 'Oil, coconut', 100),
	]

	expect(findExactFoundationFood(foods, 'Butter')).toBeUndefined()
	expect(findExactFoundationFood(foods, 'Butter, stick, unsalted')?.fdcId).toBe(
		1,
	)
	expect(
		compareExactFoundationFoods(foods, 'Butter', 'Oil, coconut'),
	).toBeNull()
	expect(
		compareExactFoundationFoods(
			foods,
			'Butter, stick, unsalted',
			'Oil, coconut',
		),
	).not.toBeNull()
})

it('fails closed on duplicate canonical descriptions', () => {
	const foods = [
		food(1, 'Peanut butter, creamy', 1),
		food(2, 'Peanut butter, creamy', 2),
	]
	expect(
		findExactFoundationFood(foods, 'Peanut butter, creamy'),
	).toBeUndefined()
	const sourceDuplicates = (
		foundationIndex.foods as UsdaFoundationFood[]
	).filter(
		entry => entry.description.toLocaleLowerCase() === 'peanut butter, creamy',
	)
	expect(sourceDuplicates).toHaveLength(2)
	expect(
		findExactFoundationFood(sourceDuplicates, 'Peanut butter, creamy'),
	).toBeUndefined()
})

it('supports only the pinned whole-label catalog inversions', () => {
	const foods = [
		food(1, 'Cream, heavy', 1),
		food(2, 'Oil, olive, extra virgin', 2),
		food(3, 'Oil, coconut', 3),
	]

	expect(resolveFoundationFood(foods, 'Heavy cream')?.fdcId).toBe(1)
	expect(resolveFoundationFood(foods, 'Extra virgin olive oil')?.fdcId).toBe(2)
	expect(resolveFoundationFood(foods, 'Coconut oil')?.fdcId).toBe(3)
	expect(resolveFoundationFood(foods, 'Heavy cream, organic')).toBeUndefined()
	expect(resolveFoundationFood(foods, 'olive oil')).toBeUndefined()
})

it('admits measured garlic preparation as raw garlic only', () => {
	const foods = [food(1, 'Garlic, raw', 1), food(2, 'Oil, coconut', 2)]

	expect(resolveFoundationFood(foods, 'Garlic')).toBeUndefined()
	expect(
		resolveFoundationFood(
			foods,
			'Garlic',
			'Mince 2 cloves of garlic and cook before adding',
		)?.fdcId,
	).toBe(1)
	expect(
		resolveFoundationFood(foods, 'Garlic', 'Add whole cloves and garlic paste'),
	).toBeUndefined()
	expect(
		resolveFoundationFood(
			foods,
			'Garlic',
			'Use 2 cloves, roasted and preserved',
		),
	).toBeUndefined()
	expect(
		resolveFoundationFood(foods, 'Garlic', 'Use garlic or ginger to taste'),
	).toBeUndefined()
})

it('keeps reported zero, unknown, and LOQ states distinct', () => {
	const zero = food(1, 'Zero', 0).nutrients['1003']
	const unknown = food(2, 'Unknown', null).nutrients['1003']
	const loq = { ...zero, amount: 0, limitOfQuantification: 0.2 }

	expect(nutrientDisplayState(zero)).toBe('reportedZero')
	expect(formatFoundationAmount(zero)).toBe('0 g')
	expect(nutrientDisplayState(unknown)).toBe('unknown')
	expect(formatFoundationAmount(unknown)).toBe('unknown')
	expect(nutrientDisplayState(loq)).toBe('loq')
	expect(formatFoundationAmount(loq)).toBe('< 0.2 g')
})
