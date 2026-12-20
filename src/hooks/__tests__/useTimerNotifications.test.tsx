import { act, renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { playTimerCompleteForStep } from '@/lib/audio'
import { getKitchenAudioCoordinator } from '@/lib/voice'
import { showTimerNotification } from '@/lib/pushNotifications'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useTimerNotifications } from '../useTimerNotifications'
import type { User } from '@/lib/types'
import type { Recipe } from '@/lib/types/recipe'
import type { CookingSession } from '@/services/cookingSession'

const mockSpeak = jest.fn()
const mockTranslations = [
	(key: string) => `en:${key}`,
	(key: string) => `vi:${key}`,
]
let mockLocale = 0

jest.mock('next-intl', () => ({
	useTranslations: () => mockTranslations[mockLocale],
}))
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock('@/lib/audio', () => ({
	playTimerCompleteForStep: jest.fn(),
	isTimerChimeEnabled: () => true,
}))
jest.mock('@/lib/voice', () => ({
	getKitchenAudioCoordinator: () => ({ speak: mockSpeak }),
	isTTSSupported: () => true,
}))
jest.mock('@/lib/pushNotifications', () => ({
	showTimerNotification: jest.fn(),
}))

let sequence = 0
let session: CookingSession
let recipe: Recipe
let startedAt: number

function setTimer(remaining: number, start = startedAt) {
	act(() => {
		useCookingStore.setState({
			localTimers: new Map([
				[1, { initialDuration: 60, startedAt: start, remaining }],
			]),
		})
	})
}

beforeEach(() => {
	jest.clearAllMocks()
	mockLocale = 0
	sequence += 1
	startedAt = sequence * 100000
	recipe = { id: `recipe-${sequence}`, steps: [{ title: 'Simmer' }] } as Recipe
	session = {
		sessionId: `session-${sequence}`,
		recipeId: recipe.id,
		status: 'in_progress',
	} as CookingSession
	useAuthStore.setState({
		isAuthenticated: true,
		isLoggingOut: false,
		user: { userId: 'owner-a' } as User,
	})
	useCookingStore.setState({
		session,
		sessionOwnerId: 'owner-a',
		recipe,
		isPreviewMode: false,
		localTimers: new Map(),
	})
})

afterEach(() => {
	useCookingStore.setState({
		session: null,
		recipe: null,
		localTimers: new Map(),
	})
	useAuthStore.setState({ user: null, isAuthenticated: false })
	jest.restoreAllMocks()
})

it('alerts once for a positive to zero transition and again for a new start', () => {
	renderHook(() => useTimerNotifications())
	setTimer(60)
	setTimer(1)
	setTimer(0)
	setTimer(0)
	expect(toast.success).toHaveBeenCalledTimes(1)
	expect(playTimerCompleteForStep).toHaveBeenCalledTimes(1)
	expect(mockSpeak).toHaveBeenCalledWith(
		expect.objectContaining({ channel: 'timer-critical' }),
	)
	setTimer(60, startedAt + 1)
	setTimer(0, startedAt + 1)
	expect(toast.success).toHaveBeenCalledTimes(2)
})

it('does not alert for removal, replacement, or a restored zero', () => {
	setTimer(60)
	renderHook(() => useTimerNotifications())
	act(() => useCookingStore.setState({ localTimers: new Map() }))
	setTimer(0)
	setTimer(60)
	setTimer(0, startedAt + 1)
	setTimer(60)
	act(() =>
		useCookingStore.setState({
			session: { ...session },
			localTimers: new Map([
				[1, { initialDuration: 60, startedAt, remaining: 0 }],
			]),
		}),
	)
	expect(toast.success).not.toHaveBeenCalled()
	expect(playTimerCompleteForStep).not.toHaveBeenCalled()
})

it('does not alert for a changed session or a different account retaining the old session', () => {
	setTimer(60)
	renderHook(() => useTimerNotifications())
	act(() => useAuthStore.setState({ user: { userId: 'owner-b' } as User }))
	setTimer(0)
	setTimer(60, startedAt + 1)
	setTimer(0, startedAt + 1)
	const nextSession = { ...session, sessionId: `other-${sequence}` }
	act(() => useCookingStore.setState({ session: nextSession, sessionOwnerId: 'owner-b' }))
	setTimer(60, startedAt + 2)
	setTimer(0, startedAt + 2)
	expect(toast.success).toHaveBeenCalledTimes(1)
	act(() =>
		useCookingStore.setState({
			session: { ...nextSession, sessionId: `third-${sequence}` },
			localTimers: new Map([
				[1, { initialDuration: 60, startedAt: startedAt + 2, remaining: 0 }],
			]),
		}),
	)
	expect(toast.success).toHaveBeenCalledTimes(1)
})

it('does not duplicate on multiple mounts, locale changes, or remount at zero', () => {
	const first = renderHook(() => useTimerNotifications())
	const second = renderHook(() => useTimerNotifications())
	setTimer(60)
	setTimer(0)
	expect(toast.success).toHaveBeenCalledTimes(1)
	mockLocale = 1
	first.rerender()
	second.unmount()
	first.unmount()
	renderHook(() => useTimerNotifications())
	setTimer(0)
	expect(toast.success).toHaveBeenCalledTimes(1)
	setTimer(60)
	setTimer(0)
	expect(toast.success).toHaveBeenCalledTimes(1)
})

it('does not transfer a running timer to a new session, even after remount', () => {
	setTimer(60)
	const first = renderHook(() => useTimerNotifications())
	act(() =>
		useCookingStore.setState({
			session: { ...session, sessionId: `next-${sequence}` },
		}),
	)
	first.unmount()
	renderHook(() => useTimerNotifications())
	setTimer(0)
	expect(toast.success).not.toHaveBeenCalled()
	setTimer(60, startedAt + 1)
	setTimer(0, startedAt + 1)
	expect(toast.success).toHaveBeenCalledTimes(1)
})

it('only sends a browser notification for a background completion', () => {
	jest.spyOn(document, 'hidden', 'get').mockReturnValue(true)
	renderHook(() => useTimerNotifications())
	setTimer(60)
	act(() => useCookingStore.setState({ localTimers: new Map() }))
	expect(showTimerNotification).not.toHaveBeenCalled()
	setTimer(60, startedAt + 1)
	setTimer(0, startedAt + 1)
	expect(showTimerNotification).toHaveBeenCalledTimes(1)
	expect(getKitchenAudioCoordinator().speak).toBe(mockSpeak)
})

it('keeps milestone announcements separate from completion in a paused cooking session', () => {
	renderHook(() => useTimerNotifications())
	setTimer(60)
	act(() =>
		useCookingStore.setState({ session: { ...session, status: 'paused' } }),
	)
	setTimer(31)
	setTimer(29)
	expect(mockSpeak).toHaveBeenCalledWith(
		expect.objectContaining({ channel: 'timer-milestone' }),
	)
	setTimer(0)
	expect(mockSpeak).toHaveBeenCalledWith(
		expect.objectContaining({ channel: 'timer-critical' }),
	)
	expect(toast.success).toHaveBeenCalledTimes(1)
})
