import { render, screen } from '@testing-library/react'
import { useLocale } from 'next-intl'
import { PhotoRecipeMatchCard } from '@/components/scan/PhotoRecipeMatchCard'

jest.mock('next-intl', () => ({
	useLocale: jest.fn(() => 'en'),
	useTranslations: () => (key: string) => key,
}))

jest.mock('@/components/recipe/SubstitutionButton', () => ({
	SubstitutionButton: () => null,
}))

describe('PhotoRecipeMatchCard', () => {
	it('shows the localized difficulty without changing the recipe link', () => {
		jest.mocked(useLocale).mockReturnValue('vi')
		try {
			render(
				<PhotoRecipeMatchCard
					match={{
						recipeId: 'recipe-1',
						recipeTitle: 'Gyoza',
						difficulty: 'Intermediate',
						matchedIngredients: [],
						missingIngredients: [],
					}}
				/>,
			)
			expect(screen.getByText('Trung bình')).toBeInTheDocument()
			expect(
				screen.getByRole('link', { name: 'scanViewRecipe' }),
			).toHaveAttribute('href', '/recipes/recipe-1?from=scan')
		} finally {
			jest.mocked(useLocale).mockReturnValue('en')
		}
	})

	it('shows overlap counts instead of a model-style percentage', () => {
		render(
			<PhotoRecipeMatchCard
				match={{
					recipeId: 'recipe-1',
					recipeTitle: 'Tofu and greens',
					matchMethod: 'exact-ingredient-overlap',
					inputIngredientCount: 3,
					matchedIngredients: ['Tofu', 'Kale'],
					missingIngredients: ['Garlic'],
				}}
			/>,
		)

		expect(screen.getByText('scanStoredOverlapCount')).toBeInTheDocument()
		expect(
			screen.getByRole('link', { name: 'scanViewRecipe' }),
		).toHaveAttribute('href', '/recipes/recipe-1?from=scan')
		expect(screen.queryByText(/%/)).not.toBeInTheDocument()
		expect(screen.getByText('Tofu and greens')).toHaveClass(
			'min-w-0',
			'break-words',
		)
		expect(screen.getByText('Tofu and greens').parentElement).toHaveClass(
			'flex-col',
			'sm:flex-row',
		)
		expect(screen.getByText('scanStoredOverlapCount')).toHaveClass(
			'max-w-full',
			'whitespace-normal',
		)
		expect(
			screen.getByText('scanStoredOverlapMatchedIngredients'),
		).toBeInTheDocument()
		expect(
			screen.getByText('scanStoredOverlapMissingIngredients'),
		).toBeInTheDocument()
		expect(screen.queryByText('scanMatchedIngredients')).not.toBeInTheDocument()
		expect(screen.queryByText('scanMissingIngredients')).not.toBeInTheDocument()
	})

	it('keeps the existing labels for backend-produced matches', () => {
		render(
			<PhotoRecipeMatchCard
				match={{
					recipeId: 'backend-recipe',
					recipeTitle: 'Backend recipe',
					matchMethod: 'backend',
					matchedIngredients: ['Garlic'],
					missingIngredients: ['Rice'],
				}}
			/>,
		)

		expect(screen.getByText('scanMatchedIngredients')).toBeInTheDocument()
		expect(screen.getByText('scanMissingIngredients')).toBeInTheDocument()
		expect(
			screen.queryByText('You have everything needed'),
		).not.toBeInTheDocument()
		expect(
			screen.queryByText('scanStoredOverlapMatchedIngredients'),
		).not.toBeInTheDocument()
	})

	it('states an explicit empty missing list without claiming full pantry readiness', () => {
		render(
			<PhotoRecipeMatchCard
				match={{
					recipeId: 'no-reported-missing',
					recipeTitle: 'Complete match response',
					matchedIngredients: ['Rice'],
					missingIngredients: [],
				}}
			/>,
		)

		expect(screen.getByText('scanNoMissingIngredients')).toBeInTheDocument()
		expect(
			screen.queryByText('You have everything needed'),
		).not.toBeInTheDocument()
	})

	it('does not turn unavailable coverage into an empty missing list', () => {
		render(
			<PhotoRecipeMatchCard
				match={{
					recipeId: 'incomplete-match',
					recipeTitle: 'Incomplete response',
					matchMethod: 'exact-ingredient-overlap',
					inputIngredientCount: 2,
					matchedIngredients: null,
					missingIngredients: null,
				}}
			/>,
		)

		expect(
			screen.getByText('scanStoredOverlapCountUnavailable'),
		).toBeInTheDocument()
		expect(
			screen.getByText('scanStoredOverlapMatchedIngredients'),
		).toBeInTheDocument()
		expect(
			screen.getByText('scanStoredOverlapMissingIngredients'),
		).toBeInTheDocument()
		expect(
			screen.queryByText('scanNoMissingIngredients'),
		).not.toBeInTheDocument()
		expect(
			screen.queryByText('scanStoredOverlapNoMissingIngredients'),
		).not.toBeInTheDocument()
	})
})
