/**
 * Optional, in-browser M-02 diagnostics. Measurements contain no ingredient
 * names, images, account identifiers, or network requests.
 */
type Measure = (name: string, start: number, end: number) => void

export function createM02TimingTracker(now: () => number, measure: Measure) {
	let sequence = 0
	let scan: {
		id: number
		start: number
		ready?: number
		confirmations: Map<string, { confirmed: number; requested?: number }>
		done?: boolean
	} | null = null
	const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

	return {
		begin() {
			scan = { id: ++sequence, start: now(), confirmations: new Map() }
		},
		ready() {
			if (!scan || scan.ready !== undefined) return
			scan.ready = now()
			measure('m02.scan_to_detection', scan.start, scan.ready)
		},
		confirm(name: string) {
			if (!scan || scan.ready === undefined || scan.done) return
			const normalized = key(name)
			if (!scan.confirmations.has(normalized)) {
				scan.confirmations.set(normalized, { confirmed: now() })
			}
		},
		unconfirm(name: string) {
			scan?.confirmations.delete(key(name))
		},
		request(name: string) {
			const confirmation = scan?.confirmations.get(key(name))
			if (confirmation && confirmation.requested === undefined) confirmation.requested = now()
		},
		awaiting(name: string) {
			return scan && !scan.done && scan.confirmations.has(key(name))
				? scan.id
				: undefined
		},
		visible(name: string, id: number) {
			const confirmation = scan?.confirmations.get(key(name))
			if (!scan || scan.id !== id || scan.done || !confirmation || scan.ready === undefined) return
			const end = now()
			scan.done = true
			measure('m02.confirmation_wait', scan.ready, confirmation.confirmed)
			measure('m02.confirm_to_visible', confirmation.confirmed, end)
			if (confirmation.requested !== undefined) {
				measure('m02.graph_open_wait', confirmation.confirmed, confirmation.requested)
				measure('m02.request_to_visible', confirmation.requested, end)
			}
			measure('m02.scan_to_visible', scan.start, end)
		},
		cancel() {
			scan = null
		},
	}
}

const enabled = process.env.NEXT_PUBLIC_M02_TIMING_ENABLED === 'true'
const tracker = createM02TimingTracker(
	() => performance.now(),
	(name, start, end) => {
		// Diagnostics must never interrupt scanning on browsers lacking User Timing.
		try {
			performance.measure(name, { start, end })
		} catch {
			// No fallback is needed for an optional diagnostic.
		}
	},
)

export const m02Timing = {
	begin: () => { if (enabled) tracker.begin() },
	ready: () => { if (enabled) tracker.ready() },
	confirm: (name: string) => { if (enabled) tracker.confirm(name) },
	unconfirm: (name: string) => { if (enabled) tracker.unconfirm(name) },
	request: (name: string) => { if (enabled) tracker.request(name) },
	cancel: () => { if (enabled) tracker.cancel() },
}

/** Observe the first card after automatic scrolling and at least one paint. */
export function observeM02Suggestion(name: string, root: HTMLElement) {
	if (!enabled) return
	const id = tracker.awaiting(name)
	const candidate = root.querySelector<HTMLElement>('ul > li > p:first-child')
	if (id === undefined || !candidate) return
	let frame = 0
	let paintFrame = 0
	let disposed = false
	let observer: IntersectionObserver | undefined
	const inViewport = () => {
		if (!candidate.isConnected || document.visibilityState !== 'visible') return false
		const rect = candidate.getBoundingClientRect()
		if (rect.width <= 0 || rect.height <= 0 || rect.left < 0 || rect.top < 0 ||
			rect.right > window.innerWidth || rect.bottom > window.innerHeight) return false
		const hit = document.elementFromPoint(
			(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2,
		)
		return hit === candidate || (hit !== null && candidate.contains(hit))
	}
	const cleanup = () => {
		disposed = true
		cancelAnimationFrame(frame)
		cancelAnimationFrame(paintFrame)
		observer?.disconnect()
		window.removeEventListener('scroll', schedule, true)
		window.removeEventListener('resize', schedule)
		document.removeEventListener('visibilitychange', schedule)
	}
	const check = () => {
		frame = 0
		if (disposed || !inViewport() || paintFrame) return
		paintFrame = requestAnimationFrame(() => {
			paintFrame = 0
			if (!disposed && inViewport()) {
				tracker.visible(name, id)
				cleanup()
			}
		})
	}
	function schedule() {
		if (!disposed && !frame) frame = requestAnimationFrame(check)
	}
	if (typeof IntersectionObserver !== 'undefined') {
		observer = new IntersectionObserver(schedule, { threshold: 1 })
		observer.observe(candidate)
	}
	window.addEventListener('scroll', schedule, true)
	window.addEventListener('resize', schedule)
	document.addEventListener('visibilitychange', schedule)
	schedule()
	return cleanup
}
