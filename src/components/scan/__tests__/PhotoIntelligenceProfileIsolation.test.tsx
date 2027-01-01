import { act, fireEvent, render, screen } from '@testing-library/react'
import { PhotoIntelligencePanel } from '../PhotoIntelligencePanel'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { useAuthStore } from '@/store/authStore'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'

jest.mock('next-intl', () => {
	const translate = (key: string, values?: { ingredient?: string }) =>
		values?.ingredient ? key + ':' + values.ingredient : key
	return { useTranslations: () => translate, useLocale: () => 'en' }
})
jest.mock('@/services/photo-intelligence', () => ({
	findRecipesFromIngredients: jest
		.fn()
		.mockResolvedValue({ matches: [], source: 'backend' }),
}))
jest.mock('@/services/photo-substitution', () => ({
	findIngredientGraphSubstitutions: jest.fn(),
}))
jest.mock('../PhotoRecipeMatches', () => ({
	PhotoRecipeMatches: () => null,
}))

const result: PhotoSubstitutionResult = {
	status: 'recommendations',
	sourceIngredient: 'lemon',
	dishName: '',
	allergenConstraints: [],
	graphScope: 'ingredient_level',
	withheldCount: 0,
	blockedCount: 0,
	candidates: [
		{ alternative: 'Lime', context: 'acidity', ratio: 1, targetResolved: true },
	],
}

const setProfile = (userId: string, allergenFlags: string[]) => {
	useAuthStore.setState({
		user: { userId, allergenFlags } as never,
		isAuthenticated: true,
		isLoggingOut: false,
	})
}

beforeEach(() => {
	jest.clearAllMocks()
	setProfile('owner-one', [])
})
afterEach(() => {
	useAuthStore.setState({
		user: null,
		isAuthenticated: false,
		isLoggingOut: false,
	})
})

it('hides a displayed suggestion when the same account updates its allergy profile', async () => {
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue(result)
	render(<PhotoIntelligencePanel ingredients={['lemon']} inputSource='scan' />)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	expect(await screen.findByText('Lime')).toBeInTheDocument()
	act(() => setProfile('owner-one', ['Peanuts']))
	expect(screen.queryByText('Lime')).not.toBeInTheDocument()
	expect(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	).toHaveAttribute('aria-expanded', 'false')
})

it('aborts a pending query on account change and ignores its late response', async () => {
	let resolve!: (value: PhotoSubstitutionResult) => void
	const pending = new Promise<PhotoSubstitutionResult>(done => {
		resolve = done
	})
	jest.mocked(findIngredientGraphSubstitutions).mockReturnValue(pending)
	render(<PhotoIntelligencePanel ingredients={['lemon']} inputSource='scan' />)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	const signal = jest.mocked(findIngredientGraphSubstitutions).mock.calls[0][3]
	act(() => setProfile('owner-two', []))
	expect(signal?.aborted).toBe(true)
	await act(async () => {
		resolve(result)
		await pending
	})
	expect(screen.queryByText('Lime')).not.toBeInTheDocument()
})

it('retires results while authentication changes before the user profile arrives', async () => {
	useAuthStore.setState({ user: null, isAuthenticated: false })
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue(result)
	render(<PhotoIntelligencePanel ingredients={['lemon']} inputSource='scan' />)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient:lemon',
		}),
	)
	expect(await screen.findByText('Lime')).toBeInTheDocument()
	act(() => useAuthStore.setState({ isAuthenticated: true }))
	expect(screen.queryByText('Lime')).not.toBeInTheDocument()
})
