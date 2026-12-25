import { useCallback, useEffect, useRef } from 'react'
import { useAuthStore } from '@/store/authStore'
import {
	recoveryContentForLocale,
	recoveryLocaleKey,
	useCookingStore,
	type RecoveryOverlayContent,
} from '@/store/cookingStore'
import {
	parseRecoveryProposal,
	recoverySessionFacts,
	validRecoveryContext,
	type RecoveryProposal,
} from '@/lib/cooking/step-recovery'
import { saveCookingRecoveryDecision } from '@/services/cookingSession'
import {
	identifyChoice,
	replayChoice,
	recoveryRecipeRevision,
} from '@/lib/cooking/session-recovery'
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

type LocalizedProposals = Partial<Record<string, RecoveryProposal>>

const proposalContent = (
	proposal: RecoveryProposal,
	currentIndex: number,
): Overlay => ({
	instructions: Object.fromEntries(
		proposal.steps.map(step => [step.step_index, step.instruction]),
	),
	cues: { [currentIndex]: proposal.immediate },
})

const mergeContent = (base: Overlay, addition: Overlay): Overlay => ({
	instructions: { ...base.instructions, ...addition.instructions },
	cues: { ...base.cues, ...addition.cues },
})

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
			])
		: null
	const applied = useCookingStore(state => state.recoveryOverlay)
	const savedDecision = useCookingStore(
		state => state.session?.recoveryDecision,
	)
	const recipe = useCookingStore(state => state.recipe)
	const savedRevision = useCookingStore(
		state => state.session?.recoveryRevision,
	)
	useEffect(() => {
		if (
			!scope ||
			applied ||
			!savedDecision ||
			!recipe ||
			recipe.id !== recipeId ||
			savedDecision.decisionRevision !== savedRevision ||
			!savedRevision ||
			appliedSwaps.length ||
			!crypto.subtle
		)
			return
		let cancelled = false
		const context = {
			currentIndex,
			steps,
			ingredients,
			allergenFlags,
			protectedIndices,
		}
		const en = replayChoice({ ...context, locale: 'en' }, savedDecision)
		const vi = replayChoice({ ...context, locale: 'vi' }, savedDecision)
		if (!en || !vi) return
		void recoveryRecipeRevision(recipe)
			.then(hash => {
				const state = useCookingStore.getState()
				const auth = useAuthStore.getState()
				if (
					cancelled ||
					hash !== savedDecision.recipeRevision ||
					state.recipe !== recipe ||
					state.session?.recoveryDecision !== savedDecision ||
					state.session.sessionId !== sessionId ||
					state.session.recipeId !== recipeId ||
					state.sessionOwnerId !== ownerId ||
					!auth.isAuthenticated ||
					auth.isLoggingOut ||
					auth.user?.userId !== ownerId ||
					auth.user?.allergenFlags?.length ||
					state.isPreviewMode ||
					state.recoveryOverlay
				)
					return
				const origin = savedDecision.currentStep - 1
				const locales = {
					en: proposalContent(en, origin),
					vi: proposalContent(vi, origin),
				}
				useCookingStore.setState({
					recoveryOverlay: {
						scope,
						overlay: locales.en,
						locales,
						history: [{ overlay: { instructions: {}, cues: {} }, locales: {} }],
					},
				})
			})
			.catch(() => undefined)
		return () => {
			cancelled = true
		}
	}, [
		scope,
		applied,
		savedDecision,
		savedRevision,
		recipe,
		recipeId,
		sessionId,
		ownerId,
		steps,
		ingredients,
		allergenFlags,
		protectedIndices,
		currentIndex,
		appliedSwaps,
	])
	useEffect(() => {
		if (applied && applied.scope !== scope)
			useCookingStore.getState().clearRecoveryOverlay()
	}, [applied, scope])
	const overlay: Overlay =
		applied?.scope === scope
			? (recoveryContentForLocale(applied, locale) ?? applied.overlay)
			: { instructions: {}, cues: {} }
	const { instructions, cues } = overlay
	const revision = JSON.stringify(overlay)
	const live = useRef({ scope, currentIndex, revision, active, locale })
	live.current = { scope, currentIndex, revision, active, locale }
	const isCurrent = useCallback(() => {
		const state = useCookingStore.getState()
		const auth = useAuthStore.getState()
		return (
			!!scope &&
			active &&
			live.current.active &&
			live.current.scope === scope &&
			live.current.locale === locale &&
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
		locale,
	])
	const onApply = async (
		proposal: RecoveryProposal,
		localizedProposals?: LocalizedProposals,
		confirmedAvailable: string[] = [],
	): Promise<boolean> => {
		if (!scope || !isCurrent()) return false
		const parsed = parseRecoveryProposal(
			{ status: 'proposed', proposal },
			currentIndex,
			steps.length,
			protectedIndices,
		)
		if (!parsed || parsed === 'abstain') return false
		if (savedDecision || !sessionId || !recipe) return false
		const match =
			!applied && !appliedSwaps.length && /^[a-f0-9]{24}$/i.test(sessionId)
				? identifyChoice(
						{
							currentIndex,
							steps,
							ingredients,
							allergenFlags,
							protectedIndices,
							confirmedAvailable,
						},
						parsed,
					)
				: null
		if (match) {
			const expected = savedRevision ?? 0
			const operationId = crypto.randomUUID()
			const recipeRevision = await recoveryRecipeRevision(recipe).catch(
				() => null,
			)
			if (
				!recipeRevision ||
				!isCurrent() ||
				useCookingStore.getState().recipe !== recipe
			)
				return false
			const saved = await saveCookingRecoveryDecision(sessionId, {
				...match.choice,
				operationId,
				recipeRevision,
				expectedDecisionRevision: expected,
			})
			const data = saved.data
			const state = useCookingStore.getState()
			if (
				!saved.success ||
				!data ||
				data.operationId !== operationId ||
				data.decisionRevision !== expected + 1 ||
				data.recipeRevision !== recipeRevision ||
				data.currentStep !== match.choice.currentStep ||
				data.intent !== match.choice.intent ||
				JSON.stringify(data.supplyIndexes) !==
					JSON.stringify(match.choice.supplyIndexes) ||
				JSON.stringify(data.supplyQualifiers) !==
					JSON.stringify(match.choice.supplyQualifiers) ||
				!state.session ||
				state.session.sessionId !== sessionId ||
				state.sessionOwnerId !== ownerId ||
				state.session.status !== 'in_progress' ||
				state.recipe !== recipe ||
				(state.session.recoveryRevision ?? 0) !== expected ||
				useAuthStore.getState().user?.userId !== ownerId ||
				useAuthStore.getState().isLoggingOut
			)
				return false
			useCookingStore.setState({
				session: {
					...state.session,
					recoveryDecision: data,
					recoveryRevision: data.decisionRevision,
				},
			})
			if (!isCurrent()) return true
			localizedProposals = match.variants
		}
		const previous = useCookingStore.getState().recoveryOverlay
		const prior =
			previous?.scope === scope
				? previous.overlay
				: { instructions: {}, cues: {} }
		const priorLocales =
			previous?.scope === scope ? (previous.locales ?? {}) : {}
		const currentContent = proposalContent(parsed, currentIndex)
		const nextLocales: Record<string, RecoveryOverlayContent> = {
			...priorLocales,
		}
		for (const [variantLocale, variantProposal] of Object.entries(
			localizedProposals ?? {},
		)) {
			const parsedVariant = parseRecoveryProposal(
				{ status: 'proposed', proposal: variantProposal },
				currentIndex,
				steps.length,
				protectedIndices,
			)
			if (parsedVariant && parsedVariant !== 'abstain') {
				const variantKey = recoveryLocaleKey(variantLocale)
				nextLocales[variantKey] = mergeContent(
					priorLocales[variantKey] ?? { instructions: {}, cues: {} },
					proposalContent(parsedVariant, currentIndex),
				)
			}
		}
		const localeKey = recoveryLocaleKey(locale)
		nextLocales[localeKey] = mergeContent(
			nextLocales[localeKey] ?? { instructions: {}, cues: {} },
			currentContent,
		)
		useCookingStore.setState({
			recoveryOverlay: {
				scope,
				history: [
					...(previous?.scope === scope ? previous.history : []),
					{ overlay: prior, locales: priorLocales },
				],
				overlay: mergeContent(prior, currentContent),
				locales: nextLocales,
			},
		})
		return true
	}
	const onRevert = () => {
		if (!isCurrent()) return
		const previous = useCookingStore.getState().recoveryOverlay
		if (savedDecision) {
			void useCookingStore.getState().undoSavedRecovery()
			return
		}
		useCookingStore.setState(() => {
			if (!previous || previous.scope !== scope || !previous.history.length)
				return { recoveryOverlay: null }
			const history = previous.history.slice(0, -1)
			return {
				recoveryOverlay: history.length
					? {
							...previous,
							overlay: previous.history[previous.history.length - 1].overlay,
							locales:
								previous.history[previous.history.length - 1].locales ?? {},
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
		canRequest: valid && active && !savedDecision,
		hasRecovery: Object.keys(cues).length > 0,
	}
}
