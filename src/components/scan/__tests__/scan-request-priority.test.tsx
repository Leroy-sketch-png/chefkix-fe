import { useState } from 'react'
import { render, waitFor } from '@testing-library/react'
import { PhotoIntelligencePanel } from '@/components/scan/PhotoIntelligencePanel'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'

jest.mock('next-intl', () => {
	const translate = (key: string) => key
	return { useTranslations: () => translate }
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

it('dispatches the requested substitution before background recipe matching', async () => {
	jest
		.mocked(findIngredientGraphSubstitutions)
		.mockReturnValue(new Promise(() => {}))
	jest.mocked(findRecipesFromIngredients).mockResolvedValue({
		matches: [],
		queryIngredients: ['rice'],
		source: 'backend',
	})
	render(<ConfirmedScan />)
	await waitFor(() =>
		expect(findRecipesFromIngredients).toHaveBeenCalledTimes(1),
	)
	expect(findIngredientGraphSubstitutions).toHaveBeenCalledTimes(1)
	expect(
		jest.mocked(findIngredientGraphSubstitutions).mock.invocationCallOrder[0],
	).toBeLessThan(
		jest.mocked(findRecipesFromIngredients).mock.invocationCallOrder[0],
	)
})
