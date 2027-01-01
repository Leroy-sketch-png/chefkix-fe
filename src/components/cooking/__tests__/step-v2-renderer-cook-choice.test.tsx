import { stepIngredientMeasure } from '@/lib/cooking/step-ingredient-measure'
import { render, screen, within } from '@testing-library/react'
import { StepV2Renderer, type StepRenderMode } from '../StepV2Renderer'
import { IngredientCheck } from '../IngredientCheck'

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

	it.each(['full', 'kitchen'] as const)(
		'prioritizes the instruction above bounded step media in %s mode',
		mode => {
			render(
				<StepV2Renderer
					step={{ ...step, imageUrl: '/step.jpg' }}
					mode={mode}
					totalSteps={2}
				/>,
			)
			const instruction = screen.getByTestId('step-renderer-instruction')
			const media = screen.getByTestId('step-media-frame')
			expect(
				instruction.compareDocumentPosition(media) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy()
			expect(media.className).toContain('max-h-[min(24dvh,12rem)]')
		},
	)

	it('localizes screened tofu and pork in the Vietnamese step and accessible checklist only', () => {
		mockLocale = 'vi'
		const choice = {
			originalIngredient: 'Ground pork',
			substituteIngredient: 'tofu',
			inlineAction: {
				amount: '1 muỗng cà phê nhân trộn mỗi vỏ',
				action: 'Để ráo đậu phụ.',
			},
			cookOwned: true,
		}
		const ingredient = { name: 'Ground pork', quantity: '300', unit: 'g' }
		render(
			<>
				<StepV2Renderer
					step={step}
					mode='full'
					totalSteps={2}
					cookChoiceActions={[choice]}
				/>
				<IngredientCheck
					ingredient={ingredient}
					isChecked={false}
					onToggle={() => {}}
				/>
			</>,
		)
		expect(
			screen.getByText('Dùng đậu phụ thay cho thịt heo xay.'),
		).toBeVisible()
		expect(
			screen.getByRole('checkbox', { name: '300 g thịt heo xay' }),
		).toBeInTheDocument()
		expect(choice.originalIngredient).toBe('Ground pork')
		expect(ingredient.name).toBe('Ground pork')
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			step.description,
		)
	})

	it.each<StepRenderMode>(['full', 'quick', 'kitchen'])(
		'keeps the old extract record without reissuing it in %s mode',
		mode => {
			const description =
				'Sift the flour. Whisk 1.5 cups of milk into the pancake batter.'
			render(
				<StepV2Renderer
					step={{ ...step, description }}
					mode={mode}
					totalSteps={2}
					cookChoiceActions={[
						{
							originalIngredient: 'milk',
							substituteIngredient: 'pure vanilla extract',
							cookOwned: true,
							modelNote: 'Use the old note.',
						},
					]}
				/>,
			)
			expect(
				screen.getByText('Saved choice: pure vanilla extract for milk'),
			).toBeVisible()
			expect(
				screen.getByText(
					'This extract adds flavor; it does not replace the milk used as liquid in this step.',
				),
			).toBeVisible()
			expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
				description,
			)
			expect(screen.queryByText('Use the old note.')).toBeNull()
			expect(screen.queryByText(/For this step, use/)).toBeNull()
		},
	)

	it.each<StepRenderMode>(['full', 'quick', 'kitchen'])(
		'renders an AI-selected alternative without implying a dose in %s mode and preserves the source instruction',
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
					'You selected olive oil as an alternative to butter for this step. No swap amount or method has been verified; the original recipe instruction is unchanged.',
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
		).toHaveTextContent(
			'Bạn đã chọn Bơ ghee như một lựa chọn thay cho bơ ở bước này. Chưa xác minh lượng dùng hay cách làm cho việc thay thế; hướng dẫn gốc của công thức vẫn giữ nguyên.',
		)
	})

	it('marks an exact later-step carry-forward without replacing the original instruction', () => {
		render(
			<StepV2Renderer
				step={{ ...step, stepNumber: 4 }}
				mode='full'
				totalSteps={4}
				cookChoiceActions={[
					{
						originalIngredient: 'butter',
						substituteIngredient: 'ghee',
						adaptedFromStepNumber: 2,
					},
				]}
			/>,
		)
		expect(
			screen.getByText('Applied here from your choice in step 2'),
		).toBeVisible()
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Original recipe instruction (unchanged): Warm butter in a skillet over medium heat.',
		)
	})

	it('uses non-prescriptive step wording for accepted AI choices in Vietnamese', () => {
		mockLocale = 'vi'
		render(
			<StepV2Renderer
				step={step}
				mode='full'
				totalSteps={2}
				cookChoiceActions={[
					{ originalIngredient: 'bơ', substituteIngredient: 'dầu dừa' },
				]}
			/>,
		)
		expect(
			screen.getByTestId('cook-choice-step-instruction'),
		).toHaveTextContent(
			'Bạn đã chọn dầu dừa như một lựa chọn thay cho bơ ở bước này. Chưa xác minh lượng dùng hay cách làm cho việc thay thế; hướng dẫn gốc của công thức vẫn giữ nguyên.',
		)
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

	it.each(['full', 'quick', 'kitchen'] as const)(
		'uses a recipe-only measure for the Vietnamese applied instruction in %s',
		mode => {
			mockLocale = 'vi'
			const dressing = {
				stepNumber: 2,
				title: '',
				description:
					'Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.',
			}
			const lime = { name: 'fresh lime juice', quantity: 1, unit: 'tablespoon' }
			render(
				<StepV2Renderer
					recipeTitle='Cucumber Lime Ribbon Salad'
					recipeDescription='A crisp cucumber salad with a light lime and sesame dressing. Staging QA recipe with an AI-generated illustration.'
					step={dressing}
					swapMeasure={stepIngredientMeasure(lime, [dressing], 2)}
					mode={mode}
					totalSteps={3}
					cookChoiceActions={[
						{
							originalIngredient: lime.name,
							substituteIngredient: 'vinegar',
							cookOwned: true,
							inlineAction: {
								amount: '1 muỗng canh',
								change: 'Không có mùi thơm của chanh.',
								action: 'Khuấy từng ít một.',
							},
						},
					]}
				/>,
			)
			expect(screen.getByTestId('accepted-swap-action-text')).toHaveTextContent(
				'Khuấy giấm ăn, dầu mè, mật ong và muối',
			)
			expect(screen.getByTestId('accepted-swap-amount')).toHaveTextContent(
				'1 muỗng canh',
			)
			expect(
				screen.queryByRole('heading', { name: /Khuấy nước cốt chanh/ }),
			).toBeNull()
		},
	)

	it('promotes an applied citrus adjustment into the active step instruction', () => {
		const onUndoCookChoice = jest.fn()
		const original =
			'Whisk fresh lime juice, sesame oil, honey and salt in a small cup until blended.'
		render(
			<StepV2Renderer
				recipeTitle='Cucumber Lime Ribbon Salad'
				step={{
					stepNumber: 2,
					title: 'Make the dressing',
					description: original,
					ingredients: [
						{ name: 'fresh lime juice', quantity: '1', unit: 'tbsp' },
					],
				}}
				mode='full'
				totalSteps={3}
				onUndoCookChoice={onUndoCookChoice}
				cookChoiceActions={[
					{
						originalIngredient: 'fresh lime juice',
						substituteIngredient: 'vinegar',
						cookOwned: true,
						adjustment: {
							amount: { status: 'adjusted', value: '1 tablespoon' },
							method: {
								status: 'adjusted',
								value:
									'Mild vinegar is sharper and less citrusy than the juice.',
							},
							timing: { status: 'unchanged' },
						},
					},
				]}
			/>,
		)

		const instruction = screen.getByTestId('cook-choice-step-instruction')
		expect(screen.getByTestId('accepted-swap-action-text')).toHaveTextContent(
			'Whisk vinegar, sesame oil, honey',
		)
		expect(instruction).toHaveTextContent('1 tablespoon')
		expect(instruction).toHaveTextContent(
			'Mild vinegar is sharper and less citrusy than the juice.',
		)
		expect(instruction).not.toHaveTextContent('Your note')
		expect(screen.getByText(original)).toBeInTheDocument()
		screen.getByRole('button', { name: 'Undo my step choice' }).click()
		expect(onUndoCookChoice).toHaveBeenCalledWith('fresh lime juice')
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

	it('leads with one applied measured instruction and hides stale model wording', () => {
		render(
			<StepV2Renderer
				step={{ ...step, description: 'Cook 400 g chicken breast for 6 minutes.' }}
				mode='full'
				totalSteps={2}
				cookChoiceActions={[
					{
						originalIngredient: 'chicken breast',
						substituteIngredient: 'chicken thigh',
						cookOwned: true,
						modelNote: 'Use the old six-minute note.',
						inlineAction: {
							amount: '400 g boneless',
							change: 'Cook until 74°C internal temperature.',
							action: 'Cook the thigh through.',
							verifiedFilling: true,
						},
					},
				]}
			/>,
		)

		const instruction = screen.getByTestId('cook-choice-step-instruction')
		expect(instruction).toHaveTextContent('For this step, use chicken thigh in place of chicken breast.')
		expect(instruction).toHaveTextContent('400 g boneless')
		expect(instruction).toHaveTextContent('Cook until 74°C internal temperature.')
		expect(instruction).not.toHaveTextContent('Use the old six-minute note.')
		const original = screen.getByText('Cook 400 g chicken breast for 6 minutes.')
		expect(original).not.toBeVisible()
	})
})
