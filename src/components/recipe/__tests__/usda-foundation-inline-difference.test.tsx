import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { USDAFoundationInlineDifference } from '@/components/recipe/USDAFoundationInlineDifference'
import { compareExactFoundationFoods } from '@/lib/usda-foundation'
import type { UsdaFoundationFood } from '@/lib/usda-foundation'
import foundationIndex from '@/features/graph-explorer/data/usdaFoundationIndex.json'

jest.mock('next-intl', () => ({
	useTranslations:
		() => (key: string, values?: Record<string, string | number>) => {
			const translations: Record<string, string> = {
				inlineTitle: 'USDA Foundation nutrient reference',
				chooseReferenceForms: 'Compare explicit USDA reference forms',
				referenceWarning:
					'These are source-native USDA forms, not an identity match or a recommendation.',
				sourceReferenceLabel: 'Source reference form',
				candidateReferenceLabel: 'Candidate reference form',
				referencePlaceholder: 'Type an exact USDA form',
				loading: 'Loading the pinned USDA index…',
				noComparablePair:
					'Both exact forms and a shared 100 g nutrient basis are required before a comparison is shown.',
				sourceDetails: 'Source details',
				' nutrients.1003': 'Protein',
				'nutrients.1003': 'Protein',
				'states.reported': 'reported',
				delta: `Δ ${values?.value ?? ''} (candidate − source)`,
			}
			return translations[key] ?? key
		},
}))

const renderWithMessages = (ui: React.ReactNode) => render(ui)

it('renders an exact USDA pair without a reference-form input', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='Chicken, breast, boneless, skinless, raw'
			candidateIngredient='Chicken, thigh, boneless, skinless, raw'
		/>,
	)

	await waitFor(() =>
		expect(
			screen.getByTestId('usda-foundation-inline-difference'),
		).toBeVisible(),
	)
	expect(
		screen.queryByText('Compare explicit USDA reference forms'),
	).not.toBeInTheDocument()
	expect(screen.getAllByText(/candidate − source/).length).toBeGreaterThan(0)
})

it('requires explicit reference selection for a generic recipe label', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='Butter'
			candidateIngredient='Coconut oil'
		/>,
	)

	fireEvent.click(screen.getByText('Compare explicit USDA reference forms'))
	await waitFor(() =>
		expect(
			screen.getAllByPlaceholderText('Type an exact USDA form'),
		).toHaveLength(2),
	)
	expect(
		screen.getByText(/not an identity match or a recommendation/),
	).toBeVisible()
})

it('uses measured garlic preparation context without opening a reference picker', async () => {
	expect(
		compareExactFoundationFoods(
			foundationIndex.foods as UsdaFoundationFood[],
			'Garlic',
			'Coconut oil',
			'Mince 2 cloves of garlic and cook before adding',
		),
	).not.toBeNull()
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='Garlic'
			candidateIngredient='Coconut oil'
			ingredientAmount='2 cloves'
			context='Mince 2 cloves of garlic and cook before adding'
		/>,
	)

	await waitFor(() =>
		expect(
			screen.getByTestId('usda-foundation-inline-difference'),
		).toBeVisible(),
	)
	expect(
		screen.queryByText('Compare explicit USDA reference forms'),
	).not.toBeInTheDocument()
})
