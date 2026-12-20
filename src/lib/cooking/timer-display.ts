type DisplayTimer = { remaining: number; startedAt: number }

// Prefer a running timer; otherwise show the most recently started finished one.
export function getDisplayCookingTimer(
	timers: ReadonlyMap<number, DisplayTimer>,
) {
	let finished: [number, DisplayTimer] | undefined
	for (const entry of timers) {
		const timer = entry[1]
		if (timer.remaining > 0) return entry
		if (
			timer.remaining === 0 &&
			(!finished || timer.startedAt > finished[1].startedAt)
		) {
			finished = entry
		}
	}
	return finished
}
