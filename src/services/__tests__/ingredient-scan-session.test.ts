jest.mock('@/configs/app', () => ({
	__esModule: true,
	default: { AXIOS_TIMEOUT: 1000 },
}))
jest.mock('@/constants', () => ({
	API_ENDPOINTS: { AUTH: { REFRESH_TOKEN: '/auth/refresh' } },
	PATHS: {},
}))
jest.mock('@/store/authStore', () => ({
	useAuthStore: { getState: jest.fn(), setState: jest.fn() },
}))

import { api, aiApi } from '@/lib/axios'
import { useAuthStore } from '@/store/authStore'
import { detectIngredients } from '@/services/ingredient-detection'

const store = useAuthStore as unknown as {
	getState: jest.Mock
	setState: jest.Mock
}
const token = (subject: string, seconds: number) =>
	`header.${btoa(JSON.stringify({ sub: subject, exp: Math.floor(Date.now() / 1000) + seconds }))}.signature`

const deferredRefresh = () => {
	let resolve!: (value: unknown) => void
	let reject!: (error: Error) => void
	const promise = new Promise((resolvePromise, rejectPromise) => {
		resolve = resolvePromise
		reject = rejectPromise
	})
	return { promise, resolve, reject }
}

describe('ingredient scans during session refresh', () => {
	let state: {
		isAuthenticated: boolean
		isLoggingOut: boolean
		user: { userId: string }
		accessToken: string
		logout: jest.Mock
	}
	const originalAdapter = aiApi.defaults.adapter
	let sentHeaders: unknown[]

	beforeAll(() => {
		jest.useFakeTimers()
		jest.setSystemTime(new Date('2026-12-26T12:00:00Z'))
	})
	afterAll(() => jest.useRealTimers())
	beforeEach(() => {
		jest.advanceTimersByTime(20_000)
		sentHeaders = []
		state = {
			isAuthenticated: true,
			isLoggingOut: false,
			user: { userId: 'user-1' },
			accessToken: token('user-1', 60),
			logout: jest.fn(),
		}
		store.getState.mockImplementation(() => state)
		store.setState.mockImplementation(update => Object.assign(state, update))
		aiApi.defaults.adapter = async config => {
			sentHeaders.push(config.headers.get('Authorization'))
			return {
				config,
				status: 200,
				statusText: 'OK',
				headers: {},
				data: { success: true, data: { detections: [] } },
			}
		}
	})
	afterEach(() => {
		aiApi.defaults.adapter = originalAdapter
		jest.restoreAllMocks()
	})

	it('sends both scans with the refreshed session after one refresh', async () => {
		const pending = deferredRefresh()
		const refresh = jest
			.spyOn(api, 'post')
			.mockReturnValue(pending.promise as never)
		const scans = Promise.all([
			detectIngredients(new Blob(['first'])),
			detectIngredients(new Blob(['second'])),
		])
		await Promise.resolve()
		await Promise.resolve()
		const refreshed = token('user-1', 1800)
		pending.resolve({ data: { data: { accessToken: refreshed } } })
		await expect(scans).resolves.toHaveLength(2)
		expect(refresh).toHaveBeenCalledTimes(1)
		expect(sentHeaders).toEqual([`Bearer ${refreshed}`, `Bearer ${refreshed}`])
		expect(state.logout).not.toHaveBeenCalled()
	})

	it('does not send the image if the user changes while refreshing', async () => {
		const pending = deferredRefresh()
		jest.spyOn(api, 'post').mockReturnValue(pending.promise as never)
		const adapter = jest.fn()
		aiApi.defaults.adapter = adapter
		const scan = detectIngredients(new Blob(['image']))
		await Promise.resolve()
		await Promise.resolve()
		state.user = { userId: 'user-2' }
		state.accessToken = token('user-2', 1800)
		pending.resolve({ data: { data: { accessToken: token('user-1', 1800) } } })
		await expect(scan).rejects.toThrow('Your sign-in session changed')
		expect(adapter).not.toHaveBeenCalled()
		expect(state.logout).not.toHaveBeenCalled()
	})

	it('reports a refresh network failure without sending the image or logging out', async () => {
		jest
			.spyOn(api, 'post')
			.mockRejectedValue(
				Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }),
			)
		const adapter = jest.fn()
		aiApi.defaults.adapter = adapter
		await expect(detectIngredients(new Blob(['image']))).rejects.toThrow(
			'Unable to refresh your session. Check your connection',
		)
		expect(adapter).not.toHaveBeenCalled()
		expect(state.logout).not.toHaveBeenCalled()
	})
})
