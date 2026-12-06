import { render, screen } from '@testing-library/react'
import { CompoundExplanation, CompoundComparison } from '../CompoundExplanation'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) =>
		({
			allergenStatusSafe: 'Safe',
			allergenStatusCheck: 'Check',
			allergenStatusBlocked: 'Blocked',
			compoundComparisonUnavailable: 'No comparison data',
			findNamesInFooDB: 'Find these names in FooDB',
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

it('opens the pinned FooDB compare with both exact suggestion names prefilled', () => {
	render(
		<CompoundExplanation
			originalIngredient='butter / ghee'
			substitution={{
				...candidate,
				name: 'olive oil, extra-virgin',
			}}
		/>,
	)

	expect(
		screen.getByRole('link', { name: 'Find these names in FooDB' }),
	).toHaveAttribute(
		'href',
		'/explore/graph?original=butter%20%2F%20ghee&candidate=olive%20oil%2C%20extra-virgin',
	)
})

it('shows evidence status for the exact pair without implying suitability', () => {
	render(
		<CompoundExplanation
			originalIngredient='Greek yogurt'
			substitution={{
				...candidate,
				name: 'Coconut milk yogurt',
				evidenceAssessment: {
					originalIngredient: 'Greek yogurt',
					candidateIngredient: 'Coconut milk yogurt',
					recommendationStatus: 'unverified',
					evidenceStatus: 'unavailable',
					recipeFit: 'not_evaluated',
					contextProvided: true,
					sourceAuthority: null,
					sourceSha256: null,
				},
			}}
		/>,
	)

	const assessment = screen.getByTestId('recommendation-evidence-assessment')
	expect(assessment).toHaveTextContent('Pair: Greek yogurt → Coconut milk yogurt')
	expect(assessment).toHaveTextContent('Recommendation: not independently verified.')
	expect(assessment).toHaveTextContent('unavailable for this exact pair')
	expect(assessment).toHaveTextContent('not evaluated, even though context was provided')
})

it('does not display evidence attached to a different ingredient pair', () => {
	render(
		<CompoundExplanation
			originalIngredient='Heavy cream'
			substitution={{
				...candidate,
				evidenceAssessment: {
					originalIngredient: 'Greek yogurt',
					candidateIngredient: 'olive oil',
					recommendationStatus: 'unverified',
					evidenceStatus: 'compound_presence_only',
					recipeFit: 'not_evaluated',
					contextProvided: false,
					sourceAuthority: 'Pinned FooDB subset',
					sourceSha256: 'a'.repeat(64),
				},
			}}
		/>,
	)

	expect(
		screen.queryByTestId('recommendation-evidence-assessment'),
	).not.toBeInTheDocument()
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
