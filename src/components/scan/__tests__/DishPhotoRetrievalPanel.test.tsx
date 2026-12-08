import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DishPhotoRetrievalPanel } from '../DishPhotoRetrievalPanel'
import {
	analyzeDishPhoto,
	parseSubstitutionIntent,
} from '@/services/photo-intelligence'
import { findPhotoDishSubstitutions } from '@/services/photo-substitution'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('@/services/photo-intelligence', () => ({
	analyzeDishPhoto: jest.fn(),
	parseSubstitutionIntent: jest.fn(),
}))

jest.mock('@/services/photo-substitution', () => ({
	findPhotoDishSubstitutions: jest.fn(),
}))

jest.mock('@/components/recipe/CompoundExplanation', () => ({
	CompoundExplanation: ({
		substitution,
	}: {
		substitution: {
			productGraphIdentity?: { status: string }
		}
	}) => (
		<div data-testid='compound-explanation'>
			{`FooDB pair ${substitution.productGraphIdentity?.status ?? 'missing'}`}
		</div>
	),
}))

const analysis = {
	status: 'identified' as const,
	dishName: 'Lemon dressing',
	possibleDishes: [],
	ingredients: [{ name: 'lemon', basis: 'visible' as const }],
	source: 'backend' as const,
}

const intent = {
	ingredientToReplace: 'lemon',
	allergenConstraints: [],
	dietaryConstraints: [],
	needsClarification: false,
}

beforeEach(() => jest.clearAllMocks())

it('shows exact FooDB IDs for mapped graph candidates and leaves related names unmapped', async () => {
	jest.mocked(analyzeDishPhoto).mockResolvedValue(analysis)
	jest.mocked(parseSubstitutionIntent).mockResolvedValue(intent)
	jest.mocked(findPhotoDishSubstitutions).mockResolvedValue({
		status: 'recommendations',
		dishName: 'Lemon dressing',
		sourceIngredient: 'lemon',
		allergenConstraints: [],
		withheldCount: 0,
		blockedCount: 0,
		graphScope: 'ingredient_level',
		candidates: [
			{
				alternative: 'lime',
				context: 'similar acidity, different flavor profile',
				ratio: 1,
				targetResolved: true,
				productGraphIdentity: {
					status: 'resolved',
					originalFoodId: '54',
					originalFoodName: 'Lemon',
					candidateFoodId: '53',
					candidateFoodName: 'Lime',
					sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
					sourceFoodJsonSha256: 'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
				},
			},
			{
				alternative: 'white vinegar',
				context: 'for acidity only',
				ratio: 0.5,
				targetResolved: false,
				productGraphIdentity: {
					status: 'unresolved',
					originalFoodId: '54',
					originalFoodName: 'Lemon',
					candidateFoodId: null,
					candidateFoodName: null,
					sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
					sourceFoodJsonSha256: 'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
				},
			},
		],
	})
	const { container } = render(<DishPhotoRetrievalPanel />)
	const file = new File(['image bytes'], 'lemon.jpg', { type: 'image/jpeg' })
	const input = container.querySelector('input[type="file"]')
	if (!input) throw new Error('Expected hidden photo input')
	fireEvent.change(input, { target: { files: [file] } })

	await screen.findByText('Lemon dressing')
	fireEvent.change(screen.getByLabelText('scanSubstitutionPromptLabel'), {
		target: { value: 'replace lemon with a substitute' },
	})
	fireEvent.submit(
		screen.getByLabelText('scanSubstitutionPromptLabel').closest('form')!,
	)

	expect(
		await screen.findAllByText('scanSubstitutionFooDbMapping'),
	).toHaveLength(2)
	const crosswalks = screen.getAllByTestId('photo-substitution-foodb-crosswalk')
	expect(crosswalks[0].textContent).toContain(
		'Lemon · foodb:1.0:food-id:54 → Lime · foodb:1.0:food-id:53',
	)
	expect(crosswalks[1].textContent).toContain('white vinegar · scanSubstitutionFooDbUnmapped')
	expect(screen.getAllByTestId('compound-explanation')).toHaveLength(2)
	await waitFor(() =>
		expect(findPhotoDishSubstitutions).toHaveBeenCalledWith(
			analysis,
			intent,
			expect.any(AbortSignal),
		),
	)
})
