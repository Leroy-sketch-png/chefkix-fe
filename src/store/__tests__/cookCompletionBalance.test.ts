import { getTopbarProgress } from '@/components/layout/topbar-progress'
import { refreshCookingBalance } from '@/lib/refresh-cooking-balance'
import type { User } from '@/lib/types'
import { completeSession } from '@/services/cookingSession'
import { getMyProfileWithAccessToken } from '@/services/profile'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'

jest.mock('@/services/cookingSession', () => ({ completeSession: jest.fn() }))
jest.mock('@/services/profile', () => ({
	getMyProfileWithAccessToken: jest.fn(),
}))

const account = (userId: string, currentXP: number) =>
	({
		userId,
		statistics: {
			currentXP,
			currentXPGoal: 2000,
			currentLevel: 2,
			streakCount: 0,
		},
	}) as User
const completion: Awaited<ReturnType<typeof completeSession>> = {
	success: true,
	statusCode: 200,
	data: {
		sessionId: 'cook-1',
		status: 'completed',
		completedAt: '2026-12-13T06:00:00Z',
		baseXpAwarded: 30,
		recipeXpAwarded: 30,
		coOpBonusXp: 0,
		pendingXp: 70,
		completedChallengeRewards: [],
		xpDeliveryStatus: 'APPLIED',
		postDeadline: '2026-12-27T06:00:00Z',
		message: 'Cooking completed',
	},
}
const profile = (userId: string, xp: number) => ({
	success: true,
	statusCode: 200,
	data: account(userId, xp),
})
const progress = () =>
	getTopbarProgress(useAuthStore.getState().user?.statistics)?.currentXP
const complete = () => useCookingStore.getState().completeCooking()

function deferred<T>() {
	let resolve!: (result: T) => void
	const promise = new Promise<T>(done => {
		resolve = done
	})
	return { promise, resolve }
}

beforeEach(() => {
	jest.resetAllMocks()
	useAuthStore.setState({
		user: account('cook-a', 1607),
		isAuthenticated: true,
		accessToken: 'offline-a',
		isLoggingOut: false,
	})
	useCookingStore.setState({
		session: { sessionId: 'cook-1', status: 'in_progress' } as never,
		isPreviewMode: false,
		error: null,
	})
})

it('refreshes Topbar from the confirmed account balance, never nominal XP', async () => {
	jest.mocked(completeSession).mockResolvedValue(completion)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockResolvedValue(profile('cook-a', 1651))
	expect(progress()).toBe(1607)
	await complete()
	expect(getMyProfileWithAccessToken).toHaveBeenCalledWith('offline-a', {
		fresh: true,
	})
	expect(progress()).toBe(1651)
})

it('ignores repeated completion while the first request is in flight', async () => {
	const first = deferred<typeof completion>()
	jest.mocked(completeSession).mockReturnValue(first.promise)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockResolvedValue(profile('cook-a', 1637))
	const pending = complete()
	const duplicate = complete()
	first.resolve(completion)
	expect(await duplicate).toBeNull()
	await pending
	expect(completeSession).toHaveBeenCalledTimes(1)
	expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(1)
})

it('does not change another account when a refresh resolves after a switch', async () => {
	const pendingProfile = deferred<ReturnType<typeof profile>>()
	jest.mocked(completeSession).mockResolvedValue(completion)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockReturnValue(pendingProfile.promise)
	await complete()
	useAuthStore.setState({
		user: account('cook-b', 901),
		accessToken: 'offline-b',
	})
	pendingProfile.resolve(profile('cook-a', 1637))
	await pendingProfile.promise
	expect(progress()).toBe(901)
})

it('keeps a newer balance written while the completion refresh was pending', async () => {
	const pendingProfile = deferred<ReturnType<typeof profile>>()
	jest.mocked(completeSession).mockResolvedValue(completion)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockReturnValue(pendingProfile.promise)
	await complete()
	useAuthStore.getState().setUser(account('cook-a', 1700))
	pendingProfile.resolve(profile('cook-a', 1637))
	await pendingProfile.promise
	expect(progress()).toBe(1700)
})

it('finishes the same session across token rotation and refreshes with the new token', async () => {
	const response = deferred<typeof completion>()
	jest.mocked(completeSession).mockReturnValue(response.promise)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockResolvedValue(profile('cook-a', 1637))
	const pending = complete()
	useAuthStore.setState({ accessToken: 'rotated-a' })
	response.resolve(completion)
	expect(await pending).toBe(completion.data)
	expect(useCookingStore.getState().session?.status).toBe('completed')
	expect(getMyProfileWithAccessToken).toHaveBeenCalledWith('rotated-a', {
		fresh: true,
	})
	expect(progress()).toBe(1637)
})

it('keeps the last known balance when profile refresh fails', async () => {
	jest.mocked(completeSession).mockResolvedValue(completion)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockResolvedValue({ success: false, statusCode: 503 })
	expect(await complete()).toBe(completion.data)
	expect(progress()).toBe(1607)
})

it('does not refresh or apply XP after a completion failure', async () => {
	jest
		.mocked(completeSession)
		.mockResolvedValue({ success: false, statusCode: 409 })
	expect(await complete()).toBeNull()
	expect(getMyProfileWithAccessToken).not.toHaveBeenCalled()
	expect(progress()).toBe(1607)
	jest.mocked(completeSession).mockResolvedValue(completion)
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockResolvedValue(profile('cook-a', 1637))
	expect(await complete()).toBe(completion.data)
	expect(progress()).toBe(1637)
})

it('does not finish a replacement session when the cook changes during the request', async () => {
	const response = deferred<typeof completion>()
	jest.mocked(completeSession).mockReturnValue(response.promise)
	const pending = complete()
	useAuthStore.setState({
		user: account('cook-b', 901),
		accessToken: 'offline-b',
	})
	const newSession = { sessionId: 'cook-2', status: 'in_progress' } as never
	useCookingStore.setState({ session: newSession })
	response.resolve(completion)
	expect(await pending).toBeNull()
	expect(useCookingStore.getState().session).toBe(newSession)
	expect(getMyProfileWithAccessToken).not.toHaveBeenCalled()
	expect(progress()).toBe(901)
})

it('does not trust a wrong-account profile or add queued nominal XP', async () => {
	jest.mocked(completeSession).mockResolvedValue({
		...completion,
		data: { ...completion.data!, xpDeliveryStatus: 'QUEUED' },
	})
	jest
		.mocked(getMyProfileWithAccessToken)
		.mockResolvedValue(profile('cook-b', 901))
	await complete()
	expect(progress()).toBe(1607)
})

it('waits for a delayed authoritative settlement and coalesces dashboard entry', async () => {
	jest.useFakeTimers()
	try {
		jest
			.mocked(getMyProfileWithAccessToken)
			.mockResolvedValueOnce(profile('cook-a', 1607))
			.mockResolvedValueOnce(profile('cook-a', 1607))
			.mockResolvedValueOnce(profile('cook-a', 1677))
			.mockResolvedValueOnce(profile('cook-a', 1684))
		const pending = refreshCookingBalance('cook-a', 'settlement')
		await refreshCookingBalance('cook-a', 'entry')
		expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(1)
		expect(progress()).toBe(1607)
		await jest.advanceTimersByTimeAsync(1500)
		expect(progress()).toBe(1607)
		await jest.advanceTimersByTimeAsync(3500)
		await pending
		expect(progress()).toBe(1677)
		await refreshCookingBalance('cook-a', 'entry')
		expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(3)
		await jest.advanceTimersByTimeAsync(2001)
		await refreshCookingBalance('cook-a', 'entry')
		expect(progress()).toBe(1684)
		expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(4)
	} finally {
		jest.useRealTimers()
	}
})

it('stops scheduled settlement reads on account change', async () => {
	jest.useFakeTimers()
	try {
		jest
			.mocked(getMyProfileWithAccessToken)
			.mockResolvedValue(profile('cook-a', 1607))
		const pending = refreshCookingBalance('cook-a', 'settlement')
		await jest.advanceTimersByTimeAsync(0)
		useAuthStore.setState({
			user: account('cook-b', 901),
			accessToken: 'offline-b',
		})
		await jest.advanceTimersByTimeAsync(5000)
		await pending
		expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(1)
		expect(progress()).toBe(901)
	} finally {
		jest.useRealTimers()
	}
})

it('lets a confirmed post supersede a pre-link completion refresh', async () => {
	jest.useFakeTimers()
	try {
		const preLink = deferred<ReturnType<typeof profile>>()
		jest
			.mocked(getMyProfileWithAccessToken)
			.mockReturnValueOnce(preLink.promise)
			.mockResolvedValueOnce(profile('cook-a', 1637))
			.mockResolvedValueOnce(profile('cook-a', 1637))
			.mockResolvedValueOnce(profile('cook-a', 1672))
		const oldRead = refreshCookingBalance('cook-a')
		const settlement = refreshCookingBalance('cook-a', 'settlement')
		await jest.advanceTimersByTimeAsync(0)
		preLink.resolve(profile('cook-a', 1607))
		await oldRead
		expect(progress()).toBe(1637)
		await jest.advanceTimersByTimeAsync(5000)
		await settlement
		expect(progress()).toBe(1672)
		expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(4)
	} finally {
		jest.useRealTimers()
	}
})

it('stops after three reads when settlement cannot be observed', async () => {
	jest.useFakeTimers()
	try {
		jest
			.mocked(getMyProfileWithAccessToken)
			.mockResolvedValue({ success: false, statusCode: 503 })
		const pending = refreshCookingBalance('cook-a', 'settlement')
		await jest.advanceTimersByTimeAsync(60000)
		await pending
		expect(getMyProfileWithAccessToken).toHaveBeenCalledTimes(3)
		expect(progress()).toBe(1607)
	} finally {
		jest.useRealTimers()
	}
})
