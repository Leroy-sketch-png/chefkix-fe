import { fireEvent, render, screen } from '@testing-library/react'
import { LocalM03ResearchPanel } from '../components/LocalM03ResearchPanel'
import { loadM03ResearchPair } from '../services/localResearchEvidence'

jest.mock('../services/localResearchEvidence', () => ({
	loadM03ResearchPair: jest.fn(),
	M03_SOURCE_PINS: {
		foodbIdentityRelease: 'FooDB 1.0 JSON 2020-04-07',
		foodbFoodJsonSha256: 'f'.repeat(64),
	},
}))

describe('LocalM03ResearchPanel', () => {
	beforeEach(() => jest.clearAllMocks())

	it('renders pinned observations only after the allowlisted source request succeeds', async () => {
		jest.mocked(loadM03ResearchPair).mockResolvedValue({
			status: 'available',
			originalFoodId: '667',
			candidateFoodId: '973',
			originalName: 'Butter',
			candidateName: 'Coconut oil',
			trainCount: 106,
			sharedCompoundCount: 17,
			compoundNames: [],
			foodbGraphManifestSha256: 'a'.repeat(64),
			t395ManifestSha256: 'b'.repeat(64),
			t395NodeCount: 6633,
			t395EdgeCount: 23185,
		})
		render(<LocalM03ResearchPanel />)

		expect(screen.queryByTestId('m03-available')).not.toBeInTheDocument()
		fireEvent.click(
			screen.getByRole('button', { name: 'Load approved pair evidence' }),
		)
		expect(await screen.findByTestId('m03-available')).toHaveTextContent(
			'726 → 1351 · 106 TRAIN_PAIRS',
		)
		expect(screen.getByTestId('m03-available')).toHaveTextContent(
			'667 → 973 · 17 shared listed compounds',
		)
		expect(loadM03ResearchPair).toHaveBeenCalledWith('667', '973')
	})

	it('shows an explicit refused state without sending a source request', async () => {
		jest.mocked(loadM03ResearchPair).mockResolvedValue({
			status: 'refused',
			reason: 'PAIR_NOT_ALLOWLISTED',
		})
		render(<LocalM03ResearchPanel />)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'Show refused case (Butter → olive oil)',
			}),
		)
		expect(await screen.findByTestId('m03-refused')).toHaveTextContent(
			'No source request was made',
		)
		expect(loadM03ResearchPair).toHaveBeenCalledWith('667', '941')
	})

	it('clears previous evidence before loading and refusing a different pair', async () => {
		jest
			.mocked(loadM03ResearchPair)
			.mockResolvedValueOnce({
				status: 'available',
				originalFoodId: '667',
				candidateFoodId: '973',
				originalName: 'Butter',
				candidateName: 'Coconut oil',
				trainCount: 106,
				sharedCompoundCount: 17,
				compoundNames: [],
				foodbGraphManifestSha256: 'a'.repeat(64),
				t395ManifestSha256: 'b'.repeat(64),
				t395NodeCount: 6633,
				t395EdgeCount: 23185,
			})
			.mockResolvedValueOnce({
				status: 'refused',
				reason: 'PAIR_NOT_ALLOWLISTED',
			})
		render(<LocalM03ResearchPanel />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Load approved pair evidence' }),
		)
		expect(await screen.findByTestId('m03-available')).toBeInTheDocument()

		fireEvent.click(
			screen.getByRole('button', {
				name: 'Show refused case (Butter → olive oil)',
			}),
		)

		expect(screen.queryByTestId('m03-available')).not.toBeInTheDocument()
		expect(await screen.findByTestId('m03-refused')).toBeInTheDocument()
	})

	it('renders an error and clears loading when the refused-case request fails', async () => {
		jest
			.mocked(loadM03ResearchPair)
			.mockRejectedValueOnce(new Error('Pinned pair request failed'))
		render(<LocalM03ResearchPanel />)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'Show refused case (Butter → olive oil)',
			}),
		)

		expect(await screen.findByRole('alert')).toHaveTextContent(
			'Pinned pair request failed',
		)
		expect(
			screen.getByRole('button', { name: 'Load approved pair evidence' }),
		).toBeEnabled()
	})
})
