import { render, screen, within } from '@testing-library/react'
import { StepV2Renderer, type StepRenderMode } from '../StepV2Renderer'

let mockLocale: 'en' | 'vi' = 'en'

jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => {
		const dictionaries = {
			en: require('../../../../messages/en.json').cooking,
			vi: require('../../../../messages/vi.json').cooking,
		}
		return (key: string, values?: Record<string, string | number>) => {
			const template = dictionaries[mockLocale][key] ?? key
			return String(template).replace(
				/\{([^}]+)\}/g,
				(_match: string, name: string) => String(values?.[name] ?? `{${name}}`),
			)
		}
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
	beforeEach(() => {
		mockLocale = 'en'
	})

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

	it('localizes only reviewed ingredient names in Vietnamese choice guidance', () => {
		mockLocale = 'vi'
		render(
			<StepV2Renderer
				step={step}
				mode='full'
				totalSteps={2}
				cookChoiceActions={[
					{ originalIngredient: 'butter', substituteIngredient: 'Ghee' },
				]}
			/>,
		)

		expect(
			screen.getByTestId('cook-choice-step-instruction'),
		).toHaveTextContent('Ở bước này, dùng Bơ ghee thay cho bơ.')
	})

	it('shows a carried model note as unverified without replacing the recipe instruction', () => {
		mockLocale = 'vi'
		render(
			<StepV2Renderer
				step={step}
				mode='full'
				totalSteps={2}
				cookChoiceActions={[
					{
						originalIngredient: 'bơ',
						substituteIngredient: 'dầu ăn',
						modelNote: 'Có thể làm thay đổi kết cấu bột.',
					},
				]}
			/>,
		)

		const instruction = screen.getByTestId('cook-choice-step-instruction')
		expect(instruction).toHaveTextContent(
			'Ghi chú AI · chưa được xác minh cho bước này',
		)
		expect(instruction).toHaveTextContent('Có thể làm thay đổi kết cấu bột.')
		expect(instruction).toHaveTextContent(
			'Hướng dẫn gốc của công thức (không thay đổi): Warm butter in a skillet over medium heat.',
		)
	})

	it('keeps the ordinary instruction unchanged when there is no cook choice', () => {
		render(<StepV2Renderer step={step} mode='quick' totalSteps={2} />)
		expect(
			screen.getByText('Warm butter in a skillet over medium heat.'),
		).toBeTruthy()
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
	})

	it('shows the accepted authored method beside, not in place of, the original step', () => {
		mockLocale = 'vi'
		render(
			<StepV2Renderer
				step={step}
				mode='full'
				totalSteps={2}
				cookChoiceActions={[
					{
						originalIngredient: 'nấm hương tươi',
						substituteIngredient: 'nấm hương khô',
						cookOwned: true,
						authoredVariation: {
							id: 'shiitake-form-1',
							originalForm: 'nấm hương tươi',
							alternativeForm: 'nấm hương khô',
							instruction:
								'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
							authorName: 'Minh',
						},
					},
				]}
			/>,
		)

		const instruction = screen.getByTestId('cook-choice-step-instruction')
		expect(instruction).toHaveTextContent('Biến thể do tác giả công thức viết')
		expect(instruction).toHaveTextContent('Tác giả: Minh')
		expect(instruction).toHaveTextContent(
			'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
		)
		expect(instruction).toHaveTextContent(
			'Hướng dẫn gốc của công thức (không thay đổi): Warm butter in a skillet over medium heat.',
		)
	})
})
