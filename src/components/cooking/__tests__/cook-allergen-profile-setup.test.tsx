import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookAllergenProfileSetup } from '../CookAllergenProfileSetup'
import {
	getCookingPreferences,
	updateCookingPreferences,
} from '@/services/settings'
import { DEFAULT_COOKING_PREFERENCES } from '@/lib/types/settings'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => {
		const messages = jest.requireActual('../../../../messages/en.json')
		return messages.cooking[key] ?? key
	},
}))

jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => ({ user: { userId: 'cook-1' }, setUser: jest.fn() }),
}))

jest.mock('@/store/authStore', () => ({
	useAuthStore: { getState: () => ({ user: { userId: 'cook-1' } }) },
}))

jest.mock('@/services/settings', () => ({
	getCookingPreferences: jest.fn(),
	updateCookingPreferences: jest.fn(),
}))

const mockedGetCookingPreferences = jest.mocked(getCookingPreferences)
const mockedUpdateCookingPreferences = jest.mocked(updateCookingPreferences)

describe('CookAllergenProfileSetup', () => {
	beforeEach(() => {
		jest.clearAllMocks()
	})

	it('preserves profile-only custom flags on save', async () => {
		mockedUpdateCookingPreferences.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: {
				...DEFAULT_COOKING_PREFERENCES,
				allergies: ['custom:kiwi', 'milk'],
			},
		})
		const onSaved = jest.fn()

		render(
			<CookAllergenProfileSetup
				initialAllergies={['custom:kiwi', 'milk']}
				onSaved={onSaved}
				onDismiss={jest.fn()}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Add allergy profile' }))
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Milk' })).toHaveAttribute(
				'aria-pressed',
				'true',
			),
		)
		expect(screen.getByText('kiwi')).toBeInTheDocument()

		fireEvent.click(screen.getByRole('button', { name: 'Save allergy profile' }))
		await waitFor(() =>
			expect(mockedUpdateCookingPreferences).toHaveBeenCalledWith({
				allergies: ['custom:kiwi', 'milk'],
			}),
		)
		expect(onSaved).toHaveBeenCalledWith(['custom:kiwi', 'milk'])
	})

	it('fails closed when settings cannot be loaded', async () => {
		mockedGetCookingPreferences.mockResolvedValue({
			success: false,
			statusCode: 503,
			message: 'unavailable',
		})

		render(
			<CookAllergenProfileSetup
				onSaved={jest.fn()}
				onDismiss={jest.fn()}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Add allergy profile' }))
		await waitFor(() =>
			expect(
				screen.getByRole('alert', {
					name: '',
				}),
			).toHaveTextContent('We couldn’t load your saved allergy settings.'),
		)
		expect(
			screen.getByRole('button', { name: 'Save allergy profile' }),
		).toBeDisabled()
		expect(mockedUpdateCookingPreferences).not.toHaveBeenCalled()
	})
})
