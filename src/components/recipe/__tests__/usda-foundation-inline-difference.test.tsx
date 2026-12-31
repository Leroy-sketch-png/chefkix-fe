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

it('loads SR Legacy records for a supported ingredient automatically', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='Ghee'
			candidateIngredient='Coconut oil'
		/>,
	)
	await waitFor(() =>
		expect(
			screen.getByTestId('usda-foundation-inline-difference'),
		).toBeVisible(),
	)
	expect(screen.getByText('Butter, Clarified butter (ghee)')).toBeVisible()
	expect(screen.getByText(/USDA SR Legacy April 2018/)).toBeInTheDocument()
})

it('offers matching dry and cooked forms and waits for an explicit selection', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='rice noodles'
			candidateIngredient='ghee'
		/>,
	)
	fireEvent.click(screen.getByText('Compare explicit USDA reference forms'))
	await waitFor(() =>
		expect(
			screen.getByRole('button', { name: 'Rice noodles, cooked' }),
		).toBeVisible(),
	)
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'Rice noodles, cooked' }))
	await waitFor(() =>
		expect(
			screen.getByTestId('usda-foundation-inline-difference'),
		).toBeVisible(),
	)
})

it('confirms products by ID and withholds comparisons across volume and mass', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='coconut aminos'
			candidateIngredient='ghee'
		/>,
	)
	fireEvent.click(screen.getByText('Compare explicit USDA reference forms'))
	const volumeProduct = await screen.findByRole('button', {
		name: /FDC 2412517/,
	})
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
	fireEvent.click(volumeProduct)
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
	expect(screen.getByText(/100 ml · FDC 2412517/)).toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: /FDC 2606604/ }))
	await waitFor(() =>
		expect(
			screen.getByTestId('usda-foundation-inline-difference'),
		).toBeVisible(),
	)
	expect(screen.getByRole('button', { name: /FDC 2606604/ })).toHaveAttribute(
		'aria-pressed',
		'true',
	)
	fireEvent.change(
		screen.getAllByPlaceholderText('Type an exact USDA form')[0],
		{ target: { value: 'panko' } },
	)
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
})

it('shows available recipe quantities without a made-up combined nutrient profile', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='flax eggs'
			candidateIngredient='eggs'
		/>,
	)
	fireEvent.click(screen.getByText('Compare explicit USDA reference forms'))
	fireEvent.click(screen.getByText('completionTitle'))
	fireEvent.click(screen.getByRole('button', { name: /Flax egg — 7 g/ }))
	expect(await screen.findByText('ground flaxseed · 7 g')).toBeVisible()
	expect(screen.getByText('water · 45 g')).toBeVisible()
	expect(screen.getByRole('link', { name: /Seeds, flaxseed/ })).toHaveAttribute(
		'href',
		expect.stringContaining('/169414/'),
	)
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
})

it('follows the edited reference label for supplemental profiles and clears the old selection', async () => {
	renderWithMessages(
		<USDAFoundationInlineDifference
			originalIngredient='garlic'
			candidateIngredient='garlic powder'
		/>,
	)
	fireEvent.click(screen.getByText('Compare explicit USDA reference forms'))
	const input = (
		await screen.findAllByPlaceholderText('Type an exact USDA form')
	)[0]
	fireEvent.change(input, { target: { value: 'cashew cream' } })
	fireEvent.click(screen.getByText('completionTitle'))
	fireEvent.click(screen.getByRole('button', { name: /Ecomil Cuisine Cashew/ }))
	expect(screen.getByTestId('ingredient-completion-selected')).toHaveAttribute(
		'data-completion-stage',
		'source_reported_profile',
	)
	fireEvent.change(input, { target: { value: 'flax eggs' } })
	expect(
		screen.queryByTestId('ingredient-completion-selected'),
	).not.toBeInTheDocument()
	expect(
		screen.queryByRole('button', { name: /Ecomil Cuisine Cashew/ }),
	).not.toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: /Flax egg — 7 g/ }))
	expect(screen.getByTestId('ingredient-completion-selected')).toHaveAttribute(
		'data-completion-stage',
		'ingredient_input_total',
	)
})
