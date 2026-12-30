import { fireEvent, render, screen } from '@testing-library/react'
import { canConfirmUnseasoned, RecoverySupplies } from '../RecoverySupplies'

const props = {
	ingredients: ['Garlic', 'Peanut butter', 'Butter', 'Salt'],
	stepInstruction: 'Mix peanut butter and garlic.',
	confirmedPantry: ['Salt'],
	selected: [],
	onChange: jest.fn(),
	locale: 'en',
}

beforeEach(() => jest.clearAllMocks())

it('offers only relevant exact identities without confirming them automatically', () => {
	render(<RecoverySupplies {...props} />)
	expect(screen.queryByRole('button', { name: 'Butter' })).toBeNull()
	expect(screen.getByRole('button', { name: 'Salt' })).toHaveAttribute(
		'aria-pressed',
		'false',
	)
	fireEvent.click(screen.getByRole('button', { name: 'Garlic' }))
	expect(props.onChange).toHaveBeenCalledWith(['Garlic'])
})

it('removes an explicit choice and displays Vietnamese labels', () => {
	render(<RecoverySupplies {...props} locale='vi' selected={['Garlic']} />)
	const garlic = screen.getByRole('button', { name: 'tỏi' })
	expect(garlic).toHaveAttribute('aria-pressed', 'true')
	fireEvent.click(garlic)
	expect(props.onChange).toHaveBeenCalledWith([])
})

it('does not offer unrelated ingredients or allow changes while disabled', () => {
	const { rerender } = render(
		<RecoverySupplies
			{...props}
			stepInstruction='Wait.'
			confirmedPantry={[]}
		/>,
	)
	expect(screen.queryByRole('group')).toBeNull()
	rerender(<RecoverySupplies {...props} disabled />)
	expect(screen.getByRole('button', { name: 'Garlic' })).toBeDisabled()
})

it('requires a separate explicit unseasoned choice', () => {
	const qualify = jest.fn()
	render(
		<RecoverySupplies
			{...props}
			ingredients={['Cabbage']}
			stepInstruction='Mix cabbage.'
			selected={['Cabbage']}
			report='The filling is too salty.'
			unseasoned={[]}
			onUnseasonedChange={qualify}
		/>,
	)
	const choice = screen.getByRole('checkbox', {
		name: /confirm cabbage is unseasoned/i,
	})
	expect(choice).not.toBeChecked()
	fireEvent.click(choice)
	expect(qualify).toHaveBeenCalledWith(['Cabbage'])
})

it.each([
	'Nhân quá mặn. Không còn bắp cải.',
	'Bắp cải đã nêm',
	'Filling too salty. No cabbage.',
	'Cabbage is seasoned.',
])('blocks contradictory qualification: %s', report => {
	expect(canConfirmUnseasoned(report)).toBe(false)
	const qualify = jest.fn()
	render(
		<RecoverySupplies
			{...props}
			ingredients={['Cabbage']}
			stepInstruction='Mix cabbage.'
			selected={['Cabbage']}
			report={report}
			unseasoned={['Cabbage']}
			onUnseasonedChange={qualify}
		/>,
	)
	expect(screen.getByRole('checkbox')).toBeDisabled()
	expect(screen.getByRole('checkbox')).not.toBeChecked()
	expect(qualify).not.toHaveBeenCalled()
})

it('matches a Vietnamese step to the exact original English ingredient', () => {
	render(
		<RecoverySupplies
			{...props}
			ingredients={['Cabbage', 'Ground pork']}
			stepInstruction='Trộn bắp cải với nhân.'
			confirmedPantry={[]}
			locale='vi'
		/>,
	)
	expect(screen.queryByRole('button', { name: 'thịt heo xay' })).toBeNull()
	fireEvent.click(screen.getByRole('button', { name: 'bắp cải' }))
	expect(props.onChange).toHaveBeenCalledWith(['Cabbage'])
})

it.each(['The filling is too salty.', 'Nhân quá mặn.'])(
	'does not offer salt to correct an oversalted filling: %s',
	report => {
		render(
			<RecoverySupplies
				{...props}
				report={report}
				stepInstruction='Mix salt and garlic.'
			/>,
		)
		expect(screen.queryByRole('button', { name: 'Salt' })).toBeNull()
		expect(screen.getByRole('button', { name: 'Garlic' })).toBeInTheDocument()
	},
)

it('keeps salt available for an unrelated or negated report', () => {
	const { rerender } = render(
		<RecoverySupplies {...props} report='The soup is too bland.' />,
	)
	expect(screen.getByRole('button', { name: 'Salt' })).toBeInTheDocument()
	rerender(
		<RecoverySupplies {...props} report='The filling is not too salty.' />,
	)
	expect(screen.getByRole('button', { name: 'Salt' })).toBeInTheDocument()
})
