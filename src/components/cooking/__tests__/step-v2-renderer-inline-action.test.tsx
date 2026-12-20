import { render, screen } from '@testing-library/react'
import { StepV2Renderer } from '../StepV2Renderer'

let locale: 'en' | 'vi' = 'en'

jest.mock('next-intl', () => ({
	useLocale: () => locale,
	useTranslations: () => (key: string) => key,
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
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Bake butter into the cake.',
	)
	expect(screen.queryByText(/timing/i)).toBeNull()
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
