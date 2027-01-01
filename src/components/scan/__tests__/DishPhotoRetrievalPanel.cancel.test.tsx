import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DishPhotoRetrievalPanel } from '../DishPhotoRetrievalPanel'
import {
	analyzeDishPhoto,
	parseSubstitutionIntent,
} from '@/services/photo-intelligence'
import { findPhotoDishSubstitutions } from '@/services/photo-substitution'
import { getAllRecipes } from '@/services/recipe'
import type {
	ParsedSubstitutionIntent,
	PhotoSubstitutionResult,
} from '@/lib/types/photo-intelligence'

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

jest.mock('@/services/recipe', () => ({ getAllRecipes: jest.fn() }))

const firstAnalysis = {
	status: 'identified' as const,
	dishName: 'First dish',
	source: 'backend' as const,
	possibleDishes: [],
	ingredients: [{ name: 'lemon', basis: 'visible' as const }],
}

const secondAnalysis = {
	...firstAnalysis,
	dishName: 'Second dish',
	ingredients: [{ name: 'lime', basis: 'visible' as const }],
}

const intent = {
	ingredientToReplace: 'lemon',
	allergenConstraints: [],
	dietaryConstraints: [],
	needsClarification: false,
}

function upload(container: HTMLElement, name: string) {
	const input = container.querySelector('input[type="file"]')
	if (!input) throw new Error('Expected visible upload flow file input')
	fireEvent.change(input, {
		target: {
			files: [new File(['fixed fixture bytes'], name, { type: 'image/jpeg' })],
		},
	})
}

async function beginSubstitution() {
	const prompt = screen.getByLabelText('scanSubstitutionPromptLabel')
	fireEvent.change(prompt, { target: { value: 'replace the ingredient' } })
	await act(async () => {
		fireEvent.submit(prompt.closest('form')!)
		await Promise.resolve()
	})
}

async function loadFirstDish(container: HTMLElement) {
	jest.mocked(analyzeDishPhoto)
		.mockResolvedValueOnce(firstAnalysis)
		.mockResolvedValueOnce(secondAnalysis)
	upload(container, 'first.jpg')
	await screen.findByText('First dish')
}

beforeEach(() => jest.resetAllMocks())

it.each(['intent parsing', 'graph lookup'])(
	'aborting a pending %s request on replacement releases the next dish',
	async pendingStage => {
		const { container } = render(<DishPhotoRetrievalPanel />)
		await loadFirstDish(container)

		let firstSignal: AbortSignal | undefined
		let resolveIntent: ((value: ParsedSubstitutionIntent) => void) | undefined
		let resolveGraph: ((value: PhotoSubstitutionResult) => void) | undefined
		if (pendingStage === 'intent parsing') {
			jest.mocked(parseSubstitutionIntent).mockImplementationOnce(
				(_prompt, signal) => {
					firstSignal = signal
					return new Promise<ParsedSubstitutionIntent>(resolve => {
						resolveIntent = resolve
					})
				},
			)
		} else {
			jest.mocked(parseSubstitutionIntent).mockResolvedValueOnce(intent)
			jest.mocked(findPhotoDishSubstitutions).mockImplementationOnce(
				(_analysis, _intent, signal) => {
					firstSignal = signal
					return new Promise<PhotoSubstitutionResult>(resolve => {
						resolveGraph = resolve
					})
				},
			)
		}

		await beginSubstitution()
		await waitFor(() => {
			expect(
				pendingStage === 'intent parsing'
					? parseSubstitutionIntent
					: findPhotoDishSubstitutions,
			).toHaveBeenCalledTimes(1)
		})
		expect(
			screen.getByRole('button', { name: 'scanSubstitutionWorking' }),
		).toBeDisabled()

		upload(container, 'second.jpg')
		await screen.findByText('Second dish')
		expect(firstSignal?.aborted).toBe(true)
		if (pendingStage === 'intent parsing') {
			resolveIntent?.({
				...intent,
				ingredientToReplace: 'stale first-dish ingredient',
			})
		} else {
			resolveGraph?.({
				status: 'recommendations',
				dishName: 'First dish',
				sourceIngredient: 'lemon',
				allergenConstraints: [],
				candidates: [
					{
						alternative: 'stale first-dish result',
						context: '',
						ratio: null,
						targetResolved: false,
					},
				],
				withheldCount: 0,
				blockedCount: 0,
				graphScope: 'ingredient_level',
			})
		}
		await act(async () => Promise.resolve())
		expect(screen.queryByText('stale first-dish result')).toBeNull()
		expect(screen.queryByText('stale first-dish ingredient')).toBeNull()
		jest.mocked(getAllRecipes).mockResolvedValueOnce({
			success: true,
			data: [
				{
					title: 'Second dish',
					id: 'second-recipe',
					recipeStatus: 'PUBLISHED',
				} as never,
			],
		} as never)
		fireEvent.click(screen.getByRole('button', { name: 'dishLookupSubmit' }))
		await screen.findByRole('link', { name: 'Second dish' })

		const nextPrompt = screen.getByLabelText('scanSubstitutionPromptLabel')
		fireEvent.change(nextPrompt, {
			target: { value: 'replace lime in the second dish' },
		})
		jest.mocked(parseSubstitutionIntent).mockResolvedValueOnce({
			...intent,
			ingredientToReplace: 'lime',
		})
		jest.mocked(findPhotoDishSubstitutions).mockResolvedValueOnce({
			status: 'ingredient_not_in_dish',
			dishName: 'Second dish',
			sourceIngredient: 'lime',
			allergenConstraints: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
			candidates: [],
		})
		const submit = screen.getByRole('button', { name: 'scanSubstitutionSubmit' })
		expect(submit).toBeEnabled()
		fireEvent.submit(nextPrompt.closest('form')!)
		await waitFor(() => expect(parseSubstitutionIntent).toHaveBeenCalledTimes(2))
		await waitFor(() =>
			expect(findPhotoDishSubstitutions).toHaveBeenCalledTimes(
				pendingStage === 'graph lookup' ? 2 : 1,
			),
		)
		expect(findPhotoDishSubstitutions).toHaveBeenLastCalledWith(
			secondAnalysis,
			expect.objectContaining({ ingredientToReplace: 'lime' }),
			expect.any(AbortSignal),
		)
	},
)

it('replaces the recipe lookup name and results with the newly uploaded dish', async () => {
	jest.mocked(analyzeDishPhoto)
		.mockResolvedValueOnce(firstAnalysis)
		.mockResolvedValueOnce(secondAnalysis)
	jest.mocked(getAllRecipes).mockResolvedValue({
		success: true,
		data: [
			{
				title: 'First dish',
				id: 'first-recipe',
				recipeStatus: 'PUBLISHED',
			} as never,
		],
	} as never)
	const { container } = render(<DishPhotoRetrievalPanel />)
	upload(container, 'first.jpg')
	await screen.findByText('First dish')
	fireEvent.click(screen.getByRole('button', { name: 'dishLookupSubmit' }))
	await screen.findByRole('link', { name: 'First dish' })

	upload(container, 'second.jpg')
	await screen.findByText('Second dish')
	await waitFor(() =>
		expect(screen.getByLabelText('dishLookupName')).toHaveValue('Second dish'),
	)
	expect(screen.queryByRole('link', { name: 'First dish' })).toBeNull()
	jest.mocked(getAllRecipes).mockResolvedValueOnce({
		success: true,
		data: [
			{
				title: 'Second dish',
				id: 'second-recipe',
				recipeStatus: 'PUBLISHED',
			} as never,
		],
	} as never)
	fireEvent.click(screen.getByRole('button', { name: 'dishLookupSubmit' }))
	await screen.findByRole('link', { name: 'Second dish' })
	expect(getAllRecipes).toHaveBeenCalledWith(
		{ query: 'Second dish', page: 0, size: 20 },
		expect.objectContaining({ signal: expect.any(AbortSignal) }),
	)
})
