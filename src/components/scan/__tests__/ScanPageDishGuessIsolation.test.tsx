import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import ScanIngredientsPage from '@/app/(main)/scan/page'
import {
	analyzeDishPhoto,
	findRecipesFromIngredients,
} from '@/services/photo-intelligence'
import { useAuthStore } from '@/store/authStore'
import { useScanIngredientDraftStore } from '@/store/scanIngredientDraftStore'

jest.mock('next-intl', () => {
	const translate = (key: string) => key
	return { useLocale: () => 'en', useTranslations: () => translate }
})

jest.mock('next-intl/server', () => ({
	getTranslations: async () => (key: string) => key,
}))

jest.mock('@/services/photo-intelligence', () => ({
	analyzeDishPhoto: jest.fn(),
	parseSubstitutionIntent: jest.fn(),
	findRecipesFromIngredients: jest.fn().mockResolvedValue({
		matches: [],
		queryIngredients: [],
		source: 'backend',
	}),
}))

jest.mock('@/services/photo-substitution', () => ({
	findPhotoDishSubstitutions: jest.fn(),
}))

jest.mock('@/components/scan/IngredientScanner', () => {
	const React = require('react')
	return {
		IngredientScanner: ({
			onConfirmedIngredientsChange,
		}: {
			onConfirmedIngredientsChange: (ingredients: string[]) => void
		}) =>
			React.createElement(
				'button',
				{
					type: 'button',
					onClick: () => onConfirmedIngredientsChange(['Lemon']),
				},
				'Confirm scanner Lemon',
			),
	}
})

const owner = 'scan-page-dish-isolation-owner'

beforeEach(() => {
	jest.resetAllMocks()
	useScanIngredientDraftStore.getState().clear()
	useScanIngredientDraftStore.getState().setOwnerId(null)
	useAuthStore.setState({ user: { userId: owner } as never })
})

afterEach(() => {
	useScanIngredientDraftStore.getState().clear()
	useScanIngredientDraftStore.getState().setOwnerId(null)
	useAuthStore.setState({ user: null })
})

it('keeps dish-photo guesses out of confirmed pantry until the scanner confirms them', async () => {
	jest.mocked(findRecipesFromIngredients).mockResolvedValue({
		matches: [],
		queryIngredients: [],
		source: 'backend',
	})
	jest.mocked(analyzeDishPhoto).mockResolvedValue({
		status: 'identified',
		dishName: 'Lemon dressing',
		source: 'backend',
		possibleDishes: [],
		ingredients: [{ name: 'Lemon', basis: 'visible' }],
	})
	const page = await ScanIngredientsPage()
	const { container } = render(page)
	const photoInput = container.querySelector('input[type="file"]')
	if (!photoInput) throw new Error('Expected the /scan dish photo input')
	fireEvent.change(photoInput, {
		target: {
			files: [
				new File(['fixed photo bytes'], 'dish.jpg', { type: 'image/jpeg' }),
			],
		},
	})
	await screen.findByText('Lemon dressing')
	await screen.findByText('Lemon')
	await waitFor(() =>
		expect(useScanIngredientDraftStore.getState().ownerId).toBe(owner),
	)
	expect(
		useScanIngredientDraftStore.getState().confirmedScanIngredients,
	).toEqual([])
	expect(
		screen.queryByRole('list', { name: 'scanConfirmedIngredientList' }),
	).toBeNull()

	fireEvent.click(screen.getByRole('button', { name: 'Confirm scanner Lemon' }))
	await waitFor(() =>
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual(['Lemon']),
	)
	expect(
		screen.getByRole('list', { name: 'scanConfirmedIngredientList' }),
	).toHaveTextContent('Lemon')
})
