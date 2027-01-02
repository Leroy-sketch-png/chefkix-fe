import {
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react'
import {
	discardPending,
	isPendingUndo,
	RETRY_RECOVERY_EVENT,
	type PendingUndo,
	matchesSave,
	pendingSnapshot,
	readPending,
	stagePending,
	subscribePending,
} from '@/lib/cooking/pending-recovery'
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
import {
	getCurrentSession,
	getReviewedRecoveryOffer,
	undoCookingRecoveryDecision,
	saveCookingRecoveryDecision,
	type CookingRecoveryDecisionRequest,
	type CookingRecoveryDecision,
	type ReviewedRecoveryOffer,
} from '@/services/cookingSession'
import {
	identifyChoice,
	replayChoice,
	recoveryRecipeRevision,
} from '@/lib/cooking/session-recovery'
import type { CookStepRecoveryRequest } from '@/services/ai'
import { useRecoveryProfile } from './useRecoveryProfile'
import {
	reviewedDressingReport,
	reviewedRecoveryVariants,
} from '@/lib/cooking/reviewed-recovery-technique'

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
	const { profile, isVerified, verifyFresh } = useRecoveryProfile(
		enabled && active,
		ownerId,
	)
	const flagKey = (value: string) => value.trim().toLowerCase()
	const knownFlags = new Set(allergenFlags.map(flagKey))
	const profileAllowed = Boolean(
		profile &&
			!profile.dietary.length &&
			profile.allergies.every(flag => knownFlags.has(flagKey(flag))),
	)
	const profileCurrent = () => profileAllowed && isVerified()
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
	const techniqueContextClean = (
		state: ReturnType<typeof useCookingStore.getState>,
	) =>
		!state.isInRoom &&
		!state.isPreviewMode &&
		!state.recoveryOverlay &&
		!state.cookChoiceNotes.some(
			note => note.sessionId === sessionId && note.recipeId === recipeId,
		) &&
		!(state.pendingCookChoice && state.pendingCookChoice.recipeId === recipeId)
	const techniqueClean = useCookingStore(techniqueContextClean)
	const techniqueEligible = Boolean(
		scope &&
			profileAllowed &&
			isVerified() &&
			allergenFlags.length &&
			techniqueClean &&
			!appliedSwaps.length &&
			!protectedIndices.size,
	)
	const [techniqueProof, setTechniqueProof] = useState<{
		scope: string
		profile: typeof profile
		decision: CookingRecoveryDecision
		variants: Record<'en' | 'vi', RecoveryProposal>
	} | null>(null)
	const techniquePreview = useRef<{
		scope: string
		profile: typeof profile
		offer: ReviewedRecoveryOffer
		proposal: RecoveryProposal
	} | null>(null)
	const sessionStep = useCookingStore(state => state.session?.currentStep)
	const techniqueOriginCompleted = useCookingStore(
		state =>
			!!savedDecision &&
			Boolean(
				state.session?.completedSteps?.includes(savedDecision.currentStep),
			),
	)
	const techniqueFutureCompleted = useCookingStore(
		state =>
			!!savedDecision &&
			Boolean(
				state.session?.completedSteps?.includes(savedDecision.currentStep + 1),
			),
	)
	useEffect(() => {
		if (
			!techniqueEligible ||
			!scope ||
			!sessionId ||
			!recipe ||
			!savedDecision ||
			savedDecision.intent !== 're_emulsify_dressing' ||
			savedDecision.decisionRevision !== savedRevision
		)
			return
		let cancelled = false
		void Promise.all([
			getReviewedRecoveryOffer(sessionId),
			recoveryRecipeRevision(recipe),
		])
			.then(([offer, hash]) => {
				const state = useCookingStore.getState()
				if (
					cancelled ||
					!isVerified() ||
					!offer ||
					hash !== offer.recipeRevision ||
					hash !== savedDecision.recipeRevision ||
					!savedDecision.profileRevision ||
					offer.profileRevision !== savedDecision.profileRevision ||
					offer.currentStep !== savedDecision.currentStep ||
					state.isInRoom ||
					state.isPreviewMode ||
					state.sessionOwnerId !== ownerId ||
					state.session?.sessionId !== sessionId ||
					state.recipe !== recipe ||
					state.session.recoveryDecision !== savedDecision
				)
					return
				const variants = reviewedRecoveryVariants(recipe, offer)
				if (variants)
					setTechniqueProof({
						scope,
						profile,
						decision: savedDecision,
						variants,
					})
			})
			.catch(() => undefined)
		return () => {
			cancelled = true
		}
	}, [
		techniqueEligible,
		scope,
		profile,
		recipe,
		savedDecision,
		savedRevision,
		sessionId,
		ownerId,
		isVerified,
		sessionStep,
	])
	useEffect(() => {
		if (
			!scope ||
			!profileAllowed ||
			!isVerified() ||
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
					!isVerified() ||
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
		profileAllowed,
		isVerified,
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
	const techniqueLocale = recoveryLocaleKey(locale) === 'vi' ? 'vi' : 'en'
	const activeTechnique =
		techniqueEligible &&
		!techniqueFutureCompleted &&
		techniqueProof?.scope === scope &&
		techniqueProof.profile === profile &&
		techniqueProof.decision === savedDecision &&
		(sessionStep === savedDecision?.currentStep ||
			sessionStep === (savedDecision?.currentStep ?? -1) + 1)
	const techniqueProposal = activeTechnique
		? techniqueProof.variants[techniqueLocale]
		: null
	const overlay: Overlay =
		techniqueProposal && savedDecision
			? techniqueOriginCompleted
				? {
						instructions: Object.fromEntries(
							techniqueProposal.steps
								.filter(step => step.step_index > savedDecision.currentStep - 1)
								.map(step => [step.step_index, step.instruction]),
						),
						cues: {},
					}
				: proposalContent(techniqueProposal, savedDecision.currentStep - 1)
			: applied?.scope === scope && profileAllowed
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
			auth.isAuthenticated &&
			!auth.isLoggingOut &&
			auth.user?.userId === ownerId &&
			JSON.stringify(auth.user?.allergenFlags ?? []) ===
				JSON.stringify(allergenFlags) &&
			state.sessionOwnerId === ownerId &&
			state.session?.sessionId === sessionId &&
			state.session.recipeId === recipeId &&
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
	const pending = useSyncExternalStore(
		subscribePending,
		pendingSnapshot,
		() => null,
	)
	const [rejected, setRejected] = useState(false)
	const undoPending = isPendingUndo(pending)
	const busy = useRef(false)
	const reconnectDuringApply = useRef(false)
	const reconnectDuringUndo = useRef(false)
	const inProgress = useCookingStore(
		state => state.session?.status === 'in_progress',
	)
	const currentCompleted = useCookingStore(state =>
		Boolean(state.session?.completedSteps?.includes(currentIndex + 1)),
	)
	const canEditCurrent = () => {
		const { session } = useCookingStore.getState()
		return Boolean(
			session?.currentStep === currentIndex + 1 &&
				!session.completedSteps?.includes(currentIndex + 1),
		)
	}
	const eligible =
		!!scope &&
		!!recipe &&
		(undoPending ||
			(!appliedSwaps.length && !protectedIndices.size && !allergenFlags.length))
	const currentScope = useRef(scope)
	currentScope.current = scope
	const ownsPending = (raw: string) => {
		const state = useCookingStore.getState()
		const auth = useAuthStore.getState()
		return (
			pendingSnapshot() === raw &&
			eligible &&
			(undoPending || profileCurrent()) &&
			currentScope.current === scope &&
			auth.isAuthenticated &&
			!auth.isLoggingOut &&
			auth.user?.userId === ownerId &&
			(undoPending || !auth.user?.allergenFlags?.length) &&
			!state.isPreviewMode &&
			state.sessionOwnerId === ownerId &&
			state.session?.sessionId === sessionId &&
			state.session?.recipeId === recipeId &&
			state.session?.status === 'in_progress' &&
			state.recipe?.id === recipeId
		)
	}
	const rejectPending = (raw: string) => {
		if (pendingSnapshot() !== raw) return
		discardPending(raw)
		setRejected(true)
	}
	const acknowledge = (
		raw: string,
		request: CookingRecoveryDecisionRequest,
		data: CookingRecoveryDecision,
	) => {
		if (!ownsPending(raw) || !matchesSave(request, data)) return false
		const { session } = useCookingStore.getState()
		if (!session) return false
		if (
			(session.recoveryRevision ?? 0) === request.expectedDecisionRevision &&
			!session.recoveryDecision
		) {
			useCookingStore.setState({
				session: {
					...session,
					recoveryDecision: data,
					recoveryRevision: data.decisionRevision,
				},
			})
		} else if (
			!matchesSave(request, session.recoveryDecision) ||
			session.recoveryRevision !== data.decisionRevision
		) {
			rejectPending(raw)
			return false
		}
		discardPending(raw)
		return true
	}
	const sendPending = async (
		raw: string,
		request: CookingRecoveryDecisionRequest,
	) => {
		const { session } = useCookingStore.getState()
		if (
			!sessionId ||
			!ownsPending(raw) ||
			session?.currentStep !== request.currentStep ||
			session.recoveryDecision ||
			(session.recoveryRevision ?? 0) !== request.expectedDecisionRevision ||
			session.completedSteps?.includes(request.currentStep)
		)
			return false
		const saved = await saveCookingRecoveryDecision(sessionId, request)
		if (saved.success && saved.data)
			return acknowledge(raw, request, saved.data)
		const status = saved.statusCode ?? 0
		if (status >= 400 && status < 500 && ![408, 425, 429].includes(status))
			rejectPending(raw)
		return false
	}
	// Undo may have committed before the connection dropped. Only retry
	// against the same decision; never move the expected revision forward.
	const reconcileUndo = async (raw: string, request: PendingUndo) => {
		if (!sessionId) return
		const { expectedDecisionRevision: expected, operationId, undoOf } = request
		const publish = (
			revision: number,
			decision: CookingRecoveryDecision | null,
		) => {
			const { session } = useCookingStore.getState()
			if (!session || !ownsPending(raw)) return
			if ((session.recoveryRevision ?? 0) <= revision) {
				useCookingStore.setState({
					session: {
						...session,
						recoveryRevision: revision,
						recoveryDecision: decision,
					},
					recoveryOverlay: null,
				})
			}
			discardPending(raw)
		}
		const check = async () => {
			const response = await getCurrentSession()
			if (!ownsPending(raw)) return false
			if (!response.success) {
				if ([401, 403, 404, 410].includes(response.statusCode ?? 0))
					rejectPending(raw)
				return false
			}
			const server = response.data
			if (
				!server ||
				server.sessionId !== sessionId ||
				server.recipeId !== recipeId ||
				server.status !== 'in_progress'
			) {
				rejectPending(raw)
				return false
			}
			const revision = server.recoveryRevision ?? 0
			const decision = server.recoveryDecision
			if (
				Number.isSafeInteger(revision) &&
				revision > expected &&
				(!decision || decision.decisionRevision === revision)
			) {
				publish(revision, decision ?? null)
				return false
			}
			const local = useCookingStore.getState().session
			if (
				revision !== expected ||
				decision?.operationId !== undoOf ||
				decision.decisionRevision !== expected ||
				local?.recoveryRevision !== expected ||
				local.recoveryDecision?.operationId !== undoOf ||
				local.recoveryDecision.recipeRevision !== decision.recipeRevision
			) {
				rejectPending(raw)
				return false
			}
			return true
		}
		if (!(await check()) || !ownsPending(raw)) return
		const response = await undoCookingRecoveryDecision(sessionId, {
			operationId,
			expectedDecisionRevision: expected,
		})
		if (!ownsPending(raw)) return
		if (response.success) {
			publish(expected + 1, null)
			return
		}
		const status = response.statusCode ?? 0
		if (status === 409) {
			if (await check()) rejectPending(raw)
		} else if (
			status >= 400 &&
			status < 500 &&
			![408, 425, 429].includes(status)
		)
			rejectPending(raw)
	}
	// A lost ACK is indistinguishable from a lost request until the current
	// session is read. Never re-plan, or rebase an old operation after undo.
	const retryPending = async () => {
		const raw = pendingSnapshot()
		if (
			!raw ||
			busy.current ||
			!ownerId ||
			!sessionId ||
			!recipe ||
			!ownsPending(raw)
		)
			return
		busy.current = true
		try {
			const request = await readPending(raw, ownerId, sessionId)
			if (!ownsPending(raw)) return
			if (!request) return rejectPending(raw)
			if ('undoOf' in request) {
				await reconcileUndo(raw, request)
				return
			}
			const response = await getCurrentSession()
			if (!ownsPending(raw)) return
			if (!response.success) {
				if ([401, 403, 404, 410].includes(response.statusCode ?? 0))
					rejectPending(raw)
				return
			}
			const server = response.data
			if (
				!server ||
				server.sessionId !== sessionId ||
				server.recipeId !== recipeId ||
				server.status !== 'in_progress'
			)
				return rejectPending(raw)
			if (
				server.recoveryDecision &&
				matchesSave(request, server.recoveryDecision) &&
				server.recoveryRevision === server.recoveryDecision.decisionRevision
			) {
				acknowledge(raw, request, server.recoveryDecision)
				return
			}
			if (
				server.recoveryDecision ||
				(server.recoveryRevision ?? 0) !== request.expectedDecisionRevision ||
				server.currentStep !== request.currentStep ||
				server.completedSteps?.includes(request.currentStep) ||
				useCookingStore.getState().session?.currentStep !== request.currentStep
			)
				return rejectPending(raw)
			// Reconcile the server first: a completed step may contain an already
			// committed decision whose ACK was lost. Never resend onto that step.
			if (
				!canEditCurrent() ||
				!replayChoice(
					{ currentIndex, steps, ingredients, allergenFlags, protectedIndices },
					request,
				) ||
				(await recoveryRecipeRevision(recipe)) !== request.recipeRevision
			)
				return rejectPending(raw)
			if (!ownsPending(raw)) return
			await sendPending(raw, request)
		} finally {
			busy.current = false
			if (reconnectDuringUndo.current) {
				reconnectDuringUndo.current = false
				void retryRef.current()
			}
			if (reconnectDuringApply.current) {
				reconnectDuringApply.current = false
				void retryRef.current()
			}
		}
	}
	const retryRef = useRef(retryPending)
	retryRef.current = retryPending
	useEffect(() => {
		if (!eligible || !inProgress) return
		const retry = () => {
			if (busy.current && isPendingUndo(pendingSnapshot()))
				reconnectDuringUndo.current = true
			else if (busy.current) reconnectDuringApply.current = true
			void retryRef.current()
		}
		retry()
		window.addEventListener('online', retry)
		window.addEventListener(RETRY_RECOVERY_EVENT, retry)
		return () => {
			window.removeEventListener('online', retry)
			window.removeEventListener(RETRY_RECOVERY_EVENT, retry)
		}
	}, [eligible, scope, undoPending, inProgress, currentCompleted])
	const onApply = async (
		proposal: RecoveryProposal,
		localizedProposals?: LocalizedProposals,
		confirmedAvailable: string[] = [],
	): Promise<boolean> => {
		if (
			!scope ||
			!isCurrent() ||
			!canEditCurrent() ||
			!profileCurrent() ||
			busy.current ||
			pendingSnapshot()
		)
			return false
		if (
			!(await verifyFresh()) ||
			!isCurrent() ||
			!canEditCurrent() ||
			!profileCurrent()
		)
			return false
		const preview = techniquePreview.current
		if (preview?.proposal === proposal) {
			techniquePreview.current = null
			if (
				!techniqueEligible ||
				preview.scope !== scope ||
				preview.profile !== profile ||
				confirmedAvailable.length ||
				!sessionId ||
				!recipe ||
				!ownerId ||
				savedDecision ||
				preview.offer.currentStep !== currentIndex + 1 ||
				!techniqueContextClean(useCookingStore.getState())
			)
				return false
			const request: CookingRecoveryDecisionRequest = {
				intent: preview.offer.intent,
				recipeRevision: preview.offer.recipeRevision,
				profileRevision: preview.offer.profileRevision,
				currentStep: preview.offer.currentStep,
				operationId: crypto.randomUUID(),
				expectedDecisionRevision: savedRevision ?? 0,
				supplyIndexes: [],
				supplyQualifiers: [],
			}
			busy.current = true
			try {
				const response = await saveCookingRecoveryDecision(sessionId, request)
				const state = useCookingStore.getState()
				const data = response.data
				if (
					!response.success ||
					!data ||
					!matchesSave(request, data) ||
					!isCurrent() ||
					!profileCurrent() ||
					!techniqueContextClean(state) ||
					state.recipe !== recipe ||
					!state.session ||
					state.session.recoveryDecision ||
					(state.session.recoveryRevision ?? 0) !==
						request.expectedDecisionRevision
				)
					return false
				useCookingStore.setState({
					session: {
						...state.session,
						recoveryDecision: data,
						recoveryRevision: data.decisionRevision,
					},
				})
				return true
			} finally {
				busy.current = false
			}
		}
		setRejected(false)
		const parsed = parseRecoveryProposal(
			{ status: 'proposed', proposal },
			currentIndex,
			steps.length,
			protectedIndices,
		)
		if (!parsed || parsed === 'abstain') return false
		if (
			savedDecision ||
			!sessionId ||
			!recipe ||
			useCookingStore.getState().session?.recoveryDecision ||
			(useCookingStore.getState().session?.recoveryRevision ?? 0) !==
				(savedRevision ?? 0)
		)
			return false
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
		// Applied guidance on a real session must be replayable from the saved
		// decision. Even a current-only local overlay disappears on refresh.
		if (!match && /^[a-f0-9]{24}$/i.test(sessionId)) return false
		let appliedProposal: RecoveryProposal = parsed
		if (match) {
			const expected = savedRevision ?? 0
			const operationId = crypto.randomUUID()
			const recipeRevision = await recoveryRecipeRevision(recipe).catch(
				() => null,
			)
			if (
				!recipeRevision ||
				!isCurrent() ||
				!canEditCurrent() ||
				!profileCurrent() ||
				useCookingStore.getState().recipe !== recipe
			)
				return false
			const request = {
				...match.choice,
				operationId,
				recipeRevision,
				expectedDecisionRevision: expected,
			}
			if (!ownerId || busy.current) return false
			busy.current = true
			reconnectDuringApply.current = false
			try {
				const raw = await stagePending(
					ownerId,
					sessionId,
					request,
					() =>
						isCurrent() &&
						canEditCurrent() &&
						profileCurrent() &&
						useCookingStore.getState().recipe === recipe,
				)
				if (!raw) {
					setRejected(true)
					return false
				}
				if (!(await sendPending(raw, request))) return false
			} finally {
				busy.current = false
				if (reconnectDuringApply.current || !canEditCurrent()) {
					reconnectDuringApply.current = false
					void retryRef.current()
				}
			}
			if (!isCurrent() || !profileCurrent()) return false
			localizedProposals = match.variants
			appliedProposal = match.variants[recoveryLocaleKey(locale)] ?? parsed
		}
		const previous = useCookingStore.getState().recoveryOverlay
		const prior =
			previous?.scope === scope
				? previous.overlay
				: { instructions: {}, cues: {} }
		const priorLocales =
			previous?.scope === scope ? (previous.locales ?? {}) : {}
		const currentContent = proposalContent(appliedProposal, currentIndex)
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
		if (
			!isCurrent() ||
			useCookingStore.getState().session?.recoveryDecision !== savedDecision
		)
			return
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
				dietary_restrictions: profile?.dietary ?? [],
				applied_swaps: appliedSwaps,
			}
		: null
	// Time and completed steps are request facts, not identity. Countdown ticks or
	// completing an earlier step must not invalidate an accepted or pending cue.
	const snapshotRequest = () => {
		if (
			!request ||
			!canEditCurrent() ||
			!isCurrent() ||
			!profileCurrent() ||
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
	const prepareReviewedTechnique = async (
		report: string,
		supplies: string[],
	) => {
		techniquePreview.current = null
		if (
			!techniqueEligible ||
			!scope ||
			!sessionId ||
			!recipe ||
			savedDecision ||
			supplies.length ||
			!reviewedDressingReport(report) ||
			!isCurrent() ||
			!canEditCurrent()
		)
			return null
		const [offer, hash] = await Promise.all([
			getReviewedRecoveryOffer(sessionId),
			recoveryRecipeRevision(recipe).catch(() => null),
		])
		if (
			!offer ||
			!/^[a-f0-9]{64}$/u.test(offer.profileRevision) ||
			hash !== offer.recipeRevision ||
			offer.currentStep !== currentIndex + 1 ||
			!isCurrent() ||
			!profileCurrent() ||
			!canEditCurrent() ||
			!techniqueContextClean(useCookingStore.getState()) ||
			useCookingStore.getState().recipe !== recipe
		)
			return null
		const variants = reviewedRecoveryVariants(recipe, offer)
		if (!variants) return null
		const proposal = variants[techniqueLocale]
		techniquePreview.current = { scope, profile, offer, proposal }
		return proposal
	}
	return {
		scope,
		request,
		instructions,
		cues,
		snapshotRequest,
		verifyProfile: verifyFresh,
		prepareReviewedTechnique,
		isCurrent: () => isCurrent() && profileCurrent(),
		onApply,
		onRevert,
		pending: !!pending && eligible && (undoPending || !savedDecision),
		undoPending,
		rejected,
		retryPending,
		canRequest:
			valid &&
			active &&
			!currentCompleted &&
			profileAllowed &&
			!savedDecision &&
			!pending,
		profileBlocked:
			valid &&
			active &&
			!currentCompleted &&
			!profileAllowed &&
			!savedDecision &&
			!pending,
		// A saved decision must remain undoable even when the profile cannot
		// currently be verified and its instruction overlay is hidden.
		hasRecovery:
			Boolean(savedDecision) ||
			(applied?.scope === scope &&
				Object.keys(applied.overlay.cues).length > 0),
	}
}
