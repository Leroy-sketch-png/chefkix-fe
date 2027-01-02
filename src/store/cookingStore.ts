import { create } from 'zustand'
import {
	discardPending,
	stagePending,
	pendingSnapshot,
} from '@/lib/cooking/pending-recovery'
import { persist } from 'zustand/middleware'
import { logDevError } from '@/lib/dev-log'
import {
	CookingSession,
	SessionHistoryItem,
	ActiveTimer,
	CompleteSessionResponse,
	startSession as apiStartSession,
	getCurrentSession as apiGetCurrentSession,
	getSessionById as apiGetSessionById,
	navigateStep as apiNavigateStep,
	completeStep as apiCompleteStep,
	logTimerEvent as apiLogTimerEvent,
	pauseSession as apiPauseSession,
	resumeSession as apiResumeSession,
	completeSession as apiCompleteSession,
	abandonSession as apiAbandonSession,
} from '@/services/cookingSession'
import { Recipe, type RecipeStepVariation } from '@/lib/types/recipe'
import { getRecipeById } from '@/services/recipe'
import { refreshCookingBalance } from '@/lib/refresh-cooking-balance'
import { toast } from 'sonner'
import messages from '../../messages/en.json'
import { diag } from '@/lib/diagnostics'
import type { RoomParticipant, CookingRoom, RoomEvent } from '@/lib/types/room'
import { useAuthStore } from '@/store/authStore'
import { useStepPhotoStore } from '@/lib/step-photo-store'
import {
	createRoom as apiCreateRoom,
	joinRoom as apiJoinRoom,
	leaveRoom as apiLeaveRoom,
	getRoom as apiGetRoom,
} from '@/services/cookingRoom'
import type { StepRenderMode } from '@/components/cooking/StepV2Renderer'
import {
	clearAcceptedCookChoices,
	readAcceptedCookChoices,
	removeAcceptedCookChoice,
	writeAcceptedCookChoice,
} from '@/lib/cooking/accepted-choice-storage'

/** Non-hook i18n lookup for Zustand stores (single-locale) */
const ct = (key: keyof typeof messages.cooking) => messages.cooking[key]

// ============================================
// TYPES
// ============================================

/**
 * Kitchen Protocol interaction modes — spec: §COMMON_GOTCHAS / 22-voice-mode.txt
 *
 * PREP        Before cooking starts. User is reading steps, gathering ingredients.
 *             Auto-transitions to ACTIVE after 30s or on first "Next Step".
 * ACTIVE      Hands free. Touch is primary. Normal cooking flow.
 * MESSY_HANDS Hands dirty (flour, oil, water). Touch secondary; voice + audio primary.
 *             Entered manually via button or voice "messy hands" command.
 * MONITORING  Timer running. Waiting for something to cook/boil/bake.
 *             Auto-entered when any timer starts; auto-exits when all timers clear.
 *             MESSY_HANDS takes priority (if both would apply, stay MESSY_HANDS).
 * COMPLETION  All steps done. Triggers rating modal.
 *             Auto-entered when showCompletion becomes true.
 */
export type KitchenInteractionMode =
	| 'PREP'
	| 'ACTIVE'
	| 'MESSY_HANDS'
	| 'MONITORING'
	| 'COMPLETION'

type CookingPreviewSnapshot = {
	session: CookingSession | null
	sessionOwnerId: string | null
	viewerId: string | null
	recipe: Recipe | null
	cookChoiceNotes: CookChoiceNote[]
	checkedIngredients: Record<string, boolean>
	localTimers: Map<number, LocalCookingTimer>
	interactionMode: KitchenInteractionMode | null
}

type LocalCookingTimer = {
	initialDuration: number
	startedAt: number
	remaining: number
	/** Device-local adjustment. The server timer continues until completion or stop. */
	paused?: boolean
	localAdjusted?: boolean
	serverStartedAt?: string
	startWindow?: [number, number]
}

export type CookChoiceNote = {
	sessionId: string
	recipeId: string
	stepNumber: number
	originalIngredient: string
	substituteIngredient: string
	ownerId: string | null
	adjustment?: CookChoiceAdjustment
	savedUseContext?: string
	authoredVariation?: AuthoredStepVariation
	/** Local screened choice; no model feedback or recipe mutation is required. */
	screenedPantry?: true
	screenedFromStepNumber?: number
	/** Accepted provider choice persisted for cold-tab restoration. */
	persistedProviderChoice?: true
}

export type AuthoredStepVariation = RecipeStepVariation & {
	authorName: string
}

export type CookChoiceDetail = {
	status: 'unspecified' | 'unchanged' | 'adjusted'
	value?: string
}

/** Cook-authored step guidance; it never rewrites recipe data or changes a timer. */
export type CookChoiceAdjustment = {
	amount: CookChoiceDetail
	method: CookChoiceDetail
	timing: CookChoiceDetail
}

/** In-memory handoff from a saved recipe note to an explicit cooking-step choice. */
export type PendingCookChoice = {
	/** Only in memory. Recheck the original evidence with the server at apply time. */
	verifySelection?: () => Promise<boolean>
	recipeId: string
	originalIngredient: string
	substituteIngredient: string
	/** Fixed destination for a choice made from the active ingredient dialog. */
	targetStepNumber?: number
	context?: string
	authoredVariation?: AuthoredStepVariation
	ownerId: string
}

export type RecoveryOverlayContent = {
	instructions: Record<number, string>
	cues: Record<number, string>
}

export type RecoveryOverlaySnapshot = {
	overlay: RecoveryOverlayContent
	locales: Record<string, RecoveryOverlayContent>
}

export type RecoveryOverlay = {
	scope: string
	overlay: RecoveryOverlayContent
	locales: Record<string, RecoveryOverlayContent>
	history: RecoveryOverlaySnapshot[]
}

export function recoveryLocaleKey(locale: string) {
	return locale.trim().toLowerCase().split(/[-_]/)[0] || 'en'
}

export function recoveryContentForLocale(
	recovery: RecoveryOverlay | null,
	locale: string,
): RecoveryOverlayContent | null {
	if (!recovery) return null
	return recovery.locales?.[recoveryLocaleKey(locale)] ?? recovery.overlay
}

const isPreviewSessionId = (sessionId?: string | null) =>
	sessionId === 'preview' || sessionId?.startsWith('preview-') === true

const isValidAuthoredStepVariation = (
	value: unknown,
): value is AuthoredStepVariation => {
	if (!value || typeof value !== 'object') return false
	const variation = value as Partial<AuthoredStepVariation>
	return [
		variation.id,
		variation.originalForm,
		variation.alternativeForm,
		variation.instruction,
		variation.authorName,
	].every(item => typeof item === 'string' && item.trim().length > 0)
}

interface CookingState {
	// Current session
	session: CookingSession | null
	sessionOwnerId: string | null
	recipe: Recipe | null
	isLoading: boolean
	error: string | null

	// Kitchen Protocol interaction mode (null = no active session)
	interactionMode: KitchenInteractionMode | null
	setInteractionMode: (mode: KitchenInteractionMode) => void

	// Preview mode — allows creators to test-play recipes without backend session
	// NOT persisted to localStorage (defaults to false on rehydrate)
	isPreviewMode: boolean
	previewPreviousState: CookingPreviewSnapshot | null

	// Ingredient checklist state — persisted to localStorage across step changes and minimize
	// Key format: "${stepNumber}-${ingredientIndex}" (index, NOT name — avoids collision)
	checkedIngredients: Record<string, boolean>
	cookChoiceNotes: CookChoiceNote[]
	pendingCookChoice: PendingCookChoice | null
	/** Transient accepted recovery guidance shared by expanded and docked views. */
	recoveryOverlay: RecoveryOverlay | null
	clearRecoveryOverlay: () => void
	undoSavedRecovery: () => Promise<void>
	selectSavedUseForCooking: (
		choice: Omit<PendingCookChoice, 'ownerId'>,
	) => boolean
	selectAuthoredStepVariationForCooking: (choice: {
		recipeId: string
		stepNumber: number
		variation: AuthoredStepVariation
	}) => boolean
	clearPendingCookChoice: (recipeId?: string) => void
	recordCookChoiceNote: (note: Omit<CookChoiceNote, 'ownerId'>) => boolean
	removeCookChoiceNote: (
		note: Pick<
			CookChoiceNote,
			| 'sessionId'
			| 'recipeId'
			| 'stepNumber'
			| 'originalIngredient'
			| 'substituteIngredient'
		>,
	) => void
	clearCookChoiceNotes: () => void
	retainCookChoiceNotesForOwner: (ownerId: string) => void

	// Local timer state (UI-managed, synced on events)
	// startedAt: original start time, initialDuration: total seconds
	// remaining is calculated as: initialDuration - elapsed
	localTimers: Map<number, LocalCookingTimer>

	// Co-cooking room state
	roomCode: string | null
	participants: RoomParticipant[]
	isInRoom: boolean
	isHost: boolean

	// Actions
	startCooking: (recipeId: string, loadedRecipe?: Recipe) => Promise<boolean>
	resumeExistingSession: () => Promise<boolean>
	loadSession: (sessionId: string) => Promise<boolean>
	navigateToStep: (
		direction: 'goto' | 'next' | 'previous',
		stepNumber?: number,
	) => Promise<void>
	completeStep: (stepNumber: number) => Promise<boolean>
	startTimer: (stepNumber: number) => Promise<void>
	skipTimer: (stepNumber: number) => Promise<void>
	pauseTimer: (stepNumber: number) => void
	resumeTimer: (stepNumber: number) => void
	pauseCooking: () => Promise<void>
	resumeCooking: () => Promise<void>
	completeCooking: (
		rating?: number,
		notes?: string,
	) => Promise<CompleteSessionResponse | null>
	abandonCooking: () => Promise<void>
	clearSession: () => void
	clearAllTimers: () => void

	// Preview mode
	startPreviewCooking: (recipe: Recipe) => void
	exitPreview: () => void

	// Ingredient checklist
	toggleIngredient: (id: string) => void
	clearCheckedIngredients: () => void

	// Step render mode preference (persisted)
	stepRenderMode: StepRenderMode
	setStepRenderMode: (mode: StepRenderMode) => void

	// Timer management
	tickTimers: () => void
	getTimerRemaining: (stepNumber: number) => number | null

	// Co-cooking room actions
	createRoom: (recipeId: string) => Promise<string | null>
	joinRoom: (roomCode: string, role?: string) => Promise<boolean>
	leaveRoom: () => Promise<boolean>
	refreshRoom: () => Promise<void>
	handleRoomEvent: (event: RoomEvent) => void
	clearRoom: () => void
}

// ============================================
// STORE
// ============================================

const restoreLocalTimer = (timer: LocalCookingTimer) => {
	if (timer.paused === true) return timer
	const now = Date.now()
	const elapsed = Math.max(0, Math.floor((now - timer.startedAt) / 1000))
	const remaining = Math.min(
		timer.remaining,
		Math.max(0, timer.initialDuration - elapsed),
	)
	// A timer that expired while away is restored, not newly completed.
	return {
		...timer,
		startedAt: timer.remaining > 0 && remaining === 0 ? now : timer.startedAt,
		remaining,
	}
}

export const useCookingStore = create<CookingState>()(
	persist(
		(set, get) => {
			let resumeGeneration = 0
			let pendingResume: { key: string; promise: Promise<boolean> } | null =
				null
			const timerRequests = new Map<number, symbol>()
			const timerVersions = new Map<number, number>()
			const markTimerChange = (step: number) =>
				timerVersions.set(step, (timerVersions.get(step) ?? 0) + 1)
			const ownsCookRequest = (sessionId: string, ownerId: string | null) => {
				const state = get()
				const auth = useAuthStore.getState()
				return (
					!state.isPreviewMode &&
					state.session?.sessionId === sessionId &&
					state.session.status === 'in_progress' &&
					state.sessionOwnerId === ownerId &&
					!!ownerId &&
					auth.isAuthenticated &&
					!auth.isLoggingOut &&
					auth.user?.userId === ownerId
				)
			}
			const restoreTimers = (
				session: CookingSession,
				ownerId: string | null,
				requestStartedAt = Date.now(),
				versionsAtStart = new Map(timerVersions),
				pendingAtStart = new Set<number>(),
			) => {
				const state = get()
				const timers: CookingState['localTimers'] = new Map()
				for (const timer of session.activeTimers ?? []) {
					if (
						!Number.isFinite(timer.remainingSeconds) ||
						timer.remainingSeconds < 0
					)
						continue
					const elapsed = Math.max(
						0,
						Math.floor((Date.now() - requestStartedAt) / 1000),
					)
					const remaining = Math.max(0, timer.remainingSeconds - elapsed)
					// Prefer the server's original deadline when its clock agrees with
					// the reported snapshot. Otherwise bound the estimate by the request
					// duration rather than extending the timer on every reconnect.
					const serverStart = Date.parse(timer.startedAt)
					const serverRemaining = Math.max(
						0,
						Math.ceil(
							(serverStart + timer.totalSeconds * 1000 - Date.now()) / 1000,
						),
					)
					const usableStart =
						Number.isFinite(serverStart) &&
						Number.isFinite(timer.totalSeconds) &&
						timer.totalSeconds > 0 &&
						serverStart <= Date.now() &&
						serverRemaining <= timer.remainingSeconds + 1 &&
						serverRemaining >= remaining - 1
					timers.set(timer.stepNumber, {
						serverStartedAt: timer.startedAt,
						initialDuration: usableStart
							? timer.totalSeconds
							: timer.remainingSeconds,
						startedAt: usableStart ? serverStart : requestStartedAt,
						remaining: usableStart
							? Math.min(timer.remainingSeconds, serverRemaining)
							: remaining,
					})
				}
				// A verified same-session restore must not erase locally finished timers.
				if (
					state.session?.sessionId === session.sessionId &&
					state.session.recipeId === session.recipeId &&
					state.sessionOwnerId === ownerId
				) {
					// A start/skip may have happened while the snapshot was in flight.
					// A pending start at request time is also newer than that snapshot.
					const changed = new Set([
						...pendingAtStart,
						...Array.from(timerVersions.keys()).filter(
							step => timerVersions.get(step) !== versionsAtStart.get(step),
						),
					])
					for (const step of changed) {
						const local = state.localTimers.get(step)
						if (local) timers.set(step, local)
						else timers.delete(step)
					}
					for (const [step, local] of state.localTimers) {
						const remote = session.activeTimers?.find(
							t => t.stepNumber === step,
						)
						// The server uses LocalDateTime. Accept its UTC interpretation as well
						// as the browser-local interpretation when binding a new start.
						const remoteStarts = remote
							? [
									Date.parse(remote.startedAt),
									/^\d{4}-\d\d-\d\dT[\d:.]+$/.test(remote.startedAt)
										? Date.parse(remote.startedAt + 'Z')
										: NaN,
								]
							: []
						const sameTimer =
							!!remote &&
							(local.serverStartedAt === remote.startedAt ||
								(!!local.startWindow &&
									remoteStarts.some(
										start =>
											Number.isFinite(start) &&
											start >= local.startWindow![0] &&
											start <= local.startWindow![1],
									)))
						if (local.localAdjusted && sameTimer) {
							timers.set(step, {
								...restoreLocalTimer(local),
								serverStartedAt: remote!.startedAt,
							})
						} else if (local.remaining === 0 && (!remote || sameTimer)) {
							timers.set(step, local)
						}
					}
				}
				return timers
			}
			// Bind a device-local adjustment to the server's actual timer identity.
			// START may be idempotent and server clocks need not match the browser.
			const bindAdjustedTimer = (
				sessionId: string,
				recipeId: string,
				ownerId: string | null,
				step: number,
			) => {
				const timer = get().localTimers.get(step)
				if (!timer?.localAdjusted || timer.serverStartedAt || !ownerId) return
				const version = timerVersions.get(step)
				void apiGetSessionById(sessionId)
					.then(response => {
						if (
							!response.success ||
							!response.data ||
							response.data.sessionId !== sessionId ||
							response.data.recipeId !== recipeId ||
							response.data.status !== 'in_progress' ||
							!ownsCookRequest(sessionId, ownerId) ||
							timerVersions.get(step) !== version
						)
							return
						const remote = response.data.activeTimers?.find(
							t => t.stepNumber === step,
						)
						const current = get().localTimers.get(step)
						if (
							!remote?.startedAt ||
							!current?.localAdjusted ||
							current.serverStartedAt
						)
							return
						const next = new Map(get().localTimers)
						next.set(step, { ...current, serverStartedAt: remote.startedAt })
						markTimerChange(step)
						set({ localTimers: next })
					})
					.catch(() => {
						// Keep the local timer. A later resume/pause can bind it;
						// restore still requires a matching server identity or start window.
					})
			}
			const startRequests = new Set<string>()
			const completingSessions = new Set<string>()
			const invalidatePendingResume = (preserveTimerRequests = false) => {
				resumeGeneration += 1
				pendingResume = null
				if (!preserveTimerRequests) timerRequests.clear()
				return resumeGeneration
			}

			const rollbackRoomEntry = async (roomCode: string, error: string) => {
				try {
					const response = await apiLeaveRoom(roomCode)
					if (!response.success) {
						logDevError('[cookingStore] room entry rollback failed:', response)
					}
				} catch (rollbackError) {
					logDevError(
						'[cookingStore] room entry rollback failed:',
						rollbackError,
					)
				}

				set({
					roomCode: null,
					participants: [],
					isInRoom: false,
					isHost: false,
					error,
					isLoading: false,
				})
			}

			const hydrateCookRoomSession = async (
				room: CookingRoom,
				rollbackOnFailure = true,
			) => {
				const handleFailure = async (error: string) => {
					if (rollbackOnFailure) {
						await rollbackRoomEntry(room.roomCode, error)
						return
					}

					const userId = useAuthStore.getState().user?.userId
					set({
						roomCode: room.roomCode,
						participants: room.participants,
						isInRoom: true,
						isHost: room.hostUserId === userId,
						error,
						isLoading: false,
					})
				}

				if (!room.sessionId) {
					const error = ct('storeFailedLoadRecipeSession')
					await handleFailure(error)
					return false
				}

				const loaded = await get().loadSession(room.sessionId)
				if (!loaded) {
					const error = get().error || ct('storeFailedLoadRecipeSession')
					await handleFailure(error)
					return false
				}

				return true
			}

			// A persisted room can outlive the session that created it. Reconcile
			// only after an authenticated session has been restored; an unavailable
			// or inconsistent room response must leave the shared-room guard intact.
			const reconcileResumedRoom = async (
				ownerId: string | null,
				sessionId: string,
			) => {
				const initial = get()
				const code = initial.roomCode
				const participants = initial.participants
				const initialAuth = useAuthStore.getState()
				if (
					!ownerId ||
					!initialAuth.isAuthenticated ||
					initialAuth.isLoggingOut ||
					initialAuth.user?.userId !== ownerId ||
					initial.sessionOwnerId !== ownerId ||
					initial.session?.sessionId !== sessionId ||
					!initial.isInRoom ||
					!code
				)
					return
				try {
					const response = await apiGetRoom(code)
					const current = get()
					const auth = useAuthStore.getState()
					if (
						!auth.isAuthenticated ||
						auth.isLoggingOut ||
						auth.user?.userId !== ownerId ||
						current.sessionOwnerId !== ownerId ||
						current.session?.sessionId !== sessionId ||
						!current.isInRoom ||
						current.roomCode !== code ||
						current.participants !== participants
					)
						return
					if (!response?.success && response?.roomMissing === true) {
						set({
							roomCode: null,
							participants: [],
							isInRoom: false,
							isHost: false,
						})
						return
					}
					const room = response?.success ? response.data : null
					if (
						!room ||
						room.roomCode !== code ||
						!Array.isArray(room.participants) ||
						!room.participants.every(
							p => p && typeof p.userId === 'string' && p.userId.length > 0,
						) ||
						!Object.prototype.hasOwnProperty.call(room, 'sessionId')
					)
						return
					const members = room.participants.filter(p => p.userId === ownerId)
					if (members.length > 1) return
					const member = members[0]
					if (room.sessionId === sessionId) return
					if (room.sessionId === null) {
						// A spectator is still a member even without a cooking session.
						if (member) return
					} else if (
						typeof room.sessionId !== 'string' ||
						!room.sessionId ||
						!member ||
						member.sessionId !== room.sessionId
					)
						return
					set({
						roomCode: null,
						participants: [],
						isInRoom: false,
						isHost: false,
					})
				} catch {
					// Network errors and timeouts do not prove the room is stale.
				}
			}

			return {
				session: null,
				sessionOwnerId: null,
				recipe: null,
				isLoading: false,
				error: null,
				interactionMode: null,
				isPreviewMode: false,
				previewPreviousState: null,
				localTimers: new Map(),
				checkedIngredients: {},
				cookChoiceNotes: [],
				pendingCookChoice: null,
				recoveryOverlay: null,
				clearRecoveryOverlay: () => set({ recoveryOverlay: null }),
				undoSavedRecovery: async () => {
					const { session, sessionOwnerId } = get()
					const decision = session?.recoveryDecision
					if (
						!session ||
						!decision ||
						!ownsCookRequest(session.sessionId, sessionOwnerId) ||
						session.recoveryRevision !== decision.decisionRevision
					)
						return
					if (!sessionOwnerId || pendingSnapshot()) return
					const current = () =>
						ownsCookRequest(session.sessionId, sessionOwnerId) &&
						get().session?.recoveryDecision?.operationId ===
							decision.operationId &&
						get().session?.recoveryRevision === decision.decisionRevision
					const raw = await stagePending(
						sessionOwnerId,
						session.sessionId,
						{
							undoOf: decision.operationId,
							operationId: crypto.randomUUID(),
							expectedDecisionRevision: decision.decisionRevision,
						},
						current,
					)
					if (!raw && current() && !pendingSnapshot())
						toast.error(ct('storeNetworkError'))
				},
				stepRenderMode: 'full' as StepRenderMode,
				roomCode: null,
				participants: [],
				isInRoom: false,
				isHost: false,

				setInteractionMode: (mode: KitchenInteractionMode) => {
					set({ interactionMode: mode })
				},

				selectSavedUseForCooking: choice => {
					const current = get()
					const auth = useAuthStore.getState()
					const ownerId = auth.user?.userId
					const originalIngredient = choice.originalIngredient.trim()
					const substituteIngredient = choice.substituteIngredient.trim()
					if (
						!auth.isAuthenticated ||
						!ownerId ||
						!choice.recipeId.trim() ||
						!originalIngredient ||
						!substituteIngredient ||
						(choice.targetStepNumber != null &&
							(!Number.isInteger(choice.targetStepNumber) ||
								choice.targetStepNumber < 1 ||
								current.recipe?.id !== choice.recipeId ||
								current.session?.recipeId !== choice.recipeId ||
								!current.recipe?.steps?.some(
									step => step.stepNumber === choice.targetStepNumber,
								)))
					) {
						return false
					}

					set({
						pendingCookChoice: {
							...choice,
							originalIngredient,
							substituteIngredient,
							context: choice.context?.trim() || undefined,
							ownerId,
						},
					})
					return true
				},

				selectAuthoredStepVariationForCooking: choice => {
					const state = get()
					const auth = useAuthStore.getState()
					const ownerId = auth.user?.userId
					const variation = choice.variation
					const hasActiveSession =
						state.session &&
						['in_progress', 'paused'].includes(state.session.status)
					if (
						!auth.isAuthenticated ||
						!ownerId ||
						!choice.recipeId.trim() ||
						!Number.isInteger(choice.stepNumber) ||
						choice.stepNumber < 1 ||
						!isValidAuthoredStepVariation(variation) ||
						(hasActiveSession &&
							(state.session?.recipeId !== choice.recipeId ||
								state.recipe?.id !== choice.recipeId ||
								!state.recipe.steps.some(
									step => step.stepNumber === choice.stepNumber,
								)))
					) {
						return false
					}

					set({
						pendingCookChoice: {
							recipeId: choice.recipeId,
							originalIngredient: variation.originalForm.trim(),
							substituteIngredient: variation.alternativeForm.trim(),
							targetStepNumber: choice.stepNumber,
							authoredVariation: {
								...variation,
								originalForm: variation.originalForm.trim(),
								alternativeForm: variation.alternativeForm.trim(),
								instruction: variation.instruction.trim(),
								authorName: variation.authorName.trim(),
							},
							ownerId,
						},
					})
					return true
				},

				clearPendingCookChoice: (recipeId?: string) => {
					set(state =>
						!recipeId || state.pendingCookChoice?.recipeId === recipeId
							? { pendingCookChoice: null }
							: {},
					)
				},

				recordCookChoiceNote: note => {
					const state = get()
					const auth = useAuthStore.getState()
					const isPreview =
						state.isPreviewMode || isPreviewSessionId(state.session?.sessionId)
					const ownerId = auth.user?.userId ?? null
					if (
						!state.session ||
						!state.recipe ||
						state.session.sessionId !== note.sessionId ||
						state.recipe.id !== note.recipeId ||
						!Number.isInteger(note.stepNumber) ||
						note.stepNumber < 1 ||
						!note.originalIngredient.trim() ||
						!note.substituteIngredient.trim() ||
						(!isPreview && (!auth.isAuthenticated || !ownerId)) ||
						(note.authoredVariation != null &&
							!isValidAuthoredStepVariation(note.authoredVariation))
					) {
						return false
					}

					const savedNote: CookChoiceNote = {
						...note,
						ownerId: isPreview ? null : ownerId,
					}
					set({
						cookChoiceNotes: [
							...state.cookChoiceNotes.filter(
								item =>
									item.sessionId !== note.sessionId ||
									item.recipeId !== note.recipeId ||
									item.stepNumber !== note.stepNumber ||
									item.originalIngredient !== note.originalIngredient ||
									item.substituteIngredient !== note.substituteIngredient,
							),
							savedNote,
						],
					})
					if (savedNote.persistedProviderChoice && ownerId) {
						writeAcceptedCookChoice({ ...savedNote, ownerId })
					}
					return true
				},

				removeCookChoiceNote: note => {
					const state = get()
					set(state => ({
						cookChoiceNotes: state.cookChoiceNotes.filter(
							item =>
								item.sessionId !== note.sessionId ||
								item.recipeId !== note.recipeId ||
								item.stepNumber !== note.stepNumber ||
								item.originalIngredient !== note.originalIngredient,
						),
					}))
					const ownerId = useAuthStore.getState().user?.userId
					const stored = state.cookChoiceNotes.find(
						item =>
							item.sessionId === note.sessionId &&
							item.recipeId === note.recipeId &&
							item.stepNumber === note.stepNumber &&
							item.originalIngredient === note.originalIngredient &&
							item.substituteIngredient === note.substituteIngredient &&
							item.persistedProviderChoice,
					)
					if (ownerId && stored)
						removeAcceptedCookChoice({ ...stored, ownerId })
				},

				clearCookChoiceNotes: () => {
					const state = get()
					const ownerId = useAuthStore.getState().user?.userId
					if (ownerId && state.session && state.recipe)
						clearAcceptedCookChoices(
							ownerId,
							state.session.sessionId,
							state.recipe.id,
						)
					set(state => ({
						cookChoiceNotes: [],
						pendingCookChoice: null,
						previewPreviousState: state.previewPreviousState
							? { ...state.previewPreviousState, cookChoiceNotes: [] }
							: null,
					}))
				},

				retainCookChoiceNotesForOwner: ownerId => {
					const state = get()
					for (const note of state.cookChoiceNotes) {
						if (note.ownerId && note.ownerId !== ownerId)
							clearAcceptedCookChoices(
								note.ownerId,
								note.sessionId,
								note.recipeId,
							)
					}
					set(state => ({
						cookChoiceNotes: state.cookChoiceNotes.filter(
							note => note.ownerId === ownerId,
						),
						pendingCookChoice:
							state.pendingCookChoice?.ownerId === ownerId
								? state.pendingCookChoice
								: null,
						previewPreviousState: state.previewPreviousState
							? {
									...state.previewPreviousState,
									cookChoiceNotes:
										state.previewPreviousState.cookChoiceNotes.filter(
											note => note.ownerId === ownerId,
										),
								}
							: null,
					}))
				},

				setStepRenderMode: (mode: StepRenderMode) => {
					set({ stepRenderMode: mode })
				},

				startCooking: async (recipeId, loadedRecipe) => {
					const authAtStart = useAuthStore.getState()
					const authOwnerId = authAtStart.user?.userId ?? null
					if (!authAtStart.isAuthenticated || !authOwnerId || !recipeId) {
						set({ error: ct('storeFailedStart'), isLoading: false })
						return false
					}
					if (startRequests.has(authOwnerId)) return false
					startRequests.add(authOwnerId)
					const requestGeneration = invalidatePendingResume()
					const isCurrentRequestOwner = () => {
						const auth = useAuthStore.getState()
						return (
							resumeGeneration === requestGeneration &&
							auth.isAuthenticated &&
							auth.user?.userId === authOwnerId
						)
					}
					let exactRecipe = loadedRecipe?.id === recipeId ? loadedRecipe : null

					diag.action('cooking', 'START_COOKING clicked', { recipeId })
					set(state => ({
						isLoading: true,
						error: null,
						pendingCookChoice:
							state.pendingCookChoice?.recipeId === recipeId &&
							state.pendingCookChoice.ownerId === authOwnerId
								? state.pendingCookChoice
								: null,
					}))

					try {
						// Resolve the exact recipe before creating a server session. The
						// detail route supplies its already-authorized recipe; other callers
						// must successfully read this exact ID before POST can persist a cook.
						if (!exactRecipe) {
							const recipeResponse = await getRecipeById(recipeId)
							if (!isCurrentRequestOwner()) return false
							exactRecipe =
								recipeResponse.success && recipeResponse.data?.id === recipeId
									? recipeResponse.data
									: null
						}
						if (!exactRecipe) {
							set({
								error: ct('storeFailedLoadRecipe'),
								isLoading: false,
							})
							return false
						}

						// Start session on backend
						diag.request('cooking', 'POST /cooking-sessions/start', {
							recipeId,
						})
						const sessionResponse = await apiStartSession(recipeId)
						if (!isCurrentRequestOwner()) return false
						diag.response(
							'cooking',
							'POST /cooking-sessions/start',
							sessionResponse,
							sessionResponse.success,
						)

						// Handle "session already active" error (409 Conflict)
						// Try to resume the existing session instead of failing
						if (
							!sessionResponse.success &&
							sessionResponse.statusCode === 409
						) {
							diag.warn(
								'cooking',
								'Session already active (409), attempting resume',
								{},
							)
							// User already has an active session - try to resume it
							const currentResponse = await apiGetCurrentSession()
							if (!isCurrentRequestOwner()) return false
							if (currentResponse.success && currentResponse.data) {
								const existingSession = currentResponse.data

								// If existing session is for the SAME recipe, resume it
								if (existingSession.recipeId === recipeId) {
									diag.action(
										'cooking',
										'Resuming existing session for same recipe',
										{
											sessionId: existingSession.sessionId,
										},
									)
									if (isCurrentRequestOwner()) {
										// Restore local timers from active timers
										const localTimers = restoreTimers(
											existingSession,
											authOwnerId,
										)

										set({
											session: existingSession,
											sessionOwnerId: authOwnerId,
											recipe: exactRecipe,
											isLoading: false,
											localTimers,
											interactionMode: 'ACTIVE', // Already in-progress session
										})
										void reconcileResumedRoom(
											authOwnerId,
											existingSession.sessionId,
										)
										return true // Successfully resumed!
									}
								}

								// If existing session is for a DIFFERENT recipe,
								// we need to inform the user (they must abandon first)
								set({
									error: ct('storeAlreadyCooking').replace(
										'{title}',
										existingSession.recipe?.title || ct('storeAnotherRecipe'),
									),
									isLoading: false,
								})
								return false
							}
						}

						if (!sessionResponse.success || !sessionResponse.data) {
							set({
								error: sessionResponse.message || ct('storeFailedStart'),
								isLoading: false,
							})
							return false
						}
						if (
							!sessionResponse.data.sessionId ||
							sessionResponse.data.recipeId !== recipeId ||
							sessionResponse.data.status !== 'in_progress' ||
							sessionResponse.data.recipe?.id !== recipeId
						) {
							set({
								error: ct('storeFailedStart'),
								isLoading: false,
							})
							return false
						}

						// Convert StartSessionResponse to CookingSession format
						const session: CookingSession = {
							sessionId: sessionResponse.data.sessionId,
							recipeId: sessionResponse.data.recipeId,
							status: sessionResponse.data.status,
							currentStep: sessionResponse.data.currentStep,
							totalSteps: sessionResponse.data.totalSteps,
							completedSteps: [],
							activeTimers: sessionResponse.data.activeTimers || [],
							startedAt: sessionResponse.data.startedAt,
							recipe: sessionResponse.data.recipe,
						}

						if (!isCurrentRequestOwner()) return false
						set({
							session,
							sessionOwnerId: authOwnerId,
							recipe: exactRecipe,
							isLoading: false,
							localTimers: new Map(),
							interactionMode: 'PREP', // New session → PREP until user engages
						})
						void reconcileResumedRoom(authOwnerId, session.sessionId)

						return true
					} catch (error) {
						if (isCurrentRequestOwner()) {
							set({
								error: ct('storeErrorStarting'),
								isLoading: false,
							})
						}
						return false
					} finally {
						startRequests.delete(authOwnerId)
					}
				},

				resumeExistingSession: () => {
					const auth = useAuthStore.getState()
					const key = JSON.stringify([
						auth.isAuthenticated,
						auth.user?.userId ?? null,
						get().session?.sessionId ?? null,
						get().isPreviewMode,
					])
					if (pendingResume?.key === key) return pendingResume.promise
					const promise = (async () => {
						// Preview sessions are local-only and must never hit the resume API.
						const currentState = get()
						const currentSession = currentState.session
						if (
							currentState.isPreviewMode ||
							isPreviewSessionId(currentSession?.sessionId)
						) {
							currentState.exitPreview()
							return false
						}

						const requestGeneration = invalidatePendingResume(true)
						const requestStartedAt = Date.now()
						const versionsAtStart = new Map(timerVersions)
						const pendingAtStart = new Set(timerRequests.keys())
						const authAtStart = useAuthStore.getState()
						const isAuthenticatedAtStart = authAtStart.isAuthenticated
						const userIdAtStart = authAtStart.user?.userId ?? null
						if (authAtStart.isLoggingOut) {
							set({ isLoading: false })
							return false
						}
						const sessionIdAtStart = currentSession?.sessionId ?? null
						const ownsResume = () => {
							const authNow = useAuthStore.getState()
							const stateNow = get()
							return (
								requestGeneration === resumeGeneration &&
								!stateNow.isPreviewMode &&
								!authNow.isLoggingOut &&
								(stateNow.session?.sessionId ?? null) === sessionIdAtStart &&
								authNow.isAuthenticated === isAuthenticatedAtStart &&
								(authNow.user?.userId ?? null) === userIdAtStart
							)
						}
						const releaseLoadingIfOwnerChanged = () => {
							const authNow = useAuthStore.getState()
							const stateNow = get()
							if (
								requestGeneration === resumeGeneration &&
								!stateNow.isPreviewMode &&
								(stateNow.session?.sessionId ?? null) === sessionIdAtStart &&
								(authNow.isAuthenticated !== isAuthenticatedAtStart ||
									(authNow.user?.userId ?? null) !== userIdAtStart)
							) {
								set({ isLoading: false })
							}
						}

						diag.action('cooking', 'RESUME_SESSION called', {})
						set({ isLoading: true, error: null })

						try {
							diag.request('cooking', 'GET /cooking-sessions/current', {})
							const response = await apiGetCurrentSession()
							diag.response(
								'cooking',
								'GET /cooking-sessions/current',
								response,
								response.success,
							)
							if (!ownsResume()) {
								releaseLoadingIfOwnerChanged()
								return false
							}

							if (!response.success) {
								set({
									error: response.message || ct('storeFailedResume'),
									isLoading: false,
								})
								return false
							}

							if (!response.data) {
								diag.warn('cooking', 'No current session found', {})
								if (
									currentSession &&
									get().session === currentSession &&
									get().sessionOwnerId === userIdAtStart &&
									!!userIdAtStart
								) {
									get().clearSession()
									return false
								}
								set({ isLoading: false })
								return false
							}

							const session = response.data
							diag.action('cooking', 'Session found', {
								sessionId: session.sessionId,
								recipeId: session.recipeId,
								currentStep: session.currentStep,
								status: session.status,
							})

							// Guard against missing recipeId before fetching recipe
							if (!session.recipeId) {
								diag.error(
									'cooking',
									'Session has no recipeId, cannot resume',
									{
										session,
									},
								)
								set({ error: ct('storeFailedResume'), isLoading: false })
								return false
							}

							// Fetch recipe data
							diag.request('cooking', `GET /recipes/${session.recipeId}`, {})
							const recipeResponse = await getRecipeById(session.recipeId)
							diag.response(
								'cooking',
								`GET /recipes/${session.recipeId}`,
								recipeResponse,
								recipeResponse.success,
							)
							if (!ownsResume()) {
								releaseLoadingIfOwnerChanged()
								return false
							}

							if (!recipeResponse.success || !recipeResponse.data) {
								diag.error('cooking', 'Failed to load recipe for session', {
									recipeId: session.recipeId,
								})
								set({
									error: ct('storeFailedLoadRecipeSession'),
									isLoading: false,
								})
								return false
							}

							// Log the recipe data we loaded
							diag.snapshot('cooking', 'Recipe loaded for session', {
								title: recipeResponse.data.title,
								stepsCount: recipeResponse.data.steps?.length ?? 0,
								hasSteps: !!recipeResponse.data.steps,
								stepImages: recipeResponse.data.steps?.map((s, i) => ({
									step: i + 1,
									hasImage: !!s.imageUrl,
								})),
							})

							// Restore local timers from active timers
							// When restoring, remainingSeconds IS the initial duration from this point
							if (
								recipeResponse.data.id !== session.recipeId ||
								(get().session?.sessionId === session.sessionId &&
									(get().session?.recoveryRevision ?? 0) >
										(session.recoveryRevision ?? 0)) ||
								(currentSession?.status &&
									get().session?.sessionId === currentSession.sessionId &&
									(get().session?.currentStep !== currentSession.currentStep ||
										get().session?.status !== currentSession.status ||
										JSON.stringify(get().session?.completedSteps) !==
											JSON.stringify(currentSession.completedSteps)))
							) {
								set({ isLoading: false })
								return false
							}
							const localTimers = restoreTimers(
								session,
								userIdAtStart,
								requestStartedAt,
								versionsAtStart,
								pendingAtStart,
							)
							const liveState = get()
							const keepOverlay =
								liveState.sessionOwnerId === userIdAtStart &&
								liveState.session?.sessionId === session.sessionId &&
								liveState.session.recipeId === session.recipeId &&
								liveState.session.recoveryRevision ===
									session.recoveryRevision &&
								liveState.session.recoveryDecision?.operationId ===
									session.recoveryDecision?.operationId &&
								!!session.recoveryDecision

							set({
								session,
								sessionOwnerId: userIdAtStart,
								recoveryOverlay: keepOverlay ? liveState.recoveryOverlay : null,
								recipe: recipeResponse.data,
								localTimers,
								isLoading: false,
								error: null,
								interactionMode: 'ACTIVE', // Resuming past-PREP session
							})
							for (const note of readAcceptedCookChoices(
								userIdAtStart,
								session.sessionId,
								session.recipeId,
							)) {
								get().recordCookChoiceNote(note)
							}
							void reconcileResumedRoom(userIdAtStart, session.sessionId)

							return true
						} catch (error) {
							if (!ownsResume()) {
								releaseLoadingIfOwnerChanged()
								return false
							}
							set({ error: ct('storeFailedResume'), isLoading: false })
							return false
						}
					})()
					pendingResume = { key, promise }
					void promise.finally(() => {
						if (pendingResume?.promise === promise) pendingResume = null
					})
					return promise
				},

				loadSession: async (sessionId: string) => {
					const generation = invalidatePendingResume()
					const auth = useAuthStore.getState()
					const ownerId = auth.user?.userId ?? null
					if (!auth.isAuthenticated || auth.isLoggingOut || !ownerId)
						return false
					const ownsLoad = () => {
						const current = useAuthStore.getState()
						return (
							generation === resumeGeneration &&
							current.isAuthenticated &&
							!current.isLoggingOut &&
							current.user?.userId === ownerId
						)
					}
					set({ isLoading: true, error: null })

					try {
						const response = await apiGetSessionById(sessionId)
						if (!ownsLoad()) return false
						if (
							!response.success ||
							!response.data ||
							response.data.sessionId !== sessionId
						) {
							set({
								error: response.message || ct('storeSessionNotFound'),
								isLoading: false,
							})
							return false
						}

						const session = response.data

						// Navigation guard: If session is completed or abandoned, don't try to load it for cooking
						// User should be redirected to recipe page or post page instead
						if (
							session.status === 'completed' ||
							session.status === 'abandoned'
						) {
							diag.warn(
								'cooking',
								'Attempted to load completed/abandoned session',
								{
									sessionId,
									status: session.status,
								},
							)
							set({
								error: ct('storeSessionInactive').replace(
									'{status}',
									session.status,
								),
								isLoading: false,
							})
							return false
						}

						// Fetch recipe
						const recipeResponse = await getRecipeById(session.recipeId)
						if (!ownsLoad()) return false
						if (
							!recipeResponse.success ||
							recipeResponse.data?.id !== session.recipeId
						) {
							set({
								error: ct('storeFailedLoadRecipe'),
								isLoading: false,
							})
							return false
						}

						if (
							get().session?.sessionId === session.sessionId &&
							(get().session?.recoveryRevision ?? 0) >
								(session.recoveryRevision ?? 0)
						) {
							set({ isLoading: false })
							return false
						}
						set({
							session,
							sessionOwnerId: ownerId,
							recoveryOverlay: null,
							localTimers: restoreTimers(session, ownerId),
							recipe: recipeResponse.data,
							isLoading: false,
							interactionMode: 'ACTIVE', // loadSession = already past PREP
						})

						return true
					} catch (error) {
						if (ownsLoad())
							set({ error: ct('storeFailedLoadSession'), isLoading: false })
						return false
					} finally {
						if (generation === resumeGeneration && !ownsLoad())
							set({ isLoading: false })
					}
				},

				navigateToStep: async (direction, stepNumber) => {
					const { session, isPreviewMode, sessionOwnerId } = get()
					if (!session) return

					if (isPreviewMode) {
						// Pure state computation — no API call
						const totalSteps = session.totalSteps || 0
						let newStep = session.currentStep
						if (direction === 'next' && newStep < totalSteps) newStep++
						else if (direction === 'previous' && newStep > 1) newStep--
						else if (direction === 'goto' && stepNumber)
							newStep = Math.max(1, Math.min(stepNumber, totalSteps))
						set({ session: { ...session, currentStep: newStep } })
						return
					}
					if (!ownsCookRequest(session.sessionId, sessionOwnerId)) return

					try {
						const response = await apiNavigateStep(
							session.sessionId,
							direction,
							stepNumber,
						)
						if (
							response.success &&
							response.data &&
							ownsCookRequest(session.sessionId, sessionOwnerId)
						) {
							set({
								session: {
									...get().session!,
									currentStep: response.data.currentStep,
								},
							})
						}
					} catch (error) {
						logDevError('Failed to navigate step:', error)
						toast.error(ct('toastNavigateStepFailed'))
					}
				},

				completeStep: async (stepNumber: number) => {
					const { session, isPreviewMode, sessionOwnerId } = get()
					if (!session) return false

					if (isPreviewMode) {
						// Pure state — toggle step in completedSteps
						const completed = new Set(session.completedSteps)
						completed.add(stepNumber)
						set({
							session: {
								...session,
								completedSteps: Array.from(completed),
							},
						})
						return true
					}
					if (!ownsCookRequest(session.sessionId, sessionOwnerId)) return false

					try {
						const response = await apiCompleteStep(
							session.sessionId,
							stepNumber,
						)
						if (
							response.success &&
							response.data &&
							ownsCookRequest(session.sessionId, sessionOwnerId)
						) {
							set({
								session: {
									...get().session!,
									completedSteps: response.data.completedSteps,
								},
							})
							return true
						}
						return false
					} catch (error) {
						logDevError('Failed to complete step:', error)
						toast.error(ct('toastCompleteStepFailed'))
						return false
					}
				},

				startTimer: async (stepNumber: number) => {
					const { session, recipe, isPreviewMode } = get()
					if (!session || !recipe || session.status !== 'in_progress') return
					const ownerId = get().sessionOwnerId
					if (!isPreviewMode && !ownsCookRequest(session.sessionId, ownerId))
						return
					const timerSeconds =
						recipe.steps?.find(s => s.stepNumber === stepNumber)
							?.timerSeconds || 60
					const startRequestedAt = Date.now()
					const request = Symbol()
					markTimerChange(stepNumber)
					timerRequests.set(stepNumber, request)
					try {
						if (!isPreviewMode)
							await apiLogTimerEvent(session.sessionId, stepNumber, 'start')
						if (timerRequests.get(stepNumber) !== request) return
						if (!isPreviewMode && !ownsCookRequest(session.sessionId, ownerId))
							return
						if (
							get().session?.sessionId !== session.sessionId ||
							get().isPreviewMode !== isPreviewMode
						)
							return
						const localTimers = new Map(get().localTimers)
						localTimers.set(stepNumber, {
							initialDuration: timerSeconds,
							startedAt: Date.now(),
							remaining: timerSeconds,
							startWindow: [startRequestedAt, Date.now()],
						})
						set({ localTimers })
					} catch (error) {
						if (
							timerRequests.get(stepNumber) === request &&
							ownsCookRequest(session.sessionId, ownerId)
						) {
							logDevError('Failed to start timer:', error)
							toast.error(ct('toastStartTimerFailed'))
						}
					} finally {
						if (timerRequests.get(stepNumber) === request)
							timerRequests.delete(stepNumber)
					}
				},

				pauseTimer: (stepNumber: number) => {
					const { session, sessionOwnerId, isPreviewMode, localTimers } = get()
					if (
						!session ||
						session.status !== 'in_progress' ||
						(!isPreviewMode &&
							!ownsCookRequest(session.sessionId, sessionOwnerId))
					)
						return
					const timer = localTimers.get(stepNumber)
					if (!timer || timer.paused || timer.remaining <= 0) return
					const remaining = Math.min(
						timer.remaining,
						Math.max(
							0,
							timer.initialDuration -
								Math.floor(Math.max(0, Date.now() - timer.startedAt) / 1000),
						),
					)
					// Let the normal tick perform the one completion event if already due.
					if (remaining <= 0) return
					markTimerChange(stepNumber)
					const next = new Map(localTimers)
					next.set(stepNumber, {
						...timer,
						remaining,
						paused: true,
						localAdjusted: true,
					})
					set({ localTimers: next })
					if (!isPreviewMode)
						bindAdjustedTimer(
							session.sessionId,
							session.recipeId,
							sessionOwnerId,
							stepNumber,
						)
				},
				resumeTimer: (stepNumber: number) => {
					const { session, sessionOwnerId, isPreviewMode, localTimers } = get()
					if (
						!session ||
						session.status !== 'in_progress' ||
						(!isPreviewMode &&
							!ownsCookRequest(session.sessionId, sessionOwnerId))
					)
						return
					const timer = localTimers.get(stepNumber)
					if (!timer?.paused || timer.remaining <= 0) return
					markTimerChange(stepNumber)
					const next = new Map(localTimers)
					next.set(stepNumber, {
						...timer,
						initialDuration: timer.remaining,
						startedAt: Date.now(),
						paused: false,
						localAdjusted: true,
					})
					set({ localTimers: next })
					if (!isPreviewMode)
						bindAdjustedTimer(
							session.sessionId,
							session.recipeId,
							sessionOwnerId,
							stepNumber,
						)
				},
				skipTimer: async (stepNumber: number) => {
					const { session, localTimers, isPreviewMode, sessionOwnerId } = get()
					if (
						!session ||
						(!isPreviewMode &&
							!ownsCookRequest(session.sessionId, sessionOwnerId))
					)
						return
					// Remove immediately so an in-flight skip cannot turn into a natural completion.
					const hadRequest = timerRequests.delete(stepNumber)
					const timer = localTimers.get(stepNumber)
					if (!timer && !hadRequest) return
					markTimerChange(stepNumber)
					const nextTimers = new Map(localTimers)
					nextTimers.delete(stepNumber)
					set({ localTimers: nextTimers })
					if (isPreviewMode || !timer || timer.remaining <= 0) return
					try {
						await apiLogTimerEvent(session.sessionId, stepNumber, 'skip')
					} catch (error) {
						if (ownsCookRequest(session.sessionId, sessionOwnerId)) {
							logDevError('Failed to skip timer:', error)
							toast.error(ct('toastSkipTimerFailed'))
						}
					}
				},
				pauseCooking: async () => {
					const { session, isPreviewMode } = get()
					if (!session) return

					if (isPreviewMode) {
						set({ session: { ...session, status: 'paused' } })
						return
					}

					try {
						const response = await apiPauseSession(session.sessionId)
						if (
							response.success &&
							response.data &&
							ownsCookRequest(session.sessionId, get().sessionOwnerId)
						) {
							set({
								session: {
									...get().session!,
									status: 'paused',
									pausedAt: response.data.pauseAt, // BE uses pauseAt (not pausedAt)
								},
							})
						}
					} catch (error) {
						diag.error('cooking', 'PAUSE_SESSION exception', error)
						toast.error(ct('toastPauseSessionFailed'))
					}
				},

				resumeCooking: async () => {
					const { session, isPreviewMode } = get()
					if (!session) return

					if (isPreviewMode) {
						set({
							session: {
								...session,
								status: 'in_progress',
								pausedAt: undefined,
							},
						})
						return
					}

					diag.action('cooking', 'RESUME_COOKING clicked', {
						sessionId: session.sessionId,
					})
					try {
						diag.request(
							'cooking',
							`POST /cooking-sessions/${session.sessionId}/resume`,
							{},
						)
						const response = await apiResumeSession(session.sessionId)
						diag.response('cooking', `POST /resume`, response, response.success)

						if (
							response.success &&
							response.data &&
							get().session?.sessionId === session.sessionId &&
							get().session?.status === 'paused' &&
							get().sessionOwnerId === useAuthStore.getState().user?.userId
						) {
							set({
								session: {
									...get().session!,
									status: 'in_progress',
									pausedAt: undefined,
								},
							})
						}
					} catch (error) {
						diag.error('cooking', 'RESUME_COOKING exception', error)
						toast.error(ct('toastResumeSessionFailed'))
					}
				},

				completeCooking: async (rating?: number, notes?: string) => {
					const { session, isPreviewMode } = get()

					if (isPreviewMode) {
						// Preview mode — no API; every exit shares the media cleanup boundary.
						get().exitPreview()
						return null
					}

					diag.action('cooking', 'COMPLETE_COOKING clicked', {
						sessionId: session?.sessionId,
						rating,
						hasNotes: !!notes,
					})

					if (
						session?.status !== 'in_progress' ||
						completingSessions.has(session.sessionId)
					) {
						return null
					}
					const atStart = useAuthStore.getState()
					const ownerId = atStart.user?.userId
					if (!ownerId || !atStart.isAuthenticated || atStart.isLoggingOut)
						return null
					const isSameAccount = () => {
						const auth = useAuthStore.getState()
						return (
							auth.isAuthenticated &&
							!auth.isLoggingOut &&
							auth.user?.userId === ownerId
						)
					}
					const isCurrentSession = () =>
						isSameAccount() && get().session?.sessionId === session.sessionId
					completingSessions.add(session.sessionId)

					try {
						diag.request(
							'cooking',
							`POST /cooking-sessions/${session.sessionId}/complete`,
							{ rating, notes },
						)
						const body: { rating?: number; notes?: string } = {}
						if (rating != null) body.rating = rating
						if (notes) body.notes = notes
						const response = await apiCompleteSession(session.sessionId, body)
						if (!isCurrentSession()) return null
						diag.response(
							'cooking',
							`POST /complete`,
							response,
							response.success,
						)

						if (
							response.success &&
							response.data?.sessionId === session.sessionId
						) {
							diag.action('cooking', 'COMPLETE_COOKING success', {
								baseXpAwarded: response.data.baseXpAwarded,
								pendingXp: response.data.pendingXp,
								postDeadline: response.data.postDeadline,
							})
							// Update session status to completed and clear timers
							discardPending()
							// DON'T clear session/recipe yet — CookingPlayer still needs them for rendering
							// The UI will call clearSession() after closeCookingPanel()
							const { session } = get()
							if (session)
								clearAcceptedCookChoices(
									ownerId,
									session.sessionId,
									session.recipeId,
								)
							set({
								session: session
									? {
											...session,
											recoveryDecision: null,
											status: 'completed' as const,
										}
									: null,
								localTimers: new Map(), // Kill zombie timers
								pendingCookChoice: null,
								recoveryOverlay: null,
								error: null,
							})
							void refreshCookingBalance(ownerId)
							return response.data
						}

						// API returned failure
						set({
							error: response.message || ct('storeFailedLoadSession'),
						})
						return null
					} catch (error) {
						if (!isCurrentSession()) return null
						logDevError('Failed to complete session:', error)
						set({
							error: ct('storeNetworkError'),
						})
						return null
					} finally {
						completingSessions.delete(session.sessionId)
					}
				},

				abandonCooking: async () => {
					invalidatePendingResume()
					const { session, isPreviewMode } = get()
					if (!session) return

					if (isPreviewMode) {
						get().exitPreview()
						return
					}

					try {
						const response = await apiAbandonSession(session.sessionId)
						if (response.success) {
							const ownerId = useAuthStore.getState().user?.userId
							clearAcceptedCookChoices(
								ownerId,
								session.sessionId,
								session.recipeId,
							)
							discardPending()
							set({
								session: null,
								sessionOwnerId: null,
								recipe: null,
								localTimers: new Map(),
								checkedIngredients: {},
								interactionMode: null,
								cookChoiceNotes: [],
								pendingCookChoice: null,
								recoveryOverlay: null,
							})
							toast.info(ct('toastSessionAbandoned'))
						} else {
							logDevError('Failed to abandon session:', response.message)
							toast.error(ct('toastAbandonSessionFailed'))
						}
					} catch (error) {
						logDevError('Failed to abandon session:', error)
						toast.error(ct('toastAbandonSessionFailed'))
					}
				},

				clearSession: () => {
					invalidatePendingResume()
					const currentState = get()
					if (
						currentState.isPreviewMode ||
						isPreviewSessionId(currentState.session?.sessionId)
					) {
						currentState.exitPreview()
						return
					}

					discardPending()
					const ownerId = useAuthStore.getState().user?.userId
					clearAcceptedCookChoices(
						ownerId,
						currentState.session?.sessionId,
						currentState.recipe?.id,
					)
					set({
						session: null,
						sessionOwnerId: null,
						recipe: null,
						isLoading: false,
						error: null,
						isPreviewMode: false,
						previewPreviousState: null,
						localTimers: new Map(),
						checkedIngredients: {},
						interactionMode: null,
						cookChoiceNotes: [],
						pendingCookChoice: null,
						recoveryOverlay: null,
					})
				},

				/**
				 * Clear all active timers immediately.
				 * Used when showing completion modal to prevent zombie timers.
				 */
				clearAllTimers: () => {
					timerRequests.clear()
					set({ localTimers: new Map() })
				},

				toggleIngredient: (id: string) => {
					const { checkedIngredients } = get()
					set({
						checkedIngredients: {
							...checkedIngredients,
							[id]: !checkedIngredients[id],
						},
					})
				},

				clearCheckedIngredients: () => {
					set({ checkedIngredients: {} })
				},

				/**
				 * Start a preview cooking session with a local recipe — no backend session.
				 * Used by recipe creators to test-play their recipe before publishing.
				 */
				startPreviewCooking: (recipe: Recipe) => {
					invalidatePendingResume()
					const currentState = get()
					const authOwnerId = useAuthStore.getState().user?.userId ?? null
					const pendingCookChoice =
						currentState.pendingCookChoice?.recipeId === recipe.id &&
						currentState.pendingCookChoice.ownerId === authOwnerId
							? currentState.pendingCookChoice
							: null
					const previewPreviousState = currentState.isPreviewMode
						? currentState.previewPreviousState
						: isPreviewSessionId(currentState.session?.sessionId)
							? null
							: {
									session: currentState.session,
									sessionOwnerId: currentState.sessionOwnerId,
									viewerId: authOwnerId,
									recipe: currentState.recipe,
									checkedIngredients: currentState.checkedIngredients,
									localTimers: new Map(currentState.localTimers),
									interactionMode: currentState.interactionMode,
									cookChoiceNotes: (() => {
										const auth = useAuthStore.getState()
										const ownerId = auth.user?.userId ?? null
										if (
											!auth.isAuthenticated ||
											!ownerId ||
											!currentState.session ||
											!currentState.recipe ||
											!['in_progress', 'paused'].includes(
												currentState.session.status,
											)
										) {
											return []
										}
										return currentState.cookChoiceNotes.filter(
											note =>
												note.ownerId === ownerId &&
												note.sessionId === currentState.session?.sessionId &&
												note.recipeId === currentState.recipe?.id,
										)
									})(),
								}
					const mockSession: CookingSession = {
						sessionId: `preview-${Date.now()}`,
						recipeId: recipe.id || 'preview-unsaved',
						status: 'in_progress',
						currentStep: 1,
						totalSteps: recipe.steps?.length || 0,
						completedSteps: [],
						activeTimers: [],
						startedAt: new Date().toISOString(),
					}
					set({
						session: mockSession,
						sessionOwnerId: null,
						recipe,
						isPreviewMode: true,
						previewPreviousState,
						isLoading: false,
						error: null,
						localTimers: new Map(),
						checkedIngredients: {},
						interactionMode: 'PREP', // Preview starts in PREP too
						cookChoiceNotes: [],
						pendingCookChoice,
					})
				},

				/**
				 * Exit preview mode and clean up all state.
				 */
				exitPreview: () => {
					invalidatePendingResume()
					const { session, isPreviewMode, previewPreviousState } = get()
					const photoState = useStepPhotoStore.getState()
					const auth = useAuthStore.getState()
					const ownerId = auth.user?.userId ?? null
					const previous =
						!auth.isLoggingOut &&
						previewPreviousState?.viewerId === ownerId &&
						(!previewPreviousState.sessionOwnerId ||
							(auth.isAuthenticated &&
								previewPreviousState.sessionOwnerId === ownerId))
							? previewPreviousState
							: null
					if (
						(isPreviewMode || isPreviewSessionId(session?.sessionId)) &&
						session?.sessionId &&
						photoState.sessionId === session.sessionId &&
						photoState.ownerId === ownerId
					) {
						photoState.clearAllPhotos()
					}

					set({
						session: previous?.session ?? null,
						sessionOwnerId: previous?.sessionOwnerId ?? null,
						recipe: previous?.recipe ?? null,
						isPreviewMode: false,
						previewPreviousState: null,
						isLoading: false,
						error: null,
						localTimers: previous?.sessionOwnerId
							? new Map(
									Array.from(previous.localTimers, ([step, timer]) => [
										step,
										restoreLocalTimer(timer),
									]),
								)
							: (previous?.localTimers ?? new Map()),
						checkedIngredients: previous?.checkedIngredients ?? {},
						interactionMode: previous?.interactionMode ?? null,
						cookChoiceNotes:
							previous?.cookChoiceNotes.filter(
								note => note.ownerId === ownerId,
							) ?? [],
						pendingCookChoice: null,
					})
				},

				tickTimers: () => {
					const { localTimers, session, sessionOwnerId, isPreviewMode } = get()
					if (
						!session ||
						session.status !== 'in_progress' ||
						localTimers.size === 0
					)
						return
					if (
						!isPreviewMode &&
						!ownsCookRequest(session.sessionId, sessionOwnerId)
					)
						return

					const nextTimers = new Map(localTimers)
					const completed: [number, number][] = []
					const now = Date.now()
					for (const [step, timer] of localTimers) {
						if (timer.remaining <= 0 || timer.paused) continue
						const elapsed = Math.max(
							0,
							Math.floor((now - timer.startedAt) / 1000),
						)
						const remaining = Math.min(
							timer.remaining,
							Math.max(0, timer.initialDuration - elapsed),
						)
						if (remaining === timer.remaining) continue
						nextTimers.set(step, { ...timer, remaining })
						if (remaining === 0) completed.push([step, timer.startedAt])
					}
					if (
						!completed.length &&
						Array.from(nextTimers).every(
							([step, timer]) => timer === localTimers.get(step),
						)
					)
						return
					set({ localTimers: nextTimers })
					if (isPreviewMode) return
					for (const [step, startedAt] of completed) {
						const timer = get().localTimers.get(step)
						if (
							!ownsCookRequest(session.sessionId, sessionOwnerId) ||
							timer?.startedAt !== startedAt ||
							timer.remaining !== 0
						)
							continue
						apiLogTimerEvent(session.sessionId, step, 'complete').catch(err =>
							logDevError('Timer complete event failed:', err),
						)
					}
				},
				getTimerRemaining: (stepNumber: number) => {
					const timer = get().localTimers.get(stepNumber)
					return timer ? timer.remaining : null
				},

				// ===========================================
				// CO-COOKING ROOM ACTIONS
				// ===========================================

				createRoom: async (recipeId: string) => {
					set({ isLoading: true, error: null })
					try {
						const response = await apiCreateRoom({ recipeId })
						if (!response.success || !response.data) {
							set({
								error: response.message || ct('storeFailedCreateRoom'),
								isLoading: false,
							})
							return null
						}

						const room: CookingRoom = response.data
						const userId = useAuthStore.getState().user?.userId
						if (!(await hydrateCookRoomSession(room))) {
							return null
						}

						set({
							roomCode: room.roomCode,
							participants: room.participants,
							isInRoom: true,
							isHost: room.hostUserId === userId,
							isLoading: false,
						})

						return room.roomCode
					} catch (error) {
						logDevError('[cookingStore] createRoom failed:', error)
						set({ error: ct('storeFailedCreateRoom'), isLoading: false })
						return null
					}
				},

				joinRoom: async (roomCode: string, role?: string) => {
					const beforeJoin = get()
					const userId = useAuthStore.getState().user?.userId
					const isSpectatorUpgrade =
						role?.toUpperCase() === 'COOK' &&
						beforeJoin.isInRoom &&
						beforeJoin.roomCode?.toUpperCase() === roomCode.toUpperCase() &&
						beforeJoin.participants.some(
							participant =>
								participant.userId === userId &&
								participant.role === 'SPECTATOR',
						)
					set({ isLoading: true, error: null })
					try {
						const response = await apiJoinRoom({
							roomCode,
							role: role as 'COOK' | 'SPECTATOR' | undefined,
						})
						if (!response.success || !response.data) {
							set({
								error: response.message || ct('storeFailedJoinRoom'),
								isLoading: false,
							})
							return false
						}

						const room: CookingRoom = response.data
						const isSpectator = role?.toUpperCase() === 'SPECTATOR'

						if (isSpectator) {
							const recipeResponse = await getRecipeById(room.recipeId)
							if (!recipeResponse.success || !recipeResponse.data) {
								await rollbackRoomEntry(
									room.roomCode,
									ct('storeFailedLoadRecipe'),
								)
								return false
							}
							set({ recipe: recipeResponse.data })
						} else if (
							!(await hydrateCookRoomSession(room, !isSpectatorUpgrade))
						) {
							return false
						}

						set({
							roomCode: room.roomCode,
							participants: room.participants,
							isInRoom: true,
							isHost: room.hostUserId === userId,
							isLoading: false,
						})

						return true
					} catch (error) {
						logDevError('[cookingStore] joinRoom failed:', error)
						set({ error: ct('storeFailedJoinRoom'), isLoading: false })
						return false
					}
				},

				leaveRoom: async () => {
					const { roomCode } = get()
					if (!roomCode) return true

					try {
						const response = await apiLeaveRoom(roomCode)
						if (!response.success) {
							logDevError('[cookingStore] leaveRoom failed:', response)
							set({
								error: response.message || ct('storeFailedLeaveRoom'),
							})
							return false
						}
					} catch (error) {
						logDevError('[cookingStore] leaveRoom failed:', error)
						set({ error: ct('storeFailedLeaveRoom') })
						return false
					}

					set({
						roomCode: null,
						participants: [],
						isInRoom: false,
						isHost: false,
						error: null,
					})
					return true
				},

				refreshRoom: async () => {
					const { roomCode } = get()
					if (!roomCode) return

					try {
						const response = await apiGetRoom(roomCode)
						if (response.success && response.data) {
							const room: CookingRoom = response.data
							const userId = useAuthStore.getState().user?.userId

							set({
								participants: room.participants,
								isHost: room.hostUserId === userId,
							})
						}
					} catch (e) {
						logDevError('refreshRoom failed', e)
					}
				},

				handleRoomEvent: (event: RoomEvent) => {
					const { participants } = get()

					switch (event.type) {
						case 'PARTICIPANT_JOINED':
						case 'PARTICIPANT_ROLE_CHANGED': {
							// Refresh full room state to get new participant
							get().refreshRoom()
							break
						}
						case 'PARTICIPANT_LEFT': {
							set({
								participants: participants.filter(
									p => p.userId !== event.userId,
								),
							})
							break
						}
						case 'HOST_TRANSFERRED': {
							const newHostId = event.data?.newHostUserId as string
							const userId = useAuthStore.getState().user?.userId
							set({
								isHost: newHostId === userId,
								participants: participants.map(p => ({
									...p,
									isHost: p.userId === newHostId,
								})),
							})
							break
						}
						case 'STEP_NAVIGATED':
						case 'STEP_COMPLETED': {
							const stepNumber = event.data?.stepNumber as number
							const completedSteps = event.data?.completedSteps as
								| number[]
								| undefined
							set({
								participants: participants.map(p =>
									p.userId === event.userId
										? {
												...p,
												currentStep: stepNumber ?? p.currentStep,
												completedSteps: completedSteps ?? p.completedSteps,
											}
										: p,
								),
							})
							break
						}
						case 'ROOM_DISSOLVED': {
							set({
								roomCode: null,
								participants: [],
								isInRoom: false,
								isHost: false,
							})
							break
						}
						// TIMER_STARTED, TIMER_COMPLETED, REACTION, SESSION_COMPLETED
						// These are informational — UI handles them directly via the hook callback
						default:
							break
					}
				},

				clearRoom: () => {
					set({
						roomCode: null,
						participants: [],
						isInRoom: false,
						isHost: false,
					})
				},
			}
		},
		{
			name: 'chefkix-cooking-session',
			// Persist session IDs, checklist state, active timers, and render mode preference
			partialize: state => {
				const isPreview =
					state.isPreviewMode || isPreviewSessionId(state.session?.sessionId)
				const preservedState = isPreview ? state.previewPreviousState : null
				const session = isPreview
					? (preservedState?.session ?? null)
					: state.session

				return {
					session: session
						? {
								sessionId: session.sessionId,
								recipeId: session.recipeId,
							}
						: null,
					sessionOwnerId: isPreview
						? (preservedState?.sessionOwnerId ?? null)
						: state.sessionOwnerId,
					recipe: isPreview ? (preservedState?.recipe ?? null) : state.recipe,
					checkedIngredients: isPreview
						? (preservedState?.checkedIngredients ?? {})
						: state.checkedIngredients,
					localTimers: Array.from(
						(isPreview
							? (preservedState?.localTimers ?? new Map())
							: state.localTimers
						).entries(),
					),
					cookChoiceNotes: (() => {
						const auth = useAuthStore.getState()
						const ownerId = auth.user?.userId ?? null
						const authReady = auth.isHydrated
						const activeSession = isPreview
							? preservedState?.session
							: state.session
						const activeRecipe = isPreview
							? preservedState?.recipe
							: state.recipe
						const notes = isPreview
							? (preservedState?.cookChoiceNotes ?? [])
							: state.cookChoiceNotes
						if (
							!activeSession ||
							!activeRecipe ||
							(activeSession.status != null &&
								!['in_progress', 'paused'].includes(activeSession.status)) ||
							activeSession.sessionId == null ||
							activeSession.recipeId !== activeRecipe.id
						) {
							return []
						}
						const scopedNotes = notes.filter(
							note =>
								typeof note.ownerId === 'string' &&
								!!note.ownerId &&
								note.sessionId === activeSession.sessionId &&
								note.recipeId === activeRecipe.id,
						)
						if (!authReady) {
							// Auth rehydrates in a separate persisted store. Keep only the
							// exact session/recipe scope until that owner is known; the UI
							// cannot expose these notes while auth is unresolved.
							return scopedNotes
						}
						if (!auth.isAuthenticated || !ownerId) {
							return []
						}
						return scopedNotes.filter(
							note =>
								note.ownerId === ownerId &&
								note.sessionId === activeSession.sessionId &&
								note.recipeId === activeRecipe.id,
						)
					})(),
					stepRenderMode: state.stepRenderMode,
					roomCode: state.roomCode,
					participants: state.participants,
					isInRoom: state.isInRoom,
					isHost: state.isHost,
				}
			},
			merge: (persisted: unknown, currentState: CookingState) => {
				const p = persisted as Partial<
					CookingState & {
						localTimers: [number, LocalCookingTimer][]
					}
				>
				const timersArray = Array.isArray(p?.localTimers) ? p.localTimers : []
				const rehydratedTimers = new Map<number, LocalCookingTimer>()
				for (const [step, timer] of timersArray) {
					if (
						!timer ||
						!Number.isInteger(step) ||
						step < 1 ||
						!Number.isFinite(timer.startedAt) ||
						!Number.isFinite(timer.initialDuration) ||
						!Number.isFinite(timer.remaining) ||
						timer.initialDuration < 0 ||
						timer.remaining < 0
					)
						continue
					rehydratedTimers.set(step, restoreLocalTimer(timer))
				}
				const isLegacyPreview =
					p?.isPreviewMode === true || isPreviewSessionId(p?.session?.sessionId)
				const auth = useAuthStore.getState()
				const ownerId = auth.user?.userId ?? null
				const authReady = auth.isHydrated
				const persistedNotes = Array.isArray(p?.cookChoiceNotes)
					? (p.cookChoiceNotes as CookChoiceNote[]).filter(
							note =>
								!isLegacyPreview &&
								typeof note?.sessionId === 'string' &&
								typeof note?.recipeId === 'string' &&
								Number.isInteger(note?.stepNumber) &&
								note.stepNumber > 0 &&
								typeof note?.originalIngredient === 'string' &&
								!!note.originalIngredient.trim() &&
								typeof note?.substituteIngredient === 'string' &&
								!!note.substituteIngredient.trim() &&
								(note.authoredVariation == null ||
									isValidAuthoredStepVariation(note.authoredVariation)) &&
								typeof note.ownerId === 'string' &&
								!!note.ownerId &&
								(!authReady ||
									(auth.isAuthenticated &&
										!!ownerId &&
										note.ownerId === ownerId)) &&
								note.sessionId === p?.session?.sessionId &&
								note.recipeId === p?.session?.recipeId,
						)
					: []
				return {
					...currentState,
					...p,
					recoveryOverlay: null,
					sessionOwnerId: isLegacyPreview ? null : (p?.sessionOwnerId ?? null),
					session: isLegacyPreview
						? null
						: Object.prototype.hasOwnProperty.call(p, 'session')
							? p?.session
								? ({
										sessionId: p.session.sessionId,
										recipeId: p.session.recipeId,
									} as CookingSession)
								: null
							: currentState.session,
					recipe: isLegacyPreview
						? null
						: Object.prototype.hasOwnProperty.call(p, 'recipe')
							? (p?.recipe ?? null)
							: currentState.recipe,
					isPreviewMode: false,
					previewPreviousState: null,
					pendingCookChoice: null,
					checkedIngredients: isLegacyPreview
						? {}
						: (p?.checkedIngredients ?? currentState.checkedIngredients),
					cookChoiceNotes: persistedNotes,
					localTimers: isLegacyPreview ? new Map() : rehydratedTimers,
					stepRenderMode: (p?.stepRenderMode as StepRenderMode) || 'full',
				}
			},
		},
	),
)
