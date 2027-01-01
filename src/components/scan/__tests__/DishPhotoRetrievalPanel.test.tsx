import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DishPhotoRetrievalPanel } from '../DishPhotoRetrievalPanel'
import {
	analyzeDishPhoto,
	parseSubstitutionIntent,
} from '@/services/photo-intelligence'
import { findPhotoDishSubstitutions } from '@/services/photo-substitution'
import { ApiError } from '@/lib/error-utils'
import { ALLERGEN_PROFILE_CHANGE_KEY } from '@/lib/allergen-profile-change'


jest.mock('@/components/recipe/BackendIngredientPolicy',()=>{
 const real=jest.requireActual('@/components/recipe/BackendIngredientPolicy')
 const {assessment}=jest.requireActual('@/components/recipe/test-fixtures/backend-allergen-contract')
 return {...real,useIngredientPolicies:({candidates,original}:{candidates:string[];original:string})=>({
    results:Object.fromEntries(candidates.map(candidate=>[candidate,{original,candidate,allergenAssessment:assessment()}])),
    answers:{},loading:false,unavailable:false,scope:JSON.stringify(candidates),recheck:jest.fn(),
 })}
})

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))

jest.mock('@/services/photo-intelligence', () => ({
	analyzeDishPhoto: jest.fn(),
	parseSubstitutionIntent: jest.fn(),
}))

jest.mock('@/services/photo-substitution', () => ({
	findPhotoDishSubstitutions: jest.fn(),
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

it('localizes a failed substitution without exposing the upstream message', async () => {
	jest.mocked(analyzeDishPhoto).mockResolvedValue(analysis)
	jest.mocked(parseSubstitutionIntent).mockResolvedValue(intent)
	jest
		.mocked(findPhotoDishSubstitutions)
		.mockRejectedValueOnce(new ApiError('internal graph detail', 503))
		.mockResolvedValueOnce({
			status: 'no_graph_edges',
			dishName: 'Lemon dressing',
			sourceIngredient: 'lemon',
			allergenConstraints: [],
			candidates: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
		})
	const { container } = render(<DishPhotoRetrievalPanel />)
	fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: {
			files: [new File(['image'], 'dish.jpg', { type: 'image/jpeg' })],
		},
	})
	await screen.findByText('Lemon dressing')
	fireEvent.change(screen.getByLabelText('scanSubstitutionPromptLabel'), {
		target: { value: 'replace lemon' },
	})
	fireEvent.submit(
		screen.getByLabelText('scanSubstitutionPromptLabel').closest('form')!,
	)
	expect(await screen.findByRole('alert')).toHaveTextContent(
		'scanRequestError_unavailable',
	)
	expect(screen.queryByText('internal graph detail')).not.toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'scanRequestRetry' }))
	await waitFor(() =>
		expect(findPhotoDishSubstitutions).toHaveBeenCalledTimes(2),
	)
	expect(analyzeDishPhoto).toHaveBeenCalledTimes(1)
	expect(parseSubstitutionIntent).toHaveBeenCalledTimes(1)
	expect(
		jest.mocked(findPhotoDishSubstitutions).mock.calls[1].slice(0, 2),
	).toEqual([analysis, intent])
})

it('discards a pending graph result after a profile change without re-uploading', async () => {
	jest.mocked(analyzeDishPhoto).mockResolvedValue(analysis)
	jest.mocked(parseSubstitutionIntent).mockResolvedValue(intent)
	let finish!: (
		value: Awaited<ReturnType<typeof findPhotoDishSubstitutions>>,
	) => void
	jest.mocked(findPhotoDishSubstitutions).mockReturnValueOnce(
		new Promise(resolve => {
			finish = resolve
		}),
	)
	const { container } = render(<DishPhotoRetrievalPanel />)
	fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: {
			files: [new File(['image'], 'dish.jpg', { type: 'image/jpeg' })],
		},
	})
	await screen.findByText('Lemon dressing')
	fireEvent.change(screen.getByLabelText('scanSubstitutionPromptLabel'), {
		target: { value: 'replace lemon' },
	})
	fireEvent.submit(
		screen.getByLabelText('scanSubstitutionPromptLabel').closest('form')!,
	)
	await waitFor(() =>
		expect(findPhotoDishSubstitutions).toHaveBeenCalledTimes(1),
	)
	const signal = jest.mocked(findPhotoDishSubstitutions).mock.calls[0][2]
	fireEvent(
		window,
		new StorageEvent('storage', { key: ALLERGEN_PROFILE_CHANGE_KEY }),
	)
	expect(signal?.aborted).toBe(true)
	await act(async () =>
		finish({
			status: 'no_graph_edges',
			dishName: 'Lemon dressing',
			sourceIngredient: 'lemon',
			allergenConstraints: [],
			candidates: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
		}),
	)
	expect(screen.queryByText('scanSubstitutionNoEdges')).not.toBeInTheDocument()
	expect(analyzeDishPhoto).toHaveBeenCalledTimes(1)
})

it('shows evidence and keeps uncertain ingredients visibly separate', async () => {
	jest.mocked(analyzeDishPhoto).mockResolvedValue({
		...analysis,
		ingredients: [
			{ name: 'lemon', basis: 'visible', evidence: 'Yellow wedge at center' },
		],
		uncertainIngredients: [
			{ name: 'cream', basis: 'inferred', evidence: 'Named in user context' },
		],
		scanMetadata: {
			pipelineVersion: 'dish-evidence-v1',
			reviewStatus: 'unavailable',
			width: 440,
			height: 230,
			lowResolution: true,
			elapsedMs: 2000,
		},
	})
	const { container } = render(<DishPhotoRetrievalPanel />)
	fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: {
			files: [new File(['image'], 'dish.jpg', { type: 'image/jpeg' })],
		},
	})
	await screen.findByText('Yellow wedge at center')
	expect(screen.getByText('scanDishUncertainIngredients')).toBeInTheDocument()
	expect(screen.getByText('Named in user context')).toBeInTheDocument()
	expect(screen.getByText('scanDishLowResolution')).toBeInTheDocument()
	expect(screen.getByText('scanDishReviewUnavailable')).toBeInTheDocument()
})

it('sends optional dish context with the photo', async () => {
	jest.mocked(analyzeDishPhoto).mockResolvedValue(analysis)
	const { container } = render(<DishPhotoRetrievalPanel />)
	fireEvent.change(screen.getByLabelText('scanDishContextLabel'), {
		target: { value: 'Chicken stir-fry with noodles' },
	})
	const file = new File(['image'], 'dish.jpg', { type: 'image/jpeg' })
	fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: { files: [file] },
	})
	await screen.findByText('Lemon dressing')
	expect(analyzeDishPhoto).toHaveBeenCalledWith(
		file,
		expect.any(AbortSignal),
		'Chicken stir-fry with noodles',
	)
})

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
					sourceFoodJsonSha256:
						'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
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
					sourceFoodJsonSha256:
						'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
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

	const nodes=await screen.findAllByTestId('swap-node')
    expect(nodes).toHaveLength(2)
    expect(screen.queryByTestId('photo-substitution-foodb-crosswalk')).toBeNull()
    fireEvent.click(nodes[0])
    expect(screen.getByTestId('photo-substitution-foodb-crosswalk')).toHaveTextContent('Lemon · foodb:1.0:food-id:54 → Lime · foodb:1.0:food-id:53')
    expect(screen.getByRole('button',{name:'View compound graph'})).toBeInTheDocument()
    fireEvent.click(nodes[1])
    expect(screen.getByTestId('photo-substitution-foodb-crosswalk')).toHaveTextContent('white vinegar · Unmapped')
    await waitFor(() =>
		expect(findPhotoDishSubstitutions).toHaveBeenCalledWith(
			analysis,
			intent,
			expect.any(AbortSignal),
		),
	)
})
