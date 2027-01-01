import { fireEvent, render, screen } from '@testing-library/react'
import { PhotoIngredientGraphSubstitution } from '../PhotoIngredientGraphSubstitution'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'

// Render the real substitution map with a resolved policy for each retained pair.
jest.mock('@/components/recipe/BackendIngredientPolicy', () => {
	const real = jest.requireActual('@/components/recipe/BackendIngredientPolicy')
	const { assessment } = jest.requireActual(
		'@/components/recipe/test-fixtures/backend-allergen-contract',
	)
	return {
		...real,
		useIngredientPolicies: ({
			candidates,
			original,
		}: {
			candidates: string[]
			original: string
		}) => ({
			results: Object.fromEntries(
				candidates.map(candidate => [
					candidate,
					{ original, candidate, allergenAssessment: assessment() },
				]),
			),
			answers: {},
			loading: false,
			unavailable: false,
			scope: JSON.stringify(candidates),
			recheck: jest.fn(),
		}),
	}
})

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/services/photo-substitution', () => ({
	findIngredientGraphSubstitutions: jest.fn(),
}))

const source = {
	kind: 'SUBSTITUTION_GUIDE' as const,
	title: 'Ingredient substitution guide',
	url: 'https://example.org/guide',
	description: 'A guide to this pair',
	descriptionVi: 'Hướng dẫn cho cặp nguyên liệu',
}
const candidate = (
	alternative: string,
	overrides: Partial<PhotoGraphSubstitution> = {},
): PhotoGraphSubstitution => ({
	alternative,
	context: '',
	ratio: null,
	targetResolved: true,
	...overrides,
})

async function show(candidates: PhotoGraphSubstitution[]) {
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue({
		status: 'recommendations',
		sourceIngredient: 'butter',
		dishName: '',
		allergenConstraints: [],
		graphScope: 'ingredient_level',
		withheldCount: 0,
		blockedCount: 0,
		candidates,
	})
	render(
		<PhotoIngredientGraphSubstitution
			ingredientName='butter'
			ingredients={['butter']}
			fromPhoto
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', {
			name: 'scanFindGraphSubstitutionsForIngredient',
		}),
	)
	return screen.findByTestId('scan-graph-results')
}

it('withholds all photo suggestions when pair sources are missing or invalid', async () => {
	await show([
		candidate('Olive oil'),
		candidate('Ghee', {
			contextSources: [{ ...source, url: 'http://example.org/guide' }],
		}),
		candidate('Margarine', { targetResolved: false, contextSources: [source] }),
	])
	expect(screen.getByRole('status')).toHaveTextContent(
		'scanSubstitutionSourceUnavailable',
	)
	for (const name of ['Olive oil', 'Ghee', 'Margarine'])
		expect(screen.queryByText(name)).toBeNull()
})

it('shows only resolved photo candidates with a usable pair source', async () => {
	await show([
		candidate('Olive oil'),
		candidate('Ghee', { contextSources: [source] }),
	])
	const node = await screen.findByTestId('swap-node')
	expect(node).toHaveAttribute('data-candidate', 'Ghee')
	fireEvent.click(node)
	fireEvent.click(screen.getByText('Context and nutrition'))
	expect(screen.queryByText('Olive oil')).toBeNull()
	expect(screen.getByRole('link', { name: source.title })).toHaveAttribute(
		'href',
		source.url,
	)
})
