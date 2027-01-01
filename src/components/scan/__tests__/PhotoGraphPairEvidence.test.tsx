import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ProductGraphPairIdentity } from '@/services/ai'
import {
	getProductFoodPairEvidence,
	type ProductFoodPairEvidence,
} from '@/features/graph-explorer/services/productGraphService'
import { PhotoGraphPairEvidence } from '../PhotoGraphPairEvidence'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: Record<string, unknown>) =>
		values ? `${key}:${Object.values(values).join(',')}` : key,
}))

jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	getProductFoodPairEvidence: jest.fn(),
}))

const getPairEvidence = jest.mocked(getProductFoodPairEvidence)

const identity: ProductGraphPairIdentity = {
	status: 'resolved',
	originalFoodId: '54',
	candidateFoodId: '53',
	originalFoodName: 'Lemon',
	candidateFoodName: 'Lime',
	originalFoodPublicId: 'FOOD00054',
	candidateFoodPublicId: 'FOOD00053',
	sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
	sourceFoodJsonSha256:
		'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
}

const provenance = {
	manifestSha256: 'a'.repeat(64),
	nodesSha256: 'b'.repeat(64),
	edgesSha256: 'c'.repeat(64),
	source: 'FooDB 1.0' as const,
	releaseDate: '2020-04-07' as const,
	license: 'CC BY-NC 4.0' as const,
	scope: 'Top-255 profile scope; export-eligible edges only',
	interpretation:
		'Missing relations are unknown; presence is not quantity or substitution evidence.',
}

const availableEvidence: ProductFoodPairEvidence = {
	status: 'available',
	originalFoodId: '54',
	candidateFoodId: '53',
	originalName: 'Lemon',
	candidateName: 'Lime',
	originalCompoundCount: 2,
	candidateCompoundCount: 3,
	provenance,
	sharedCompounds: [{ id: 'foodb:1.0:compound-id:10', name: 'Citric acid' }],
}

const unavailableEvidence: ProductFoodPairEvidence = {
	status: 'unavailable',
	originalFoodId: '54',
	candidateFoodId: '53',
	sharedCompounds: [],
}

const deferred = <T,>() => {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(resolvePromise => {
		resolve = resolvePromise
	})
	return { promise, resolve }
}

const renderEvidence = (pairIdentity?: ProductGraphPairIdentity) =>
	render(
		<PhotoGraphPairEvidence
			originalIngredient='lemon juice'
			candidateIngredient='fresh lime'
			identity={pairIdentity}
		/>,
	)

beforeEach(() => getPairEvidence.mockReset())

it('loads exact pair evidence only on request and shows the shared source relation', async () => {
	getPairEvidence.mockResolvedValue(availableEvidence)
	renderEvidence(identity)

	expect(getPairEvidence).not.toHaveBeenCalled()
	fireEvent.click(
		screen.getByRole('button', { name: 'scanSubstitutionPairEvidenceOpen' }),
	)

	expect(
		await screen.findByText('scanSubstitutionPairEvidenceSharedCount:1'),
	).toBeInTheDocument()
	expect(
		screen.getByText('Citric acid · foodb:1.0:compound-id:10'),
	).toBeInTheDocument()
	fireEvent.click(screen.getByText('scanSubstitutionPairEvidenceProvenance'))
	expect(
		screen.getByTestId('photo-substitution-pair-evidence'),
	).toHaveTextContent('scanSubstitutionPairEvidenceDerivedFrom:FooDB 1.0')
	expect(screen.getByRole('link', { name: 'CC BY-NC 4.0' })).toHaveAttribute(
		'href',
		'https://creativecommons.org/licenses/by-nc/4.0/',
	)
	expect(getPairEvidence).toHaveBeenCalledWith(
		identity,
		'lemon juice',
		'fresh lime',
		expect.any(AbortSignal),
	)
})

it('reports zero observed overlap only when both source records are available', async () => {
	getPairEvidence.mockResolvedValue({
		...availableEvidence,
		sharedCompounds: [],
	})
	renderEvidence(identity)
	fireEvent.click(
		screen.getByRole('button', { name: 'scanSubstitutionPairEvidenceOpen' }),
	)

	expect(
		await screen.findByText('scanSubstitutionPairEvidenceSharedCount:0'),
	).toBeInTheDocument()
	expect(
		screen.getByText('scanSubstitutionPairEvidenceNoSharedCompounds'),
	).toBeInTheDocument()
	expect(
		screen.queryByText('scanSubstitutionPairEvidenceUnavailable'),
	).not.toBeInTheDocument()
})

it('does not request composition when an exact pair identity is unresolved', () => {
	renderEvidence({
		status: 'unresolved',
		originalFoodId: '54',
		candidateFoodId: null,
	})

	expect(
		screen.getByText('scanSubstitutionPairEvidenceUnresolved'),
	).toBeInTheDocument()
	expect(
		screen.queryByRole('button', {
			name: 'scanSubstitutionPairEvidenceOpen',
		}),
	).not.toBeInTheDocument()
	expect(getPairEvidence).not.toHaveBeenCalled()
})

it('keeps unavailable source evidence distinct from a zero-overlap result', async () => {
	getPairEvidence.mockResolvedValue(unavailableEvidence)
	renderEvidence(identity)
	fireEvent.click(
		screen.getByRole('button', { name: 'scanSubstitutionPairEvidenceOpen' }),
	)

	expect(
		await screen.findByText('scanSubstitutionPairEvidenceUnavailable'),
	).toBeInTheDocument()
	expect(
		screen.queryByText('scanSubstitutionPairEvidenceSharedCount:0'),
	).not.toBeInTheDocument()
})

it('aborts an in-flight composition check when the user closes it', async () => {
	const pending = deferred<ProductFoodPairEvidence>()
	let signal: AbortSignal | undefined
	getPairEvidence.mockImplementation(
		(_identity, _original, _candidate, requestSignal) => {
			signal = requestSignal
			return pending.promise
		},
	)
	renderEvidence(identity)
	fireEvent.click(
		screen.getByRole('button', { name: 'scanSubstitutionPairEvidenceOpen' }),
	)

	const hideButton = await screen.findByRole('button', {
		name: 'scanSubstitutionPairEvidenceHide',
	})
	fireEvent.click(hideButton)
	expect(signal?.aborted).toBe(true)

	await act(async () => {
		pending.resolve(availableEvidence)
		await pending.promise
	})
	expect(
		screen.queryByTestId('photo-substitution-pair-evidence'),
	).not.toBeInTheDocument()
})

it('aborts and hides the old pair result when the pair changes in flight', async () => {
	const pending = deferred<ProductFoodPairEvidence>()
	let signal: AbortSignal | undefined
	getPairEvidence.mockImplementation(
		(_identity, _original, _candidate, requestSignal) => {
			signal = requestSignal
			return pending.promise
		},
	)
	const view = renderEvidence(identity)
	fireEvent.click(
		screen.getByRole('button', { name: 'scanSubstitutionPairEvidenceOpen' }),
	)

	view.rerender(
		<PhotoGraphPairEvidence
			originalIngredient='lemon juice'
			candidateIngredient='orange'
			identity={identity}
		/>,
	)
	expect(signal?.aborted).toBe(true)
	expect(
		screen.queryByTestId('photo-substitution-pair-evidence'),
	).not.toBeInTheDocument()

	await act(async () => {
		pending.resolve(availableEvidence)
		await pending.promise
	})
	expect(
		screen.queryByText('Citric acid · foodb:1.0:compound-id:10'),
	).not.toBeInTheDocument()
})
it('shows an incomplete-export warning on the photo pair card', async () => {
	getPairEvidence.mockResolvedValue({
		...availableEvidence,
		overlapMayBeIncomplete: true,
	})
	renderEvidence(identity)
	fireEvent.click(
		screen.getByRole('button', { name: 'scanSubstitutionPairEvidenceOpen' }),
	)
	expect(
		await screen.findByText('scanSubstitutionPairEvidenceIncomplete'),
	).toBeVisible()
})
