import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import { ScanIngredientWorkspace } from '@/components/scan/ScanIngredientWorkspace'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'
import { useScanIngredientDraftStore } from '@/store/scanIngredientDraftStore'
import { useAuthStore } from '@/store/authStore'

jest.mock('next-intl', () => {
	const translate = (key: string, values?: Record<string, string>) =>
		values ? key.replace('{ingredient}', values.ingredient ?? '') : key
	return { useLocale: () => 'en', useTranslations: () => translate }
})

jest.mock('@/services/photo-intelligence', () => ({
	findRecipesFromIngredients: jest.fn().mockResolvedValue({
		matches: [],
		queryIngredients: [],
		source: 'backend',
	}),
}))

jest.mock('@/components/scan/PhotoIngredientGraphSubstitution', () => ({
	PhotoIngredientGraphSubstitution: ({
		ingredientName,
		consumeRequest,
	}: {
		ingredientName: string
		consumeRequest?: (requestKey: string) => void
	}) => (
		<button
			type='button'
			aria-label={`findGraphSubstitutions:${ingredientName}`}
			data-auto-request={consumeRequest ? ingredientName : undefined}
		/>
	),
}))

jest.mock('@/components/scan/IngredientScanner', () => {
	const React = require('react')
	return {
		IngredientScanner: ({
			onConfirmedIngredientsChange,
			onConfirmedScanIngredient,
			onRequestManualEntry,
			canPrefillManualEntry,
		}: {
			onConfirmedIngredientsChange: (ingredients: string[]) => void
			onConfirmedScanIngredient?: (name: string) => void
			onRequestManualEntry: (name?: string) => void
			canPrefillManualEntry: boolean
		}) =>
			React.createElement(
				React.Fragment,
				null,
				React.createElement(
					'button',
					{
						type: 'button',
						onClick: () =>
							onConfirmedIngredientsChange(['Tofu', 'Carrot', 'tofu']),
					},
					'Use confirmed scan ingredients',
				),
				React.createElement(
					'button',
					{
						type: 'button',
						onClick: () => {
							onConfirmedIngredientsChange(['Tofu'])
							onConfirmedScanIngredient?.('Tofu')
						},
					},
					'Use one confirmed scan ingredient',
				),
				React.createElement(
					'button',
					{
						type: 'button',
						disabled: !canPrefillManualEntry,
						onClick: () => onRequestManualEntry('carrot'),
					},
					'Review carrot',
				),
			),
	}
})

describe('ScanIngredientWorkspace', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		useScanIngredientDraftStore.getState().clear()
		useScanIngredientDraftStore.getState().setOwnerId(null)
	})

	it('clears an unsubmitted manual draft when the account changes', () => {
		const previousAuth = useAuthStore.getState()
		try {
			useAuthStore.setState({ user: { userId: 'first' } as never })
			render(<ScanIngredientWorkspace />)
			fireEvent.click(screen.getByRole('button', { name: 'Review carrot' }))
			const input = screen.getByLabelText('scanManualIngredientLabel')
			fireEvent.change(input, { target: { value: 'private ingredient' } })
			act(() => useAuthStore.setState({ user: { userId: 'second' } as never }))
			expect(screen.getByLabelText('scanManualIngredientLabel')).toHaveValue('')
			expect(
				screen.getByRole('button', { name: 'scanAddIngredient' }),
			).toBeDisabled()
			act(() => useAuthStore.setState({ user: { userId: 'first' } as never }))
			expect(screen.getByLabelText('scanManualIngredientLabel')).toHaveValue('')
			fireEvent.click(screen.getByRole('button', { name: 'Review carrot' }))
			act(() => useAuthStore.setState({ isLoggingOut: true }))
			expect(
				screen.queryByLabelText('scanManualIngredientLabel'),
			).not.toBeInTheDocument()
			act(() => useAuthStore.setState({ user: null, isLoggingOut: false }))
			expect(screen.getByLabelText('scanManualIngredientLabel')).toHaveValue('')
			expect(useScanIngredientDraftStore.getState().manualIngredients).toEqual(
				[],
			)
		} finally {
			act(() => useAuthStore.setState(previousAuth))
		}
	})

	it('sends manual and confirmed scan ingredients to real recipe matching without duplicates', async () => {
		render(<ScanIngredientWorkspace />)
		const input = screen.getByLabelText('scanManualIngredientLabel')

		fireEvent.change(input, { target: { value: 'tofu' } })
		fireEvent.click(screen.getByRole('button', { name: 'scanAddIngredient' }))
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['tofu'],
				expect.any(AbortSignal),
			),
		)
		await screen.findByText('scanYouHaveIngredientsFor')
		const showMatchesLink = screen.getByRole('link', {
			name: 'scanSearchRecipesWithIngredients',
		})
		expect(showMatchesLink).toHaveAttribute('href', '#ingredient-match-results')
		expect(
			document.getElementById('ingredient-match-results'),
		).toBeInTheDocument()
		fireEvent.click(showMatchesLink)
		expect(
			screen.getByRole('heading', { name: 'scanIngredientIntelligenceTitle' }),
		).toBeInTheDocument()

		fireEvent.click(
			screen.getByRole('button', { name: 'Use confirmed scan ingredients' }),
		)
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['Tofu', 'Carrot'],
				expect.any(AbortSignal),
			),
		)
		await screen.findByText('scanYouHaveIngredientsFor')
		const confirmedScanList = screen.getByRole('list', {
			name: 'scanConfirmedIngredientList',
		})
		expect(within(confirmedScanList).getByText('Tofu')).toBeInTheDocument()
		expect(within(confirmedScanList).getByText('Carrot')).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'findGraphSubstitutions:Tofu' }),
		).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'findGraphSubstitutions:Carrot' }),
		).toBeInTheDocument()

		fireEvent.click(
			within(
				screen.getByRole('list', { name: 'scanManualIngredientList' }),
			).getByRole('button', { name: 'scanRemoveIngredient' }),
		)
		expect(
			screen.queryByRole('list', { name: 'scanManualIngredientList' }),
		).not.toBeInTheDocument()
		expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
			['Tofu', 'Carrot'],
			expect.any(AbortSignal),
		)
		await screen.findByText('scanYouHaveIngredientsFor')
	})

	it('confirms available ingredients without automatically requesting alternatives', async () => {
		render(<ScanIngredientWorkspace />)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'Use one confirmed scan ingredient',
			}),
		)

		await screen.findByText('scanYouHaveIngredientsFor')
		expect(
			screen.getByRole('button', { name: 'findGraphSubstitutions:Tofu' }),
		).not.toHaveAttribute('data-auto-request')
	})

	it('prefills an editable manual draft without adding a scan or searching', async () => {
		render(<ScanIngredientWorkspace />)
		const input = screen.getByLabelText('scanManualIngredientLabel')
		fireEvent.click(screen.getByRole('button', { name: 'Review carrot' }))
		expect(input).toHaveFocus()
		expect(input).toHaveValue('carrot')
		expect(useScanIngredientDraftStore.getState().manualIngredients).toEqual([])
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual([])
		expect(screen.getByRole('button', { name: 'Review carrot' })).toBeDisabled()
		fireEvent.change(input, { target: { value: 'parsnip' } })
		fireEvent.click(screen.getByRole('button', { name: 'scanAddIngredient' }))
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['parsnip'],
				expect.any(AbortSignal),
			),
		)
		expect(
			useScanIngredientDraftStore.getState().confirmedScanIngredients,
		).toEqual([])
	})

	it('passes one canonically normalized identity while retaining the selected spelling', async () => {
		const nfc = 'cà rốt'
		const nfd = nfc.normalize('NFD')
		const store = useScanIngredientDraftStore.getState()
		store.setConfirmedScanIngredients(null, [nfd])
		store.addManualIngredient(null, nfc)

		render(<ScanIngredientWorkspace />)
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				[nfd],
				expect.any(AbortSignal),
			),
		)
		const scanList = screen.getByRole('list', {
			name: 'scanConfirmedIngredientList',
		})
		expect(within(scanList).getByText(nfd)).toBeInTheDocument()
		expect(
			screen.queryByRole('list', { name: 'scanManualIngredientList' }),
		).not.toBeInTheDocument()
	})

	it('restores only confirmed selections across detail-style unmounts and honors remove/clear', async () => {
		const firstVisit = render(<ScanIngredientWorkspace />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Use confirmed scan ingredients' }),
		)
		const input = screen.getByLabelText('scanManualIngredientLabel')
		fireEvent.change(input, { target: { value: 'Garlic' } })
		fireEvent.click(screen.getByRole('button', { name: 'scanAddIngredient' }))
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['Tofu', 'Carrot', 'Garlic'],
				expect.any(AbortSignal),
			),
		)
		firstVisit.unmount()

		jest.clearAllMocks()
		const restored = render(<ScanIngredientWorkspace />)
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenCalledWith(
				['Tofu', 'Carrot', 'Garlic'],
				expect.any(AbortSignal),
			),
		)
		const restoredScanList = screen.getByRole('list', {
			name: 'scanConfirmedIngredientList',
		})
		expect(within(restoredScanList).getByText('Tofu')).toBeInTheDocument()
		expect(within(restoredScanList).getByText('Carrot')).toBeInTheDocument()
		expect(
			screen.getByRole('list', { name: 'scanManualIngredientList' }),
		).toHaveTextContent('Garlic')

		fireEvent.click(
			within(
				screen.getByRole('list', { name: 'scanManualIngredientList' }),
			).getByRole('button', { name: 'scanRemoveIngredient' }),
		)
		fireEvent.click(
			within(
				within(
					screen.getByRole('list', {
						name: 'scanConfirmedIngredientList',
					}),
				)
					.getByText('Tofu')
					.closest('li')!,
			).getByRole('button', { name: 'scanRemoveIngredient' }),
		)
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['Carrot'],
				expect.any(AbortSignal),
			),
		)

		restored.unmount()
		const revisit = render(<ScanIngredientWorkspace />)
		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['Carrot'],
				expect.any(AbortSignal),
			),
		)
		const matcherCallsBeforeClear = jest.mocked(findRecipesFromIngredients).mock
			.calls.length
		fireEvent.click(
			screen.getByRole('button', { name: 'scanClearIngredients' }),
		)
		expect(
			screen.queryByRole('list', { name: 'scanConfirmedIngredientList' }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('list', { name: 'scanManualIngredientList' }),
		).not.toBeInTheDocument()
		expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
			['Carrot'],
			expect.any(AbortSignal),
		)
		expect(findRecipesFromIngredients).toHaveBeenCalledTimes(
			matcherCallsBeforeClear,
		)
		revisit.unmount()
		render(<ScanIngredientWorkspace />)
		expect(
			screen.queryByRole('heading', {
				name: 'scanIngredientIntelligenceTitle',
			}),
		).not.toBeInTheDocument()
	})

	it('retains a maximum-length unbroken manual ingredient and its remove action', async () => {
		const ingredient = 'x'.repeat(120)
		render(<ScanIngredientWorkspace />)
		const input = screen.getByLabelText('scanManualIngredientLabel')

		expect(input).toHaveAttribute('maxLength', '120')
		fireEvent.change(input, { target: { value: ingredient } })
		fireEvent.click(screen.getByRole('button', { name: 'scanAddIngredient' }))

		const list = screen.getByRole('list', { name: 'scanManualIngredientList' })
		expect(within(list).getByText(ingredient)).toBeInTheDocument()
		fireEvent.click(
			screen.getByRole('button', {
				name: `scanRemoveIngredient`.replace('{ingredient}', ingredient),
			}),
		)
		await waitFor(() =>
			expect(screen.queryByText(ingredient)).not.toBeInTheDocument(),
		)
	})
})
