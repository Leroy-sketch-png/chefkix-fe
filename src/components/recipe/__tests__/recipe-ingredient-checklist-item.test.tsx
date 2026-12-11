import { fireEvent, render, screen } from '@testing-library/react'
import { RecipeIngredientChecklistItem } from '../RecipeIngredientChecklistItem'
import { RecipeStepPreviewHeader } from '../RecipeStepPreviewHeader'
import { getSubstitutions } from '@/services/search'

let mockLocale = 'en'

jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string, values?: Record<string, string>) =>
		values ? `${key}: ${Object.values(values).join(', ')}` : key,
}))

jest.mock('../SubstitutionButton', () => ({
	SubstitutionButton: ({
		recipeIngredients,
	}: {
		recipeIngredients?: string[]
	}) => (
		<>
			<button type='button'>Find substitute</button>
			<span data-testid='substitution-recipe-ingredients'>
				{recipeIngredients?.join(', ')}
			</span>
		</>
	),
}))

jest.mock('@/services/search', () => ({
	getSubstitutions: jest.fn(),
}))

describe('RecipeIngredientChecklistItem', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		mockLocale = 'en'
	})

	const ingredient = {
		quantity: '1',
		unit: 'tbsp',
		name: 'sesame oil',
	}

	it('exposes one named native checkbox and toggles once from its label', () => {
		const onToggle = jest.fn()

		render(
			<RecipeIngredientChecklistItem
				ingredient={ingredient}
				isChecked={false}
				onToggle={onToggle}
				recipeTitle='Noodle bowl'
				onBuy={jest.fn()}
			/>,
		)

		const checkbox = screen.getByRole('checkbox', {
			name: '1 tbsp sesame oil',
		})
		expect((checkbox as HTMLInputElement).checked).toBe(false)
		expect(screen.getByTestId('ingredient-amount')).toHaveClass(
			'whitespace-nowrap',
		)
		expect(screen.getByTestId('ingredient-amount')).toHaveTextContent('1 tbsp')
		expect(screen.getByTestId('ingredient-row-layout')).toHaveClass(
			'lg:flex-col',
		)
		expect(screen.getByTestId('ingredient-actions')).toHaveClass('lg:self-end')

		fireEvent.click(screen.getByText('sesame oil'))
		expect(onToggle).toHaveBeenCalledTimes(1)
	})

	it('keeps buy and substitution commands outside checklist state', () => {
		const onToggle = jest.fn()
		const onBuy = jest.fn()

		render(
			<RecipeIngredientChecklistItem
				ingredient={ingredient}
				isChecked
				onToggle={onToggle}
				buyLink='https://shop.example.test/sesame-oil'
				recipeTitle='Noodle bowl'
				recipeIngredients={['sesame oil', 'noodles', 'scallions']}
				onBuy={onBuy}
			/>,
		)

		expect(
			(
				screen.getByRole('checkbox', {
					name: '1 tbsp sesame oil',
				}) as HTMLInputElement
			).checked,
		).toBe(true)

		fireEvent.click(
			screen.getByRole('link', { name: 'buyIngredient: sesame oil' }),
		)
		fireEvent.click(screen.getByRole('button', { name: 'Find substitute' }))

		expect(onBuy).toHaveBeenCalledTimes(1)
		expect(onToggle).not.toHaveBeenCalled()
		expect(
			screen.getByTestId('substitution-recipe-ingredients'),
		).toHaveTextContent('sesame oil, noodles, scallions')
	})

	it('loads exact saved ingredient notes only after the guest opens the disclosure', async () => {
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'olive oil',
					context: 'For higher heat',
					ratio: 1,
					culinaryUses: ['SAUTEING'],
				},
				{
					alternative: 'applesauce',
					context: 'For vegan baking',
					ratio: 1,
					culinaryUses: [],
				},
			],
		})

		render(
			<RecipeIngredientChecklistItem
				ingredient={ingredient}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Noodle bowl'
				onBuy={jest.fn()}
			/>,
		)

		expect(getSubstitutions).not.toHaveBeenCalled()
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: sesame oil',
			}),
		)

		expect(
			await screen.findByText('savedUseSourceContext: For higher heat'),
		).toBeTruthy()
		expect(screen.getByText('savedUseEntryAlternative: olive oil')).toBeTruthy()
		expect(
			screen.getByText('savedUseEntryAlternative: applesauce'),
		).toBeTruthy()
		expect(
			screen.getByText('savedUseTaggedFor: culinaryUseSauteing'),
		).toBeTruthy()
		expect(screen.getByText('savedUseUnclassifiedPublic')).toBeTruthy()
		expect(screen.getByText('savedUseRecipeDisclosure')).toBeTruthy()
		expect(getSubstitutions).toHaveBeenCalledTimes(1)
		expect(getSubstitutions).toHaveBeenCalledWith('sesame oil')
		expect(screen.queryByText('Record as my choice for this step')).toBeNull()
	})

	it('shows a cited narrow source example only on its exact pair and labels it unmatched to this step', async () => {
		mockLocale = 'vi'
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'general, lactose-free alternative',
					ratio: 1,
					techniqueEvidence: {
						sourceIngredientCanonicalName: 'butter',
						alternativeCanonicalName: 'ghee',
						job: 'AROMATICS_BEFORE_TOMATO',
						kind: 'SOURCE_EXAMPLE',
						sourceTitle: 'Indian Cooking at Home — Sur La Table',
						sourceUrl:
							'https://www.surlatable.com/on/demandware.static/-/Sites/default/dw88a917fc/images/slt_at_home/Indian_Cooking_at_Home_FEB_2021.pdf#page=6',
						sourceLocation: 'Classic Butter Chicken, PDF page 6, step 2',
						sourceExample: 'English source example',
						sourceExampleVi: 'Ví dụ nguồn tiếng Việt',
						limitations: 'English limits',
						limitationsVi: 'Giới hạn nguồn',
					},
				},
				{
					alternative: 'coconut oil',
					context: 'unclassified relation',
					ratio: 1,
					techniqueEvidence: {
						sourceIngredientCanonicalName: 'butter',
						alternativeCanonicalName: 'ghee',
						job: 'AROMATICS_BEFORE_TOMATO',
						kind: 'SOURCE_EXAMPLE',
						sourceTitle: 'Indian Cooking at Home — Sur La Table',
						sourceUrl: 'https://www.surlatable.com/source.pdf',
						sourceLocation: 'Step 2',
						sourceExample: 'Must not appear on a different alternative.',
						limitations: 'Not applicable.',
					},
				},
			],
		})

		render(
			<RecipeIngredientChecklistItem
				ingredient={{ ...ingredient, name: 'Butter' }}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Butter Chicken'
				onBuy={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: Butter',
			}),
		)

		const card = await screen.findByRole('region', {
			name: 'techniqueEvidenceSourceExample',
		})
		expect(card).toHaveTextContent('techniqueEvidenceNotStepMatch')
		expect(card).toHaveTextContent('techniqueEvidenceJobAromaticsBeforeTomato')
		expect(card).toHaveTextContent('Ví dụ nguồn tiếng Việt')
		expect(card).toHaveTextContent('Giới hạn nguồn')
		expect(card).toHaveTextContent('Indian Cooking at Home — Sur La Table')
		expect(card).toHaveTextContent('Classic Butter Chicken, PDF page 6, step 2')
		expect(
			screen.queryByText('Must not appear on a different alternative.'),
		).toBeNull()
		const sourceLink = screen.getByRole('link', {
			name: 'techniqueEvidenceOpenSource',
		})
		expect(sourceLink.getAttribute('href')).toContain('surlatable.com')
		expect(sourceLink.getAttribute('rel')).toBe('noopener noreferrer')
	})

	it('does not invent a source card for legacy notes without technique evidence', async () => {
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [{ alternative: 'ghee', context: 'For higher heat', ratio: 1 }],
		})

		render(
			<RecipeIngredientChecklistItem
				ingredient={{ ...ingredient, name: 'Butter' }}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Butter Chicken'
				onBuy={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: Butter',
			}),
		)

		expect(
			await screen.findByText('savedUseSourceContext: For higher heat'),
		).toBeTruthy()
		expect(
			screen.queryByRole('region', { name: 'techniqueEvidenceSourceExample' }),
		).toBeNull()
	})

	it('withholds the example when the relation has no authored narrow job', async () => {
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'general, lactose-free alternative',
					ratio: 1,
					techniqueEvidence: {
						sourceIngredientCanonicalName: 'butter',
						alternativeCanonicalName: 'ghee',
						job: null,
						kind: 'SOURCE_EXAMPLE',
						sourceTitle: 'Indian Cooking at Home — Sur La Table',
						sourceUrl: 'https://www.surlatable.com/source.pdf',
						sourceLocation: 'Step 2',
						sourceExample: 'Aromatics example only.',
						limitations: 'Does not cover sauce finishing.',
					},
				},
			],
		})

		render(
			<RecipeIngredientChecklistItem
				ingredient={{ ...ingredient, name: 'Butter' }}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Butter Chicken'
				onBuy={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: Butter',
			}),
		)

		expect(
			await screen.findByText('savedUseEntryAlternative: ghee'),
		).toBeTruthy()
		expect(
			screen.queryByRole('region', { name: 'techniqueEvidenceSourceExample' }),
		).toBeNull()
	})

	it('hands a saved note to the cook only by explicit selection and blocks profile conflicts', async () => {
		const onChooseSavedUse = jest.fn()
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'tahini',
					context: 'Saved for a sesame dressing',
					ratio: null,
				},
			],
		})

		const { rerender } = render(
			<RecipeIngredientChecklistItem
				ingredient={ingredient}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Noodle bowl'
				onBuy={jest.fn()}
				allergenFlags={[]}
				onChooseSavedUse={onChooseSavedUse}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: sesame oil',
			}),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'chooseSavedUseForCooking' }),
		)
		expect(onChooseSavedUse).toHaveBeenCalledWith(
			'tahini',
			'Saved for a sesame dressing',
		)

		rerender(
			<RecipeIngredientChecklistItem
				ingredient={ingredient}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Noodle bowl'
				onBuy={jest.fn()}
				allergenFlags={['sesame']}
				onChooseSavedUse={onChooseSavedUse}
			/>,
		)
		const blockedChoice = screen.getByRole('button', {
			name: 'chooseSavedUseForCooking',
		}) as HTMLButtonElement
		expect(blockedChoice.disabled).toBe(true)
		fireEvent.click(blockedChoice)
		expect(onChooseSavedUse).toHaveBeenCalledTimes(1)
	})

	it('distinguishes a successful empty response from unavailable notes', async () => {
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [],
		})

		render(
			<RecipeIngredientChecklistItem
				ingredient={ingredient}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle='Noodle bowl'
				onBuy={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: sesame oil',
			}),
		)

		expect(await screen.findByText('noSavedSubstitutionNotes')).toBeTruthy()
		expect(getSubstitutions).toHaveBeenCalledTimes(1)
		expect(screen.queryByText('savedUsesUnavailable')).toBeNull()
	})
})

describe('RecipeStepPreviewHeader', () => {
	it('presents step identity and timing without claiming completion', () => {
		render(
			<RecipeStepPreviewHeader
				step={{
					stepNumber: 2,
					title: 'Toast the spices',
					description: 'Stir until fragrant.',
					timerSeconds: 120,
				}}
				stepIndex={1}
			/>,
		)

		expect(
			screen.getByRole('heading', { name: 'Toast the spices' }),
		).toBeTruthy()
		expect(screen.getByText('2 minTimer')).toBeTruthy()
		expect(screen.queryByRole('checkbox')).toBeNull()
	})
})
