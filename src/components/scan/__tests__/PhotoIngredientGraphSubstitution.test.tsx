import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PhotoIngredientGraphSubstitution } from '../PhotoIngredientGraphSubstitution'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'
import { ApiError } from '@/lib/error-utils'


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
	useTranslations:
		() => (key: string, values?: { ingredient?: string; count?: number }) =>
			values?.ingredient
				? `${key}:${values.ingredient}`
				: values?.count !== undefined
					? `${key}:${values.count}`
					: key,
}))

jest.mock('@/services/photo-substitution', () => ({
	findIngredientGraphSubstitutions: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

it('filters only authored cooking-use tags and keeps unclassified links reviewable', async () => {
	const result: PhotoSubstitutionResult = {
		status: 'recommendations',
		dishName: '',
		sourceIngredient: 'butter',
		allergenConstraints: [],
		candidates: [
			{
				alternative: 'Coconut oil',
				context: 'baking',
				ratio: 1,
				targetResolved: true,
				culinaryUses: ['BAKING'],
			},
			{
				alternative: 'Olive oil',
				context: 'roasting',
				ratio: 1,
				targetResolved: true,
				culinaryUses: ['ROASTING'],
			},
			{
				alternative: 'Ghee',
				context: 'baking',
				ratio: 1,
				targetResolved: true,
			},
		],
		withheldCount: 0,
		blockedCount: 0,
		graphScope: 'ingredient_level',
	}
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue(result)
	render(
		<PhotoIngredientGraphSubstitution
			ingredientName='butter'
			ingredients={['butter']}
		/>,
	)
	const toggle = screen.getByRole('button', {
		name: 'scanFindGraphSubstitutionsForIngredient:butter',
	})
	fireEvent.click(toggle)
	const select = await screen.findByRole('combobox', {
		name: 'scanSubstitutionUseLabel',
	})
	expect(screen.getByText('Ghee', {selector:'span'})).toBeInTheDocument()
	fireEvent.change(select, { target: { value: 'BAKING' } })
	expect(screen.getByText('Coconut oil', {selector:'span'})).toBeInTheDocument()
	expect(screen.queryByText('Olive oil', {selector:'span'})).not.toBeInTheDocument()
	expect(screen.queryByText('Ghee', {selector:'span'})).not.toBeInTheDocument()
	expect(screen.getByText('scanSubstitutionUseCounts')).toHaveAttribute(
		'role',
		'status',
	)
	fireEvent.change(select, { target: { value: 'SAUTEING' } })
	expect(screen.getByText('scanSubstitutionUseNoMatch')).toBeInTheDocument()
	fireEvent.change(select, { target: { value: '' } })
	expect(screen.getByText('Ghee', {selector:'span'})).toBeInTheDocument()
	fireEvent.change(select, { target: { value: 'ROASTING' } })
	fireEvent.click(toggle)
	fireEvent.click(toggle)
	expect(
		await screen.findByRole('combobox', { name: 'scanSubstitutionUseLabel' }),
	).toHaveValue('')
})

const recommendation = (
	sourceIngredient: string,
	alternative: string,
): PhotoSubstitutionResult => ({
	status: 'recommendations',
	dishName: '',
	sourceIngredient,
	allergenConstraints: [],
	candidates: [
		{
			alternative,
			context: 'similar acidity',
			ratio: 1,
			targetResolved: true,
		},
	],
	withheldCount: 0,
	blockedCount: 0,
	graphScope: 'ingredient_level',
})

const statusResult = (
	status: Exclude<PhotoSubstitutionResult['status'], 'recommendations'>,
	dishName = '',
): PhotoSubstitutionResult => ({
	status,
	dishName,
	sourceIngredient: 'lemon',
	allergenConstraints: [],
	candidates: [],
	withheldCount: 2,
	blockedCount: 0,
	graphScope: 'ingredient_level',
})

const deferred = <T,>() => {
	let resolve!: (value: T) => void
	let reject!: (reason?: unknown) => void
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise
		reject = rejectPromise
	})
	return { promise, resolve, reject }
}

it('retries only the current confirmed context and ignores a superseded retry', async () => {
	const pending = deferred<PhotoSubstitutionResult>()
	const lookup = jest.mocked(findIngredientGraphSubstitutions)
	lookup
		.mockRejectedValueOnce(new ApiError('internal graph detail', 503))
		.mockReturnValueOnce(pending.promise)
	const { rerender } = render(
		<PhotoIngredientGraphSubstitution
			ingredientName='rice'
			ingredients={['rice']}
			allergenConstraints={['soy']}
			profileRevision={1}
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:rice',
		}),
	)
	expect(await screen.findByRole('alert')).toHaveTextContent(
		'scanRequestError_unavailable',
	)
	expect(screen.queryByText('internal graph detail')).not.toBeInTheDocument()
	const retry = screen.getByRole('button', { name: 'scanRequestRetry' })
	fireEvent.click(retry)
	fireEvent.click(retry)
	expect(lookup).toHaveBeenCalledTimes(2)
	expect(lookup.mock.calls[1].slice(0, 3)).toEqual([
		'rice',
		['rice'],
		{ allergenConstraints: ['soy'] },
	])
	const signal = lookup.mock.calls[1][3]
	rerender(
		<PhotoIngredientGraphSubstitution
			ingredientName='lemon'
			ingredients={['lemon']}
			allergenConstraints={['milk']}
			profileRevision={2}
		/>,
	)
	expect(signal?.aborted).toBe(true)
	await act(async () =>
		pending.resolve(recommendation('rice', 'stale alternative')),
	)
	expect(screen.queryByText('stale alternative')).not.toBeInTheDocument()
	expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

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

	fireEvent.click(await screen.findByTestId('swap-node'))
    const crosswalk = await screen.findByTestId(
		'photo-substitution-foodb-crosswalk',
	)
	expect(crosswalk.textContent).toContain('Lime · foodb:1.0:food-id:53')
	expect(crosswalk.textContent).toContain('Lemon · foodb:1.0:food-id:54')
	expect(
		screen.getByRole('button', {
			name: 'View compound graph',
		}),
	).toBeInTheDocument()
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledWith(
			'lemon',
			['lemon', 'butter'],
			{ allergenConstraints: ['peanuts'] },
			expect.any(AbortSignal),
		),
	)
})

it('uses an empty allergy list when no allergy profile is provided', async () => {
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockResolvedValue(recommendation('lemon', 'lime'))
	render(
		<PhotoIngredientGraphSubstitution
			ingredientName='lemon'
			ingredients={['lemon', 'butter']}
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	await screen.findByText('lime', {selector:'span'})
	expect(findIngredientGraphSubstitutions).toHaveBeenCalledWith(
		'lemon',
		['lemon', 'butter'],
		{ allergenConstraints: [] },
		expect.any(AbortSignal),
	)
})

it.each([
	['ingredient_not_in_dish', 'scanSubstitutionIngredientNotInDish:lemon'],
	['ambiguous_source', 'scanSubstitutionAmbiguous'],
	['source_not_in_graph', 'scanSubstitutionSourceMissing'],
	['no_graph_edges', 'scanSubstitutionNoEdges'],
	['constraint_evidence_incomplete', 'scanSubstitutionAllergenEvidenceMissing'],
	['no_candidates_after_filter', 'scanSubstitutionNoCandidatesAfterFilter'],
] as const)(
	'shows a safe status message for %s graph outcomes',
	async (status, message) => {
		jest
			.mocked(findIngredientGraphSubstitutions)
			.mockResolvedValue(statusResult(status))
		render(<PhotoIngredientGraphSubstitution {...initialGraphContext} />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'scanFindGraphSubstitutionsForIngredient:lemon',
			}),
		)
		expect(await screen.findByText(new RegExp(message))).toBeInTheDocument()
	},
)

it('reports visible, missing-evidence and conflicting options separately', async () => {
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue({
		...recommendation('rice', 'tofu'),
		withheldCount: 2,
		blockedCount: 1,
	})
	render(
		<PhotoIngredientGraphSubstitution
			ingredientName='rice'
			ingredients={['rice']}
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:rice',
		}),
	)
	expect(
		await screen.findByText(/scanSubstitutionVisibleCount:1/),
	).toBeInTheDocument()
	expect(
		screen.getByText('scanSubstitutionAllergenEvidenceMissing:2'),
	).toBeInTheDocument()
	expect(
		screen.getByText('scanSubstitutionConflictBlocked:1'),
	).toBeInTheDocument()
	expect(screen.getByText('tofu', {selector:'span'})).toBeInTheDocument()
	fireEvent.click(screen.getByTestId('swap-node'))
    const details = screen.getByText('Context and nutrition')
		.closest('details')
	expect(details).not.toHaveAttribute('open')
})

it('names the dish when the graph reports that the source is outside it', async () => {
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockResolvedValue(statusResult('ingredient_not_in_dish', 'cake'))
	render(<PhotoIngredientGraphSubstitution {...initialGraphContext} />)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	expect(
		await screen.findByText('scanSubstitutionIngredientNotInDish:lemon'),
	).toBeInTheDocument()
})

it('shows the service error and clears loading after a failed lookup', async () => {
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockRejectedValueOnce(new Error('Graph temporarily unavailable'))
	render(<PhotoIngredientGraphSubstitution {...initialGraphContext} />)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	expect(await screen.findByRole('alert')).toHaveTextContent(
		'scanRequestError_unavailable',
	)
	expect(screen.queryByText('scanSubstitutionWorking')).not.toBeInTheDocument()
})

it('uses the fallback message for an unknown lookup error', async () => {
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockRejectedValueOnce('unknown failure')
	render(<PhotoIngredientGraphSubstitution {...initialGraphContext} />)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	expect(await screen.findByRole('alert')).toHaveTextContent(
		'scanRequestError_unavailable',
	)
})

type GraphContextProps = {
	ingredientName: string
	ingredients: string[]
	allergenConstraints: string[]
}

const initialGraphContext: GraphContextProps = {
	ingredientName: 'lemon',
	ingredients: ['lemon', 'butter'],
	allergenConstraints: ['peanuts'],
}

const graphContextChanges: Array<
	[string, (props: GraphContextProps) => GraphContextProps]
> = [
	[
		'the confirmed ingredient list',
		props => ({ ...props, ingredients: [...props.ingredients, 'sugar'] }),
	],
	[
		'the allergy profile',
		props => ({ ...props, allergenConstraints: ['milk'] }),
	],
	[
		'the selected source ingredient',
		props => ({ ...props, ingredientName: 'butter' }),
	],
]

it.each(graphContextChanges)(
	'clears a completed result when %s changes',
	async (_changeName, changeContext) => {
		jest
			.mocked(findIngredientGraphSubstitutions)
			.mockResolvedValue(recommendation('lemon', 'lime'))
		const { rerender } = render(
			<PhotoIngredientGraphSubstitution {...initialGraphContext} />,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'scanFindGraphSubstitutionsForIngredient:lemon',
			}),
		)
		await screen.findByText('lime', {selector:'span'})

		const nextContext = changeContext(initialGraphContext)
		rerender(<PhotoIngredientGraphSubstitution {...nextContext} />)

		expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
		expect(
			screen.getByRole('button', {
				name: `scanFindGraphSubstitutionsForIngredient:${nextContext.ingredientName}`,
			}),
		).toHaveAttribute('aria-expanded', 'false')
	},
)

it('aborts an in-flight query and ignores its late result when scan ingredients change', async () => {
	const pending = deferred<PhotoSubstitutionResult>()
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValueOnce(pending.promise)
	const { rerender } = render(
		<PhotoIngredientGraphSubstitution {...initialGraphContext} />,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	const oldSignal = jest.mocked(findIngredientGraphSubstitutions).mock
		.calls[0][3]
	expect(oldSignal.aborted).toBe(false)

	rerender(
		<PhotoIngredientGraphSubstitution
			{...graphContextChanges[0][1](initialGraphContext)}
		/>,
	)

	await waitFor(() => expect(oldSignal.aborted).toBe(true))
	expect(screen.queryByText('scanSubstitutionWorking')).not.toBeInTheDocument()
	expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
	await act(async () => {
		pending.resolve(recommendation('lemon', 'lime'))
	})
	expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
})

it('aborts an in-flight query and ignores its rejection when allergy constraints change', async () => {
	const pending = deferred<PhotoSubstitutionResult>()
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValueOnce(pending.promise)
	const { rerender } = render(
		<PhotoIngredientGraphSubstitution {...initialGraphContext} />,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	const oldSignal = jest.mocked(findIngredientGraphSubstitutions).mock
		.calls[0][3]
	expect(oldSignal.aborted).toBe(false)

	rerender(
		<PhotoIngredientGraphSubstitution
			{...graphContextChanges[1][1](initialGraphContext)}
		/>,
	)

	await waitFor(() => expect(oldSignal.aborted).toBe(true))
	expect(screen.queryByText('scanSubstitutionWorking')).not.toBeInTheDocument()
	expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
	await act(async () => {
		pending.reject(new DOMException('The request was aborted', 'AbortError'))
		await pending.promise.catch(() => undefined)
	})
	expect(screen.queryByRole('alert')).not.toBeInTheDocument()
	expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
})

it('aborts an in-flight query when the selected source ingredient changes', async () => {
	const pending = deferred<PhotoSubstitutionResult>()
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValueOnce(pending.promise)
	const { rerender } = render(
		<PhotoIngredientGraphSubstitution {...initialGraphContext} />,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	const oldSignal = jest.mocked(findIngredientGraphSubstitutions).mock
		.calls[0][3]

	rerender(
		<PhotoIngredientGraphSubstitution
			{...graphContextChanges[2][1](initialGraphContext)}
		/>,
	)

	await waitFor(() => expect(oldSignal.aborted).toBe(true))
	expect(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:butter',
		}),
	).toHaveAttribute('aria-expanded', 'false')
	await act(async () => {
		pending.resolve(recommendation('lemon', 'lime'))
	})
	expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
})

it('aborts and discards an in-flight result when the user closes the card', async () => {
	const pending = deferred<PhotoSubstitutionResult>()
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValueOnce(pending.promise)
	render(<PhotoIngredientGraphSubstitution {...initialGraphContext} />)
	const button = screen.getByRole('button', {
		name: 'scanFindGraphSubstitutionsForIngredient:lemon',
	})
	fireEvent.click(button)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	const signal = jest.mocked(findIngredientGraphSubstitutions).mock.calls[0][3]

	fireEvent.click(button)

	expect(signal.aborted).toBe(true)
	expect(button).toHaveAttribute('aria-expanded', 'false')
	await act(async () => {
		pending.resolve(recommendation('lemon', 'lime'))
	})
	expect(screen.queryByText('lime', {selector:'span'})).not.toBeInTheDocument()
})

it('aborts the active query when the component unmounts', async () => {
	const pending = deferred<PhotoSubstitutionResult>()
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValueOnce(pending.promise)
	const { unmount } = render(
		<PhotoIngredientGraphSubstitution {...initialGraphContext} />,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	const signal = jest.mocked(findIngredientGraphSubstitutions).mock.calls[0][3]

	unmount()

	expect(signal.aborted).toBe(true)
	await act(async () => {
		pending.resolve(recommendation('lemon', 'lime'))
	})
})
