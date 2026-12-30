import { act, fireEvent, render, screen } from '@testing-library/react'
import { useCookingStore } from '@/store/cookingStore'
import { useAuthStore } from '@/store/authStore'
import { recoverCookStep } from '@/services/ai'
import { operationVariants } from '@/lib/cooking/recovery-operations'
import { useCookStepRecovery } from '../useCookStepRecovery'
import { CookStepRecoveryPanel } from '../CookStepRecoveryPanel'

jest.mock('@/services/ai', () => ({ recoverCookStep: jest.fn() }))
jest.mock('../useRecoveryProfile', () => ({
	useRecoveryProfile: () => ({
		profile: { owner: 'u', dietary: [], allergies: [] },
		isVerified: () => true,
		verifyFresh: async () => true,
	}),
}))
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
const op = {
	step: 0,
	prepare: 'uncover',
	technique: 'evaporate',
	until: 'no_pool',
	before: 1,
}
const steps = ['Simmer rice covered.', 'Fluff the rice.'].map(
	(instruction, step_index) => ({ instruction, step_index }),
)
const ingredients = ['rice', 'water']
const simmer = {
	step: 0,
	prepare: 'lower_heat',
	technique: 'ease_simmer',
	until: 'gentle_bubbles',
	before: 1,
}
const initial = useCookingStore.getState()
const auth = useAuthStore.getState()
const session = {
	sessionId: 's',
	recipeId: 'r',
	status: 'in_progress',
	currentStep: 1,
	completedSteps: [],
	activeTimers: [],
}
const recipe = {
	id: 'r',
	fullIngredientList: ingredients.map(name => ({ name })),
	steps: steps.map(s => ({
		stepNumber: s.step_index + 1,
		description: s.instruction,
	})),
}
function View({ locale }: { locale: string }) {
	const h = useCookStepRecovery({
		currentIndex: 0,
		ingredients,
		steps,
		allergenFlags: [],
		ownerId: 'u',
		sessionId: 's',
		recipeId: 'r',
		enabled: true,
		active: true,
		appliedSwaps: [],
		protectedIndices: new Set(),
		locale,
	})
	return (
		<>
			<output data-testid='cue'>{h.cues[0]}</output>
			<output data-testid='next'>{h.instructions[1]}</output>
			{h.request && (
				<CookStepRecoveryPanel
					{...h}
					request={h.request}
					locale={locale}
					protectedIndices={new Set()}
				/>
			)}
		</>
	)
}
function request() {
	useAuthStore.setState({
		user: { userId: 'u', allergenFlags: [] } as never,
		isAuthenticated: true,
		isLoggingOut: false,
	})
	useCookingStore.setState({
		sessionOwnerId: 'u',
		session: session as never,
		recipe: recipe as never,
		recoveryOverlay: null,
		isPreviewMode: false,
	})
	jest
		.mocked(recoverCookStep)
		.mockResolvedValue({ status: 'operation', operation: op })
	const v = render(<View locale='en' />)
	fireEvent.click(screen.getByText('recoveryOpen'))
	fireEvent.change(screen.getAllByRole('textbox')[0], {
		target: { value: 'Rice is tender but water pools.' },
	})
	fireEvent.click(screen.getByText('recoveryAsk'))
	return v
}
afterEach(() => {
	useCookingStore.setState(initial, true)
	useAuthStore.setState(auth, true)
	jest.clearAllMocks()
})
it.each(['vi', 'en'])(
	'keeps simmer control and the handoff localized in %s',
	locale => {
		const r = {
			recipe_id: 'r',
			session_id: 's',
			current_step_index: 0,
			steps: ['Simmer the sauce.', 'Pour the sauce.'].map(
				(instruction, step_index) => ({ instruction, step_index }),
			),
			ingredients: ['tomatoes'],
			allergen_flags: [],
			dietary_restrictions: [],
			confirmed_available: [],
			intent_only: true,
			action_mode: true,
			mistake: 'Sauce boiling violently.',
		}
		const v = operationVariants(simmer, r, new Set())!
		const plan = locale === 'vi' ? v.vi : v.en
		expect(plan.immediate).toContain(
			locale === 'vi' ? 'hạ lửa' : 'Lower the heat',
		)
		expect(plan.steps[0].instruction).toContain(
			locale === 'vi' ? 'bọt nhỏ' : 'bubbles',
		)
		expect(plan.steps[0].instruction.endsWith('Pour the sauce.')).toBe(true)
		expect(operationVariants(simmer, r, new Set([1]))).toBeNull()
	},
)
it('previews, applies, localizes and undoes without a saved decision or provider replay', async () => {
	const v = request()
	const apply = await screen.findByText('recoveryApply')
	expect(recoverCookStep).toHaveBeenCalledWith(
		expect.objectContaining({ action_mode: true, intent_only: true }),
	)
	expect(useCookingStore.getState().recoveryOverlay).toBeNull()
	await act(async () => {
		fireEvent.click(apply)
	})
	expect(screen.getByTestId('cue')).toHaveTextContent('Lift the lid')
	expect(screen.getByTestId('next')).toHaveTextContent(
		'Check that liquid no longer pools at the bottom. Fluff the rice.',
	)
	v.rerender(<View locale='vi' />)
	expect(screen.getByTestId('cue')).toHaveTextContent('Mở nắp')
	expect(screen.getByTestId('next')).toHaveTextContent('Kiểm tra đáy')
	fireEvent.click(screen.getByText('recoveryRevert'))
	expect(useCookingStore.getState().recoveryOverlay).toBeNull()
	expect(useCookingStore.getState().session).toEqual(session)
	expect(recoverCookStep).toHaveBeenCalledTimes(1)
})
it('does not downgrade a compiled request to a prose plan', async () => {
	jest.mocked(recoverCookStep).mockResolvedValueOnce({
		status: 'proposal',
		proposal: {
			immediate: 'unexpected advice',
			summary: 'summary',
			steps: [],
		},
	})
	request()
	await screen.findByText('recoveryError')
	expect(recoverCookStep).toHaveBeenCalledTimes(1)
	expect(screen.queryByText('recoveryApply')).toBeNull()
	expect(screen.queryByText('unexpected advice')).toBeNull()
})
it.each(['owner', 'step', 'session', 'saved', 'flags'])(
	'rejects late Apply after %s changes',
	async change => {
		request()
		const apply = await screen.findByText('recoveryApply')
		act(() => {
			if (change === 'owner')
				useAuthStore.setState({ user: { userId: 'other' } as never })
			if (change === 'flags')
				useAuthStore.setState({
					user: { userId: 'u', allergenFlags: ['milk'] } as never,
				})
			if (change === 'step')
				useCookingStore.setState({
					session: { ...session, currentStep: 2 } as never,
				})
			if (change === 'session')
				useCookingStore.setState({
					session: { ...session, sessionId: 'x' } as never,
				})
			if (change === 'saved')
				useCookingStore.setState({
					session: {
						...session,
						recoveryDecision: { decisionRevision: 1 },
					} as never,
				})
		})
		await act(async () => {
			fireEvent.click(apply)
		})
		expect(useCookingStore.getState().recoveryOverlay).toBeNull()
	},
)
it('rejects extra prose, wrong prep, wrong checkpoint, and protected edits', () => {
	const r = {
		recipe_id: 'r',
		session_id: 's',
		ingredient: undefined,
		current_step_index: 0,
		steps,
		ingredients,
		allergen_flags: [],
		dietary_restrictions: [],
		confirmed_available: [],
		intent_only: true,
		action_mode: true,
		mistake: 'wet rice',
	}
	for (const patch of [
		{ instruction: 'custom' },
		{ prepare: 'lower_heat' },
		{ until: 'smooth' },
		{ step: 1 },
		{ before: 0 },
		{ before: 3 },
	]) {
		expect(operationVariants({ ...op, ...patch }, r, new Set())).toBeNull()
	}
	expect(operationVariants(op, r, new Set([1]))).toBeNull()
	for (const [technique, until, instruction] of [
		['hydrate_water', 'cohesive', 'Knead the dough.'],
		['loosen_water', 'pourable', 'Stir the sauce.'],
		['blot', 'blotted', 'Slice the tofu.'],
		['reduce', 'coats', 'Simmer the sauce.'],
	]) {
		const action = {
			step: 0,
			prepare: technique === 'reduce' ? 'lower_heat' : 'pause',
			technique,
			until,
			before: null,
		}
		const context = {
			...r,
			steps: [{ instruction, step_index: 0 }],
			ingredients: ['water', 'flour', 'tofu', 'broth'],
			confirmed_available: ['water'],
		}
		expect(operationVariants(action, context, new Set())).not.toBeNull()
		if (technique.endsWith('_water')) {
			expect(
				operationVariants(
					action,
					{ ...context, confirmed_available: ['saltwater'] },
					new Set(),
				),
			).toBeNull()
			expect(
				operationVariants(
					action,
					{ ...context, ingredients: ['saltwater'] },
					new Set(),
				),
			).toBeNull()
		}
	}
	expect(
		operationVariants(op, { ...r, allergen_flags: ['milk'] }, new Set()),
	).toBeNull()
})
