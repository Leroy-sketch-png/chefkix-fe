/** @jest-environment node */
import { NextRequest } from 'next/server'
import { GET } from '../route'

jest.mock('@/lib/server-backend-url', () => ({
	getServerBackendUrl: () => 'http://backend.invalid',
}))

const request = (signedIn?: boolean) =>
	new NextRequest('http://0.0.0.0:3000/profile', {
		headers: {
			host: 'public.example.test',
			'x-forwarded-host': 'not-a-redirect-target.example.test',
			...(signedIn ? { cookie: 'refresh_token=fixture' } : {}),
		},
	})
const fixtureCookie = 'refresh_token=updated; HttpOnly; Path=/'
let fetchProfile: jest.SpyInstance
beforeEach(() => {
	fetchProfile = jest.spyOn(globalThis, 'fetch')
})
afterEach(() => fetchProfile.mockRestore())

function mockProfile(userId: unknown) {
	fetchProfile
		.mockResolvedValueOnce(
			Response.json(
				{ data: { accessToken: 'fixture' } },
				{ headers: { 'set-cookie': fixtureCookie } },
			),
		)
		.mockResolvedValueOnce(Response.json({ data: { userId } }))
}

it('keeps the guest redirect on the public origin without consulting forwarded headers', async () => {
	const response = await GET(request())
	expect(response.status).toBe(307)
	expect(response.headers.get('location')).toBe(
		'/auth/sign-in?returnTo=%2Fprofile',
	)
	expect(fetchProfile).not.toHaveBeenCalled()
})

it('redirects an authenticated user to one path segment and forwards the refresh cookie', async () => {
	mockProfile('abcd-1234')
	const response = await GET(request(true))
	expect(response.status).toBe(307)
	expect(response.headers.get('location')).toBe('/abcd-1234')
	expect(response.headers.get('set-cookie')).toBe(fixtureCookie)
	expect(fetchProfile).toHaveBeenCalledTimes(2)
})

it.each([
	'//external.invalid',
	'..',
	'nested/profile',
	'back\\slash',
	'%2Fencoded',
	'a?x=y',
	123,
])(
	'rejects unsafe profile IDs (%s) and preserves refresh cookies',
	async userId => {
		mockProfile(userId)
		const response = await GET(request(true))
		expect(response.status).toBe(307)
		expect(response.headers.get('location')).toBe(
			'/auth/sign-in?returnTo=%2Fprofile',
		)
		expect(response.headers.get('set-cookie')).toBe(fixtureCookie)
	},
)
