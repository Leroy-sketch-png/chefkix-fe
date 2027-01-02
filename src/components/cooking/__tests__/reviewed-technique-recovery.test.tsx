import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'
import { api } from '@/lib/axios'
import { recoverCookStep } from '@/services/ai'
import { getCookingPreferences } from '@/services/settings'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { recoveryRecipeRevision } from '@/lib/cooking/session-recovery'
import { reviewedDressingReport } from '@/lib/cooking/reviewed-recovery-technique'
import type { Recipe } from '@/lib/types/recipe'
import { CookStepRecoveryPanel } from '../CookStepRecoveryPanel'
import { useCookStepRecovery } from '../useCookStepRecovery'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn(), post: jest.fn() } }))
jest.mock('@/services/ai', () => ({ recoverCookStep: jest.fn() }))
jest.mock('@/services/settings', () => ({ getCookingPreferences: jest.fn() }))
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))

const sessionId = '0123456789abcdef01234567'
const ingredients = [
	'cucumber',
	'fresh lime juice',
	'toasted sesame oil',
	'honey',
	'salt',
]
const steps = [
	'Wash the cucumber, trim the ends and peel it lengthwise into thin ribbons. Place the ribbons in a bowl.',
	'Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.',
	'Pour the dressing over the cucumber ribbons, toss gently and divide between two plates. Serve immediately.',
].map((instruction, step_index) => ({ step_index, instruction }))
const recipe = {
	id: '6b22661193280c328018af8d',
	title: 'Cucumber Lime Ribbon Salad',
	fullIngredientList: ingredients.map(name => ({ name })),
	steps: steps.map(s => ({
		stepNumber: s.step_index + 1,
		description: s.instruction,
	})),
} as Recipe
const flags = ['eggs', 'cereals_gluten']
const unprotected = new Set<number>()
function Player() {
	const session = useCookingStore(s => s.session)
	const recovery = useCookStepRecovery({
		enabled: true,
		active: true,
		ownerId: 'u',
		sessionId,
		recipeId: recipe.id,
		currentIndex: (session?.currentStep ?? 2) - 1,
		steps,
		ingredients,
		allergenFlags: flags,
		appliedSwaps: [],
		protectedIndices: unprotected,
		locale: 'vi',
	})
	return (
		<>
			<output>{recovery.instructions[1]}</output>
			<output>{recovery.instructions[2]}</output>
			{recovery.request && (
				<CookStepRecoveryPanel
					{...recovery}
					request={recovery.request}
					protectedIndices={unprotected}
					locale='vi'
				/>
			)}
		</>
	)
}

beforeEach(() => {
	jest.resetAllMocks()
	Object.defineProperty(globalThis, 'crypto', {
		value: webcrypto,
		configurable: true,
	})
	Object.assign(globalThis, { TextEncoder })
	useAuthStore.setState({
		isAuthenticated: true,
		isLoggingOut: false,
		user: { userId: 'u', allergenFlags: flags } as never,
	})
	useCookingStore.setState({
		session: {
			sessionId,
			recipeId: recipe.id,
			currentStep: 2,
			completedSteps: [1],
			status: 'in_progress',
			recoveryRevision: 0,
		} as never,
		sessionOwnerId: 'u',
		recipe,
		isInRoom: false,
		isPreviewMode: false,
		recoveryOverlay: null,
	})
	jest.mocked(getCookingPreferences).mockResolvedValue({
		success: true,
		data: { dietaryRestrictions: [], allergies: [] },
	} as never)
})

it('renders and saves the restricted technique, revalidates on restore, and never calls the model', async () => {
	const recipeRevision = await recoveryRecipeRevision(recipe)
	expect(recipeRevision).toBe(
		'60851ffe5054ebc1fa8a4e4e5f2951687f4683ba076b9c6b9bdfa6a303f497f8',
	)
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: {
				intent: 're_emulsify_dressing',
				currentStep: 2,
				futureStep: 3,
				recipeRevision,
				profileRevision: 'a'.repeat(64),
			},
		},
	})
	jest.mocked(api.post).mockImplementation(async (_url, body) => ({
		data: {
			success: true,
			data: { ...(body as object), decisionRevision: 1 },
		},
	}))
	const first = render(<Player />)
	fireEvent.click(await screen.findByText('recoveryOpen'))
	fireEvent.change(await screen.findByPlaceholderText('recoveryPlaceholder'), {
		target: { value: 'Sốt bị tách lớp rồi' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'recoveryAsk' }))
	const apply = await screen.findByRole('button', { name: 'recoveryApply' })
	fireEvent.click(apply)
	await waitFor(() =>
		expect(
			screen
				.getAllByRole('status')
				.some(node => node.textContent?.includes('Trước khi trộn')),
		).toBe(true),
	)
	expect(api.post).toHaveBeenCalledWith(
		expect.stringMatching(/\/recovery$/),
		expect.objectContaining({
			intent: 're_emulsify_dressing',
			supplyIndexes: [],
			supplyQualifiers: [],
			currentStep: 2,
		}),
	)
	expect(recoverCookStep).not.toHaveBeenCalled()
	first.unmount()
	const second = render(<Player />)
	await waitFor(() =>
		expect(
			screen
				.getAllByRole('status')
				.some(node => node.textContent?.includes('Trước khi trộn')),
		).toBe(true),
	)
	jest.mocked(api.get).mockResolvedValue({ data: { success: true } })
	await act(async () => window.dispatchEvent(new Event('focus')))
	await waitFor(() =>
		expect(screen.queryByText(/Trước khi trộn/)).not.toBeInTheDocument(),
	)
	second.unmount()
})

it.each([
	'Sốt không bị tách lớp',
	'Sốt tách lớp, tôi đã cho trứng',
	'Nước sốt tách lớp và bị mốc',
])('rejects the unreviewed report %s', report => {
	expect(reviewedDressingReport(report)).toBe(false)
})
