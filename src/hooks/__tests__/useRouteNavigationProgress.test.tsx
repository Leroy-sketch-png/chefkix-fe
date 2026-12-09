import { act, renderHook } from '@testing-library/react'
import { useRouteNavigationProgress } from '../useRouteNavigationProgress'

describe('useRouteNavigationProgress', () => {
	beforeEach(() => {
		jest.useFakeTimers()
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	it('finishes the loading pulse after a pathname change', () => {
		const { result, rerender } = renderHook(
			({ pathname }) => useRouteNavigationProgress(pathname),
			{ initialProps: { pathname: '/scan' } },
		)

		expect(result.current).toBe(false)
		rerender({ pathname: '/settings' })
		expect(result.current).toBe(true)

		act(() => jest.advanceTimersByTime(149))
		expect(result.current).toBe(true)
		act(() => jest.advanceTimersByTime(1))
		expect(result.current).toBe(false)
	})

	it('resets the finish timer when another route starts', () => {
		const { result, rerender } = renderHook(
			({ pathname }) => useRouteNavigationProgress(pathname),
			{ initialProps: { pathname: '/scan' } },
		)

		rerender({ pathname: '/settings' })
		act(() => jest.advanceTimersByTime(100))
		rerender({ pathname: '/dashboard' })

		act(() => jest.advanceTimersByTime(149))
		expect(result.current).toBe(true)
		act(() => jest.advanceTimersByTime(1))
		expect(result.current).toBe(false)
	})
})
