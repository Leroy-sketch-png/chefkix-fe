import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import {
	parseRecoveryProposal,
	type RecoveryProposal,
} from '@/lib/cooking/step-recovery'
import type { CookStepRecoveryRequest } from '@/services/ai'

type Options = {
	enabled: boolean
	ownerId: string | null
	sessionId?: string
	recipeId?: string
	currentIndex: number
	steps: CookStepRecoveryRequest['steps']
	ingredients: string[]
	allergenFlags: string[]
	protectedIndices: ReadonlySet<number>
	locale: string
}

export function useCookStepRecovery(options: Options) {
	const {
		enabled,
		ownerId,
		sessionId,
		recipeId,
		currentIndex,
		steps,
		ingredients,
		allergenFlags,
		protectedIndices,
		locale,
	} = options
	const valid =
		enabled &&
		!!ownerId &&
		!!sessionId &&
		!!recipeId &&
		currentIndex >= 0 &&
		currentIndex < steps.length &&
		steps.every(
			(step, index) => step.step_index === index && !!step.instruction.trim(),
		)
	const scope = valid
		? JSON.stringify([
				ownerId,
				sessionId,
				recipeId,
				steps,
				ingredients,
				allergenFlags,
				[...protectedIndices],
				locale,
			])
		: null
	const live = useRef({ scope, currentIndex })
	live.current = { scope, currentIndex }
	const [applied, setApplied] = useState<{
		scope: string
		instructions: Record<number, string>
	} | null>(null)
	useEffect(() => {
		setApplied(null)
	}, [scope])
	const isCurrent = useCallback(() => {
		const state = useCookingStore.getState()
		const auth = useAuthStore.getState()
		return (
			!!scope &&
			live.current.scope === scope &&
			live.current.currentIndex === currentIndex &&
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
	}, [scope, currentIndex, ownerId, sessionId, recipeId, allergenFlags])
	const instructions = applied?.scope === scope ? applied.instructions : {}
	const onApply = (proposal: RecoveryProposal) => {
		if (!scope || !isCurrent()) return false
		const parsed = parseRecoveryProposal(
			{ status: 'proposed', proposal },
			currentIndex,
			steps.length,
			protectedIndices,
		)
		if (!parsed || parsed === 'abstain') return false
		setApplied(previous => ({
			scope,
			instructions: {
				...(previous?.scope === scope ? previous.instructions : {}),
				...Object.fromEntries(
					parsed.steps.map(step => [step.step_index, step.instruction]),
				),
			},
		}))
		return true
	}
	const onRevert = () => {
		if (isCurrent()) setApplied(null)
	}
	const request: Omit<CookStepRecoveryRequest, 'mistake'> | null = valid
		? {
				recipe_id: recipeId!,
				session_id: sessionId!,
				current_step_index: currentIndex,
				steps: steps.map(step => ({
					...step,
					instruction: instructions[step.step_index] ?? step.instruction,
				})),
				ingredients,
				confirmed_available: [],
				allergen_flags: allergenFlags,
				dietary_restrictions: [],
			}
		: null
	return {
		scope,
		request,
		instructions,
		isCurrent,
		onApply,
		onRevert,
		canRequest: currentIndex < steps.length - 1,
		hasRecovery: Object.keys(instructions).length > 0,
	}
}
