import { waitForCookingShareCredit } from '@/lib/cooking-share-credit'
import { api } from '@/lib/axios'
import { useAuthStore } from '@/store/authStore'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn() } }))

const credit = (
	state: string,
	creditedXp: number | null,
	sessionId = 'session-1',
	postId = 'post-1',
) => ({
	status: 200,
	data: {
		success: true,
		data: {
			sessionId,
			postId,
			cook: {
				completion: { state: 'RECORDED', creditedXp: 30 },
				link: { state, creditedXp },
			},
		},
	},
})
const get = jest.mocked(api.get)
const wait = (current = () => true) =>
	waitForCookingShareCredit('cook-1', 'session-1', 'post-1', current)

beforeEach(() => {
	jest.useFakeTimers()
	get.mockReset()
	useAuthStore.setState({
		user: { userId: 'cook-1' } as never,
		accessToken: 'token-1',
		isAuthenticated: true,
		isLoggingOut: false,
	})
})

afterEach(() => {
	jest.useRealTimers()
})

it('reads the exact link receipt until recorded, not completion XP', async () => {
	get.mockResolvedValueOnce(credit('UNCONFIRMED', null) as never)
	get.mockResolvedValueOnce(credit('RECORDED', 35) as never)
	const result = wait()
	await jest.advanceTimersByTimeAsync(1200)
	await expect(result).resolves.toEqual({ kind: 'recorded', creditedXp: 35 })
	expect(get).toHaveBeenCalledTimes(2)
	expect(get).toHaveBeenCalledWith(
		'/api/v1/cooking-sessions/session-1/xp-credit',
		{ params: { postId: 'post-1' }, timeout: 3000 },
	)
})

it('bounds pending reads and never promotes a completion receipt', async () => {
	get.mockResolvedValue(credit('UNCONFIRMED', null) as never)
	const result = wait()
	await jest.advanceTimersByTimeAsync(4000)
	await expect(result).resolves.toEqual({ kind: 'pending' })
	expect(get).toHaveBeenCalledTimes(3)
})

it.each([
	credit('RECORDED', 35, 'other-session'),
	credit('RECORDED', 35, 'session-1', 'other-post'),
	credit('RECORDED', -1),
])('rejects a mismatched or malformed receipt without retrying', async response => {
	get.mockResolvedValue(response as never)
	await expect(wait()).resolves.toEqual({ kind: 'unverified' })
	expect(get).toHaveBeenCalledTimes(1)
})

it('treats an older server without the endpoint as unverified', async () => {
	get.mockRejectedValue({ response: { status: 404 } })
	await expect(wait()).resolves.toEqual({ kind: 'unverified' })
	expect(get).toHaveBeenCalledTimes(1)
})

it('retries a transient failure within the same read budget', async () => {
	get.mockRejectedValueOnce({ response: { status: 503 } })
	get.mockResolvedValueOnce(credit('RECORDED', 12) as never)
	const result = wait()
	await jest.advanceTimersByTimeAsync(1200)
	await expect(result).resolves.toEqual({ kind: 'recorded', creditedXp: 12 })
	expect(get).toHaveBeenCalledTimes(2)
})

it('does not invent an amount for a legacy recorded receipt', async () => {
	get.mockResolvedValue(credit('RECORDED', null) as never)
	await expect(wait()).resolves.toEqual({ kind: 'recorded', creditedXp: null })
	expect(get).toHaveBeenCalledTimes(1)
})

it('stops for unknown legacy credit rather than treating it as pending', async () => {
	get.mockResolvedValue(credit('LEGACY_UNKNOWN', null) as never)
	await expect(wait()).resolves.toEqual({ kind: 'unverified' })
	expect(get).toHaveBeenCalledTimes(1)
})

it.each(['account', 'token', 'scope'] as const)(
	'ignores an in-flight receipt after a %s change',
	async change => {
		let resolve!: (value: never) => void
		get.mockReturnValue(
			new Promise(done => {
				resolve = done
			}) as never,
		)
		let current = true
		const result = wait(() => current)
		if (change === 'account')
			useAuthStore.setState({ user: { userId: 'cook-2' } as never })
		if (change === 'token') useAuthStore.setState({ accessToken: 'token-2' })
		if (change === 'scope') current = false
		resolve(credit('RECORDED', 35) as never)
		await expect(result).resolves.toEqual({ kind: 'stale' })
		expect(get).toHaveBeenCalledTimes(1)
	},
)
