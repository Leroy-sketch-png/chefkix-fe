import { act, renderHook, waitFor } from '@testing-library/react'
import { getCookingPreferences } from '@/services/settings'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useCookStepRecovery } from '../useCookStepRecovery'

jest.mock('@/services/settings', () => ({ getCookingPreferences: jest.fn() }))
const settings = jest.mocked(getCookingPreferences)
const initial = useAuthStore.getState()
const initialCooking = useCookingStore.getState()
const response = (dietaryRestrictions: string[] = [], allergies: string[] = []) =>
	({ success: true, data: { dietaryRestrictions, allergies } }) as never
const options = {
	enabled: true, active: true, ownerId: 'u', sessionId: 's', recipeId: 'r',
	currentIndex: 0, steps: [{ step_index: 0, instruction: 'Mix the cabbage and salt.' }],
	ingredients: ['Cabbage', 'Salt'], allergenFlags: [], appliedSwaps: [],
	protectedIndices: new Set<number>(), locale: 'vi',
}
beforeEach(() => {
	settings.mockReset()
	useAuthStore.setState({
		isAuthenticated: true, isLoggingOut: false,
		user: { userId: 'u', allergenFlags: [] } as never,
	})
})
afterEach(() => {
	useAuthStore.setState(initial, true)
	useCookingStore.setState(initialCooking, true)
})

it('blocks unknown and saved dietary restrictions rather than assuming an empty profile', async () => {
	settings.mockResolvedValue(response(['vegetarian']))
	const { result } = renderHook(() => useCookStepRecovery(options))
	await waitFor(() => expect(settings).toHaveBeenCalled())
	expect(result.current.canRequest).toBe(false)
	expect(result.current.profileBlocked).toBe(true)
	expect(await result.current.verifyProfile()).toBe(true)
})

it('invalidates an outstanding verification on focus and rejects changed settings', async () => {
	settings.mockResolvedValueOnce(response()).mockResolvedValueOnce(response(['vegan']))
	settings.mockResolvedValue(response(['vegan']))
	const { result } = renderHook(() => useCookStepRecovery(options))
	await waitFor(() => expect(result.current.canRequest).toBe(true))
	await act(async () => { expect(await result.current.verifyProfile()).toBe(false) })
	expect(result.current.canRequest).toBe(false)
	expect(result.current.profileBlocked).toBe(true)
	act(() => window.dispatchEvent(new Event('focus')))
	await waitFor(() => expect(settings.mock.calls.length).toBeGreaterThanOrEqual(3))
	expect(result.current.canRequest).toBe(false)
})

it('does not accept a late response for a different account', async () => {
	let resolve!: (value: never) => void
	settings.mockReturnValue(new Promise(r => { resolve = r }))
	const { result } = renderHook(() => useCookStepRecovery(options))
	act(() => useAuthStore.setState({ user: { userId: 'other' } as never }))
	await act(async () => { resolve(response()) })
	expect(result.current.canRequest).toBe(false)
	expect(result.current.profileBlocked).toBe(true)
})

it('keeps saved recovery undo available when dietary preferences block new advice', async () => {
	settings.mockResolvedValue(response(['vegan']))
	const undo = jest.fn().mockResolvedValue(true)
	const decision = { operationId: 'op' }
	useCookingStore.setState({
		sessionOwnerId: 'u',
		session: { sessionId: 's', recipeId: 'r', status: 'in_progress', currentStep: 1, recoveryDecision: decision } as never,
		recipe: { id: 'r' } as never,
		isPreviewMode: false,
		undoSavedRecovery: undo,
	})
	const { result } = renderHook(() => useCookStepRecovery(options))
	await waitFor(() => expect(settings).toHaveBeenCalled())
	expect(result.current.canRequest).toBe(false)
	expect(result.current.hasRecovery).toBe(true)
	act(() => result.current.onRevert())
	expect(undo).toHaveBeenCalledTimes(1)
})
