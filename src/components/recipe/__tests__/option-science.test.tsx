import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CompoundExplanation } from '../CompoundExplanation'
import { getOptionScienceCopy } from '../option-science-copy'
import { getProductFoodPairEvidence } from '@/features/graph-explorer/services/productGraphService'

let mockLocale = 'en'
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	getProductFoodPairEvidence: jest.fn(),
}))

const lookup = jest.mocked(getProductFoodPairEvidence)
const option = { name: 'olive oil', ratio: '', notes: '', confidenceScore: 0.5 }
const unresolved = {
	status: 'unresolved' as const,
	originalFoodId: null,
	candidateFoodId: null,
	sharedCompounds: [] as [],
}

beforeEach(() => {
	mockLocale = 'en'
	lookup.mockReset().mockResolvedValue(unresolved)
})

it.each(['en', 'vi'])(
	'only looks up an opened option and distinguishes unknown in %s',
	async locale => {
		mockLocale = locale
		const { container } = render(
			<details>
				<summary>Option</summary>
				<CompoundExplanation
					originalIngredient='butter'
					substitution={option}
				/>
			</details>,
		)
		const disclosure = container.querySelector('details')!
		expect(lookup).not.toHaveBeenCalled()
		disclosure.open = true
		fireEvent(disclosure, new Event('toggle'))
		await screen.findByText(new RegExp(getOptionScienceCopy(locale).unknown))
		expect(lookup).toHaveBeenCalledTimes(1)
		disclosure.open = false
		fireEvent(disclosure, new Event('toggle'))
		await waitFor(() =>
			expect(screen.queryByTestId('product-graph-pair-evidence')).toBeNull(),
		)
	},
)

it('explains a resolved empty intersection without claiming absence', async () => {
	const available = {
		status: 'available' as const,
		originalFoodId: '1',
		candidateFoodId: '2',
		originalName: 'butter',
		candidateName: 'olive oil',
		originalCompoundCount: 2,
		candidateCompoundCount: 3,
		sharedCompounds: [],
		provenance: { manifestSha256: 'fixture', source: 'FooDB 1.0' },
	} as unknown as Awaited<ReturnType<typeof getProductFoodPairEvidence>>
	lookup.mockResolvedValue(available)
	render(
		<CompoundExplanation originalIngredient='butter' substitution={option} />,
	)
	await screen.findByText(getOptionScienceCopy('en').empty)
	expect(screen.queryByText(getOptionScienceCopy('en').unknown)).toBeNull()
})
