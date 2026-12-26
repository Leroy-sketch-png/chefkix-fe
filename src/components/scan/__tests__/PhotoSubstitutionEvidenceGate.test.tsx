import { fireEvent, render, screen } from '@testing-library/react'
import { PhotoIngredientGraphSubstitution } from '../PhotoIngredientGraphSubstitution'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'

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
const candidate = (alternative: string, overrides: Partial<PhotoGraphSubstitution> = {}): PhotoGraphSubstitution => ({
	alternative, context: '', ratio: null, targetResolved: true, ...overrides,
})

async function show(candidates: PhotoGraphSubstitution[]) {
	jest.mocked(findIngredientGraphSubstitutions).mockResolvedValue({
		status: 'recommendations', sourceIngredient: 'butter', dishName: '',
		allergenConstraints: [], graphScope: 'ingredient_level', withheldCount: 0,
		blockedCount: 0, candidates,
	})
	render(<PhotoIngredientGraphSubstitution ingredientName='butter' ingredients={['butter']} fromPhoto />)
	fireEvent.click(screen.getByRole('button', { name: 'scanFindGraphSubstitutionsForIngredient' }))
	return screen.findByTestId('scan-graph-results')
}

it('withholds all photo suggestions when pair sources are missing or invalid', async () => {
	await show([
		candidate('Olive oil'),
		candidate('Ghee', { contextSources: [{ ...source, url: 'http://example.org/guide' }] }),
		candidate('Margarine', { targetResolved: false, contextSources: [source] }),
	])
	expect(screen.getByRole('status')).toHaveTextContent('scanSubstitutionSourceUnavailable')
	for (const name of ['Olive oil', 'Ghee', 'Margarine']) expect(screen.queryByText(name)).toBeNull()
})

it('shows only resolved photo candidates with a usable pair source', async () => {
	await show([candidate('Olive oil'), candidate('Ghee', { contextSources: [source] })])
	expect(await screen.findByText('Ghee')).toBeInTheDocument()
	expect(screen.queryByText('Olive oil')).toBeNull()
	expect(screen.getByRole('link', { name: source.title })).toHaveAttribute('href', source.url)
})

it('places the photo source link before long supporting descriptions', async () => {
	await show([
		candidate('Ghee', {
			context: 'Candidate context',
			contextSources: [source],
		}),
	])
	const link = await screen.findByRole('link', { name: source.title })
	for (const text of ['A guide to this pair', 'Candidate context']) {
		const description = screen.getByText(text)
		expect(
			link.compareDocumentPosition(description) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
	}
	expect(screen.getAllByRole('link', { name: source.title })).toHaveLength(1)
})
