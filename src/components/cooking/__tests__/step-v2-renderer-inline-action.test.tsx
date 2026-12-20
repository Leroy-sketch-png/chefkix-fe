import { render, screen } from '@testing-library/react'
import { StepV2Renderer } from '../StepV2Renderer'

let locale: 'en' | 'vi' = 'en'

jest.mock('next-intl', () => ({
	useLocale: () => locale,
	useTranslations: () => {
		const dictionaries = {
			en: require('../../../../messages/en.json').cooking,
			vi: require('../../../../messages/vi.json').cooking,
		}
		return (key: string, values?: Record<string, string>) =>
			String(dictionaries[locale][key] ?? key).replace(
				/\{([^}]+)\}/g,
				(_match, name: string) => values?.[name] ?? `{${name}}`,
			)
	},
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({ preferences: {}, isReady: false }),
}))

it('renders only the derived amount and action while preserving the original step', () => {
	render(
		<StepV2Renderer
			step={{
				stepNumber: 1,
				title: 'Bake',
				description: 'Bake butter into the cake.',
			}}
			mode='full'
			totalSteps={2}
			cookChoiceActions={[
				{
					originalIngredient: 'butter',
					substituteIngredient: 'coconut oil',
					inlineAction: {
						amount: '1 cup',
						action:
							'Melt the coconut oil before mixing it into the baking mixture.',
					},
				},
			]}
		/>,
	)

	expect(screen.getByTestId('accepted-swap-action')).toHaveTextContent('1 cup')
	expect(screen.getByTestId('accepted-swap-action-text')).toHaveTextContent(
		'Melt the coconut oil before mixing it into the baking mixture.',
	)
	expect(screen.getByText('Use coconut oil instead of butter.')).toBeVisible()
	expect(screen.queryByText(/no swap amount or method/i)).toBeNull()
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Bake butter into the cake.',
	)
	expect(screen.queryByText(/timing/i)).toBeNull()
})

it('uses the concise guided cue in Vietnamese without changing the source step', () => {
	locale = 'vi'
	try {
		render(
			<StepV2Renderer
				step={{ stepNumber: 1, title: 'Bake', description: 'Add butter.' }}
				mode='full'
				totalSteps={1}
				cookChoiceActions={[
					{
						originalIngredient: 'butter',
						substituteIngredient: 'coconut oil',
						inlineAction: { amount: '1 cốc', action: 'Trộn vào bột.' },
					},
				]}
			/>,
		)
		expect(screen.getByText(/Dùng .* thay cho /)).toBeVisible()
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Add butter.',
		)
		expect(screen.getByTestId('accepted-swap-amount')).toHaveTextContent(
			'1 cốc',
		)
	} finally {
		locale = 'en'
	}
})

it('does not add an inline action when a carry-forward is rendered on a later step', () => {
	render(
		<StepV2Renderer
			step={{
				stepNumber: 2,
				title: 'Finish',
				description: 'Finish the cake.',
			}}
			mode='full'
			totalSteps={2}
			cookChoiceActions={[
				{
					originalIngredient: 'butter',
					substituteIngredient: 'coconut oil',
					adaptedFromStepNumber: 1,
				},
			]}
		/>,
	)

	expect(screen.queryByTestId('accepted-swap-action')).toBeNull()
	expect(screen.getByTestId('cook-choice-step-instruction')).toBeVisible()
})
