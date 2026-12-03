import { render, screen } from '@testing-library/react'
import { ScanRecipeFitSummary } from '@/components/recipe/ScanRecipeFitSummary'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

describe('ScanRecipeFitSummary', () => {
	it('keeps exact match, entered, and missing names together with a return path', () => {
		render(
			<ScanRecipeFitSummary
				providedIngredients={['Garlic', 'Rice', 'Eggs', 'Soy sauce']}
				recipeIngredients={[
					'Day-old rice',
					'Garlic',
					'Eggs',
					'Soy sauce',
					'Oil',
				]}
			/>,
		)

		expect(
			screen.getByText('Garlic, Rice, Eggs, Soy sauce'),
		).toBeInTheDocument()
		expect(screen.getByText('Day-old rice, Oil')).toBeInTheDocument()
		expect(
			screen.getByRole('link', { name: 'scanBackToIngredientResults' }),
		).toHaveAttribute('href', '/scan#ingredient-match-results')
		expect(screen.getByText(/scanDetailFitCounts/)).toBeInTheDocument()
		expect(screen.getByText(/scanDetailFitScope/)).toBeInTheDocument()
	})

	it('shows no exact matches without implying the recipe is covered', () => {
		render(
			<ScanRecipeFitSummary
				providedIngredients={['Tofu']}
				recipeIngredients={['Rice', 'Oil']}
			/>,
		)

		expect(screen.getByText(/scanDetailFitNoMatched/)).toBeInTheDocument()
		expect(screen.getByText('Rice, Oil')).toBeInTheDocument()
		expect(screen.getByText(/scanDetailFitCounts/)).toBeInTheDocument()
	})

	it('keeps a corrected scan name distinct from a recipe name it did not exactly match', () => {
		render(
			<ScanRecipeFitSummary
				providedIngredients={['Parsnip']}
				recipeIngredients={['Carrot', 'Parsnip, peeled']}
			/>,
		)

		expect(screen.getByText('Parsnip')).toBeInTheDocument()
		expect(screen.getByText('Carrot, Parsnip, peeled')).toBeInTheDocument()
		expect(screen.getByText(/scanDetailFitMissing/)).toBeInTheDocument()
		expect(screen.queryByText(/do not have/i)).not.toBeInTheDocument()
	})

	it('carries a canonical-equivalent Vietnamese name into detail fit without rewriting display text', () => {
		const nfc = 'cà rốt'
		const nfd = nfc.normalize('NFD')
		render(
			<ScanRecipeFitSummary
				providedIngredients={[nfd]}
				recipeIngredients={[nfc, 'cà tím', 'ca rot']}
			/>,
		)

		expect(screen.getByText(nfd)).toBeInTheDocument()
		expect(screen.getByText(nfc)).toBeInTheDocument()
		expect(screen.getByText('cà tím, ca rot')).toBeInTheDocument()
		expect(screen.getByText(/scanDetailFitMatched/)).toBeInTheDocument()
	})

	it('does not call an absent or incomplete recipe list a zero-shortage fit', () => {
		render(
			<ScanRecipeFitSummary
				providedIngredients={['Parsnip']}
				recipeIngredients={null}
			/>,
		)

		expect(screen.getByRole('status')).toHaveTextContent(
			'scanDetailFitUnavailable',
		)
		expect(screen.queryByText(/scanDetailFitMissing/)).not.toBeInTheDocument()
		expect(screen.queryByText(/scanDetailFitCounts/)).not.toBeInTheDocument()
		expect(
			screen.getByRole('link', { name: 'scanBackToIngredientResults' }),
		).toHaveAttribute('href', '/scan#ingredient-match-results')
	})
})
