'use client'

import { useLocale } from 'next-intl'
import { useCookingStore } from '@/store/cookingStore'

/** Device-local pause. Stopping remains a separate action in the timer. */
export function TimerPauseControls({ stepNumber }: { stepNumber: number }) {
	const locale = useLocale()
	const timer = useCookingStore(state => state.localTimers.get(stepNumber))
	const pause = useCookingStore(state => state.pauseTimer)
	const resume = useCookingStore(state => state.resumeTimer)
	if (!timer || timer.remaining <= 0) return null

	const vi = locale.startsWith('vi')
	const label = timer.paused
		? vi
			? 'Tiếp tục bộ đếm'
			: 'Resume timer'
		: vi
			? 'Tạm dừng trên thiết bị này'
			: 'Pause on this device'
	return (
		<button
			type='button'
			onClick={() => (timer.paused ? resume(stepNumber) : pause(stepNumber))}
			className='rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand'
		>
			{label}
		</button>
	)
}
