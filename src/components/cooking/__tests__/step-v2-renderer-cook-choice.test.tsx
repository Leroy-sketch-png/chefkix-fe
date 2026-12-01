import { render, screen, within } from '@testing-library/react'
import { StepV2Renderer, type StepRenderMode } from '../StepV2Renderer'

jest.mock('next-intl', () => ({
	useTranslations:
		() => (key: string, values?: Record<string, string | number>) => {
			if (key === 'cookChoiceActionInstruction') {
				return `For this step, use ${values?.substitute} in place of ${values?.original}.`
			}
			if (key === 'originalRecipeInstruction') {
				return 'Original recipe instruction (unchanged)'
			}
			if (key === 'cpStep') {
				return `Step ${values?.current} of ${values?.total}`
			}
			if (key === 'step') return `Step ${values?.stepNum}`
			return key
		},
}))

jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({
		preferences: { autoPlayVideos: false },
		isReady: true,
	}),
}))

const step = {
	stepNumber: 1,
	title: 'Warm the oil',
	description: 'Warm butter in a skillet over medium heat.',
}

describe('StepV2Renderer cook choice guidance', () => {
	it.each<StepRenderMode>(['full', 'quick', 'kitchen'])(
		'renders the chosen replacement as the step action in %s mode and preserves the source instruction',
		mode => {
			render(
				<StepV2Renderer
					step={step}
					mode={mode}
					totalSteps={2}
					cookChoiceActions={[
						{ originalIngredient: 'butter', substituteIngredient: 'olive oil' },
					]}
				/>,
			)

			const instruction = screen.getByTestId('cook-choice-step-instruction')
			expect(
				within(instruction).getByText(
					'For this step, use olive oil in place of butter.',
				),
			).toBeTruthy()
			expect(instruction).toHaveTextContent(
				'Original recipe instruction (unchanged): Warm butter in a skillet over medium heat.',
			)
		},
	)

	it('keeps the ordinary instruction unchanged when there is no cook choice', () => {
		render(<StepV2Renderer step={step} mode='quick' totalSteps={2} />)
		expect(
			screen.getByText('Warm butter in a skillet over medium heat.'),
		).toBeTruthy()
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
	})
})
