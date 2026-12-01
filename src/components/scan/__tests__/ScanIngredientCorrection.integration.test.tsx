import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from '@testing-library/react'
import { ScanIngredientWorkspace } from '@/components/scan/ScanIngredientWorkspace'
import { detectIngredients } from '@/services/ingredient-detection'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'
import { useScanIngredientDraftStore } from '@/store/scanIngredientDraftStore'

jest.mock('next-intl', () => ({
	useTranslations: (() => {
		const messages: Record<string, string> = {
			scanUseDetection: 'Use {ingredient} in recipe search',
			scanModelDetection: 'Model detected: {ingredient}',
			scanModelScore: 'Model score: {score}',
			scanCorrectionApplied: 'Your correction: {ingredient} (not model-scored)',
			scanCorrectName: 'Correct name',
			scanEditCorrection: 'Edit correction',
			scanCancelCorrection: 'Cancel correction',
			scanCorrectionForm: 'Correct detected ingredient {ingredient}',
			scanCorrectionInputLabel: 'Ingredient name you see',
			scanCorrectionPlaceholder: 'e.g., parsnip',
			scanUseCorrectedName: 'Use corrected name',
			scanCorrectionDuplicate:
				'This name is already selected; it will be searched once.',
			scanCorrectionBlank: 'Enter an ingredient name, or cancel.',
			scanCorrectionInvalid:
				'Use a name up to {max} characters without control characters.',
			scanCorrectionLimit:
				'You selected the maximum number of ingredients. Remove one before adding this correction.',
		}
		const translate = (
			key: string,
			values?: Record<string, string | number>,
		) => {
			const template = messages[key] ?? key
			return values
				? template.replace(/\{([^}]+)\}/g, (_, name: string) =>
						String(values[name] ?? ''),
					)
				: template
		}
		return () => translate
	})(),
}))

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

describe('scan correction through the ingredient workspace', () => {
	const originalCreateObjectURL = URL.createObjectURL
	const originalRevokeObjectURL = URL.revokeObjectURL

	beforeEach(() => {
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
		cleanup()
		URL.createObjectURL = originalCreateObjectURL
		URL.revokeObjectURL = originalRevokeObjectURL
	})

	it('sends only the cook-confirmed correction to recipe matching, not the model label', async () => {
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
			screen.getByRole('list', { name: 'scanConfirmedIngredientList' }),
		).toHaveTextContent('parsnip')
		expect(
			screen.getByRole('list', { name: 'scanIngredientsSentToMatching' }),
		).toHaveTextContent('parsnip')
	})
})
