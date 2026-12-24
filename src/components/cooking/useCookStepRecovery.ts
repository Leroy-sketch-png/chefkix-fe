import { useCallback, useEffect, useRef } from 'react'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import {
	parseRecoveryProposal,
	recoverySessionFacts,
	validRecoveryContext,
	type RecoveryProposal,
} from '@/lib/cooking/step-recovery'
import type { CookStepRecoveryRequest } from '@/services/ai'

type Options = {
	enabled: boolean
	active: boolean
	ownerId: string | null
	sessionId?: string
	recipeId?: string
	currentIndex: number
	steps: CookStepRecoveryRequest['steps']
	ingredients: string[]
	allergenFlags: string[]
	appliedSwaps: string[]
	protectedIndices: ReadonlySet<number>
	locale: string
}

type Overlay = {
	instructions: Record<number, string>
	cues: Record<number, string>
}

export function useCookStepRecovery(options: Options) {
	const {
		enabled,
		active,
		ownerId,
		sessionId,
		recipeId,
		currentIndex,
		steps,
		ingredients,
		allergenFlags,
		appliedSwaps,
		protectedIndices,
		locale,
	} = options
	const valid =
		enabled &&
		!!ownerId &&
		!!sessionId &&
		!!recipeId &&
		validRecoveryContext({
			recipeId,
			sessionId,
			currentIndex,
			steps,
			ingredients,
			allergenFlags,
		}) &&
		appliedSwaps.length <= 40 &&
		appliedSwaps.every(swap => !!swap.trim() && swap.length <= 1200)
	const scope = valid
		? JSON.stringify([
				ownerId,
				sessionId,
				recipeId,
				steps,
				ingredients,
				allergenFlags,
				appliedSwaps,
				[...protectedIndices],
				locale,
			])
		: null
	const applied = useCookingStore(state => state.recoveryOverlay)
	useEffect(() => {
		if (applied && applied.scope !== scope)
			useCookingStore.getState().clearRecoveryOverlay()
	}, [applied, scope])
	const overlay: Overlay =
		applied?.scope === scope ? applied.overlay : { instructions: {}, cues: {} }
	const { instructions, cues } = overlay
	const revision = JSON.stringify(overlay)
	const live = useRef({ scope, currentIndex, revision, active })
	live.current = { scope, currentIndex, revision, active }
	const isCurrent = useCallback(() => {
		const state = useCookingStore.getState()
		const auth = useAuthStore.getState()
		return (
			!!scope &&
			active &&
			live.current.active &&
			live.current.scope === scope &&
			live.current.currentIndex === currentIndex &&
			live.current.revision === revision &&
			auth.user?.userId === ownerId &&
			JSON.stringify(auth.user?.allergenFlags ?? []) ===
				JSON.stringify(allergenFlags) &&
			state.sessionOwnerId === ownerId &&
			state.session?.sessionId === sessionId &&
			state.recipe?.id === recipeId &&
			state.session?.currentStep === currentIndex + 1 &&
			state.session.status === 'in_progress' &&
			!state.isPreviewMode
		)
	}, [
		scope,
		currentIndex,
		revision,
		active,
		ownerId,
		sessionId,
		recipeId,
		allergenFlags,
	])
	const onApply = (proposal: RecoveryProposal) => {
		if (!scope || !isCurrent()) return false
		const parsed = parseRecoveryProposal(
			{ status: 'proposed', proposal },
			currentIndex,
			steps.length,
			protectedIndices,
		)
		if (!parsed || parsed === 'abstain') return false
		const previous = useCookingStore.getState().recoveryOverlay
		const prior =
			previous?.scope === scope
				? previous.overlay
				: { instructions: {}, cues: {} }
		useCookingStore.setState({
			recoveryOverlay: {
				scope,
				history: [
					...(previous?.scope === scope ? previous.history : []),
					prior,
				],
				overlay: {
					instructions: {
						...prior.instructions,
						...Object.fromEntries(
							parsed.steps.map(step => [step.step_index, step.instruction]),
						),
					},
					cues: { ...prior.cues, [currentIndex]: parsed.immediate },
				},
			},
		})
		return true
	}
	const onRevert = () => {
		if (!isCurrent()) return
		const previous = useCookingStore.getState().recoveryOverlay
		useCookingStore.setState(() => {
			if (!previous || previous.scope !== scope || !previous.history.length)
				return { recoveryOverlay: null }
			const history = previous.history.slice(0, -1)
			return {
				recoveryOverlay: history.length
					? {
							...previous,
							overlay: previous.history[previous.history.length - 1],
							history,
						}
					: null,
			}
		})
	}
	const request: Omit<CookStepRecoveryRequest, 'mistake'> | null = valid
		? {
				recipe_id: recipeId!,
				session_id: sessionId!,
				current_step_index: currentIndex,
				steps: steps.map(step => ({
					...step,
					// A recovery cue is a local, current-step display only. Never
					// rewrite the current or completed source instruction sent to
					// another planner; only accepted future edits are serialized.
					instruction: instructions[step.step_index] ?? step.instruction,
				})),
				ingredients,
				confirmed_available: [],
				allergen_flags: allergenFlags,
				dietary_restrictions: [],
				applied_swaps: appliedSwaps,
			}
		: null
	// Time and completed steps are request facts, not identity. Countdown ticks or
	// completing an earlier step must not invalidate an accepted or pending cue.
	const snapshotRequest = () => {
		if (
			!request ||
			!isCurrent() ||
			request.steps.some(step => step.instruction.length > 1200)
		)
			return null
		const state = useCookingStore.getState()
		return {
			...request,
			...recoverySessionFacts(
				state.session?.completedSteps,
				currentIndex,
				state.localTimers.get(currentIndex + 1)?.remaining,
			),
		}
	}
	return {
		scope,
		request,
		instructions,
		cues,
		snapshotRequest,
		isCurrent,
		onApply,
		onRevert,
		canRequest: valid && active,
		hasRecovery: Object.keys(cues).length > 0,
	}
}
