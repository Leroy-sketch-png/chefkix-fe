import { useAuthStore } from '@/store/authStore'

// A persisted player can outlive an auth transition for a render. Never show
// its contents until the current authenticated owner has been established.
export function useOwnedCookingView(ownerId: string | null, preview: boolean) {
	const readyOwnerId = useAuthStore(state =>
		state.isHydrated &&
		!state.isLoading &&
		state.isAuthenticated &&
		!state.isLoggingOut
			? (state.user?.userId ?? null)
			: null,
	)
	return preview || (!!ownerId && ownerId === readyOwnerId)
}
