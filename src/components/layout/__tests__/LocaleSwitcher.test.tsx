import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRouter } from 'next/navigation'
import { setLocale } from '@/i18n/set-locale'
import { LocaleSwitcher } from '../LocaleSwitcher'

jest.mock('next/navigation', () => ({ useRouter: jest.fn() }))
jest.mock('@/i18n/set-locale', () => ({ setLocale: jest.fn() }))
jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))

describe('LocaleSwitcher', () => {
	beforeEach(() => {
		jest.clearAllMocks()
	})

	it('persists the selected locale through the server path and refreshes messages', async () => {
		const refresh = jest.fn()
		jest.mocked(useRouter).mockReturnValue({ refresh } as never)
		jest.mocked(setLocale).mockResolvedValue('vi')

		render(<LocaleSwitcher className='test-class' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'tbSwitchToVietnamese' }),
		)

		await waitFor(() => {
			expect(setLocale).toHaveBeenCalledWith('vi')
			expect(refresh).toHaveBeenCalledTimes(1)
		})
	})

	it('does not refresh when the persisted locale write fails', async () => {
		const refresh = jest.fn()
		jest.mocked(useRouter).mockReturnValue({ refresh } as never)
		jest.mocked(setLocale).mockRejectedValue(new Error('locale write failed'))

		render(<LocaleSwitcher />)
		fireEvent.click(
			screen.getByRole('button', { name: 'tbSwitchToVietnamese' }),
		)

		await waitFor(() => expect(setLocale).toHaveBeenCalledWith('vi'))
		expect(refresh).not.toHaveBeenCalled()
	})
})
