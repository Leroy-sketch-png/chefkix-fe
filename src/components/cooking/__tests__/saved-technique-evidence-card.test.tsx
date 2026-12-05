import { render, screen } from '@testing-library/react'
import { SavedTechniqueEvidenceCard } from '../SavedTechniqueEvidenceCard'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))

const evidence = {
	sourceIngredientCanonicalName: 'butter',
	alternativeCanonicalName: 'ghee',
	job: 'AROMATICS_BEFORE_TOMATO' as const,
	kind: 'SOURCE_EXAMPLE' as const,
	sourceTitle: 'Indian Cooking at Home — Sur La Table',
	sourceUrl: 'javascript:alert(1)',
	sourceLocation: 'Classic Butter Chicken, PDF page 6, step 2',
	sourceExample: 'Aromatics source example.',
	limitations: 'Not a direct butter-to-ghee test.',
}

describe('SavedTechniqueEvidenceCard', () => {
	it('does not create an executable or insecure source link', () => {
		render(
			<SavedTechniqueEvidenceCard
				sourceIngredientName='Butter'
				alternativeName='ghee'
				evidence={evidence}
			/>,
		)

		expect(screen.getByText('Aromatics source example.')).toBeTruthy()
		expect(screen.queryByRole('link')).toBeNull()
	})

	it('does not show evidence on a relation with a different source ingredient', () => {
		const { container } = render(
			<SavedTechniqueEvidenceCard
				sourceIngredientName='margarine'
				alternativeName='ghee'
				evidence={evidence}
			/>,
		)

		expect(container).toBeEmptyDOMElement()
	})
})
