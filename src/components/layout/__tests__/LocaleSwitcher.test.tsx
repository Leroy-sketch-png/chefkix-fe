import { fireEvent, render, screen } from '@testing-library/react'
import { useRouter } from 'next/navigation'
import { LocaleSwitcher } from '../LocaleSwitcher'

jest.mock('next/navigation', () => ({ useRouter: jest.fn() }))
jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))

describe('LocaleSwitcher', () => {
	it('persists the selected locale in a same-site cookie and refreshes messages', () => {
		const refresh = jest.fn()
		jest.mocked(useRouter).mockReturnValue({ refresh } as never)
		document.cookie = 'NEXT_LOCALE=; Max-Age=0; Path=/'

		render(<LocaleSwitcher className='test-class' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'tbSwitchToVietnamese' }),
		)

		expect(document.cookie).toContain('NEXT_LOCALE=vi')
		expect(refresh).toHaveBeenCalledTimes(1)
	})
})
