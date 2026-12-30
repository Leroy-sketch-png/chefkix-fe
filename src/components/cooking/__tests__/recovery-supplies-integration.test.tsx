import { act, fireEvent, render, screen } from '@testing-library/react'
import { CookStepRecoveryPanel } from '../CookStepRecoveryPanel'
import { recoverCookStep } from '@/services/ai'
import type { CookStepRecoveryRequest } from '@/services/ai'

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
jest.mock('@/services/ai', () => ({ recoverCookStep: jest.fn() }))

const request: Omit<CookStepRecoveryRequest, 'mistake'> = {
	recipe_id: 'recipe',
	session_id: 'session',
	current_step_index: 0,
	steps: [{ step_index: 0, instruction: 'Mix cabbage and salt in the filling.' }],
	ingredients: ['Cabbage', 'Salt'],
	confirmed_available: [],
	allergen_flags: [],
	dietary_restrictions: [],
	applied_swaps: [],
}

it('uses only explicitly confirmed unseasoned cabbage in Vietnamese and clears on remount', async () => {
	const onApply = jest.fn().mockResolvedValue(true)
	const props = {
		request,
		snapshotRequest: () => request,
		protectedIndices: new Set<number>(),
		isCurrent: () => true,
		onApply,
		onRevert: jest.fn(),
		hasRecovery: false,
		canRequest: true,
		locale: 'vi',
	}
	const view = render(<CookStepRecoveryPanel key='owner:recipe:0' {...props} />)
	fireEvent.click(screen.getByText('recoveryOpen'))
	fireEvent.change(screen.getByRole('textbox', { name: 'recoveryMistake' }), {
		target: { value: 'Nhân quá mặn.' },
	})
	const cabbage = screen.getByRole('button', { name: 'bắp cải' })
	expect(cabbage).toHaveAttribute('aria-pressed', 'false')
	fireEvent.click(cabbage)
	expect(cabbage).toHaveAttribute('aria-pressed', 'true')
	fireEvent.click(screen.getByRole('checkbox', { name: 'Tôi xác nhận bắp cải chưa nêm' }))
	fireEvent.click(screen.getByText('recoveryAsk'))
	const apply = await screen.findByText('recoveryApply')
	await act(async () => { fireEvent.click(apply) })
	expect(onApply).toHaveBeenCalledWith(
		expect.any(Object), expect.any(Object), ['unseasoned Cabbage'],
	)
	expect(recoverCookStep).not.toHaveBeenCalled()
	view.rerender(<CookStepRecoveryPanel key='other-owner:recipe:1' {...props} />)
	fireEvent.click(screen.getByText('recoveryOpen'))
	expect(screen.getByRole('button', { name: 'bắp cải' })).toHaveAttribute('aria-pressed', 'false')
})

it.each([
	'Nhân quá mặn. Không còn bắp cải.',
	'Nhân quá mặn. Bắp cải đã nêm.',
	'The filling is salty. No cabbage left.',
	'The filling is salty. Cabbage already seasoned.',
])('rejects contradictory confirmation: %s', report => {
	const onApply = jest.fn()
	render(
		<CookStepRecoveryPanel
			request={request}
			snapshotRequest={() => request}
			protectedIndices={new Set()}
			isCurrent={() => true}
			onApply={onApply}
			onRevert={jest.fn()}
			hasRecovery={false}
			canRequest
			locale='vi'
		/>,
	)
	fireEvent.click(screen.getByText('recoveryOpen'))
	fireEvent.change(screen.getByRole('textbox', { name: 'recoveryMistake' }), {
		target: { value: report },
	})
	fireEvent.click(screen.getByRole('button', { name: 'bắp cải' }))
	fireEvent.click(screen.getByText('recoveryAsk'))
	expect(screen.getByRole('alert')).toHaveTextContent('mâu thuẫn')
	expect(screen.queryByText('recoveryApply')).toBeNull()
	expect(recoverCookStep).not.toHaveBeenCalled()
	expect(onApply).not.toHaveBeenCalled()
})
