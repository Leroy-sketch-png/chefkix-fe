import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PhotoIngredientGraphSubstitution } from '../PhotoIngredientGraphSubstitution'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: { ingredient?: string }) =>
		values?.ingredient ? `${key}:${values.ingredient}` : key,
}))

jest.mock('@/services/photo-substitution', () => ({
	findIngredientGraphSubstitutions: jest.fn(),
}))

jest.mock('@/components/recipe/CompoundExplanation', () => ({
	CompoundExplanation: () => <div data-testid='compound-evidence' />,
}))

beforeEach(() => jest.clearAllMocks())

it('queries only the confirmed scan list and renders mapped IDs beside graph candidates', async () => {
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue({
		status: 'recommendations',
		dishName: '',
		sourceIngredient: 'lemon',
		allergenConstraints: [],
		candidates: [
			{
				alternative: 'lime',
				context: 'similar acidity',
				ratio: 1,
				targetResolved: true,
				productGraphIdentity: {
					status: 'resolved',
					originalFoodId: '54',
					originalFoodName: 'Lemon',
					candidateFoodId: '53',
					candidateFoodName: 'Lime',
				},
			},
		],
		withheldCount: 0,
		blockedCount: 0,
		graphScope: 'ingredient_level',
	})

	render(
		<PhotoIngredientGraphSubstitution
			ingredientName='lemon'
			ingredients={['lemon', 'butter']}
			allergenConstraints={['peanuts']}
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)

	const crosswalk = await screen.findByTestId('photo-substitution-foodb-crosswalk')
	expect(crosswalk.textContent).toContain('Lime · foodb:1.0:food-id:53')
	expect(crosswalk.textContent).toContain('Lemon · foodb:1.0:food-id:54')
	expect(screen.getByTestId('compound-evidence')).toBeInTheDocument()
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledWith(
			'lemon',
			['lemon', 'butter'],
			{ allergenConstraints: ['peanuts'] },
			expect.any(AbortSignal),
		),
	)
})
