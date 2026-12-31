import { fireEvent, render, screen } from '@testing-library/react'
import { IngredientCompletionProfiles } from '../IngredientCompletionProfiles'

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))

it('waits for a recipe choice, shows source-specific grams and invalidates it when context changes', () => {
	const { rerender } = render(
		<IngredientCompletionProfiles
			originalIngredient='flax eggs'
			candidateIngredient='eggs'
			context='A'
		/>,
	)
	fireEvent.click(screen.getByText('completionTitle'))
	expect(
		screen.queryByTestId('ingredient-completion-selected'),
	).not.toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: /Flax egg — 7 g/ }))
	expect(screen.getByText('ground flaxseed · 7 g')).toBeVisible()
	expect(screen.getByText('water · 45 g')).toBeVisible()
	expect(
		screen.getByText('completionStages.ingredient_input_total'),
	).toBeVisible()
	rerender(
		<IngredientCompletionProfiles
			originalIngredient='flax eggs'
			candidateIngredient='eggs'
			context='B'
		/>,
	)
	expect(
		screen.queryByTestId('ingredient-completion-selected'),
	).not.toBeInTheDocument()
})

it('shows the original oat cream volume basis and preserves missing iron', () => {
	render(
		<IngredientCompletionProfiles
			originalIngredient='oat cream'
			candidateIngredient='heavy cream'
		/>,
	)
	fireEvent.click(screen.getByText('completionTitle'))
	fireEvent.click(screen.getByRole('button', { name: /Oatly Creamy Oat/ }))
	expect(screen.getByText('100 ml')).toBeVisible()
	expect(screen.getByText('states.unknown')).toBeVisible()
	expect(
		screen.getByRole('link', { name: 'completionPrimarySource' }),
	).toHaveAttribute('href', expect.stringContaining('oatly.com'))
})

it('keeps the reduced sauce process without fabricating a cooked nutrient profile', () => {
	render(
		<IngredientCompletionProfiles
			originalIngredient='tomato sauce (reduced)'
			candidateIngredient='tomato paste'
		/>,
	)
	fireEvent.click(screen.getByText('completionTitle'))
	fireEvent.click(
		screen.getByRole('button', { name: /Tomato sauce cooked down/ }),
	)
	expect(screen.getByText('completionYieldPending')).toBeVisible()
	expect(screen.queryByText('Năng lượng theo nhãn')).not.toBeInTheDocument()
})
