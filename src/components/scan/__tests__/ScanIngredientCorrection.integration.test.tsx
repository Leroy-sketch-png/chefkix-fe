import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import { ScanIngredientWorkspace } from '@/components/scan/ScanIngredientWorkspace'
import { detectIngredients } from '@/services/ingredient-detection'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { ALLERGEN_PROFILE_CHANGE_KEY } from '@/lib/allergen-profile-change'
import { useScanIngredientDraftStore } from '@/store/scanIngredientDraftStore'
import { useAuthStore } from '@/store/authStore'

const testPairSource = {
	kind: 'SUBSTITUTION_GUIDE' as const,
	title: 'Test pair guide',
	url: 'https://example.org/pair-guide',
	description: 'Test source for this pair',
	descriptionVi: 'Nguồn thử nghiệm cho cặp nguyên liệu',
}

jest.mock('next-intl', () => {
	const dictionaries = {
		en: (
			jest.requireActual('../../../../messages/en.json') as {
				cooking: Record<string, string>
			}
		).cooking,
		vi: (
			jest.requireActual('../../../../messages/vi.json') as {
				cooking: Record<string, string>
			}
		).cooking,
	}
	const translate = (key: string, values?: Record<string, string | number>) => {
		const locale = (
			globalThis as typeof globalThis & { __scanTestLocale?: string }
		).__scanTestLocale
		const template = dictionaries[locale === 'vi' ? 'vi' : 'en'][key] ?? key
		return values
			? template.replace(/\{([^}]+)\}/g, (_, name: string) =>
					String(values[name] ?? ''),
				)
			: template
	}
	return {
		useTranslations: () => translate,
		useLocale: () =>
			(globalThis as typeof globalThis & { __scanTestLocale?: string })
				.__scanTestLocale === 'vi'
				? 'vi'
				: 'en',
	}
})

jest.mock('@/services/ingredient-detection', () => ({
	...jest.requireActual('@/services/ingredient-detection'),
	detectIngredients: jest.fn(),
}))

jest.mock('@/services/photo-intelligence', () => ({
	findRecipesFromIngredients: jest.fn().mockResolvedValue({
		matches: [],
		queryIngredients: [],
		source: 'backend',
	}),
}))

jest.mock('@/services/photo-substitution', () => ({
	findIngredientGraphSubstitutions: jest.fn(),
}))

const requestGraph = async (name: string) => {
	fireEvent.click(
		await screen.findByRole('button', {
			name: `See alternatives for ${name} if unavailable or insufficient`,
		}),
	)
}

import { stubPolicyEndpoint } from '@/components/recipe/test-fixtures/policy-endpoint'
describe('scan correction through the ingredient workspace', () => {
	let restore: () => void
	beforeEach(() => {
		restore = stubPolicyEndpoint(['parsnip', 'lime', 'supported fixture'])
		useAuthStore.setState({
			user: { userId: 'scan-owner', allergenFlags: [] } as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
			isAuthenticated: true,
			isHydrated: true,
			isLoading: false,
		})
		Reflect.set(globalThis, '__scanTestLocale', 'en')
		jest.clearAllMocks()
		URL.createObjectURL = jest.fn(() => 'blob:scanner-correction')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'fixture-model',
			detections: [
				{
					id: 'carrot-detection',
					name: 'carrot',
					confidence: 0.81,
					boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
				},
			],
		})
		useScanIngredientDraftStore.getState().clear()
		useScanIngredientDraftStore.getState().setOwnerId(null)
	})

	afterEach(() => {
		restore()
		Reflect.set(globalThis, '__scanTestLocale', 'en')
	})

	it('requests alternatives only on explicit combined confirmation for one multi-mode result', async () => {
		const graph = jest.mocked(findIngredientGraphSubstitutions)
		graph.mockImplementationOnce(() => new Promise(() => {}))
		render(<ScanIngredientWorkspace />, { reactStrictMode: true })
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [new File(['fixture'], 'carrot.jpg', { type: 'image/jpeg' })],
			},
		})
		const show = await screen.findByRole('button', {
			name: 'Confirm carrot and see alternatives',
		})
		expect(graph).not.toHaveBeenCalled()
		fireEvent.click(show)
		await waitFor(() => expect(graph).toHaveBeenCalledTimes(1))
		expect(graph.mock.calls[0].slice(0, 3)).toEqual([
			'carrot',
			['carrot'],
			{ allergenConstraints: [] },
		])
		const signal = graph.mock.calls[0][3]
		fireEvent.click(screen.getByRole('button', { name: 'Scan another' }))
		await waitFor(() => expect(signal?.aborted).toBe(true))
		expect(graph).toHaveBeenCalledTimes(1)
	})

	it('requires an explicit graph request after confirmation and cancels on reset', async () => {
		const graph = jest.mocked(findIngredientGraphSubstitutions)
		graph.mockImplementationOnce(() => new Promise(() => {}))
		render(<ScanIngredientWorkspace />, { reactStrictMode: true })
		fireEvent.click(
			screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
		)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [new File(['fixture'], 'carrot.jpg', { type: 'image/jpeg' })],
			},
		})
		const show = await screen.findByRole('button', {
			name: 'Confirm carrot is available',
		})
		expect(graph).not.toHaveBeenCalled()
		fireEvent.click(show)
		expect(graph).not.toHaveBeenCalled()
		await requestGraph('carrot')
		await waitFor(() => expect(graph).toHaveBeenCalledTimes(1))
		expect(graph.mock.calls[0].slice(0, 3)).toEqual([
			'carrot',
			['carrot'],
			{ allergenConstraints: [] },
		])
		const signal = graph.mock.calls[0][3]
		expect(signal?.aborted).toBe(false)
		fireEvent.click(screen.getByRole('button', { name: 'Scan another' }))
		await waitFor(() => expect(signal?.aborted).toBe(true))
		expect(screen.queryByTestId('scan-graph-results')).toBeNull()
		expect(graph).toHaveBeenCalledTimes(1)
	})

	it.each([false, true])(
		'retires a one-tap confirmation after list removal (strict=%s)',
		async strict => {
			const graph = jest.mocked(findIngredientGraphSubstitutions)
			graph.mockResolvedValue({
				status: 'recommendations',
				sourceIngredient: 'carrot',
				dishName: '',
				allergenConstraints: [],
				withheldCount: 0,
				blockedCount: 0,
				graphScope: 'ingredient_level',
				candidates: [
					{
						alternative: 'Parsnip',
						targetResolved: true,
						contextSources: [testPairSource],
						context: 'cooking',
						ratio: 1,
					},
				],
			})
			render(<ScanIngredientWorkspace />, { reactStrictMode: strict })
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'carrot.jpg', { type: 'image/jpeg' })],
				},
			})
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'Confirm carrot is available',
				}),
			)
			await requestGraph('carrot')
			expect(await screen.findByText('Parsnip')).toBeInTheDocument()
			fireEvent.click(screen.getByRole('button', { name: 'Remove carrot' }))
			await waitFor(() =>
				expect(
					screen.queryByRole('button', {
						name: /See alternatives for carrot/,
					}),
				).not.toBeInTheDocument(),
			)
			expect(
				screen.queryByRole('checkbox', { name: 'Use carrot in recipe search' }),
			).not.toBeChecked()
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual([])
			expect(graph).toHaveBeenCalledTimes(1)
		},
	)

	it.each([false, true])(
		'retires a reconfirmed scan while graph lookup is pending (strict=%s)',
		async strict => {
			const graph = jest.mocked(findIngredientGraphSubstitutions)
			graph.mockImplementation(() => new Promise(() => {}))
			render(<ScanIngredientWorkspace />, { reactStrictMode: strict })
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'carrot.jpg', { type: 'image/jpeg' })],
				},
			})
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'Confirm carrot is available',
				}),
			)
			await requestGraph('carrot')
			await waitFor(() => expect(graph).toHaveBeenCalled())
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Use carrot in recipe search' }),
			)
			await waitFor(() =>
				expect(
					screen.queryByRole('button', {
						name: /See alternatives for carrot/,
					}),
				).not.toBeInTheDocument(),
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: 'Confirm carrot is available',
				}),
			)
			await requestGraph('carrot')
			fireEvent.click(screen.getByRole('button', { name: 'Remove carrot' }))
			await waitFor(() =>
				expect(
					screen.queryByRole('button', {
						name: /See alternatives for carrot/,
					}),
				).not.toBeInTheDocument(),
			)
			expect(
				screen.queryByRole('checkbox', { name: 'Use carrot in recipe search' }),
			).not.toBeChecked()
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual([])
		},
	)

	it('confirms one unique label, opens graph, and retires the card when Settings changes in another tab', async () => {
		const graph = jest.mocked(findIngredientGraphSubstitutions)
		graph.mockResolvedValue({
			status: 'recommendations',
			sourceIngredient: 'lemon',
			dishName: '',
			allergenConstraints: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
			candidates: [
				{
					alternative: 'Lime',
					context: 'acidity',
					ratio: 1,
					targetResolved: true,
					contextSources: [testPairSource],
				},
			],
		})
		jest.mocked(detectIngredients).mockResolvedValue({
			detections: [0.93, 0.9, 0.85].map((confidence, i) => ({
				id: String(i),
				name: 'lemon',
				confidence,
				boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
			})),
		})
		render(<ScanIngredientWorkspace />)
		fireEvent.click(
			screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
		)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [new File(['fixture'], 'lemon.jpg', { type: 'image/jpeg' })],
			},
		})
		const candidate = await screen.findByRole('checkbox', {
			name: 'Use lemon in recipe search',
		})
		expect(
			screen.getAllByRole('checkbox', { name: 'Use lemon in recipe search' }),
		).toHaveLength(1)
		expect(graph).not.toHaveBeenCalled()
		fireEvent.click(candidate)
		expect(graph).not.toHaveBeenCalled()
		await requestGraph('lemon')
		expect(await screen.findByText('Lime')).toBeInTheDocument()
		fireEvent(
			window,
			new StorageEvent('storage', { key: ALLERGEN_PROFILE_CHANGE_KEY }),
		)
		expect(screen.queryByText('Lime')).not.toBeInTheDocument()

		graph.mockResolvedValue({
			status: 'allergen_profile_unavailable',
			sourceIngredient: 'lemon',
			dishName: '',
			allergenConstraints: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
			candidates: [],
		})
		fireEvent.click(
			screen.getByRole('button', { name: /See alternatives for lemon/ }),
		)
		expect(
			await screen.findByText(/could not verify your saved allergy profile/),
		).toBeInTheDocument()
		expect(screen.queryByText('Lime')).not.toBeInTheDocument()
	})

	it.each<{ caseName: string; predictions: [string, number][] }>([
		{
			caseName: 'weak',
			predictions: [
				['tofu', 0.41],
				['mango', 0.4],
			],
		},
		{
			caseName: 'ambiguous',
			predictions: [
				['lemon', 0.8],
				['onion', 0.75],
			],
		},
		{ caseName: 'empty', predictions: [] },
	])('abstains on a $caseName result', async ({ predictions }) => {
		jest.mocked(detectIngredients).mockResolvedValue({
			detections: predictions.map(([name, confidence], i) => ({
				id: String(i),
				name,
				confidence,
				boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
			})),
		})
		render(<ScanIngredientWorkspace />)
		fireEvent.click(
			screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
		)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [
					new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
				],
			},
		})
		expect(
			await screen.findByText(/could not pick one ingredient/),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('checkbox', { name: /in recipe search/ }),
		).not.toBeInTheDocument()
		expect(
			screen.getByRole('textbox', { name: 'Or add ingredients manually' }),
		).toBeInTheDocument()
		fireEvent.click(
			screen.getByRole('button', { name: 'Enter an ingredient manually' }),
		)
		expect(
			screen.getByRole('textbox', { name: 'Or add ingredients manually' }),
		).toHaveFocus()
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual([])
		expect(findIngredientGraphSubstitutions).not.toHaveBeenCalled()
	})

	it('focuses manual entry in Vietnamese after an empty scan and uses only the entered name', async () => {
		Reflect.set(globalThis, '__scanTestLocale', 'vi')
		jest.mocked(detectIngredients).mockResolvedValue({ detections: [] })
		render(<ScanIngredientWorkspace />)
		fireEvent.click(
			screen.getByRole('checkbox', { name: 'Quét một nguyên liệu' }),
		)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [
					new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
				],
			},
		})
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'Nhập tên nguyên liệu bằng tay',
			}),
		)
		const input = screen.getByRole('textbox', {
			name: 'Hoặc tự thêm nguyên liệu',
		})
		expect(input).toHaveFocus()
		expect(findIngredientGraphSubstitutions).not.toHaveBeenCalled()
		fireEvent.change(input, { target: { value: 'cà rốt' } })
		fireEvent.click(screen.getByRole('button', { name: 'Thêm nguyên liệu' }))
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['cà rốt'],
				expect.any(AbortSignal),
			),
		)
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual([])
		expect(useScanIngredientDraftStore.getState().manualIngredients).toEqual([
			'cà rốt',
		])
	})

	it('keeps an unconfirmed scan out of graph requests and retires it after removal', async () => {
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'fixture-model',
			detections: [
				{
					id: 'lemon-detection',
					name: 'lemon',
					confidence: 0.94,
					boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
				},
			],
		})
		const graph = jest.mocked(findIngredientGraphSubstitutions)
		graph.mockResolvedValue({
			status: 'recommendations',
			sourceIngredient: 'lemon',
			dishName: '',
			allergenConstraints: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
			candidates: [
				{
					alternative: 'Lime',
					context: 'acidity',
					ratio: 1,
					targetResolved: true,
					contextSources: [testPairSource],
				},
			],
		})
		render(<ScanIngredientWorkspace />)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [new File(['fixture'], 'lemon.jpg', { type: 'image/jpeg' })],
			},
		})
		const candidate = await screen.findByRole('checkbox', {
			name: 'Use lemon in recipe search',
		})
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual([])
		expect(
			screen.queryByRole('button', { name: 'See alternatives for lemon' }),
		).not.toBeInTheDocument()
		expect(graph).not.toHaveBeenCalled()

		fireEvent.click(candidate)
		expect(graph).not.toHaveBeenCalled()
		await requestGraph('lemon')
		await waitFor(() =>
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual(['lemon']),
		)
		expect(await screen.findByText('Lime')).toBeInTheDocument()
		expect(graph).toHaveBeenCalledWith(
			'lemon',
			['lemon'],
			expect.any(Object),
			expect.any(AbortSignal),
		)

		const confirmed = screen.getByRole('list', {
			name: 'Confirmed scan ingredients',
		})
		fireEvent.click(
			within(confirmed).getByRole('button', { name: 'Remove lemon' }),
		)
		await waitFor(() =>
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual([]),
		)
		expect(screen.queryByText('Lime')).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: /See alternatives for lemon/ }),
		).not.toBeInTheDocument()
		expect(graph).toHaveBeenCalledTimes(1)
	})

	it.each([false, true])(
		'opens the corrected single-photo graph after explicit correction (strict=%s)',
		async strict => {
			const graph = jest.mocked(findIngredientGraphSubstitutions)
			graph.mockResolvedValue({
				status: 'recommendations',
				sourceIngredient: 'parsnip',
				dishName: '',
				allergenConstraints: [],
				withheldCount: 0,
				blockedCount: 0,
				graphScope: 'ingredient_level',
				candidates: [
					{
						alternative: 'carrot',
						targetResolved: true,
						context: 'cooking',
						ratio: 1,
						contextSources: [testPairSource],
					},
				],
			})
			render(<ScanIngredientWorkspace />, { reactStrictMode: strict })
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [
						new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
					],
				},
			})
			await screen.findByRole('button', {
				name: 'Confirm carrot is available',
			})
			fireEvent.click(screen.getByRole('button', { name: 'Correct name' }))
			fireEvent.change(
				screen.getByRole('textbox', { name: 'Ingredient name you see' }),
				{
					target: { value: '  parsnip  ' },
				},
			)
			expect(graph).not.toHaveBeenCalled()
			fireEvent.click(
				screen.getByRole('button', { name: 'Use corrected name' }),
			)
			expect(graph).not.toHaveBeenCalled()
			await requestGraph('parsnip')
			await waitFor(() => expect(graph).toHaveBeenCalledTimes(1))
			expect(graph.mock.calls[0].slice(0, 3)).toEqual([
				'parsnip',
				['parsnip'],
				{ allergenConstraints: [] },
			])
			expect(
				await screen.findByTestId('scan-graph-results'),
			).toBeInTheDocument()
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual(['parsnip'])
		},
	)

	it.each([false, true])(
		'keeps the photo evidence filter after correcting tofu to butter (single=%s)',
		async single => {
			jest.mocked(detectIngredients).mockResolvedValue({
				source: 'backend',
				model: 'fixture-model',
				detections: [
					{
						id: 'tofu-detection',
						name: 'tofu',
						confidence: 0.81,
						boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
					},
				],
			})
			const graph = jest.mocked(findIngredientGraphSubstitutions)
			graph.mockResolvedValue({
				status: 'recommendations',
				sourceIngredient: 'butter',
				dishName: '',
				allergenConstraints: [],
				withheldCount: 0,
				blockedCount: 0,
				graphScope: 'ingredient_level',
				candidates: [
					{
						alternative: 'Ghee',
						targetResolved: false,
						context: '',
						ratio: null,
					},
					{
						alternative: 'Coconut oil',
						targetResolved: true,
						context: '',
						ratio: null,
					},
					{
						alternative: 'Supported fixture',
						targetResolved: true,
						context: '',
						ratio: null,
						contextSources: [testPairSource],
					},
				],
			})
			render(<ScanIngredientWorkspace />)
			if (single)
				fireEvent.click(
					screen.getByRole('checkbox', { name: 'Scan one ingredient' }),
				)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'butter.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('button', { name: 'Correct name' })
			fireEvent.click(screen.getByRole('button', { name: 'Correct name' }))
			fireEvent.change(
				screen.getByRole('textbox', { name: 'Ingredient name you see' }),
				{
					target: { value: 'butter' },
				},
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'Use corrected name' }),
			)
			expect(graph).not.toHaveBeenCalled()
			await requestGraph('butter')
			expect(await screen.findByText('Supported fixture')).toBeInTheDocument()
			fireEvent.click(screen.getByTestId('swap-node'))
			fireEvent.click(screen.getByText('Context and nutrition'))
			expect(screen.queryByText('Ghee')).not.toBeInTheDocument()
			expect(screen.queryByText('Coconut oil')).not.toBeInTheDocument()
			expect(
				screen.getByRole('link', { name: testPairSource.title }),
			).toHaveAttribute('href', testPairSource.url)
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual(['butter'])
		},
	)

	it('sends only the cook-confirmed correction to recipe matching, not the model label', async () => {
		const graph = jest.mocked(findIngredientGraphSubstitutions)
		graph.mockResolvedValue({
			status: 'no_graph_edges',
			sourceIngredient: 'parsnip',
			dishName: '',
			allergenConstraints: [],
			withheldCount: 0,
			blockedCount: 0,
			graphScope: 'ingredient_level',
			candidates: [],
		})
		render(<ScanIngredientWorkspace />)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [
					new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
				],
			},
		})

		await screen.findByText('Model detected: carrot')
		expect(screen.getByText('Model score: 0.81')).toBeInTheDocument()
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual([])
		expect(graph).not.toHaveBeenCalled()
		expect(
			screen.queryByRole('button', { name: /See alternatives for carrot/ }),
		).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: 'Correct name' }))
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Ingredient name you see' }),
			{ target: { value: '  parsnip  ' } },
		)
		fireEvent.click(screen.getByRole('button', { name: 'Use corrected name' }))

		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['parsnip'],
				expect.any(AbortSignal),
			),
		)
		expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
			['carrot'],
			expect.any(AbortSignal),
		)
		expect(
			screen.getByText('Your correction: parsnip (not model-scored)'),
		).toBeInTheDocument()
		expect(
			screen.getByRole('list', { name: 'Confirmed scan ingredients' }),
		).toHaveTextContent('parsnip')
		expect(
			screen.getByRole('list', { name: 'Ingredients sent to recipe matching' }),
		).toHaveTextContent('parsnip')
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual(['parsnip'])
		expect(
			screen.queryByRole('button', { name: /See alternatives for carrot/ }),
		).not.toBeInTheDocument()
		expect(graph).not.toHaveBeenCalled()
		await requestGraph('parsnip')
		expect(graph).toHaveBeenCalledWith(
			'parsnip',
			['parsnip'],
			expect.any(Object),
			expect.any(AbortSignal),
		)
		expect(graph).not.toHaveBeenCalledWith(
			'carrot',
			expect.anything(),
			expect.anything(),
			expect.anything(),
		)
		fireEvent.click(
			within(
				screen.getByRole('list', { name: 'Confirmed scan ingredients' }),
			).getByRole('button', { name: 'Remove parsnip' }),
		)
		await waitFor(() =>
			expect(
				useScanIngredientDraftStore.getState().confirmedScanIngredients,
			).toEqual([]),
		)
		expect(
			screen.queryByRole('button', { name: /See alternatives for parsnip/ }),
		).not.toBeInTheDocument()
		expect(graph).toHaveBeenCalledTimes(1)
	})

	it('shows model output in Vietnamese and sends only the cook correction', async () => {
		Reflect.set(globalThis, '__scanTestLocale', 'vi')
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'fixture-model',
			detections: [
				{
					id: 'potato-detection',
					name: 'potato',
					confidence: 0.4517,
					boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
				},
			],
		})
		render(<ScanIngredientWorkspace />)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [
					new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
				],
			},
		})

		await screen.findByText('Mô hình nhận diện: potato')
		expect(screen.getByText('Điểm mô hình trả về: 0.45')).toBeInTheDocument()
		expect(screen.getByText(/Kết quả vượt ngưỡng điểm/)).toBeInTheDocument()
		expect(
			screen.getByLabelText('Lọc kết quả theo ngưỡng điểm mô hình'),
		).toBeInTheDocument()
		expect(screen.getByText('Ngưỡng phát hiện')).toBeInTheDocument()
		expect(
			screen.getByRole('link', { name: 'Xem đồ thị tri thức →' }),
		).toBeInTheDocument()
		expect(
			screen.getByText(
				'Điểm mô hình không phải độ chính xác đã được hiệu chuẩn. Hãy xác nhận nguyên liệu trước khi tìm công thức.',
			),
		).toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: 'Sửa tên' }))
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Tên nguyên liệu bạn nhìn thấy' }),
			{ target: { value: 'cà rốt' } },
		)
		fireEvent.click(screen.getByRole('button', { name: 'Dùng tên đã sửa' }))

		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['cà rốt'],
				expect.any(AbortSignal),
			),
		)
		expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
			['potato'],
			expect.any(AbortSignal),
		)
		expect(
			screen.getByText(
				'Bạn đã sửa tên: cà rốt (không phải nhãn do mô hình chấm)',
			),
		).toBeInTheDocument()
	})
})
