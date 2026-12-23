import { fireEvent, render, screen } from '@testing-library/react'
import { USDAFoundationInlineDifference } from '@/components/recipe/USDAFoundationInlineDifference'
let mockRemainingFailures = 1
jest.mock('@/features/graph-explorer/data/usdaFoundationIndex.json', () => {
	if (mockRemainingFailures-- > 0)
		throw new Error('Synthetic chunk load failure')
	return jest.requireActual(
		'@/features/graph-explorer/data/usdaFoundationIndex.json',
	)
})
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
it('shows a recoverable failure and retries without an unhandled rejection', async () => {
	render(
		<USDAFoundationInlineDifference
			originalIngredient='Chicken, breast, boneless, skinless, raw'
			candidateIngredient='Chicken, thigh, boneless, skinless, raw'
		/>,
	)
	expect(await screen.findByRole('alert')).toHaveTextContent('loadError')
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'retry' }))
	expect(
		await screen.findByTestId('usda-foundation-inline-difference'),
	).toBeVisible()
	expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
