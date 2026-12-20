import { cookies, headers } from 'next/headers'
import { setLocale } from '../set-locale'

jest.mock('next/headers', () => ({ cookies: jest.fn(), headers: jest.fn() }))

describe('setLocale', () => {
	it('persists a supported locale with HTTPS cookie semantics', async () => {
		const setCookie = jest.fn()
		jest.mocked(cookies).mockResolvedValue({ set: setCookie } as never)
		jest.mocked(headers).mockResolvedValue({ get: () => 'https' } as never)

		await expect(setLocale('vi')).resolves.toBe('vi')

		expect(setCookie).toHaveBeenCalledWith('NEXT_LOCALE', 'vi', {
			path: '/',
			maxAge: 31536000,
			sameSite: 'lax',
			secure: true,
		})
	})

	it('fails closed to English for an unsupported locale value', async () => {
		const setCookie = jest.fn()
		jest.mocked(cookies).mockResolvedValue({ set: setCookie } as never)
		jest.mocked(headers).mockResolvedValue({ get: () => null } as never)

		await expect(setLocale('fr' as never)).resolves.toBe('en')
		expect(setCookie).toHaveBeenCalledWith(
			'NEXT_LOCALE',
			'en',
			expect.objectContaining({
				path: '/',
				sameSite: 'lax',
				secure: false,
			}),
		)
	})
})
