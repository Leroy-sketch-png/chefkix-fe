import { fireEvent, render, screen, within } from '@testing-library/react'
import { StepV2Renderer, adaptedDisplayInstruction } from '../StepV2Renderer'

let mockLocale = 'en'
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({ preferences: {}, isReady: false }),
}))

const description =
	'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.'
const step = {
	stepNumber: 2,
	title: 'Prepare filling',
	description,
	goal: 'Juicy but not wet filling',
	tips: 'Squeeze the cabbage DRY - excess moisture makes soggy gyoza',
}

beforeEach(() => {
	mockLocale = 'en'
	jest.spyOn(window, 'matchMedia').mockImplementation(query => ({
		matches: query === '(max-width: 639px)',
		media: query,
		onchange: null,
		addListener: jest.fn(),
		removeListener: jest.fn(),
		addEventListener: jest.fn(),
		removeEventListener: jest.fn(),
		dispatchEvent: jest.fn(),
	}))
})
afterEach(() => jest.restoreAllMocks())

it.each(['full', 'quick', 'kitchen'] as const)(
	'keeps the adapted salad instruction singular in %s mode', mode => {
	mockLocale = 'vi'
	jest.spyOn(window, 'matchMedia').mockImplementation(query => ({
		matches: false, media: query, onchange: null,
		addListener: jest.fn(), removeListener: jest.fn(),
		addEventListener: jest.fn(), removeEventListener: jest.fn(), dispatchEvent: jest.fn(),
	}))
	const original = 'Khuấy nước cốt chanh xanh, dầu mè, mật ong và muối trong một cốc nhỏ đến khi hòa đều.'
	const adjusted = original.replace('chanh xanh', 'chanh vàng')
	const undo = jest.fn()
	render(<StepV2Renderer step={{ stepNumber: 2, title: original, description: original }}
		mode={mode} totalSteps={3} onUndoCookChoice={undo} cookChoiceActions={[{
			originalIngredient: 'fresh lime juice', substituteIngredient: 'lemon juice', cookOwned: true,
			inlineAction: { amount: '1 muỗng canh', action: adjusted, change: 'Hương vị sẽ khác.' },
		}]} />)
	expect(screen.getAllByText(adjusted)).toHaveLength(1)
	expect(screen.getByTestId('accepted-swap-amount')).toHaveTextContent('1 muỗng canh')
	expect(screen.queryByRole('heading', { name: original })).toBeNull()
	expect(screen.getByTestId('step-renderer-instruction')).not.toBeVisible()
	fireEvent.click(screen.getByRole('button', { name: 'undoCookChoice' }))
	expect(undo).toHaveBeenCalledWith('fresh lime juice')
})

it.each([
	[
		'en',
		'Finely chop cabbage, salt and squeeze out water. Use only if the tofu is firm. Drain and crumble the tofu. Mix with tofu, garlic, ginger, soy, sesame oil.',
	],
	[
		'vi',
		'Băm nhỏ bắp cải, trộn muối rồi vắt ráo nước. Chỉ dùng nếu đậu phụ chắc. Để ráo, bóp vụn đậu phụ. Trộn với đậu phụ, tỏi, gừng, nước tương và dầu mè.',
	],
])(
	'shows one ordered adapted instruction and a single timer in %s',
	(locale, expected) => {
		mockLocale = locale
		const undo = jest.fn()
		render(
			<StepV2Renderer
				step={step}
				mode='kitchen'
				totalSteps={4}
				timerComponent={<div role='timer'>00:00</div>}
				onUndoCookChoice={undo}
				cookChoiceActions={[
					{
						originalIngredient: 'Ground pork',
						substituteIngredient: 'tofu',
						cookOwned: true,
						inlineAction: {
							amount: '1 tsp combined filling per wrapper',
							change: 'Use firm tofu only. The filling will be softer.',
							action:
								'Drain and crumble the tofu, then mix with the vegetables and seasonings.',
						},
					},
				]}
			/>,
		)
		expect(screen.getAllByRole('timer')).toHaveLength(1)
		const action = screen.getByTestId('accepted-swap-action-text')
		expect(action).toHaveTextContent(expected)
		expect(screen.getByTestId('accepted-swap-amount')).toBeVisible()
		expect(screen.queryByText('Juicy but not wet filling')).toBeNull()
		expect(
			screen.queryByText(
				'Drain and crumble the tofu, then mix with the vegetables and seasonings.',
			),
		).toBeNull()
		const details = screen
			.getByText(
				locale === 'vi'
					? 'originalRecipeInstruction'
					: 'originalRecipeInstruction',
			)
			.closest('details')!
		fireEvent.click(within(details).getByText('originalRecipeInstruction'))
		expect(
			within(details).getByTestId('step-renderer-instruction'),
		).toBeVisible()
		fireEvent.click(screen.getByRole('button', { name: 'undoCookChoice' }))
		expect(undo).toHaveBeenCalledWith('Ground pork')
	},
)

it('keeps the unadapted instruction and does not rewrite ambiguous or separate mentions', () => {
	render(
		<StepV2Renderer
			step={step}
			mode='kitchen'
			totalSteps={4}
			timerComponent={<div role='timer'>01:00</div>}
		/>,
	)
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		description,
	)
	expect(
		adaptedDisplayInstruction(
			'Do not mix pork with cabbage, garlic and ginger.',
			'en',
			'Ground pork',
			'tofu',
		),
	).toBeNull()
	expect(
		adaptedDisplayInstruction(
			'Set pork aside. Mix cabbage, garlic and ginger.',
			'en',
			'Ground pork',
			'tofu',
		),
	).toBeNull()
	expect(
		adaptedDisplayInstruction(
			'Mix pork with cabbage, garlic and ginger. Add pork later.',
			'en',
			'Ground pork',
			'tofu',
		),
	).toBeNull()
	expect(
		adaptedDisplayInstruction(
			'Don’t mix yet. Mix pork with cabbage, garlic and ginger.',
			'en',
			'Ground pork',
			'tofu',
		),
	).toBeNull()
})

it('uses the screened action for other jobs without rewriting the original', () => {
	render(
		<StepV2Renderer
			step={{
				stepNumber: 1,
				title: 'Make dressing',
				description: 'Whisk lime juice into the dressing.',
			}}
			mode='kitchen'
			totalSteps={2}
			cookChoiceActions={[
				{
					originalIngredient: 'lime juice',
					substituteIngredient: 'lemon juice',
					inlineAction: {
						amount: '1 tbsp',
						change: 'The flavor will be different.',
						action: 'Whisk the lemon juice into the dressing.',
					},
				},
			]}
		/>,
	)
	expect(screen.getByTestId('accepted-swap-action-text')).toHaveTextContent(
		'Whisk lemon juice into the dressing.',
	)
	expect(screen.getByTestId('accepted-swap-change')).toHaveTextContent(
		'The flavor will be different.',
	)
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Whisk lime juice into the dressing.',
	)
})
