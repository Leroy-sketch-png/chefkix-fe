import { fireEvent, render, screen } from '@testing-library/react'
import { TimerPauseControls } from '@/components/cooking/TimerPauseControls'
import { useCookingStore } from '@/store/cookingStore'

let mockLocale = 'en'
jest.mock('next-intl', () => ({ useLocale: () => mockLocale }))

describe('TimerPauseControls', () => {
	it('offers a labelled pause and resume without treating stop as pause', () => {
		const pause = jest.fn()
		const resume = jest.fn()
		useCookingStore.setState({
			localTimers: new Map([
				[2, { initialDuration: 60, startedAt: 1, remaining: 60 }],
			]),
			pauseTimer: pause,
			resumeTimer: resume,
		})
		const { rerender } = render(<TimerPauseControls stepNumber={2} />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Pause on this device' }),
		)
		expect(pause).toHaveBeenCalledWith(2)
		useCookingStore.setState({
			localTimers: new Map([
				[2, { initialDuration: 60, startedAt: 1, remaining: 40, paused: true }],
			]),
		})
		mockLocale = 'vi'
		rerender(<TimerPauseControls stepNumber={2} />)
		fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục bộ đếm' }))
		expect(resume).toHaveBeenCalledWith(2)
		useCookingStore.setState({ localTimers: new Map() })
		rerender(<TimerPauseControls stepNumber={2} />)
		expect(screen.queryByRole('button')).toBeNull()
	})
})
