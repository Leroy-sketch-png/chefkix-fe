import fs from 'node:fs'
import path from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { FullIngredientListDialog } from '@/components/cooking/FullIngredientListDialog'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations:
		() => (key: string, values?: Record<string, string | number>) => {
			if (key === 'allIngredients') return 'All ingredients'
			if (key === 'allIngredientsFor') {
				return `${values?.count} ingredients for ${values?.recipe}`
			}
			if (key === 'quantityAsNeeded') return 'As needed'
			return key
		},
}))

jest.mock('../CookingSubstitutionButton', () => ({
	CookingSubstitutionButton: ({
		ingredientName,
		recipeAmount,
		stepQuantity,
		stepUnit,
		stepNumber,
		recipeIngredients,
		onUserChoice,
	}: {
		ingredientName: string
		recipeAmount?: string
		stepQuantity?: string | number | null
		stepUnit?: string | null
		stepNumber: number
		recipeIngredients?: string[]
		onUserChoice?: (substitute: string) => void
	}) => (
		<div>
			<span data-testid={`recipe-amount-${ingredientName}`}>
				{recipeAmount}
			</span>
			<span data-testid={`step-amount-${ingredientName}`}>
				{stepQuantity == null ? 'unknown' : `${stepQuantity} ${stepUnit ?? ''}`}
			</span>
			<span data-testid={`recipe-ingredients-${ingredientName}`}>
				{recipeIngredients?.join(', ')}
			</span>
			<button
				type='button'
				aria-label={`Choose ${ingredientName} for step ${stepNumber}`}
				onClick={() => onUserChoice?.('ghee')}
			>
				Choose
			</button>
		</div>
	),
}))

const playerSource = fs.readFileSync(
	path.join(process.cwd(), 'src/components/cooking/CookingPlayer.tsx'),
	'utf8',
)

describe('full cooking ingredient reference', () => {
	it('offers normal suggestions for the current step when ingredient membership is missing', () => {
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				stepNumber={2}
				recipeTitle='Garlic sauce'
				ingredients={[{ name: 'butter', quantity: '', unit: '' }]}
				steps={[
					{
						stepNumber: 2,
						title: 'Soften',
						description: 'Soften garlic in butter.',
					},
				]}
				onSubstitutionChoice={jest.fn()}
			/>,
		)
		expect(
			screen.getByRole('button', { name: 'Choose butter for step 2' }),
		).toBeInTheDocument()
	})

	it('renders every ingredient with normalized amount text', () => {
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Weeknight Pho'
				ingredients={[
					{ name: 'rice noodles', quantity: '200', unit: 'g' },
					{ name: 'lime', quantity: '', unit: '' },
					{ name: 'fish sauce', quantity: '2', unit: 'tbsp' },
				]}
			/>,
		)

		expect(
			screen.getByRole('heading', { name: 'All ingredients' }),
		).toBeTruthy()
		expect(screen.getByText('3 ingredients for Weeknight Pho')).toBeTruthy()
		expect(screen.getByText('200 g')).toBeTruthy()
		expect(screen.getByText('As needed')).toBeTruthy()
		expect(screen.getByText('2 tbsp')).toBeTruthy()
		for (const name of ['rice noodles', 'lime', 'fish sauce']) {
			expect(screen.getByText(name)).toBeTruthy()
		}
	})

	it('passes the exact authored alternative and full-recipe amount to the decision point', () => {
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Cacio e Pepe'
				ingredients={[
					{ name: 'Tonnarelli or spaghetti', quantity: '200', unit: 'g' },
				]}
				steps={[
					{
						stepNumber: 2,
						title: 'Cook pasta',
						description:
							'Less water than usual (for starchier water). Cook to 1 min under al dente.',
						ingredients: [
							{ name: 'Tonnarelli or spaghetti', quantity: '200', unit: 'g' },
						],
					},
				]}
				onSubstitutionChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)

		expect(
			screen.getByTestId('recipe-amount-Tonnarelli or spaghetti'),
		).toHaveTextContent('200 g')
		expect(
			screen.getByTestId('recipe-ingredients-Tonnarelli or spaghetti'),
		).toHaveTextContent('Tonnarelli or spaghetti')
	})

	it('returns close intent to the player owner', () => {
		const onOpenChange = jest.fn()
		render(
			<FullIngredientListDialog
				open
				onOpenChange={onOpenChange}
				recipeTitle='Rice'
				ingredients={[{ name: 'rice', quantity: '1', unit: 'cup' }]}
			/>,
		)

		fireEvent.click(screen.getByRole('button', { name: 'Close' }))
		expect(onOpenChange).toHaveBeenCalledWith(false)
	})

	it('binds recipe-wide ingredient choices to structured steps, not the visible step', () => {
		const onUserChoice = jest.fn()
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Bài kiểm tra cà rốt và bơ'
				ingredients={[
					{ name: 'carrot', quantity: '1', unit: 'củ' },
					{ name: 'butter', quantity: '2', unit: 'muỗng canh' },
				]}
				stepNumber={1}
				steps={[
					{
						stepNumber: 1,
						title: 'Ngâm cà rốt',
						description: 'Ngâm cà rốt trong nước muối.',
						ingredients: [{ name: 'carrot', quantity: '1', unit: 'củ' }],
					},
					{
						stepNumber: 2,
						title: 'Làm nóng bơ',
						description: 'Làm nóng bơ trong chảo.',
						ingredients: [
							{ name: 'butter', quantity: '2', unit: 'muỗng canh' },
						],
					},
				]}
				onSubstitutionChoice={jest.fn().mockResolvedValue(true)}
				onUserChoice={onUserChoice}
			/>,
		)

		expect(screen.getByTestId('recipe-ingredients-butter')).toHaveTextContent(
			'carrot, butter',
		)
		expect(screen.getByTestId('recipe-ingredients-carrot')).toHaveTextContent(
			'carrot, butter',
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Choose butter for step 2' }),
		)
		expect(onUserChoice).toHaveBeenCalledWith('butter', 'ghee', 2)
		fireEvent.click(
			screen.getByRole('button', { name: 'Choose carrot for step 1' }),
		)
		expect(onUserChoice).toHaveBeenCalledWith('carrot', 'ghee', 1)
		expect(screen.getAllByText('ingredientChoiceMappedStep')).toHaveLength(2)
	})

	it('passes only the selected step measure for a divided ingredient', () => {
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Cake'
				ingredients={[{ name: 'butter', quantity: '1', unit: 'cup' }]}
				stepNumber={2}
				steps={[
					{
						stepNumber: 1,
						title: 'Grease',
						description: 'Grease the pan.',
						ingredients: [{ name: 'butter', quantity: '1', unit: 'tbsp' }],
					},
					{
						stepNumber: 2,
						title: 'Mix',
						description: 'Mix the batter.',
						ingredients: [{ name: 'butter', quantity: '1/4', unit: 'cup' }],
					},
				]}
				onSubstitutionChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.change(
			screen.getByRole('combobox', { name: 'chooseIngredientChoiceStepFor' }),
			{ target: { value: '2' } },
		)
		expect(screen.getByTestId('step-amount-butter')).toHaveTextContent(
			'1/4 cup',
		)
		fireEvent.change(
			screen.getByRole('combobox', { name: 'chooseIngredientChoiceStepFor' }),
			{ target: { value: '1' } },
		)
		expect(screen.getByTestId('step-amount-butter')).toHaveTextContent('1 tbsp')
	})

	it('requires an explicit step when structured ingredient membership is missing', () => {
		const onUserChoice = jest.fn()
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Bài kiểm tra cà rốt và bơ'
				ingredients={[{ name: 'butter', quantity: '2', unit: 'tbsp' }]}
				steps={[
					{ stepNumber: 1, title: 'Ngâm cà rốt', description: '...' },
					{ stepNumber: 2, title: 'Làm nóng bơ', description: '...' },
				]}
				onSubstitutionChoice={jest.fn().mockResolvedValue(true)}
				onUserChoice={onUserChoice}
			/>,
		)

		const target = screen.getByRole('combobox', {
			name: 'chooseIngredientChoiceStepFor',
		})
		expect(
			screen.queryByRole('button', { name: /Choose butter for step/ }),
		).toBeNull()
		fireEvent.change(target, { target: { value: '2' } })
		expect(screen.getByTestId('step-amount-butter')).toHaveTextContent(
			'unknown',
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Choose butter for step 2' }),
		)
		expect(onUserChoice).toHaveBeenCalledWith('butter', 'ghee', 2)
	})

	it('contains long recipes inside the dialog viewport', () => {
		const ingredients = Array.from({ length: 24 }, (_, index) => ({
			name: `ingredient ${index + 1}`,
			quantity: String(index + 1),
			unit: 'g',
		}))
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Big Batch'
				ingredients={ingredients}
			/>,
		)

		expect(screen.getByText('ingredient 24')).toBeTruthy()
		expect(document.querySelector('.overflow-y-auto')).toBeTruthy()
		expect(screen.getByRole('dialog').className).toContain('max-h-')
	})

	it('keeps the complete list reachable without prep truncation', () => {
		expect(playerSource).toContain('hasFullIngredients &&')
		expect(playerSource).toContain('setShowIngredientList(true)')
		expect(playerSource).toContain('<FullIngredientListDialog')
		expect(playerSource).toContain('showIngredientList,')
		expect(playerSource).toContain(
			'ingredientDialogEscapeEvents.current.has(e)',
		)
		expect(playerSource).toContain(
			'const ingredientDialogEscapeEvents = useRef(new WeakSet<KeyboardEvent>())',
		)
		expect(playerSource).toContain(
			"window.addEventListener('keydown', rememberIngredientDialogEscape, true)",
		)
		expect(playerSource).not.toContain('.slice(0, 8)')
		expect(playerSource).not.toContain("t('moreIngredients'")
		expect(playerSource).toContain('.filter(Boolean)')
	})
})
