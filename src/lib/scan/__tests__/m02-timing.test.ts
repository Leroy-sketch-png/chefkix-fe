import { createM02TimingTracker } from '../m02-timing'

describe('M-02 timing', () => {
	let time: number
	let measure: jest.Mock
	let tracker: ReturnType<typeof createM02TimingTracker>

	beforeEach(() => {
		time = 0
		measure = jest.fn()
		tracker = createM02TimingTracker(() => time, measure)
	})

	it('separates detection, confirmation wait and visible suggestions', () => {
		tracker.begin()
		time = 1200
		tracker.ready()
		time = 6200
		tracker.confirm('  Chicken ')
		const id = tracker.awaiting('chicken')
		expect(id).toBeDefined()
		time = 7100
		tracker.visible('CHICKEN', id!)
		expect(measure.mock.calls).toEqual([
			['m02.scan_to_detection', 0, 1200],
			['m02.confirmation_wait', 1200, 6200],
			['m02.confirm_to_visible', 6200, 7100],
			['m02.scan_to_visible', 0, 7100],
		])
		tracker.visible('chicken', id!)
		expect(measure).toHaveBeenCalledTimes(4)
	})

	it('rejects unconfirmed, cancelled and stale results', () => {
		tracker.begin()
		tracker.confirm('rice')
		expect(tracker.awaiting('rice')).toBeUndefined()
		tracker.ready()
		tracker.confirm('rice')
		const oldId = tracker.awaiting('rice')!
		tracker.unconfirm('rice')
		expect(tracker.awaiting('rice')).toBeUndefined()
		tracker.begin()
		tracker.ready()
		tracker.confirm('rice')
		tracker.visible('rice', oldId)
		tracker.visible('other', tracker.awaiting('rice')!)
		expect(measure.mock.calls.some(([name]) => name === 'm02.confirm_to_visible')).toBe(false)
		tracker.cancel()
		expect(tracker.awaiting('rice')).toBeUndefined()
	})

	it('does not duplicate detection or record a result after a new scan', () => {
		tracker.begin()
		tracker.ready()
		tracker.ready()
		tracker.confirm('lemon')
		const id = tracker.awaiting('lemon')!
		tracker.begin()
		tracker.visible('lemon', id)
		expect(measure.mock.calls.filter(([name]) => name === 'm02.scan_to_detection')).toHaveLength(1)
		expect(measure.mock.calls.some(([name]) => name === 'm02.scan_to_visible')).toBe(false)
	})

	it('separates the wait to open a graph for each confirmed ingredient', () => {
		tracker.begin()
		time = 100
		tracker.ready()
		time = 200
		tracker.confirm('chicken')
		time = 300
		tracker.confirm('rice')
		tracker.unconfirm('chicken')
		expect(tracker.awaiting('chicken')).toBeUndefined()
		time = 900
		tracker.request('rice')
		const id = tracker.awaiting('rice')!
		time = 1100
		tracker.visible('rice', id)
		expect(measure.mock.calls).toEqual([
			['m02.scan_to_detection', 0, 100],
			['m02.confirmation_wait', 100, 300],
			['m02.confirm_to_visible', 300, 1100],
			['m02.graph_open_wait', 300, 900],
			['m02.request_to_visible', 900, 1100],
			['m02.scan_to_visible', 0, 1100],
		])
	})
})
