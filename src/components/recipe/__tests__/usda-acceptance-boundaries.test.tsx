import { render, screen, waitFor } from '@testing-library/react'
import { USDAFoundationInlineDifference } from '@/components/recipe/USDAFoundationInlineDifference'
import {
	nutrientDisplayState,
	formatFoundationAmount,
	compareExactFoundationFoods,
	type UsdaFoundationFood,
} from '@/lib/usda-foundation'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: Record<string, unknown>) =>
		key === 'delta' ? `Delta ${values?.value}` : key,
}))
jest.mock('@/features/graph-explorer/data/usdaFoundationLabels.json', () => [
	{ fdcId: 1, description: 'Acceptance source' },
	{ fdcId: 2, description: 'Acceptance candidate' },
])
jest.mock('@/features/graph-explorer/data/usdaFoundationIndex.json', () => ({
	foods: mockFoods,
	source: { basis: '100 g' },
}))
const mockFood = (
	id: number,
	description: string,
	amount: number | null,
	loq: number | null = null,
): UsdaFoundationFood => ({
	fdcId: id,
	description,
	basis: '100 g',
	nutrients: {
		'1003': {
			foodNutrientId: id * 10,
			nutrientId: 1003,
			name: 'Protein',
			unitName: 'g',
			amount,
			dataPoints: 1,
			min: null,
			max: null,
			median: null,
			derivation: 'Synthetic acceptance fixture',
			limitOfQuantification: loq,
		},
	},
})
const mockFoods = [
	mockFood(1, 'Acceptance source', 0, 0.2),
	mockFood(2, 'Acceptance candidate', 1),
]

it('keeps source zero and missing amount distinct', () => {
	expect(nutrientDisplayState(mockFood(1, 'zero', 0).nutrients['1003'])).toBe(
		'reportedZero',
	)
	expect(
		nutrientDisplayState(mockFood(1, 'missing', null).nutrients['1003']),
	).toBe('unknown')
})
it('withholds comparisons with a mismatched nutrient unit', () => {
	const a = mockFood(1, 'a', 1),
		b = mockFood(2, 'b', 2)
	b.nutrients['1003'].unitName = 'mg'
	expect(compareExactFoundationFoods([a, b], 'a', 'b')).toBeNull()
})
it('rejects duplicate source descriptions', () => {
	expect(
		compareExactFoundationFoods(
			[mockFood(1, 'a', 1), mockFood(2, 'a', 2), mockFood(3, 'b', 2)],
			'a',
			'b',
		),
	).toBeNull()
})
it('shows the quantification bound rather than an exact source amount', () => {
	expect(formatFoundationAmount(mockFoods[0].nutrients['1003'])).toBe('< 0.2 g')
})
it('does not compute an exact delta from a censored source value', async () => {
	render(
		<USDAFoundationInlineDifference
			originalIngredient='Acceptance source'
			candidateIngredient='Acceptance candidate'
		/>,
	)
	await waitFor(() =>
		expect(
			screen.getByTestId('usda-foundation-inline-difference'),
		).toBeVisible(),
	)
	expect(screen.getByText(/< 0.2 g/)).toBeVisible()
	expect(screen.queryByText(/^Delta /)).not.toBeInTheDocument()
})
it('treats a nonfinite numeric amount as unknown', () => {
	expect(
		nutrientDisplayState(mockFood(1, 'invalid', Infinity).nutrients['1003']),
	).toBe('unknown')
})
