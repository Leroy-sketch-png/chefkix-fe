import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PhotoIntelligencePanel } from '@/components/scan/PhotoIntelligencePanel'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'

jest.mock('next-intl', () => {
	const translate = (key: string) => key
	return { useLocale: () => 'en', useTranslations: () => translate }
})
jest.mock('@/services/photo-substitution', () => ({
	findIngredientGraphSubstitutions: jest.fn(),
}))
jest.mock('@/services/photo-intelligence', () => ({
	findRecipesFromIngredients: jest.fn(),
}))
jest.mock('@/components/scan/PhotoRecipeMatches', () => ({
	PhotoRecipeMatches: () => null,
}))

beforeEach(() => {
	jest.clearAllMocks()
})

const rice = ['rice']

function ConfirmedScan() {
	const [request, setRequest] = useState<string | null>('rice')
	return (
		<PhotoIntelligencePanel
			ingredients={rice}
			confirmedScanIngredients={rice}
			inputSource='scan'
			graphRequest={request}
			onGraphRequestConsumed={() => setRequest(null)}
		/>
	)
}

function SwappableConfirmedScan() {
	const [ingredient, setIngredient] = useState('rice')
	const [request, setRequest] = useState<string | null>('rice')
	return (
		<>
			<button
				type='button'
				onClick={() => {
					setIngredient('beans')
					setRequest('beans')
				}}
			>
				swap-ingredient
			</button>
			<PhotoIntelligencePanel
				ingredients={[ingredient]}
				confirmedScanIngredients={[ingredient]}
				inputSource='scan'
				graphRequest={request}
				onGraphRequestConsumed={() => setRequest(null)}
			/>
		</>
	)
}

function UnconfirmingScan() {
	const [confirmed, setConfirmed] = useState(true)
	const [request, setRequest] = useState<string | null>('rice')
	return (
		<>
			<button type='button' onClick={() => setConfirmed(false)}>
				unconfirm-ingredient
			</button>
			<PhotoIntelligencePanel
				ingredients={rice}
				confirmedScanIngredients={confirmed ? rice : []}
				inputSource='scan'
				graphRequest={request}
				onGraphRequestConsumed={() => setRequest(null)}
			/>
		</>
	)
}

it('dispatches the requested substitution before background recipe matching', async () => {
	let resolveGraph!: (value: unknown) => void
	jest.mocked(findIngredientGraphSubstitutions).mockReturnValue(
		new Promise(resolve => {
			resolveGraph = resolve
		}) as ReturnType<typeof findIngredientGraphSubstitutions>,
	)
	jest.mocked(findRecipesFromIngredients).mockResolvedValue({
		matches: [],
		queryIngredients: ['rice'],
		source: 'backend',
	})
	render(<ConfirmedScan />)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
		['beans'],
		expect.any(AbortSignal),
	)
	resolveGraph({
		status: 'no_graph_edges',
		sourceIngredient: 'rice',
		dishName: '',
		candidates: [],
		withheldCount: 0,
	})
	await waitFor(() =>
		expect(findRecipesFromIngredients).toHaveBeenCalledTimes(1),
	)
	expect(
		jest.mocked(findIngredientGraphSubstitutions).mock.invocationCallOrder[0],
	).toBeLessThan(
		jest.mocked(findRecipesFromIngredients).mock.invocationCallOrder[0],
	)
})

it('keeps the new graph request gated when the old confirmed identity is removed', async () => {
	let resolveFirst!: (value: unknown) => void
	let resolveSecond!: (value: unknown) => void
	const first = new Promise(resolve => {
		resolveFirst = resolve
	})
	const second = new Promise(resolve => {
		resolveSecond = resolve
	})
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValueOnce(
			first as ReturnType<typeof findIngredientGraphSubstitutions>,
		)
		.mockReturnValueOnce(
			second as ReturnType<typeof findIngredientGraphSubstitutions>,
		)
	jest.mocked(findRecipesFromIngredients).mockResolvedValue({
		matches: [],
		queryIngredients: ['beans'],
		source: 'backend',
	})
	render(<SwappableConfirmedScan />)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	fireEvent.click(screen.getByRole('button', { name: 'swap-ingredient' }))
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(2),
	)
	expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
		['beans'],
		expect.any(AbortSignal),
	)
	await act(async () => {
		resolveFirst({
			status: 'no_graph_edges',
			sourceIngredient: 'rice',
			dishName: '',
			candidates: [],
			withheldCount: 0,
		})
		await first
	})
	expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
		['beans'],
		expect.any(AbortSignal),
	)
	await act(async () => {
		resolveSecond({
			status: 'no_graph_edges',
			sourceIngredient: 'beans',
			dishName: '',
			candidates: [],
			withheldCount: 0,
		})
		await second
	})
	await waitFor(() =>
		expect(findRecipesFromIngredients).toHaveBeenCalledWith(
			['beans'],
			expect.any(AbortSignal),
		),
	)
})

it('settles the gate when confirmation is removed but the ingredient row remains', async () => {
	let resolveGraph!: (value: unknown) => void
	jest.mocked(findIngredientGraphSubstitutions).mockReturnValue(
		new Promise(resolve => {
			resolveGraph = resolve
		}) as ReturnType<typeof findIngredientGraphSubstitutions>,
	)
	jest.mocked(findRecipesFromIngredients).mockResolvedValue({
		matches: [],
		queryIngredients: rice,
		source: 'backend',
	})
	render(<UnconfirmingScan />)
	await waitFor(() =>
		expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1),
	)
	fireEvent.click(screen.getByRole('button', { name: 'unconfirm-ingredient' }))
	resolveGraph({
		status: 'no_graph_edges',
		sourceIngredient: 'rice',
		dishName: '',
		candidates: [],
		withheldCount: 0,
	})
	await waitFor(() =>
		expect(findRecipesFromIngredients).toHaveBeenCalledWith(
			rice,
			expect.any(AbortSignal),
		),
	)
})
