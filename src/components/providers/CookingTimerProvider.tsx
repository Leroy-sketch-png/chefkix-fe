'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useCookingStore } from '@/store/cookingStore'
import { useTimerNotifications } from '@/hooks/useTimerNotifications'
import { useBeforeUnloadWarning } from '@/hooks/useBeforeUnloadWarning'
import { useAuthStore } from '@/store/authStore'
import { useUiStore } from '@/store/uiStore'

/**
 * CookingTimerProvider
 *
 * SINGLE SOURCE OF TRUTH for timer ticking.
 *
 * This provider handles:
 * 1. Syncing with backend on mount (restore "ninja" sessions)
 * 2. The setInterval that ticks all active timers (1 second)
 * 3. Timer completion notifications via useTimerNotifications hook
 * 4. Auto-showing cooking UI when session is restored
 * 5. Global beforeunload guard (warns on tab close during active session)
 *
 * ARCHITECTURAL DECISION:
 * Timer intervals were previously scattered across CookingPanel,
 * CookingIndicator, and MiniCookingBar. This caused timers to tick
 * 2-3x per second when multiple components were mounted.
 *
 * Now there is ONE interval, managed here, regardless of which
 * cooking UI components are visible.
 *
 * Mount this in the main layout - it renders nothing.
 */
export const CookingTimerProvider = () => {
	const t = useTranslations('cooking')
	const {
		session,
		sessionOwnerId,
		isPreviewMode,
		localTimers,
		tickTimers,
		resumeExistingSession,
	} = useCookingStore()
	const isAuthenticated = useAuthStore(state => state.isAuthenticated)
	const authLoading = useAuthStore(state => state.isLoading)
	const isLoggingOut = useAuthStore(state => state.isLoggingOut)
	const userId = useAuthStore(state => state.user?.userId ?? null)
	const { openCookingPanel, setCookingMode } = useUiStore()
	const syncedUserIdRef = useRef<string | null>(null)

	// Timer completion notifications (toast + chime)
	useTimerNotifications()

	// Global beforeunload guard — warns user when closing/refreshing tab with active session
	// This is the GLOBAL guard. CookingPanel/CookingPlayer have their own, but those
	// only fire when the component is mounted/visible. This one fires ALWAYS.
	const hasActiveSession =
		!isPreviewMode && session?.status === 'in_progress' && !!session?.recipeId
	useBeforeUnloadWarning(hasActiveSession, t('cpBeforeUnloadWarning'))

	// Sync with backend on mount — catch "ninja sessions" that exist on BE but not in FE store
	// This handles: cleared localStorage, different browser, out-of-sync state
	// ALSO handles: partial session from localStorage (only has sessionId/recipeId, missing status)
	useEffect(() => {
		// Wait for a concrete owner before restoring an owner-scoped session.
		if (!isAuthenticated || !userId) {
			syncedUserIdRef.current = null
			if (!authLoading && !isPreviewMode && sessionOwnerId) {
				useCookingStore.getState().clearSession()
			}
			return
		}
		if (isLoggingOut || (sessionOwnerId && sessionOwnerId !== userId)) {
			syncedUserIdRef.current = null
			if (!isPreviewMode) useCookingStore.getState().clearSession()
			return
		}

		// Preview is local-only. Allow the same owner to restore again after exiting it.
		if (isPreviewMode) {
			syncedUserIdRef.current = null
			return
		}

		// CRITICAL GUARD: If localStorage has a completed/abandoned session, clear it immediately
		// These should NEVER trigger cooking UI
		if (session?.status === 'completed' || session?.status === 'abandoned') {
			useCookingStore.getState().clearSession()
			return
		}

		// Check if session is COMPLETE (has status AND has recipeId) vs PARTIAL
		// A partial session means localStorage was restored but we need full data from backend
		const isCompleteActiveSession =
			session && session.status === 'in_progress' && session.recipeId // Must have recipeId to be valid

		// A locale/navigation reload can preserve the hydrated session while resetting
		// the UI store to hidden. Re-open the existing session without another API
		// resume call; explicit close/minimize resolves to mini, never hidden, for an
		// active session.
		if (isCompleteActiveSession && sessionOwnerId === userId) {
			if (useUiStore.getState().cookingMode === 'hidden') {
				const isDesktop = window.innerWidth >= 1280
				if (isDesktop) openCookingPanel()
				else setCookingMode('mini')
			}
			return
		}
		if (syncedUserIdRef.current === userId) return

		syncedUserIdRef.current = userId

		let cancelled = false
		const restoreSession = async () => {
			if (cancelled) return

			const resumed = await resumeExistingSession()
			if (cancelled) return

			if (resumed) {
				toast.dismiss('cooking-session-restoration')
				// Auto-show cooking UI: docked panel on desktop, mini bar on mobile
				const isDesktop = window.innerWidth >= 1280
				if (isDesktop) {
					openCookingPanel() // Shows CookingPanel in right sidebar
				} else {
					setCookingMode('mini') // Shows MiniCookingBar at bottom
				}
				return
			}

			const currentState = useCookingStore.getState()
			if (currentState.error) {
				toast.error(t('restoreSessionFailedTitle'), {
					id: 'cooking-session-restoration',
					description: t('restoreSessionFailedDescription'),
					action: {
						label: t('retryRestoreSession'),
						onClick: () => void restoreSession(),
					},
				})
				return
			}

			if (session) {
				// A successful empty response authoritatively invalidates stale local state.
				currentState.clearSession()
			}
		}

		void restoreSession()

		return () => {
			cancelled = true
		}
	}, [
		isAuthenticated,
		authLoading,
		isLoggingOut,
		userId,
		session,
		sessionOwnerId,
		isPreviewMode,
		resumeExistingSession,
		openCookingPanel,
		setCookingMode,
		t,
	])

	useEffect(() => {
		if (
			!isAuthenticated ||
			!userId ||
			isLoggingOut ||
			isPreviewMode ||
			sessionOwnerId !== userId ||
			!session?.sessionId
		)
			return
		const reconnect = () => {
			const state = useCookingStore.getState()
			if (
				state.session?.sessionId !== session.sessionId ||
				state.isLoading ||
				state.isPreviewMode ||
				state.sessionOwnerId !== userId ||
				(state.session.status &&
					!['in_progress', 'paused'].includes(state.session.status))
			)
				return
			void resumeExistingSession()
		}
		window.addEventListener('online', reconnect)
		return () => window.removeEventListener('online', reconnect)
	}, [
		isAuthenticated,
		userId,
		isLoggingOut,
		isPreviewMode,
		sessionOwnerId,
		session?.sessionId,
		resumeExistingSession,
	])

	const hasRunningTimers = Array.from(localTimers.values()).some(
		timer => timer.remaining > 0,
	)
	const sessionId = session?.sessionId
	const sessionStatus = session?.status
	const recipeId = session?.recipeId
	// Centralized timer ticking - ONE interval for the entire app
	useEffect(() => {
		// CRITICAL GUARDS: Only tick if we have a VALID active session
		// 1. Session must exist
		// 2. Session must be in_progress (not completed/abandoned)
		// 3. Session must have recipeId (not a ghost session)
		// 4. Must have running timers
		if (!sessionId || sessionStatus !== 'in_progress' || !recipeId) return
		if (!hasRunningTimers) return
		if (
			!isPreviewMode &&
			(!isAuthenticated || isLoggingOut || !userId || sessionOwnerId !== userId)
		)
			return

		const interval = setInterval(tickTimers, 1000)
		return () => clearInterval(interval)
	}, [
		sessionId,
		sessionStatus,
		recipeId,
		hasRunningTimers,
		isPreviewMode,
		isAuthenticated,
		isLoggingOut,
		userId,
		sessionOwnerId,
		tickTimers,
	])

	return null
}
