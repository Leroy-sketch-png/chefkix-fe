import { fireEvent, render, screen } from '@testing-library/react'
import { RecipeIngredientChecklistItem } from '../RecipeIngredientChecklistItem'
import { RecipeStepPreviewHeader } from '../RecipeStepPreviewHeader'
import { getSubstitutions } from '@/services/search'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string, values?: Record<string, string>) =>
		values ? `${key}: ${Object.values(values).join(', ')}` : key,
}))

jest.mock('../SubstitutionButton', () => ({
	SubstitutionButton: () => <button type='button'>Find substitute</button>,
}))

jest.mock('@/services/search', () => ({
	getSubstitutions: jest.fn(),
}))

describe('RecipeIngredientChecklistItem', () => {
	beforeEach(() => jest.clearAllMocks())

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
