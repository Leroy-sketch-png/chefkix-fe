jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))

const deferred = <T>() => {
	let resolve!: (value: T) => void
	let reject!: (error: Error) => void
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise
		reject = rejectPromise
	})
	return { promise, resolve, reject }
}

describe('concurrent access token refresh', () => {
	beforeEach(() => {
		jest.resetModules()
		jest.clearAllMocks()
		jest.useFakeTimers()
		jest.setSystemTime(new Date('2026-12-26T12:00:00Z'))
	})

	afterEach(() => jest.useRealTimers())

	it('joins an in-flight refresh even inside the rate-limit interval', async () => {
		const { api } = require('@/lib/axios') as { api: { post: jest.Mock } }
		const { refreshAccessToken } =
			require('@/lib/tokenManager') as typeof import('@/lib/tokenManager')
		const pending = deferred<{ data: { data: { accessToken: string } } }>()
		api.post.mockReturnValue(pending.promise)
		const update = jest.fn()
		const logout = jest.fn()

		const first = refreshAccessToken(update, logout)
		const second = refreshAccessToken(jest.fn(), logout)
		pending.resolve({ data: { data: { accessToken: 'new-token' } } })

		await expect(Promise.all([first, second])).resolves.toEqual([
			{ success: true, token: 'new-token', error: null },
			{ success: true, token: 'new-token', error: null },
		])
		expect(api.post).toHaveBeenCalledTimes(1)
		expect(update).toHaveBeenCalledTimes(1)
		expect(logout).not.toHaveBeenCalled()
	})

	it('reports a network failure to all callers without logging out', async () => {
		const { api } = require('@/lib/axios') as { api: { post: jest.Mock } }
		const { refreshAccessToken } =
			require('@/lib/tokenManager') as typeof import('@/lib/tokenManager')
		const pending = deferred<never>()
		api.post.mockReturnValue(pending.promise)
		const logout = jest.fn()
		const first = refreshAccessToken(jest.fn(), logout)
		const second = refreshAccessToken(jest.fn(), logout)
		pending.reject(
			Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }),
		)

		await expect(Promise.all([first, second])).resolves.toEqual([
			{ success: false, token: null, error: 'NETWORK' },
			{ success: false, token: null, error: 'NETWORK' },
		])
		expect(logout).not.toHaveBeenCalled()
		expect(api.post).toHaveBeenCalledTimes(1)
	})

	it('keeps the cooldown after a completed attempt', async () => {
		const { api } = require('@/lib/axios') as { api: { post: jest.Mock } }
		const { refreshAccessToken, MIN_REFRESH_INTERVAL_MS } =
			require('@/lib/tokenManager') as typeof import('@/lib/tokenManager')
		api.post.mockResolvedValue({ data: { data: { accessToken: 'new-token' } } })
		await refreshAccessToken(jest.fn(), jest.fn())
		await expect(
			refreshAccessToken(jest.fn(), jest.fn()),
		).resolves.toMatchObject({ success: false })
		jest.advanceTimersByTime(MIN_REFRESH_INTERVAL_MS)
		await expect(
			refreshAccessToken(jest.fn(), jest.fn()),
		).resolves.toMatchObject({ success: true })
		expect(api.post).toHaveBeenCalledTimes(2)
	})

	it('logs out once when the server rejects the refresh token', async () => {
		const { api } = require('@/lib/axios') as { api: { post: jest.Mock } }
		const { refreshAccessToken } =
			require('@/lib/tokenManager') as typeof import('@/lib/tokenManager')
		const pending = deferred<never>()
		api.post.mockReturnValue(pending.promise)
		const logout = jest.fn()
		const first = refreshAccessToken(jest.fn(), logout)
		const second = refreshAccessToken(jest.fn(), logout)
		pending.reject(
			Object.assign(new Error('Unauthorized'), { response: { status: 401 } }),
		)

		await expect(Promise.all([first, second])).resolves.toEqual([
			{ success: false, token: null, error: 'EXPIRED' },
			{ success: false, token: null, error: 'EXPIRED' },
		])
		expect(logout).toHaveBeenCalledTimes(1)
	})
})
