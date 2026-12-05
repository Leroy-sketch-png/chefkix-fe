import { render, screen } from '@testing-library/react'
import { CompoundExplanation, CompoundComparison } from '../CompoundExplanation'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) =>
		({
			allergenStatusSafe: 'Safe',
			allergenStatusCheck: 'Check',
			allergenStatusBlocked: 'Blocked',
			compoundComparisonUnavailable: 'No comparison data',
		})[key] ?? key,
}))

const candidate = {
	name: 'olive oil',
	ratio: '1:1',
	notes: '',
	confidenceScore: 0.7,
	compoundExplanation: { explanation: 'Presence only', isGrounded: false },
}
it('shows unavailable metrics and no independent safety or grounded claim', () => {
	render(
		<>
			<CompoundExplanation
				originalIngredient='butter'
				substitution={candidate}
			/>
			<CompoundComparison
				originalIngredient='butter'
				substitutions={[candidate, { ...candidate, name: 'canola oil' }]}
			/>
		</>,
	)
	expect(screen.getByText('Compound overlap unavailable')).toBeInTheDocument()
	expect(screen.getAllByText(/Unavailable/).length).toBeGreaterThan(2)
	expect(screen.getByTestId('compound-comparison-empty')).toHaveTextContent(
		'No comparison data',
	)
	expect(
		screen.getByTestId('compound-comparison').querySelector('.grid-cols-1'),
	).toBeNull()
	expect(
		screen.queryByText(
			/0% shared|Chemistry-grounded|Allergen profile compatible/,
		),
	).toBeNull()
})

it('keeps partially populated metrics readable in a responsive layout', () => {
	const partialCandidate = {
		...candidate,
		compoundExplanation: {
			isGrounded: true,
			overlapPercent: 24,
			explanation: 'Recorded presence overlap only.',
			substituteNutrition: { calories: 120, fat: null, protein: 2.5 },
		},
	}
	render(
		<CompoundComparison
			originalIngredient='butter'
			substitutions={[partialCandidate, { ...candidate, name: 'canola oil' }]}
		/>,
	)

	expect(screen.queryByTestId('compound-comparison-empty')).toBeNull()
	expect(screen.getByText('24%')).toBeInTheDocument()
	expect(screen.getByText('120')).toBeInTheDocument()
	expect(
		screen.getByTestId('compound-comparison').querySelector('.grid-cols-1'),
	).toBeInTheDocument()
	expect(screen.getByTestId('compound-comparison').textContent).toContain(
		'Unavailable',
	)
})

it('does not display absent confidence as a numeric score', () => {
	const unscored = { ...candidate, ratio: null, confidenceScore: null }
	render(
		<CompoundExplanation originalIngredient='butter' substitution={unscored} />,
	)

	expect(screen.queryByText(/\d+%/)).toBeNull()
	expect(screen.queryByText('1:1')).toBeNull()
})
