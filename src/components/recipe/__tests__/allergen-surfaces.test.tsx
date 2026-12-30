import { fireEvent, render, screen } from '@testing-library/react'
import { CookingSubstitutionButton } from '@/components/cooking/CookingSubstitutionButton'
import { SubstitutionButton } from '../SubstitutionButton'
import { suggestSubstitutions } from '@/services/ai'
import { resolveProductGraphPairIdentities } from '@/features/graph-explorer/services/productGraphService'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => ({ user: { allergenFlags: ['peanuts', 'custom:kiwi'] } }),
}))
jest.mock('@/hooks/useAuthActionGuard', () => ({
	useAuthActionGuard: () => ({ requireAuth: () => true }),
}))
jest.mock('@/services/ai', () => ({ suggestSubstitutions: jest.fn() }))
jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	resolveProductGraphPairIdentities: jest.fn().mockResolvedValue([]),
	getProductFoodPairEvidence: jest.fn(async identity => ({
		status: identity?.status === 'unresolved' ? 'unresolved' : 'unavailable',
	})),
}))
jest.mock('@/services/cookingSession', () => ({
	submitSubstitutionFeedback: jest.fn(),
}))
beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(suggestSubstitutions).mockResolvedValue({
		success: true,
		message: 'ok',
		statusCode: 200,
		data: {
			originalIngredient: 'butter',
			reason: 'unavailable',
			substitutions: [
				{
					name: 'peanut oil',
					ratio: '1:1',
					notes: '',
					confidenceScore: 0.9,
					allergenSafety: { status: 'SAFE' },
					suggestionId: '1',
					candidateReceipt: 'receipt',
				},
			],
		},
	})
})
it.each(['recipe', 'cooking'])(
	'forwards the saved profile and excludes blocked primary actions in %s',
	async surface => {
		const onChoice = jest.fn()
		const onUserChoice = jest.fn()
		render(
			surface === 'recipe' ? (
				<SubstitutionButton ingredientName='butter' sessionId='session' />
			) : (
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeTitle='Pasta'
					onChoice={onChoice}
					onUserChoice={onUserChoice}
				/>
			),
		)
		fireEvent.click(
			screen.getByRole('button', {
				name:
					surface === 'recipe'
						? 'findSubstituteFor'
						: 'findSubstituteForIngredient',
			}),
		)
		const accept = await screen.findByRole('button', {
			name: surface === 'recipe' ? 'substitutionWorks' : 'useSubstitute',
		})
		expect(jest.mocked(suggestSubstitutions).mock.calls[0][4]).toEqual([
			'peanuts',
			'custom:kiwi',
		])
		expect(accept).toBeDisabled()
		fireEvent.click(accept)
		expect(onChoice).not.toHaveBeenCalled()
		expect(screen.getByTestId('allergen-safety-blocked')).toBeInTheDocument()
		if (surface === 'cooking') {
			expect(
				screen.queryByRole('button', { name: 'saveMyStepChoice' }),
			).toBeNull()
			expect(onUserChoice).not.toHaveBeenCalled()
		}
	},
)

it.each(['recipe', 'cooking'])(
	'points to individual checks without promising results when a mapped lookup fails in %s',
	async surface => {
		jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: ['Coconut oil', 'Vegetable oil'].map(name => ({
					name,
					ratio: null,
					notes: '',
					confidenceScore: null,
				})),
			},
		})
		jest.mocked(resolveProductGraphPairIdentities).mockResolvedValueOnce([
			{ status: 'resolved', originalFoodId: '667', candidateFoodId: '973' },
			{ status: 'unresolved', originalFoodId: null, candidateFoodId: null },
		])
		render(
			surface === 'recipe' ? (
				<SubstitutionButton ingredientName='butter' sessionId='session' />
			) : (
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeTitle='Banana Bread'
					onChoice={jest.fn()}
				/>
			),
		)
		fireEvent.click(
			screen.getByRole('button', {
				name:
					surface === 'recipe'
						? 'findSubstituteFor'
						: 'findSubstituteForIngredient',
			}),
		)
		for (const summary of await screen.findAllByText('compoundComparisonTitle')) {
			fireEvent.click(summary)
		}
		expect(
			await screen.findByText('compoundComparisonPairChecks'),
		).toBeInTheDocument()
		expect(
			await screen.findByText('pairEvidenceUnavailable'),
		).toBeInTheDocument()
		expect(screen.getByText('pairIdentityUnresolved')).toBeInTheDocument()
		expect(screen.queryByText('compoundComparisonUnavailable')).toBeNull()
	},
)

it('hides unsupported ratio and confidence on the cooking surface', async () => {
	jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
		success: true,
		message: 'ok',
		statusCode: 200,
		data: {
			originalIngredient: 'butter',
			reason: 'unavailable',
			substitutions: [
				{
					name: 'olive oil',
					ratio: null,
					notes: 'Reduce other liquids.',
					confidenceScore: null,
				},
			],
		},
	})
	render(
		<CookingSubstitutionButton
			ingredientName='butter'
			recipeTitle='Pasta'
			onChoice={jest.fn()}
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', { name: 'findSubstituteForIngredient' }),
	)

	await screen.findByText('olive oil')
	expect(screen.queryByText('1:1')).toBeNull()
	expect(screen.queryByText(/substitutionConfidence/)).toBeNull()
})

it.each([
	['abstain', 'substitutionContextUnsupported'],
	['withheld', 'substitutionWithheld'],
] as const)(
	'renders product-route %s distinctly from empty results and shadow research',
	async (disposition, messageKey) => {
		jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [],
				suggestionDisposition: disposition,
				suggestionMessage: 'No context-supported suggestion was returned.',
			},
		})
		render(<SubstitutionButton ingredientName='butter' recipeTitle='Cookies' />)
		fireEvent.click(screen.getByRole('button', { name: 'findSubstituteFor' }))

		expect(await screen.findByText(messageKey)).toBeInTheDocument()
		expect(screen.queryByText('substitutionEmptyResponse')).toBeNull()
		expect(screen.queryByText('researchGenericAbstention')).toBeNull()
	},
)

it('keeps recipe-detail provider failure separate from model abstention', async () => {
	jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
		success: false,
		message: 'Provider unavailable',
		statusCode: 503,
	})
	render(<SubstitutionButton ingredientName='butter' recipeTitle='Cookies' />)
	fireEvent.click(screen.getByRole('button', { name: 'findSubstituteFor' }))

	expect(await screen.findByRole('alert')).toHaveTextContent(
		'Provider unavailable',
	)
	expect(screen.queryByText('substitutionContextUnsupported')).toBeNull()
	expect(screen.queryByText('substitutionEmptyResponse')).toBeNull()
})

it('keeps an ordinary empty recipe response separate from explicit abstention', async () => {
	jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
		success: true,
		message: 'ok',
		statusCode: 200,
		data: {
			originalIngredient: 'butter',
			reason: 'unavailable',
			substitutions: [],
		},
	})
	render(<SubstitutionButton ingredientName='butter' recipeTitle='Cookies' />)
	fireEvent.click(screen.getByRole('button', { name: 'findSubstituteFor' }))

	expect(
		await screen.findByText('substitutionEmptyResponse'),
	).toBeInTheDocument()
	expect(screen.queryByText('substitutionContextUnsupported')).toBeNull()
	expect(screen.queryByRole('alert')).toBeNull()
})

it('labels ordinary recipe suggestions as method-unverified without changing allergen handling', async () => {
	jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
		success: true,
		message: 'ok',
		statusCode: 200,
		data: {
			originalIngredient: 'butter',
			reason: 'unavailable',
			substitutions: [
				{
					name: 'olive oil',
					ratio: null,
					notes: 'Changes dough texture.',
					confidenceScore: null,
					source: 'llm',
				},
			],
		},
	})
	render(<SubstitutionButton ingredientName='butter' recipeTitle='Cookies' />)
	fireEvent.click(screen.getByRole('button', { name: 'findSubstituteFor' }))

	expect(await screen.findByText('olive oil')).toBeInTheDocument()
	expect(
		screen.getByText('substitutionMethodFitUnverifiedInRecipe'),
	).toBeInTheDocument()
	expect(screen.getByTestId('allergen-safety-check')).toBeInTheDocument()
})
