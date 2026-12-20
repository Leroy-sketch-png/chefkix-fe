'use client'

import { useEffect } from 'react'
import { useCookingStore } from '@/store/cookingStore'
import { useAuthStore } from '@/store/authStore'
import { toast } from 'sonner'
import { playTimerCompleteForStep, isTimerChimeEnabled } from '@/lib/audio'
import { getKitchenAudioCoordinator, isTTSSupported } from '@/lib/voice'
import { showTimerNotification } from '@/lib/pushNotifications'
import { useTranslations } from 'next-intl'
import {
	COOKING_TIMER_COMPLETED_EVENT,
	type CookingTimerCompleted,
} from '@/lib/cooking/timer-events'

export const playTimerChime = () => {
	playTimerCompleteForStep(1)
}

const MILESTONES = [300, 180, 60, 30]
const completedTimers = new Set<string>()
const inheritedTimers = new Set<string>()
const MAX_COMPLETED_TIMERS = 256
const sessionOwners = new Map<string, string>()

function remember(keys: Set<string>, key: string): boolean {
	if (keys.has(key)) return false
	keys.add(key)
	if (keys.size > MAX_COMPLETED_TIMERS) {
		const oldest = keys.values().next().value
		if (oldest !== undefined) keys.delete(oldest)
	}
	return true
}

function timerScope(state: ReturnType<typeof useCookingStore.getState>) {
	const auth = useAuthStore.getState()
	const ownerId = auth.user?.userId
	if (
		!auth.isAuthenticated ||
		auth.isLoggingOut ||
		!ownerId ||
		state.isPreviewMode ||
		!state.session ||
		state.sessionOwnerId !== ownerId ||
		!['in_progress', 'paused'].includes(state.session.status) ||
		!state.recipe ||
		state.recipe.id !== state.session.recipeId
	)
		return null
	const knownOwner = sessionOwners.get(state.session.sessionId)
	if (knownOwner && knownOwner !== ownerId) return null
	if (!knownOwner) {
		sessionOwners.set(state.session.sessionId, ownerId)
		if (sessionOwners.size > MAX_COMPLETED_TIMERS) {
			const oldest = sessionOwners.keys().next().value
			if (oldest !== undefined) sessionOwners.delete(oldest)
		}
	}
	return JSON.stringify([
		ownerId,
		state.session.sessionId,
		state.session.recipeId,
	])
}

function formatTimeRemaining(
	seconds: number,
	t: (key: string, values?: Record<string, unknown>) => string,
): string {
	if (seconds >= 60)
		return t('timerMinutes', { count: Math.floor(seconds / 60) })
	return t('timerSeconds', { count: seconds })
}

/** Alert only on a running timer's transition to its retained zero state. */
export const useTimerNotifications = () => {
	const t = useTranslations('cooking')
	useEffect(() => {
		let previous = useCookingStore.getState()
		let scope = timerScope(previous)
		const milestones = new Map<string, Set<number>>()

		const unsubscribeAuth = useAuthStore.subscribe(() => {
			const state = useCookingStore.getState()
			const nextScope = timerScope(state)
			if (scope !== nextScope) {
				if (nextScope) {
					state.localTimers.forEach((timer, stepNumber) => {
						remember(
							inheritedTimers,
							JSON.stringify([nextScope, stepNumber, timer.startedAt]),
						)
					})
				}
				previous = state
				scope = nextScope
				milestones.clear()
			}
		})

		const unsubscribeCooking = useCookingStore.subscribe(state => {
			const before = previous
			const oldScope = scope
			const nextScope = timerScope(state)
			previous = state
			scope = nextScope

			// Restoring a session and its timers establishes a new baseline.
			if (
				!nextScope ||
				oldScope !== nextScope ||
				(before.session !== state.session &&
					before.localTimers !== state.localTimers)
			) {
				milestones.clear()
				if (nextScope && oldScope !== nextScope) {
					state.localTimers.forEach((timer, stepNumber) => {
						if (
							before.localTimers.get(stepNumber)?.startedAt === timer.startedAt
						) {
							remember(
								inheritedTimers,
								JSON.stringify([nextScope, stepNumber, timer.startedAt]),
							)
						}
					})
				}
				return
			}

			const { recipe, session, localTimers } = state
			if (!recipe || !session) return
			const runningKeys = new Set<string>()
			localTimers.forEach((timer, stepNumber) => {
				const key = JSON.stringify([nextScope, stepNumber, timer.startedAt])
				if (timer.remaining > 0) runningKeys.add(key)
				if (inheritedTimers.has(key)) return
				const prior = before.localTimers.get(stepNumber)
				if (
					!prior ||
					prior.startedAt !== timer.startedAt ||
					!Number.isFinite(timer.startedAt) ||
					prior.remaining <= 0
				)
					return

				const stepTitle =
					recipe.steps?.[stepNumber - 1]?.title ||
					t('stepFallback', { number: stepNumber })

				if (timer.remaining === 0 && remember(completedTimers, key)) {
					const ownerId = useAuthStore.getState().user?.userId
					if (state.isInRoom && state.roomCode && ownerId) {
						window.dispatchEvent(
							new CustomEvent<CookingTimerCompleted>(
								COOKING_TIMER_COMPLETED_EVENT,
								{
									detail: {
										ownerId,
										sessionId: session.sessionId,
										roomCode: state.roomCode,
										stepNumber,
									},
								},
							),
						)
					}
					toast.success(t('timerComplete'), {
						description: t('timerStepReady', { step: stepTitle }),
						duration: 8000,
					})
					if (isTimerChimeEnabled()) playTimerCompleteForStep(stepNumber)
					if (isTTSSupported()) {
						void getKitchenAudioCoordinator().speak({
							channel: 'timer-critical',
							dedupeKey: `timer-complete:${session.sessionId}:${stepNumber}:${timer.startedAt}`,
							text: t('timerStepDone', { step: stepTitle }),
							interruption: 'interrupt',
						})
					}
					if (typeof navigator !== 'undefined' && navigator.vibrate) {
						navigator.vibrate([200, 100, 200])
					}
					if (typeof document !== 'undefined' && document.hidden) {
						void showTimerNotification(stepTitle)
					}
				}

				if (timer.remaining <= 0 || !isTTSSupported()) return
				const announced = milestones.get(key) ?? new Set<number>()
				milestones.set(key, announced)
				for (const milestone of MILESTONES) {
					if (
						prior.remaining > milestone &&
						timer.remaining <= milestone &&
						!announced.has(milestone)
					) {
						announced.add(milestone)
						void getKitchenAudioCoordinator().speak({
							channel: 'timer-milestone',
							dedupeKey: `timer-milestone:${session.sessionId}:${stepNumber}:${timer.startedAt}:${milestone}`,
							text: t('timerMilestone', {
								step: stepTitle,
								time: formatTimeRemaining(milestone, t),
							}),
							interruption: 'queue',
						})
						break
					}
				}
			})
			for (const key of milestones.keys()) {
				if (!runningKeys.has(key)) milestones.delete(key)
			}
		})
		return () => {
			unsubscribeCooking()
			unsubscribeAuth()
		}
	}, [t])
}
