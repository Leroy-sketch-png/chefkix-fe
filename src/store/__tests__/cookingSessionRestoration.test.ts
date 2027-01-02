import { useCookingStore } from '@/store/cookingStore'
import { useAuthStore } from '@/store/authStore'
import {
	abandonSession,
	getCurrentSession,
	startSession,
} from '@/services/cookingSession'
import { getRecipeById } from '@/services/recipe'
import { getRoom } from '@/services/cookingRoom'
import type { Recipe } from '@/lib/types/recipe'
import { writeAcceptedCookChoice } from '@/lib/cooking/accepted-choice-storage'

jest.mock('@/services/cookingSession', () => ({
	startSession: jest.fn(),
	getCurrentSession: jest.fn(),
	getSessionById: jest.fn(),
	navigateStep: jest.fn(),
	completeStep: jest.fn(),
	logTimerEvent: jest.fn(),
	pauseSession: jest.fn(),
	resumeSession: jest.fn(),
	completeSession: jest.fn(),
	abandonSession: jest.fn(),
}))

jest.mock('@/services/recipe', () => ({ getRecipeById: jest.fn() }))
jest.mock('@/services/cookingRoom', () => ({
	createRoom: jest.fn(),
	joinRoom: jest.fn(),
	leaveRoom: jest.fn(),
	getRoom: jest.fn(),
}))
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }))

const mockCurrentSession = getCurrentSession as jest.Mock
const mockAbandonSession = abandonSession as jest.Mock
const mockStartSession = startSession as jest.Mock
const mockRecipe = getRecipeById as jest.Mock
const partialSession = {
	sessionId: 'session-1',
	recipeId: 'recipe-1',
	status: undefined,
	currentStep: 3,
}
const restoredSession = {
	...partialSession,
	status: 'in_progress',
	totalSteps: 6,
	completedSteps: [1, 2],
	activeTimers: [],
}
const recipe = { id: 'recipe-1', title: 'Pho', steps: [] } as Recipe
const startedSessionResponse = {
	success: true,
	statusCode: 200,
	data: {
		sessionId: 'started-session-1',
		recipeId: 'recipe-1',
		startedAt: '2026-12-14T00:00:00Z',
		status: 'in_progress',
		currentStep: 1,
		totalSteps: 1,
		activeTimers: [],
		recipe: { id: 'recipe-1', title: 'Pho', xpReward: 0, cookTimeMinutes: 1 },
	},
}

function deferred<T>() {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(res => {
		resolve = res
	})
	return { promise, resolve }
}

describe('cooking session restoration', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		localStorage.removeItem('chefkix-cooking-session')
		useCookingStore.setState({
			session: partialSession as never,
			sessionOwnerId: null,
			recipe: null,
			isLoading: false,
			error: null,
			interactionMode: null,
			isPreviewMode: false,
			previewPreviousState: null,
			checkedIngredients: {},
			cookChoiceNotes: [],
			localTimers: new Map(),
		})
		useAuthStore.setState({
			user: null,
			accessToken: null,
			isAuthenticated: false,
		})
	})

	it('uses the already loaded exact recipe after a successful start instead of stranding the session on a failed refetch', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		mockStartSession.mockResolvedValue(startedSessionResponse)
		mockRecipe.mockResolvedValue({
			success: false,
			statusCode: 503,
			message: 'Recipe read temporarily unavailable',
		})

		const startWithLoadedRecipe = useCookingStore.getState()
			.startCooking as unknown as (
			recipeId: string,
			loadedRecipe?: Recipe,
		) => Promise<boolean>

		await expect(startWithLoadedRecipe('recipe-1', recipe)).resolves.toBe(true)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
		expect(mockStartSession).toHaveBeenCalledWith('recipe-1')
		expect(mockRecipe).not.toHaveBeenCalled()
		expect(useCookingStore.getState()).toMatchObject({
			session: expect.objectContaining({
				sessionId: 'started-session-1',
				recipeId: 'recipe-1',
				status: 'in_progress',
				completedSteps: [],
			}),
			recipe,
			interactionMode: 'PREP',
			isLoading: false,
		})
	})

	it.each([
		['missing', undefined],
		['wrong id', { ...recipe, id: 'other-recipe' } as Recipe],
	])(
		'does not trust a %s preloaded recipe for the requested session',
		async (_label, loadedRecipe) => {
			useAuthStore.setState({
				user: { userId: 'owner-a' } as never,
				accessToken: 'offline-a',
				isAuthenticated: true,
			})
			useCookingStore.setState({ session: null, recipe: null })
			mockStartSession.mockResolvedValue(startedSessionResponse)
			mockRecipe.mockResolvedValue({
				success: true,
				statusCode: 200,
				data: recipe,
			})

			const start = useCookingStore.getState().startCooking
			await expect(start('recipe-1', loadedRecipe)).resolves.toBe(true)

			expect(mockStartSession).toHaveBeenCalledTimes(1)
			expect(mockRecipe).toHaveBeenCalledWith('recipe-1')
			expect(useCookingStore.getState().recipe).toBe(recipe)
		},
	)

	it.each([
		['missing session id', { sessionId: '' }],
		['missing recipe id', { recipeId: undefined }],
		['wrong recipe id', { recipeId: 'other-recipe' }],
	])(
		'does not commit a successful session response with %s',
		async (_label, dataOverride) => {
			useAuthStore.setState({
				user: { userId: 'owner-a' } as never,
				accessToken: 'offline-a',
				isAuthenticated: true,
			})
			useCookingStore.setState({ session: null, recipe: null })
			mockStartSession.mockResolvedValue({
				...startedSessionResponse,
				data: { ...startedSessionResponse.data, ...dataOverride },
			})

			await expect(
				useCookingStore.getState().startCooking('recipe-1', recipe),
			).resolves.toBe(false)
			expect(mockStartSession).toHaveBeenCalledTimes(1)
			expect(mockRecipe).not.toHaveBeenCalled()
			expect(useCookingStore.getState().session).toBeNull()
			expect(useCookingStore.getState().recipe).toBeNull()
		},
	)

	it('does not create a server session when exact recipe preflight fails', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		mockRecipe.mockResolvedValue({
			success: false,
			statusCode: 503,
			message: 'Recipe read temporarily unavailable',
		})

		await expect(
			useCookingStore.getState().startCooking('recipe-1'),
		).resolves.toBe(false)
		expect(mockRecipe).toHaveBeenCalledWith('recipe-1')
		expect(mockStartSession).not.toHaveBeenCalled()
		expect(useCookingStore.getState().session).toBeNull()
		expect(useCookingStore.getState().isLoading).toBe(false)
	})

	it('does not let a late start response cross an account switch', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		const pendingStart = deferred<typeof startedSessionResponse>()
		mockStartSession.mockReturnValue(pendingStart.promise)

		const start = useCookingStore.getState().startCooking('recipe-1', recipe)
		useAuthStore.setState({
			user: null,
			accessToken: null,
			isAuthenticated: false,
		})
		useCookingStore.getState().clearSession()
		useAuthStore.setState({
			user: { userId: 'owner-b' } as never,
			accessToken: 'offline-b',
			isAuthenticated: true,
		})
		pendingStart.resolve(startedSessionResponse)

		await expect(start).resolves.toBe(false)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
		expect(mockRecipe).not.toHaveBeenCalled()
		expect(useCookingStore.getState()).toMatchObject({
			session: null,
			recipe: null,
			isLoading: false,
		})
	})

	it('does not send the start POST if the owner changes during recipe preflight', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		const pendingRecipe = deferred<{
			success: boolean
			statusCode: number
			data: Recipe
		}>()
		mockRecipe.mockReturnValue(pendingRecipe.promise)

		const start = useCookingStore.getState().startCooking('recipe-1')
		useAuthStore.setState({
			user: null,
			accessToken: null,
			isAuthenticated: false,
		})
		useCookingStore.getState().clearSession()
		useAuthStore.setState({
			user: { userId: 'owner-b' } as never,
			accessToken: 'offline-b',
			isAuthenticated: true,
		})
		pendingRecipe.resolve({ success: true, statusCode: 200, data: recipe })

		await expect(start).resolves.toBe(false)
		expect(mockRecipe).toHaveBeenCalledWith('recipe-1')
		expect(mockStartSession).not.toHaveBeenCalled()
		expect(useCookingStore.getState()).toMatchObject({
			session: null,
			recipe: null,
			isLoading: false,
		})
	})

	it('ignores a duplicate start while the first request is in flight', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		const pendingStart = deferred<typeof startedSessionResponse>()
		mockStartSession.mockReturnValue(pendingStart.promise)

		const start = useCookingStore.getState().startCooking('recipe-1', recipe)
		await expect(
			useCookingStore.getState().startCooking('recipe-1', recipe),
		).resolves.toBe(false)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
		pendingStart.resolve(startedSessionResponse)
		await expect(start).resolves.toBe(true)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
	})

	it('keeps the other-recipe active-session fence without abandoning it', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		mockStartSession.mockResolvedValue({
			success: false,
			statusCode: 409,
			message: 'Session already active',
		})
		mockCurrentSession.mockResolvedValue({
			success: true,
			data: {
				sessionId: 'other-session',
				recipeId: 'other-recipe',
				status: 'in_progress',
				recipe: { title: 'Other recipe' },
			},
		})

		await expect(
			useCookingStore.getState().startCooking('recipe-1', recipe),
		).resolves.toBe(false)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
		expect(mockCurrentSession).toHaveBeenCalledTimes(1)
		expect(mockAbandonSession).not.toHaveBeenCalled()
		expect(useCookingStore.getState()).toMatchObject({
			session: null,
			recipe: null,
			isLoading: false,
		})
		expect(useCookingStore.getState().error).toContain('Other recipe')
		expect(useCookingStore.getState().error).toContain('already cooking')
	})

	it('resumes the same active recipe without a second recipe read or abandon', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		mockStartSession.mockResolvedValue({
			success: false,
			statusCode: 409,
			message: 'Session already active',
		})
		mockCurrentSession.mockResolvedValue({
			success: true,
			data: {
				sessionId: 'existing-session',
				recipeId: 'recipe-1',
				status: 'in_progress',
				currentStep: 2,
				totalSteps: 3,
				completedSteps: [1],
				activeTimers: [],
			},
		})

		await expect(
			useCookingStore.getState().startCooking('recipe-1', recipe),
		).resolves.toBe(true)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
		expect(mockRecipe).not.toHaveBeenCalled()
		expect(mockAbandonSession).not.toHaveBeenCalled()
		expect(useCookingStore.getState()).toMatchObject({
			session: expect.objectContaining({
				sessionId: 'existing-session',
				recipeId: 'recipe-1',
			}),
			recipe,
			interactionMode: 'ACTIVE',
		})
	})

	it('keeps a true start failure from creating a phantom local session or fetching a recipe', async () => {
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })
		mockStartSession.mockResolvedValue({
			success: false,
			statusCode: 500,
			message: 'Start rejected',
		})

		await expect(
			useCookingStore.getState().startCooking('recipe-1', recipe),
		).resolves.toBe(false)
		expect(mockStartSession).toHaveBeenCalledTimes(1)
		expect(mockRecipe).not.toHaveBeenCalled()
		expect(useCookingStore.getState()).toMatchObject({
			session: null,
			recipe: null,
			isLoading: false,
		})
	})

	it('does not persist an unpublished preview when no real cook is active', () => {
		useCookingStore.setState({ session: null, recipe: null })
		useCookingStore.getState().startPreviewCooking({
			...recipe,
			id: 'unpublished-recipe',
			title: 'Private draft',
		} as Recipe)

		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as {
			state?: { session?: unknown; recipe?: unknown; localTimers?: unknown[] }
		}

		expect(persisted.state?.session).toBeNull()
		expect(persisted.state?.recipe).toBeNull()
		expect(persisted.state?.localTimers).toEqual([])
		expect(useCookingStore.getState().isPreviewMode).toBe(true)
	})

	it('keeps a saved-use handoff in memory and scoped to its recipe owner', () => {
		useAuthStore.setState({
			user: { userId: 'cook-1' } as never,
			isAuthenticated: true,
		})
		expect(
			useCookingStore.getState().selectSavedUseForCooking({
				recipeId: 'recipe-1',
				originalIngredient: 'butter',
				substituteIngredient: 'ghee',
				context: 'For higher heat',
			}),
		).toBe(true)
		expect(useCookingStore.getState().pendingCookChoice).toMatchObject({
			recipeId: 'recipe-1',
			ownerId: 'cook-1',
			substituteIngredient: 'ghee',
		})

		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as { state?: Record<string, unknown> }
		expect(persisted.state).not.toHaveProperty('pendingCookChoice')

		useCookingStore.getState().clearPendingCookChoice('other-recipe')
		expect(useCookingStore.getState().pendingCookChoice?.recipeId).toBe(
			'recipe-1',
		)
		useCookingStore.getState().retainCookChoiceNotesForOwner('cook-2')
		expect(useCookingStore.getState().pendingCookChoice).toBeNull()
	})

	it('binds an authored recipe variation to its exact step and current owner', () => {
		useAuthStore.setState({
			user: { userId: 'cook-1' } as never,
			isAuthenticated: true,
		})
		const authoredVariation = {
			id: 'shiitake-form-1',
			originalForm: 'nấm hương tươi',
			alternativeForm: 'nấm hương khô',
			instruction: 'Ngâm theo hướng dẫn trên bao bì, để ráo rồi thái lát.',
			authorName: 'Minh',
		}

		expect(
			useCookingStore.getState().selectAuthoredStepVariationForCooking({
				recipeId: 'recipe-1',
				stepNumber: 2,
				variation: authoredVariation,
			}),
		).toBe(true)
		expect(useCookingStore.getState().pendingCookChoice).toMatchObject({
			recipeId: 'recipe-1',
			targetStepNumber: 2,
			ownerId: 'cook-1',
			authoredVariation,
		})

		expect(
			useCookingStore.getState().selectAuthoredStepVariationForCooking({
				recipeId: 'other-recipe',
				stepNumber: 2,
				variation: authoredVariation,
			}),
		).toBe(true)
		useCookingStore.setState({ pendingCookChoice: null })
		useCookingStore.setState({
			session: restoredSession as never,
			recipe: {
				...recipe,
				steps: [{ stepNumber: 2, description: 'Slice mushrooms.' }],
			} as Recipe,
		})
		expect(
			useCookingStore.getState().selectAuthoredStepVariationForCooking({
				recipeId: 'other-recipe',
				stepNumber: 2,
				variation: authoredVariation,
			}),
		).toBe(false)

		const note = {
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 2,
			originalIngredient: authoredVariation.originalForm,
			substituteIngredient: authoredVariation.alternativeForm,
			authoredVariation,
		}
		expect(useCookingStore.getState().recordCookChoiceNote(note)).toBe(true)
		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as { state?: { cookChoiceNotes?: unknown[] } }
		expect(persisted.state?.cookChoiceNotes).toContainEqual({
			...note,
			ownerId: 'cook-1',
		})
		const rehydrated = useCookingStore.persist.getOptions().merge?.(
			{
				session: restoredSession,
				recipe: {
					...recipe,
					steps: [{ stepNumber: 2, description: 'Slice mushrooms.' }],
				},
				cookChoiceNotes: [{ ...note, ownerId: 'cook-1' }],
				localTimers: [],
			},
			useCookingStore.getState(),
		)
		expect(rehydrated?.cookChoiceNotes).toEqual([
			{ ...note, ownerId: 'cook-1' },
		])
	})

	it('preserves and restores an existing real cook while preview is open', () => {
		const realTimers = new Map([
			[2, { initialDuration: 90, startedAt: 1000, remaining: 60 }],
		])
		useCookingStore.setState({
			session: restoredSession as never,
			recipe,
			checkedIngredients: { '1-0': true },
			localTimers: realTimers,
			interactionMode: 'ACTIVE',
		})

		useCookingStore.getState().startPreviewCooking({
			...recipe,
			id: 'unpublished-recipe',
			title: 'Private draft',
		} as Recipe)

		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as {
			state?: {
				session?: { sessionId?: string }
				recipe?: { title?: string }
				checkedIngredients?: Record<string, boolean>
				localTimers?: [number, { remaining: number }][]
			}
		}
		expect(persisted.state?.session?.sessionId).toBe('session-1')
		expect(persisted.state?.recipe?.title).toBe('Pho')
		expect(persisted.state?.checkedIngredients).toEqual({ '1-0': true })
		expect(persisted.state?.localTimers?.[0]?.[1].remaining).toBe(60)
		expect(useCookingStore.getState().recipe?.title).toBe('Private draft')

		useCookingStore.getState().exitPreview()

		expect(useCookingStore.getState()).toMatchObject({
			session: restoredSession,
			recipe,
			isPreviewMode: false,
			checkedIngredients: { '1-0': true },
			interactionMode: 'ACTIVE',
		})
		expect(useCookingStore.getState().localTimers).toEqual(realTimers)
	})

	it('rehydrates a cook-owned choice only for its exact owner and resumed session', async () => {
		useAuthStore.setState({
			user: { userId: 'cook-1' } as never,
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: restoredSession as never, recipe })
		const note = {
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 3,
			originalIngredient: 'butter',
			substituteIngredient: 'olive oil',
			adjustment: {
				amount: { status: 'unchanged' as const },
				method: { status: 'adjusted' as const, value: 'stir in gently' },
				timing: { status: 'adjusted' as const, value: 'about 2 minutes' },
			},
		}

		expect(useCookingStore.getState().recordCookChoiceNote(note)).toBe(true)
		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as { state?: { cookChoiceNotes?: unknown[] } }
		expect(persisted.state?.cookChoiceNotes).toEqual([
			{ ...note, ownerId: 'cook-1' },
		])

		const merge = useCookingStore.persist.getOptions().merge
		const rehydrated = merge?.(
			{
				session: { sessionId: 'session-1', recipeId: 'recipe-1' },
				recipe,
				cookChoiceNotes: [{ ...note, ownerId: 'cook-1' }],
				localTimers: [],
			},
			useCookingStore.getState(),
		)
		expect(rehydrated?.cookChoiceNotes).toEqual([
			{ ...note, ownerId: 'cook-1' },
		])
		// Rehydration restores only the session identity before the server snapshot
		// arrives. A persist write during that window must not erase the choice.
		const persistedDuringHydration = useCookingStore.persist
			.getOptions()
			.partialize?.(rehydrated as never) as {
			cookChoiceNotes?: unknown[]
		}
		expect(persistedDuringHydration?.cookChoiceNotes).toEqual([
			{ ...note, ownerId: 'cook-1' },
		])
		useCookingStore.setState(rehydrated as never)
		mockCurrentSession.mockResolvedValue({
			success: true,
			data: {
				...restoredSession,
				activeTimers: [
					{
						stepNumber: 3,
						remainingSeconds: 45,
						totalSeconds: 60,
						startedAt: new Date().toISOString(),
					},
				],
			},
		})
		mockRecipe.mockResolvedValue({ success: true, data: recipe })
		await expect(
			useCookingStore.getState().resumeExistingSession(),
		).resolves.toBe(true)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			{ ...note, ownerId: 'cook-1' },
		])
		expect(useCookingStore.getState().session?.currentStep).toBe(3)
		expect(useCookingStore.getState().localTimers.get(3)).toMatchObject({
			initialDuration: 45,
			remaining: 45,
		})

		useAuthStore.setState({ user: { userId: 'cook-2' } as never })
		const otherOwner = merge?.(
			{
				session: { sessionId: 'session-1', recipeId: 'recipe-1' },
				recipe,
				cookChoiceNotes: [{ ...note, ownerId: 'cook-1' }],
				localTimers: [],
			},
			useCookingStore.getState(),
		)
		expect(otherOwner?.cookChoiceNotes).toEqual([])

		const otherSession = merge?.(
			{
				session: { sessionId: 'session-2', recipeId: 'recipe-1' },
				recipe,
				cookChoiceNotes: [{ ...note, ownerId: 'cook-2' }],
				localTimers: [],
			},
			useCookingStore.getState(),
		)
		expect(otherSession?.cookChoiceNotes).toEqual([])

		const otherRecipe = merge?.(
			{
				session: { sessionId: 'session-1', recipeId: 'recipe-2' },
				recipe: { ...recipe, id: 'recipe-2' },
				cookChoiceNotes: [{ ...note, ownerId: 'cook-2' }],
				localTimers: [],
			},
			useCookingStore.getState(),
		)
		expect(otherRecipe?.cookChoiceNotes).toEqual([])
	})

	it('restores an accepted provider choice from its scoped record without replaying a suggestion', async () => {
		useAuthStore.setState({
			user: { userId: 'cook-1' } as never,
			accessToken: 'offline-a',
			isAuthenticated: true,
			isHydrated: true,
		})
		useCookingStore.setState({
			session: restoredSession as never,
			recipe,
			cookChoiceNotes: [],
		})
		writeAcceptedCookChoice({
			ownerId: 'cook-1',
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 3,
			originalIngredient: 'butter',
			substituteIngredient: 'olive oil',
			persistedProviderChoice: true,
		})
		mockCurrentSession.mockResolvedValue({
			success: true,
			data: restoredSession,
		})
		mockRecipe.mockResolvedValue({ success: true, data: recipe })

		await expect(
			useCookingStore.getState().resumeExistingSession(),
		).resolves.toBe(true)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			expect.objectContaining({
				stepNumber: 3,
				originalIngredient: 'butter',
				substituteIngredient: 'olive oil',
				persistedProviderChoice: true,
			}),
		])
	})

	it('keeps preview choices ephemeral and restores only the same cook notes', () => {
		useAuthStore.setState({
			user: { userId: 'cook-1' } as never,
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: restoredSession as never, recipe })
		const realNote = {
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 3,
			originalIngredient: 'butter',
			substituteIngredient: 'olive oil',
		}
		useCookingStore.getState().recordCookChoiceNote(realNote)
		useCookingStore.getState().startPreviewCooking({
			...recipe,
			id: 'draft-recipe',
		} as Recipe)

		const previewNote = {
			sessionId: useCookingStore.getState().session!.sessionId,
			recipeId: 'draft-recipe',
			stepNumber: 1,
			originalIngredient: 'egg',
			substituteIngredient: 'flax egg',
		}
		expect(useCookingStore.getState().recordCookChoiceNote(previewNote)).toBe(
			true,
		)
		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as { state?: { cookChoiceNotes?: unknown[] } }
		expect(persisted.state?.cookChoiceNotes).toEqual([
			{ ...realNote, ownerId: 'cook-1' },
		])

		useCookingStore.getState().exitPreview()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			{ ...realNote, ownerId: 'cook-1' },
		])

		useCookingStore.getState().clearCookChoiceNotes()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(
			JSON.parse(localStorage.getItem('chefkix-cooking-session') || '{}').state
				?.cookChoiceNotes,
		).toEqual([])
	})

	it('ends a normal cooking session through the server abandon contract', async () => {
		useAuthStore.setState({
			user: { userId: 'cook-1' } as never,
			isAuthenticated: true,
		})
		mockAbandonSession.mockResolvedValue({
			success: true,
			data: { abandoned: true },
		})
		useCookingStore.setState({ session: restoredSession as never, recipe })
		useCookingStore.getState().recordCookChoiceNote({
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			stepNumber: 3,
			originalIngredient: 'butter',
			substituteIngredient: 'olive oil',
		})

		await useCookingStore.getState().abandonCooking()

		expect(mockAbandonSession).toHaveBeenCalledWith(restoredSession.sessionId)
		expect(useCookingStore.getState()).toMatchObject({
			session: null,
			recipe: null,
			isPreviewMode: false,
			checkedIngredients: {},
		})
		expect(useCookingStore.getState().localTimers).toEqual(new Map())
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
	})

	it('sanitizes persisted preview-prefixed sessions during hydration', () => {
		const merge = useCookingStore.persist.getOptions().merge
		expect(merge).toBeDefined()
		const hydrated = merge?.(
			{
				session: { sessionId: 'preview-1712345678', recipeId: 'draft-1' },
				recipe: { ...recipe, id: 'draft-1' },
				checkedIngredients: { '1-0': true },
				localTimers: [
					[1, { initialDuration: 60, startedAt: 1000, remaining: 30 }],
				],
			},
			useCookingStore.getState(),
		)

		expect(hydrated).toMatchObject({
			session: null,
			recipe: null,
			isPreviewMode: false,
			checkedIngredients: {},
		})
		expect(hydrated?.localTimers).toEqual(new Map())
	})

	it('never resumes a legacy preview-prefixed ID from the backend', async () => {
		useCookingStore.setState({
			session: { sessionId: 'preview-1712345678' } as never,
			recipe,
			isPreviewMode: false,
		})

		await expect(
			useCookingStore.getState().resumeExistingSession(),
		).resolves.toBe(false)

		expect(mockCurrentSession).not.toHaveBeenCalled()
		expect(useCookingStore.getState().session).toBeNull()
		expect(useCookingStore.getState().recipe).toBeNull()
	})

	it('retains partial continuity and exposes a failed current-session response', async () => {
		mockCurrentSession.mockResolvedValue({
			success: false,
			statusCode: 503,
			message: 'Session service unavailable',
		})

		await expect(
			useCookingStore.getState().resumeExistingSession(),
		).resolves.toBe(false)

		expect(useCookingStore.getState().session).toEqual(partialSession)
		expect(useCookingStore.getState().error).toBe('Session service unavailable')
	})

	it('clears only the unchanged owned session on authoritative absence', async () => {
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
		})
		useCookingStore.setState({ sessionOwnerId: 'owner-a' })
		mockCurrentSession.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: null,
		})

		await expect(
			useCookingStore.getState().resumeExistingSession(),
		).resolves.toBe(false)

		expect(useCookingStore.getState().session).toBeNull()
		expect(useCookingStore.getState().error).toBeNull()
	})

	it('does not clear a newer owned session on an older empty response', async () => {
		const response = deferred<{ success: boolean; data: null }>()
		mockCurrentSession.mockReturnValue(response.promise)
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
		})
		useCookingStore.setState({ sessionOwnerId: 'owner-a' })
		const restore = useCookingStore.getState().resumeExistingSession()
		useCookingStore.setState({
			session: { ...restoredSession, currentStep: 4 } as never,
		})
		response.resolve({ success: true, data: null })
		await expect(restore).resolves.toBe(false)
		expect(useCookingStore.getState().session?.currentStep).toBe(4)
	})

	it('reports malformed sessions without discarding local continuity', async () => {
		mockCurrentSession.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: { ...restoredSession, recipeId: null },
		})

		await useCookingStore.getState().resumeExistingSession()

		expect(useCookingStore.getState().session).toEqual(partialSession)
		expect(useCookingStore.getState().error).toBeTruthy()
	})

	it('restores the session and recipe through the existing success path', async () => {
		mockCurrentSession.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: restoredSession,
		})
		mockRecipe.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: recipe,
		})

		await expect(
			useCookingStore.getState().resumeExistingSession(),
		).resolves.toBe(true)

		expect(useCookingStore.getState().session).toEqual(restoredSession)
		expect(useCookingStore.getState().recipe).toEqual(recipe)
		expect(useCookingStore.getState().error).toBeNull()
	})

	it('does not let a pending restore overwrite a preview cooking session', async () => {
		const currentResponse = deferred<{
			success: boolean
			data: typeof restoredSession
		}>()
		const recipeResponse = deferred<{
			success: boolean
			data: Recipe
		}>()
		mockCurrentSession.mockReturnValue(currentResponse.promise)
		mockRecipe.mockReturnValue(recipeResponse.promise)
		useCookingStore.setState({ session: null, recipe: null })

		const restore = useCookingStore.getState().resumeExistingSession()
		currentResponse.resolve({ success: true, data: restoredSession })
		await Promise.resolve()

		expect(mockRecipe).toHaveBeenCalledWith(restoredSession.recipeId)
		useCookingStore.getState().startPreviewCooking({
			...recipe,
			id: 'preview-recipe',
			title: 'Preview recipe',
		} as Recipe)
		const previewTimers = new Map([
			[1, { initialDuration: 90, startedAt: 1000, remaining: 73 }],
		])
		useCookingStore.setState({ localTimers: previewTimers })
		recipeResponse.resolve({ success: true, data: recipe })
		await expect(restore).resolves.toBe(false)

		expect(useCookingStore.getState()).toMatchObject({
			session: expect.objectContaining({ recipeId: 'preview-recipe' }),
			recipe: expect.objectContaining({ title: 'Preview recipe' }),
			isPreviewMode: true,
		})
		expect(useCookingStore.getState().localTimers).toEqual(previewTimers)
	})

	it('does not fetch or commit a restore after the authenticated owner changes', async () => {
		const currentResponse = deferred<{
			success: boolean
			data: typeof restoredSession
		}>()
		mockCurrentSession.mockReturnValue(currentResponse.promise)
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })

		const restore = useCookingStore.getState().resumeExistingSession()
		useAuthStore.setState({ user: { userId: 'owner-b' } as never })
		currentResponse.resolve({ success: true, data: restoredSession })

		await expect(restore).resolves.toBe(false)
		expect(mockRecipe).not.toHaveBeenCalled()
		expect(useCookingStore.getState().session).toBeNull()
	})

	it('does not commit recipe data after the owner changes during recipe loading', async () => {
		const currentResponse = deferred<{
			success: boolean
			data: typeof restoredSession
		}>()
		const recipeResponse = deferred<{ success: boolean; data: Recipe }>()
		mockCurrentSession.mockReturnValue(currentResponse.promise)
		mockRecipe.mockReturnValue(recipeResponse.promise)
		useAuthStore.setState({
			user: { userId: 'owner-a' } as never,
			isAuthenticated: true,
		})
		useCookingStore.setState({ session: null, recipe: null })

		const restore = useCookingStore.getState().resumeExistingSession()
		currentResponse.resolve({ success: true, data: restoredSession })
		await Promise.resolve()
		expect(mockRecipe).toHaveBeenCalledWith(restoredSession.recipeId)

		useAuthStore.setState({ user: { userId: 'owner-b' } as never })
		recipeResponse.resolve({ success: true, data: recipe })
		await expect(restore).resolves.toBe(false)
		expect(useCookingStore.getState().session).toBeNull()
		expect(useCookingStore.getState().recipe).toBeNull()
	})

	it('shares an in-flight restore and does not roll back a newer step', async () => {
		const response = deferred<{
			success: boolean
			data: typeof restoredSession
		}>()
		mockCurrentSession.mockReturnValue(response.promise)
		mockRecipe.mockResolvedValue({ success: true, data: recipe })
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
		})
		useCookingStore.setState({
			session: restoredSession as never,
			sessionOwnerId: 'owner-a',
			recipe,
		})
		const first = useCookingStore.getState().resumeExistingSession()
		const second = useCookingStore.getState().resumeExistingSession()
		expect(first).toBe(second)
		useCookingStore.setState({
			session: { ...restoredSession, currentStep: 4 } as never,
		})
		response.resolve({ success: true, data: restoredSession })
		await expect(first).resolves.toBe(false)
		expect(useCookingStore.getState().session?.currentStep).toBe(4)
		expect(mockCurrentSession).toHaveBeenCalledTimes(1)
	})

	it('does not resurrect a skipped timer or overwrite a new start during reconnect', async () => {
		const response = deferred<{
			success: boolean
			data: typeof restoredSession
		}>()
		mockCurrentSession.mockReturnValue(response.promise)
		mockRecipe.mockResolvedValue({ success: true, data: recipe })
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
		})
		useCookingStore.setState({
			session: restoredSession as never,
			sessionOwnerId: 'owner-a',
			recipe: {
				...recipe,
				steps: [{ stepNumber: 2, timerSeconds: 90 }],
			} as Recipe,
			localTimers: new Map([
				[1, { initialDuration: 60, startedAt: Date.now(), remaining: 60 }],
			]),
		})
		const restore = useCookingStore.getState().resumeExistingSession()
		await useCookingStore.getState().skipTimer(1)
		await useCookingStore.getState().startTimer(2)
		const started = useCookingStore.getState().localTimers.get(2)
		response.resolve({
			success: true,
			data: {
				...restoredSession,
				activeTimers: [
					{ stepNumber: 1, remainingSeconds: 50 },
					{ stepNumber: 2, remainingSeconds: 10 },
				],
			} as never,
		})
		await expect(restore).resolves.toBe(true)
		expect(useCookingStore.getState().localTimers.has(1)).toBe(false)
		expect(useCookingStore.getState().localTimers.get(2)).toEqual(started)
	})

	it('accounts for elapsed request time without announcing an expired restored timer', async () => {
		jest.useFakeTimers()
		try {
			jest.setSystemTime(new Date('2026-12-01T00:00:00Z'))
			const response = deferred<{
				success: boolean
				data: typeof restoredSession
			}>()
			mockCurrentSession.mockReturnValue(response.promise)
			mockRecipe.mockResolvedValue({ success: true, data: recipe })
			useAuthStore.setState({
				isAuthenticated: true,
				user: { userId: 'owner-a' } as never,
			})
			useCookingStore.setState({ session: null, recipe: null })
			const restore = useCookingStore.getState().resumeExistingSession()
			jest.advanceTimersByTime(6000)
			response.resolve({
				success: true,
				data: {
					...restoredSession,
					activeTimers: [
						{ stepNumber: 2, remainingSeconds: 5 },
						{
							stepNumber: 3,
							totalSeconds: 60,
							startedAt: '2026-11-30T23:59:40Z',
							remainingSeconds: 36,
						},
					],
				} as never,
			})
			await expect(restore).resolves.toBe(true)
			expect(useCookingStore.getState().localTimers.get(2)?.remaining).toBe(0)
			expect(useCookingStore.getState().localTimers.get(3)?.remaining).toBe(34)
			useCookingStore.getState().tickTimers()
			expect(useCookingStore.getState().session?.currentStep).toBe(3)
		} finally {
			jest.useRealTimers()
		}
	})

	describe('room reconciliation after an owned resume', () => {
		const member = { userId: 'owner-a', sessionId: 'session-1', role: 'COOK' }
		const room = {
			roomCode: 'ROOM01',
			sessionId: 'session-1',
			participants: [member],
		}
		beforeEach(() => {
			useAuthStore.setState({
				isAuthenticated: true,
				isLoggingOut: false,
				user: { userId: 'owner-a' } as never,
			})
			useCookingStore.setState({
				session: restoredSession as never,
				sessionOwnerId: 'owner-a',
				recipe,
				isInRoom: true,
				roomCode: 'ROOM01',
				participants: [member] as never,
				isHost: true,
			})
			mockCurrentSession.mockResolvedValue({
				success: true,
				data: restoredSession,
			})
			mockRecipe.mockResolvedValue({ success: true, data: recipe })
		})

		it.each([
			['matching session', room, true],
			[
				'different session',
				{
					...room,
					sessionId: 'other',
					participants: [{ ...member, sessionId: 'other' }],
				},
				false,
			],
			['not a member', { ...room, sessionId: null, participants: [] }, false],
			[
				'spectator with no session',
				{
					...room,
					sessionId: null,
					participants: [{ ...member, sessionId: null, role: 'SPECTATOR' }],
				},
				true,
			],
			['inconsistent membership', { ...room, sessionId: 'other' }, true],
			[
				'malformed participants',
				{ ...room, sessionId: null, participants: [{}] },
				true,
			],
		])('handles %s', async (_label, data, expected) => {
			;(getRoom as jest.Mock).mockResolvedValue({ success: true, data })
			await expect(
				useCookingStore.getState().resumeExistingSession(),
			).resolves.toBe(true)
			await Promise.resolve()
			expect(getRoom).toHaveBeenCalledWith('ROOM01')
			expect(useCookingStore.getState().isInRoom).toBe(expected)
		})

		it('retains the guard on a failed room request', async () => {
			;(getRoom as jest.Mock).mockResolvedValue({
				success: false,
				statusCode: 503,
			})
			await useCookingStore.getState().resumeExistingSession()
			await Promise.resolve()
			expect(useCookingStore.getState().isInRoom).toBe(true)
		})

		it('clears a stale room only for the verified missing-room contract', async () => {
			;(getRoom as jest.Mock).mockResolvedValue({
				success: false,
				statusCode: 404,
				roomMissing: true,
			})
			await useCookingStore.getState().resumeExistingSession()
			await Promise.resolve()
			expect(useCookingStore.getState().isInRoom).toBe(false)
		})

		it('keeps the guard while the room request is pending', async () => {
			const result = deferred<unknown>()
			;(getRoom as jest.Mock).mockReturnValue(result.promise)
			await useCookingStore.getState().resumeExistingSession()
			expect(useCookingStore.getState().isInRoom).toBe(true)
		})

		it('reconciles a previous room after a new solo session starts', async () => {
			useCookingStore.setState({ session: null, recipe: null })
			mockStartSession.mockResolvedValue(startedSessionResponse)
			;(getRoom as jest.Mock).mockResolvedValue({
				success: true,
				data: { ...room, sessionId: null, participants: [] },
			})
			await expect(
				useCookingStore.getState().startCooking('recipe-1', recipe),
			).resolves.toBe(true)
			await Promise.resolve()
			expect(useCookingStore.getState().isInRoom).toBe(false)
		})

		it('ignores a late room response after the room changes', async () => {
			const result = deferred<unknown>()
			;(getRoom as jest.Mock).mockReturnValue(result.promise)
			await useCookingStore.getState().resumeExistingSession()
			useCookingStore.setState({ roomCode: 'ROOM02' })
			result.resolve({
				success: true,
				data: { ...room, sessionId: null, participants: [] },
			})
			await Promise.resolve()
			expect(useCookingStore.getState()).toMatchObject({
				roomCode: 'ROOM02',
				isInRoom: true,
			})
		})

		it('ignores a late room response after the account changes', async () => {
			const result = deferred<unknown>()
			;(getRoom as jest.Mock).mockReturnValue(result.promise)
			await useCookingStore.getState().resumeExistingSession()
			useAuthStore.setState({ user: { userId: 'owner-b' } as never })
			result.resolve({
				success: true,
				data: { ...room, sessionId: null, participants: [] },
			})
			await Promise.resolve()
			expect(useCookingStore.getState().isInRoom).toBe(true)
		})

		it('ignores a late room response after the active session changes', async () => {
			const result = deferred<unknown>()
			;(getRoom as jest.Mock).mockReturnValue(result.promise)
			await useCookingStore.getState().resumeExistingSession()
			useCookingStore.setState({
				session: { ...restoredSession, sessionId: 'new-session' } as never,
			})
			result.resolve({
				success: true,
				data: { ...room, sessionId: null, participants: [] },
			})
			await Promise.resolve()
			expect(useCookingStore.getState().isInRoom).toBe(true)
		})
	})
})
