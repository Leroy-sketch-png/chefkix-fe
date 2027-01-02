import { api } from '@/lib/axios'
import { API_ENDPOINTS } from '@/constants/api'
import { ApiResponse } from '@/lib/types'
import { AxiosError } from 'axios'
import { trackEvent } from '@/lib/eventTracker'
import { logDevError } from '@/lib/dev-log'

// ============================================
// TYPES - Based on implemented_spec/08-cooking-sessions.txt
// ============================================

export type SessionStatus =
	| 'in_progress'
	| 'paused'
	| 'completed'
	| 'abandoned'
	| 'posted'
	| 'post_deleted'
	| 'expired'

export interface TimerEvent {
	stepNumber: number
	event: 'start' | 'complete' | 'skip'
	clientTimestamp: string
	serverTimestamp?: string
}

export interface ActiveTimer {
	stepNumber: number
	totalSeconds: number
	startedAt: string
	remainingSeconds: number
}

export interface CookingSessionRecipe {
	id: string
	title: string
	xpReward: number
	cookTimeMinutes: number
	totalSteps: number
	coverImageUrl?: string[] // BE returns array - FE should use [0] for thumbnail
}

export interface CookingSession {
	sessionId: string
	recipeId: string
	recipe?: CookingSessionRecipe
	status: SessionStatus
	currentStep: number
	totalSteps?: number
	completedSteps: number[]
	activeTimers: ActiveTimer[]
	startedAt: string
	pausedAt?: string
	completedAt?: string
	// XP tracking (set after completion)
	baseXpAwarded?: number
	pendingXp?: number
	remainingXpAwarded?: number
	// Post linking
	postId?: string
	postDeadline?: string
	daysRemaining?: number
	// Validation
	flagged?: boolean
	flagReason?: string
	// Completion data
	rating?: number
	notes?: string
	recoveryDecision?: CookingRecoveryDecision | null
	recoveryRevision?: number
}

export type CookingRecoveryIntent =
	| 're_emulsify_dressing'
	| 'liquid_thin'
	| 'liquid_thick'
	| 'oversalted'
	| 'dry_dough'
	| 'early_grainy_cream'
export type CookingRecoveryQualifier = 'unseasoned' | 'plain' | 'exact'
export interface CookingRecoveryDecision {
	operationId: string
	recipeRevision: string
	profileRevision?: string | null
	currentStep: number
	intent: CookingRecoveryIntent
	supplyIndexes: number[]
	supplyQualifiers: CookingRecoveryQualifier[]
	decisionRevision: number
}
export interface CookingRecoveryDecisionRequest {
	operationId: string
	recipeRevision: string
	profileRevision?: string
	currentStep: number
	intent: CookingRecoveryIntent
	supplyIndexes: number[]
	supplyQualifiers: CookingRecoveryQualifier[]
	expectedDecisionRevision?: number
}
export interface CookingRecoveryUndoRequest {
	operationId: string
	expectedDecisionRevision: number
}

export interface SessionHistoryItem {
	sessionId: string
	recipeId: string
	recipeTitle: string
	coverImageUrl?: string[] // BE returns array - FE should use [0] for thumbnail
	status: SessionStatus
	startedAt: string
	completedAt?: string
	xpEarned?: number
	baseXpAwarded?: number
	pendingXp?: number
	postDeadline?: string
	daysRemaining?: number
	postId?: string | null
}

export interface StartSessionResponse {
	sessionId: string
	recipeId: string
	startedAt: string
	status: 'in_progress'
	currentStep: number
	totalSteps: number
	activeTimers: []
	recipe: CookingSessionRecipe
}

export type SubstitutionFeedbackChoice = 'accept' | 'reject' | 'skip'
export type SubstitutionTasteFeedback = 'up' | 'neutral' | 'down'

export interface SubstitutionFeedbackRequest {
	originalIngredient: string
	substituteIngredient?: string
	choice: SubstitutionFeedbackChoice
	technique?: string
	cuisine?: string
	sessionCompleted?: boolean
	userRating?: number
	tasteFeedback?: SubstitutionTasteFeedback
	shared?: boolean
}

export interface SubstitutionFeedbackResponse {
	recorded: boolean
	eventId?: string
}

export interface CompleteSessionResponse {
	sessionId: string
	status: 'completed'
	completedAt: string
	baseXpAwarded: number
	recipeXpAwarded: number
	coOpBonusXp: number
	pendingXp: number
	completedChallengeRewards: CompletedChallengeReward[]
	xpDeliveryStatus: 'APPLIED' | 'QUEUED'
	xpBreakdown?: {
		base: number
		baseReason: string
		steps: number
		stepsReason: string
		time: number
		timeReason: string
		techniques?: number
		techniquesReason?: string
		total: number
	}
	postDeadline: string
	message: string
	// Level-up tracking for celebration
	leveledUp?: boolean
	oldLevel?: number
	newLevel?: number
	currentXp?: number
	xpToNextLevel?: number
	// Co-op multiplier — only set when cooking in a room with 2+ cooks
	xpMultiplier?: number // 1.2 (duo) or 1.1 (group), null if solo
	xpMultiplierReason?: string // "CO_OP_DUO" or "CO_OP_GROUP"
}

export interface CompletedChallengeReward {
	completed: boolean
	challengeKind: 'DAILY' | 'WEEKLY' | 'SEASONAL'
	challengeId: string
	challengeTitle: string
	bonusXp: number
}

export interface LinkPostResponse {
	sessionId: string
	postId: string
	xpAwarded: number
	totalXpForRecipe: number
	badgesEarned: string[]
	creatorBonusAwarded: boolean
}

export interface CookingXpCredit {
	sessionId: string
	postId: string
	cook: {
		completion: CookingCredit
		link: CookingCredit
	}
}

export interface CookingCredit {
	state: 'RECORDED' | 'UNCONFIRMED' | 'LEGACY_UNKNOWN'
	creditedXp: number | null
}

export type CookingXpCreditRead =
	| { kind: 'receipt'; data: CookingXpCredit }
	| { kind: 'unavailable'; retryable: boolean }

const isCookingCredit = (value: CookingCredit | null | undefined) =>
	!!value &&
	(['RECORDED', 'UNCONFIRMED', 'LEGACY_UNKNOWN'] as const).includes(
		value.state,
	) &&
	(value.creditedXp == null ||
		(value.state === 'RECORDED' &&
			Number.isFinite(value.creditedXp) &&
			value.creditedXp >= 0))

/** Read-only receipt; link responses and profile balances do not prove credit. */
export const getCookingXpCredit = async (
	sessionId: string,
	postId: string,
): Promise<CookingXpCreditRead> => {
	try {
		const response = await api.get<ApiResponse<CookingXpCredit>>(
			API_ENDPOINTS.COOKING_SESSIONS.XP_CREDIT(sessionId),
			{ params: { postId }, timeout: 3000 },
		)
		const data = response.data.data
		return response.status >= 200 &&
			response.status < 300 &&
			response.data.success &&
			data?.sessionId === sessionId &&
			data.postId === postId &&
			isCookingCredit(data.cook?.completion) &&
			isCookingCredit(data.cook?.link)
			? { kind: 'receipt', data }
			: { kind: 'unavailable', retryable: false }
	} catch (error) {
		const status = (error as AxiosError | null)?.response?.status
		// Older servers have no receipt endpoint. Do not retry a 4xx or infer credit.
		return {
			kind: 'unavailable',
			retryable: status == null || status === 429 || status >= 500,
		}
	}
}

export interface SubstitutionFeedbackCommand {
	clientFeedbackId: string
	originalIngredient: string
	substituteIngredient: string
	candidateReceipt: string
	accepted: boolean
	technique?: string
	cuisine?: string
	userRating?: number
}

// ============================================
// SERVICE FUNCTIONS
// ============================================

export const submitSubstitutionFeedback = async (
	sessionId: string,
	command: SubstitutionFeedbackCommand | SubstitutionFeedbackRequest,
): Promise<ApiResponse<string | SubstitutionFeedbackResponse>> => {
	try {
		const response = await api.post<
			ApiResponse<string | SubstitutionFeedbackResponse>
		>(API_ENDPOINTS.COOKING_SESSIONS.SUBSTITUTION_FEEDBACK(sessionId), command)
		return response.data
	} catch (error) {
		logDevError('substitution feedback failed:', error)
		const axiosError = error as AxiosError<
			ApiResponse<string | SubstitutionFeedbackResponse>
		>
		if (axiosError.response) return axiosError.response.data
		return {
			success: false,
			message: 'Failed to record substitution feedback',
			statusCode: 500,
		}
	}
}

/**
 * Start a new cooking session for a recipe.
 * Only ONE active session per user at a time.
 */
export const startSession = async (
	recipeId: string,
): Promise<ApiResponse<StartSessionResponse>> => {
	try {
		const response = await api.post<ApiResponse<StartSessionResponse>>(
			API_ENDPOINTS.COOKING_SESSIONS.BASE,
			{ recipeId },
		)
		if (response.data.success) {
			trackEvent('COOKING_STARTED', recipeId, 'recipe')
		}
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<StartSessionResponse>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to start cooking session',
			statusCode: 500,
		}
	}
}

/**
 * Get the user's currently active session (if any).
 * Use for app resume / restoring cooking UI state.
 */
export const getCurrentSession = async (requestOptions?: {
	timeoutMs?: number
}): Promise<ApiResponse<CookingSession | null>> => {
	try {
		const response = await api.get<ApiResponse<CookingSession | null>>(
			API_ENDPOINTS.COOKING_SESSIONS.CURRENT,
			{ timeout: requestOptions?.timeoutMs },
		)
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<CookingSession | null>>
		if (axiosError.response) {
			logDevError('response failed:', error)
			return axiosError.response.data
		}
		logDevError('response failed:', error)
		return {
			success: false,
			message: 'Failed to get current session',
			statusCode: 500,
		}
	}
}

/**
 * Get a specific session by ID.
 */
export const getSessionById = async (
	sessionId: string,
): Promise<ApiResponse<CookingSession>> => {
	try {
		const response = await api.get<ApiResponse<CookingSession>>(
			API_ENDPOINTS.COOKING_SESSIONS.GET_BY_ID(sessionId),
		)
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<CookingSession>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to get session',
			statusCode: 500,
		}
	}
}

export type ReviewedRecoveryOffer = {
	intent: 're_emulsify_dressing'
	recipeRevision: string
	profileRevision: string
	currentStep: number
	futureStep: number
}

export const getReviewedRecoveryOffer = async (sessionId: string) => {
	try {
		const response = await api.get<ApiResponse<ReviewedRecoveryOffer>>(
			`${API_ENDPOINTS.COOKING_SESSIONS.RECOVERY(sessionId)}/reviewed-technique`,
		)
		return response.data.success ? (response.data.data ?? null) : null
	} catch {
		return null
	}
}

export const saveCookingRecoveryDecision = async (
	sessionId: string,
	request: CookingRecoveryDecisionRequest,
): Promise<ApiResponse<CookingRecoveryDecision>> => {
	try {
		const response = await api.post<ApiResponse<CookingRecoveryDecision>>(
			API_ENDPOINTS.COOKING_SESSIONS.RECOVERY(sessionId),
			request,
		)
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<CookingRecoveryDecision>>
		if (axiosError.response)
			return {
				success: false,
				message: 'Failed to save cooking recovery',
				statusCode: axiosError.response.status,
			}
		return {
			success: false,
			message: 'Failed to save cooking recovery',
			statusCode: 500,
		}
	}
}

export const undoCookingRecoveryDecision = async (
	sessionId: string,
	request: CookingRecoveryUndoRequest,
): Promise<ApiResponse<CookingRecoveryDecision | null>> => {
	try {
		const response = await api.post<
			ApiResponse<CookingRecoveryDecision | null>
		>(API_ENDPOINTS.COOKING_SESSIONS.RECOVERY_UNDO(sessionId), request)
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<
			ApiResponse<CookingRecoveryDecision | null>
		>
		return {
			success: false,
			message: 'Failed to undo cooking recovery',
			statusCode: axiosError.response?.status ?? 500,
		}
	}
}

/**
 * Get session history with optional status filter.
 * @param status Filter by status: 'completed' | 'posted' | 'post_deleted' | 'expired' | 'abandoned' | 'all'
 */
export const getSessionHistory = async (
	params?: {
		status?: SessionStatus | 'all'
		page?: number
		size?: number
	},
	requestOptions?: { timeoutMs?: number },
): Promise<
	ApiResponse<{
		sessions: SessionHistoryItem[]
		pagination: { page: number; size: number; total: number }
	}>
> => {
	try {
		const queryParams = params
			? {
					page: params.page,
					size: params.size,
					statusFilter: params.status,
				}
			: undefined
		const response = await api.get<
			ApiResponse<{
				sessions: SessionHistoryItem[]
				pagination: { page: number; size: number; total: number }
			}>
		>(API_ENDPOINTS.COOKING_SESSIONS.BASE, {
			params: queryParams,
			timeout: requestOptions?.timeoutMs,
		})
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<
			ApiResponse<{
				sessions: SessionHistoryItem[]
				pagination: { page: number; size: number; total: number }
			}>
		>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to get session history',
			statusCode: 500,
		}
	}
}

/**
 * Get pending sessions (completed but not yet posted) via dedicated endpoint.
 */
export const getPendingSessions = async (requestOptions?: {
	timeoutMs?: number
}): Promise<ApiResponse<SessionHistoryItem[]>> => {
	try {
		const response = await api.get<ApiResponse<SessionHistoryItem[]>>(
			API_ENDPOINTS.COOKING_SESSIONS.PENDING,
			{ timeout: requestOptions?.timeoutMs },
		)
		return response.data
	} catch (error) {
		logDevError('pending failed:', error)
		const axiosError = error as AxiosError<ApiResponse<SessionHistoryItem[]>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to get pending sessions',
			statusCode: 500,
		}
	}
}

/**
 * Navigate between steps in a cooking session.
 */
export const navigateStep = async (
	sessionId: string,
	action: 'next' | 'previous' | 'goto',
	targetStep?: number,
): Promise<
	ApiResponse<{
		sessionId: string
		currentStep: number
		previousStep: number
		activeTimers: ActiveTimer[]
	}>
> => {
	try {
		const response = await api.post<
			ApiResponse<{
				sessionId: string
				currentStep: number
				previousStep: number
				activeTimers: ActiveTimer[]
			}>
		>(API_ENDPOINTS.COOKING_SESSIONS.NAVIGATE(sessionId), {
			action,
			targetStep,
		})
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<
			ApiResponse<{
				sessionId: string
				currentStep: number
				previousStep: number
				activeTimers: ActiveTimer[]
			}>
		>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to navigate step',
			statusCode: 500,
		}
	}
}

/**
 * Complete Step Response type
 */
export interface CompleteStepResponse {
	sessionId: string
	completedStep: number
	completedSteps: number[]
	totalSteps: number
	allStepsComplete: boolean
	alreadyCompleted: boolean
}

/**
 * Mark a step as completed.
 * Separate from navigation - users can complete steps in any order (non-linear cooking).
 * Idempotent: completing an already-completed step returns success without duplicating.
 */
export const completeStep = async (
	sessionId: string,
	stepNumber: number,
): Promise<ApiResponse<CompleteStepResponse>> => {
	try {
		const response = await api.post<ApiResponse<CompleteStepResponse>>(
			API_ENDPOINTS.COOKING_SESSIONS.COMPLETE_STEP(sessionId),
			{ stepNumber },
		)
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<CompleteStepResponse>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to complete step',
			statusCode: 500,
		}
	}
}

/**
 * Log a timer event (start, complete, skip).
 * Used for anti-cheat validation.
 */
export const logTimerEvent = async (
	sessionId: string,
	stepNumber: number,
	event: 'start' | 'complete' | 'skip',
): Promise<ApiResponse<{ logged: boolean }>> => {
	try {
		const response = await api.post<ApiResponse<{ logged: boolean }>>(
			API_ENDPOINTS.COOKING_SESSIONS.TIMER_EVENT(sessionId),
			{
				stepNumber,
				event,
				clientTimestamp: new Date().toISOString(),
			},
		)
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<{ logged: boolean }>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to log timer event',
			statusCode: 500,
		}
	}
}

/**
 * Pause a cooking session.
 * Can only pause when NO timers are running.
 */
export const pauseSession = async (
	sessionId: string,
): Promise<
	ApiResponse<{
		sessionId: string
		status: 'paused'
		pauseAt: string // BE field name: pauseAt (not pausedAt)
		resumeDeadline: string
	}>
> => {
	try {
		const response = await api.post<
			ApiResponse<{
				sessionId: string
				status: 'paused'
				pauseAt: string
				resumeDeadline: string
			}>
		>(API_ENDPOINTS.COOKING_SESSIONS.PAUSE(sessionId))
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<
			ApiResponse<{
				sessionId: string
				status: 'paused'
				pauseAt: string
				resumeDeadline: string
			}>
		>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to pause session',
			statusCode: 500,
		}
	}
}

/**
 * Resume a paused session.
 */
export const resumeSession = async (
	sessionId: string,
): Promise<
	ApiResponse<{
		sessionId: string
		status: 'in_progress'
		resumeAt: string // BE field name: resumeAt (not resumedAt)
	}>
> => {
	try {
		const response = await api.post<
			ApiResponse<{
				sessionId: string
				status: 'in_progress'
				resumeAt: string
			}>
		>(API_ENDPOINTS.COOKING_SESSIONS.RESUME(sessionId))
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<
			ApiResponse<{
				sessionId: string
				status: 'in_progress'
				resumeAt: string
			}>
		>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to resume session',
			statusCode: 500,
		}
	}
}

/**
 * Complete a cooking session.
 * Awards 30% of XP immediately. Remaining 70% unlocked by posting.
 */
export const completeSession = async (
	sessionId: string,
	data?: { rating?: number; notes?: string },
): Promise<ApiResponse<CompleteSessionResponse>> => {
	try {
		const response = await api.post<ApiResponse<CompleteSessionResponse>>(
			API_ENDPOINTS.COOKING_SESSIONS.COMPLETE(sessionId),
			data || {},
		)
		if (response.data.success) {
			trackEvent('COOKING_COMPLETED', sessionId, 'session')
		}
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<CompleteSessionResponse>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to complete session',
			statusCode: 500,
		}
	}
}

/**
 * Link a post to a completed session.
 * Awards remaining 70% XP (with decay based on days since completion).
 */
export const linkPostToSession = async (
	sessionId: string,
	postId: string,
	requestOptions?: { timeoutMs?: number },
): Promise<ApiResponse<LinkPostResponse>> => {
	try {
		const response = await api.post<ApiResponse<LinkPostResponse>>(
			API_ENDPOINTS.COOKING_SESSIONS.LINK_POST(sessionId),
			{ postId },
			{ timeout: requestOptions?.timeoutMs },
		)
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<LinkPostResponse>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to link post to session',
			statusCode: 500,
		}
	}
}

/**
 * Abandon a cooking session.
 * Sets status to 'abandoned'. Cannot be resumed.
 */
export const abandonSession = async (
	sessionId: string,
): Promise<ApiResponse<{ abandoned: boolean }>> => {
	try {
		const response = await api.post<ApiResponse<{ abandoned: boolean }>>(
			API_ENDPOINTS.COOKING_SESSIONS.ABANDON(sessionId),
		)
		if (response.data.success) {
			trackEvent('COOKING_ABANDONED', sessionId, 'session')
		}
		return response.data
	} catch (error) {
		logDevError('response failed:', error)
		const axiosError = error as AxiosError<ApiResponse<{ abandoned: boolean }>>
		if (axiosError.response) {
			return axiosError.response.data
		}
		return {
			success: false,
			message: 'Failed to abandon session',
			statusCode: 500,
		}
	}
}

// Alias for logTimerEvent for consistency
export const recordTimerEvent = logTimerEvent
