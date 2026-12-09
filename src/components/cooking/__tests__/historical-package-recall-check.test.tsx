import { fireEvent, render, screen } from '@testing-library/react'
import {
	HistoricalPackageRecallCheck,
	checkHistoricalPackage,
} from '../HistoricalPackageRecallCheck'
import en from '../../../../messages/en.json'
import vi from '../../../../messages/vi.json'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, vars?: Record<string, string>) => {
		const messages = jest.requireActual('../../../../messages/en.json').cooking
		return Object.entries(vars || {}).reduce(
			(value, [name, item]) => value.replace(`{${name}}`, item),
			messages[key] as string,
		)
	},
}))

it.each([
	['0 77890 49787 6', '55021', 'matched'],
	['077890497876', '55031', 'matched'],
	['077890497876', '55491', 'matched'],
	['077890497876', '55501', 'matched'],
	['077890497876', '56061', 'matched'],
	['077890497876', '56071', 'matched'],
	['036000291452', '55021', 'different'],
	['077890497876', '55022', 'different'],
	['077890497876', '5502', 'insufficient'],
	['', '55021', 'insufficient'],
	['077890497876', '', 'insufficient'],
])('replays the pinned public notice for %s / %s', (upc, lot, expected) => {
	expect(checkHistoricalPackage(upc, lot)).toBe(expected)
})

it('explains all three outcomes and clears a previous result when identifiers change', () => {
	render(<HistoricalPackageRecallCheck />)
	const check = screen.getByText('Check this notice')
	fireEvent.click(screen.getByText(en.cooking.packageRecallTitle))
	fireEvent.click(check)
	expect(screen.getByRole('status')).toHaveTextContent(
		en.cooking.packageRecallInsufficient,
	)
	fireEvent.change(screen.getByLabelText(en.cooking.packageRecallUpc), {
		target: { value: '077890497876' },
	})
	const lot = screen.getByLabelText(en.cooking.packageRecallLot)
	fireEvent.change(lot, { target: { value: '55021' } })
	expect(screen.queryByRole('status')).not.toBeInTheDocument()
	fireEvent.click(check)
	expect(screen.getByRole('status')).toHaveTextContent(
		/Lot 55021 matches.*return the affected package/,
	)
	expect(
		screen.getByText(
			en.cooking.packageRecallNotice.replace(
				'{product}',
				'Wegmans Semi-Sweet Chocolate Nonpareils (18.5 oz)',
			),
		),
	).toBeInTheDocument()
	fireEvent.change(lot, { target: { value: '55022' } })
	fireEvent.click(check)
	expect(screen.getByRole('status')).toHaveTextContent(
		en.cooking.packageRecallDifferent,
	)
	expect(
		screen.getByRole('link', { name: en.cooking.packageRecallSource }),
	).toHaveAttribute('href', expect.stringMatching(/^https:\/\/www\.fda\.gov\//))
})

it('has the same recall copy keys in Vietnamese and English', () => {
	const recallKeys = (keys: string[]) =>
		keys.filter(key => key.startsWith('packageRecall')).sort()
	expect(recallKeys(Object.keys(vi.cooking))).toEqual(
		recallKeys(Object.keys(en.cooking)),
	)
})
