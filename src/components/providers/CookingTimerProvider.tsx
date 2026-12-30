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
	const authHydrated = useAuthStore(state => state.isHydrated)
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

	// Authentication and persisted cooking state hydrate independently. Never
	// interpret the initial auth state as a logout or restore under that state.
	useEffect(() => {
		if (!authHydrated || authLoading) return
		if (!isAuthenticated || !userId || isLoggingOut) {
			syncedUserIdRef.current = null
			if (!isPreviewMode && sessionOwnerId) {
				useCookingStore.getState().clearSession()
			}
			return
		}
		if (sessionOwnerId && sessionOwnerId !== userId) {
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
		const state = useCookingStore.getState()
		if (
			state.sessionOwnerId === userId &&
			state.session &&
			['in_progress', 'paused'].includes(state.session.status) &&
			state.recipe?.id === state.session.recipeId
		) {
			return
		}
		if (syncedUserIdRef.current === userId) return

		syncedUserIdRef.current = userId
		const restoreSession = async () => {
			const before = useAuthStore.getState()
			if (
				!before.isAuthenticated ||
				before.isLoggingOut ||
				before.user?.userId !== userId
			)
				return
			const resumed = await resumeExistingSession()
			const auth = useAuthStore.getState()
			if (
				!auth.isAuthenticated ||
				auth.isLoggingOut ||
				auth.user?.userId !== userId
			)
				return
			if (resumed) {
				toast.dismiss('cooking-session-restoration')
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

			// Only the store may clear on an authoritative empty response. A false
			// result can also mean that a newer session superseded this request.
		}

		void restoreSession()
	}, [
		isAuthenticated,
		authHydrated,
		authLoading,
		isLoggingOut,
		userId,
		session?.sessionId,
		session?.status,
		sessionOwnerId,
		isPreviewMode,
		resumeExistingSession,
		openCookingPanel,
		setCookingMode,
		t,
	])

	// Reconcile visibility from the *current* owned, fully loaded session, not
	// the closure that started the request. Preserve explicit minimize/close.
	const recipe = useCookingStore(state => state.recipe)
	useEffect(() => {
		if (
			!authHydrated ||
			authLoading ||
			!isAuthenticated ||
			!userId ||
			isLoggingOut ||
			isPreviewMode ||
			sessionOwnerId !== userId ||
			!session ||
			recipe?.id !== session.recipeId ||
			!['in_progress', 'paused'].includes(session.status) ||
			useUiStore.getState().cookingMode !== 'hidden'
		)
			return
		if (session.status === 'in_progress' && window.innerWidth >= 1280)
			openCookingPanel()
		else setCookingMode('mini')
	}, [
		authHydrated,
		authLoading,
		isAuthenticated,
		userId,
		isLoggingOut,
		isPreviewMode,
		sessionOwnerId,
		session,
		recipe,
		openCookingPanel,
		setCookingMode,
	])

	useEffect(() => {
		if (
			!authHydrated ||
			authLoading ||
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
			const auth = useAuthStore.getState()
			if (
				!auth.isHydrated ||
				auth.isLoading ||
				!auth.isAuthenticated ||
				auth.isLoggingOut ||
				auth.user?.userId !== userId ||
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
		authHydrated,
		authLoading,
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
			(!authHydrated ||
				authLoading ||
				!isAuthenticated ||
				isLoggingOut ||
				!userId ||
				sessionOwnerId !== userId)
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
		authHydrated,
		authLoading,
		isAuthenticated,
		isLoggingOut,
		userId,
		sessionOwnerId,
		tickTimers,
	])

	return null
}
