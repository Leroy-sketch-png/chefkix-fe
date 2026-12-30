import { act, renderHook } from '@testing-library/react'
import { useAuthStore } from '@/store/authStore'
import { useOwnedCookingView } from '../useOwnedCookingView'

test('hides a real cook during hydration, logout and account changes', () => {
	const original = useAuthStore.getState()
	try {
		const { result, rerender } = renderHook(
			({ owner, preview }) => useOwnedCookingView(owner, preview),
			{ initialProps: { owner: 'owner-a' as string | null, preview: false } },
		)
		const user = { userId: 'owner-a' } as NonNullable<typeof original.user>
		act(() =>
			useAuthStore.setState({
				user,
				isHydrated: false,
				isLoading: true,
				isAuthenticated: true,
				isLoggingOut: false,
			}),
		)
		expect(result.current).toBe(false)
		act(() => useAuthStore.setState({ isHydrated: true, isLoading: false }))
		expect(result.current).toBe(true)
		act(() => useAuthStore.setState({ isLoggingOut: true }))
		expect(result.current).toBe(false)
		act(() =>
			useAuthStore.setState({
				isLoggingOut: false,
				user: { ...user, userId: 'owner-b' },
			}),
		)
		expect(result.current).toBe(false)
		rerender({ owner: null, preview: true })
		expect(result.current).toBe(true)
	} finally {
		act(() => useAuthStore.setState(original, true))
	}
})
