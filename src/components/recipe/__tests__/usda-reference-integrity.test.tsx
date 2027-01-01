import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import { USDAFoundationInlineDifference } from '@/components/recipe/USDAFoundationInlineDifference'
let mockLanguage = 'en'
jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: Record<string, unknown>) => {
		const messages = require(
			`../../../../messages/${mockLanguage}.json`,
		).usdaFoundation
		const value = key
			.split('.')
			.reduce((value: any, part: string) => value?.[part], messages)
		return typeof value === 'string'
			? value.replace(/\{(\w+)\}/g, (_: string, name: string) =>
					String(values?.[name] ?? ''),
				)
			: key
	},
}))
const chicken = {
	originalIngredient: 'Chicken, breast, boneless, skinless, raw',
	candidateIngredient: 'Chicken, thigh, boneless, skinless, raw',
}
beforeEach(() => {
	mockLanguage = 'en'
})
it.each(['en', 'vi'])(
	'shows the 100 g basis and source-only meaning in %s',
	async lang => {
		mockLanguage = lang
		render(<USDAFoundationInlineDifference {...chicken} />)
		const panel = await screen.findByTestId('usda-foundation-inline-difference')
		expect(
			within(panel).getByText(
				lang === 'en'
					? 'Per 100 g of each reference food'
					: 'Trên 100 g của mỗi thực phẩm tham chiếu',
			),
		).toBeVisible()
		expect(
			within(panel).getByText(
				lang === 'en'
					? 'Source reference values; not totals for this recipe or serving.'
					: 'Giá trị từ nguồn tham chiếu, không phải tổng dinh dưỡng của công thức hoặc khẩu phần này.',
			),
		).toBeVisible()
		fireEvent.click(
			within(panel).getByText(
				lang === 'en' ? 'Source details' : 'Chi tiết nguồn',
			),
		)
		expect(
			within(panel).getByText('USDA Foundation October 2026'),
		).toBeVisible()
	},
)
it('removes a manually selected reference immediately when the recipe pair changes', async () => {
	const { rerender } = render(
		<USDAFoundationInlineDifference
			originalIngredient='Butter'
			candidateIngredient='Coconut oil'
		/>,
	)
	fireEvent.click(screen.getByText('Compare explicit USDA reference forms'))
	const source = await screen.findByLabelText('Source reference form')
	fireEvent.change(source, { target: { value: 'Butter, stick, unsalted' } })
	await screen.findByTestId('usda-foundation-inline-difference')
	rerender(
		<USDAFoundationInlineDifference
			originalIngredient='Milk'
			candidateIngredient='Coconut oil'
		/>,
	)
	expect(
		screen.queryByTestId('usda-foundation-inline-difference'),
	).not.toBeInTheDocument()
})
it('preserves the actual negative carbohydrate source value with an explanation and no delta', async () => {
	render(
		<USDAFoundationInlineDifference
			originalIngredient='Chicken, drumstick, meat and skin, raw'
			candidateIngredient='Oil, coconut'
		/>,
	)
	const panel = await screen.findByTestId('usda-foundation-inline-difference')
	fireEvent.click(within(panel).getByText('Show more nutrients'))
	const amount = within(panel).getByText(/-0.475 g/)
	expect(amount).toBeVisible()
	expect(
		within(panel).getByText(
			'Negative source values are preserved. No exact difference is calculated for these rows.',
		),
	).toBeVisible()
	const row = amount.closest('div.grid')!
	expect(
		within(row as HTMLElement).queryByText(/candidate − source/),
	).not.toBeInTheDocument()
})
it('preserves source values and labels the missing side when a reference has no selected nutrients', async () => {
    render(
        <USDAFoundationInlineDifference
            originalIngredient='Cream, heavy'
            candidateIngredient='Oil, olive, extra virgin'
        />,
    )
    const panel = await screen.findByTestId('usda-foundation-inline-difference')
    for (const label of ['Calories', 'Protein', 'Carbohydrate', 'Fat']) {
        const row = within(panel).getByText(label).closest('div.grid')!
        expect(row.firstElementChild).not.toHaveTextContent('No value in this reference record')
        expect(row.lastElementChild).toHaveTextContent('No value in this reference record')
        expect(within(row as HTMLElement).queryByText(/candidate − source/)).toBeNull()
    }
    expect(within(panel).getByText('Source reference values; not totals for this recipe or serving.')).toBeVisible()
})
it.each(['Snow crab, legs only, frozen', 'Pasta, dry, whole grain, spaghetti'])(
	'handles insignificant source-description whitespace for automatic reference %s',
	async originalIngredient => {
		render(
			<USDAFoundationInlineDifference
				originalIngredient={originalIngredient}
				candidateIngredient='Oil, coconut'
			/>,
		)
		expect(
			await screen.findByTestId('usda-foundation-inline-difference'),
		).toBeVisible()
		expect(
			screen.queryByLabelText('Source reference form'),
		).not.toBeInTheDocument()
	},
)
