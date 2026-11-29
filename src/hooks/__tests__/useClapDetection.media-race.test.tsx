import { act, renderHook, waitFor } from '@testing-library/react'
import { useClapDetection } from '../useClapDetection'
import { getUserMediaBounded } from '@/lib/media/get-user-media-bounded'

const mockCoordinator = {
	acquireMicrophone: jest.fn(() => true),
	releaseMicrophone: jest.fn(),
}

jest.mock('@/lib/voice', () => ({
	getKitchenAudioCoordinator: () => mockCoordinator,
}))
jest.mock('@/lib/media/get-user-media-bounded', () => ({
	getUserMediaBounded: jest.fn(),
}))

function deferred<T>() {
	let resolve!: (value: T) => void
	let reject!: (error: unknown) => void
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise
		reject = rejectPromise
	})
	return { promise, resolve, reject }
}

describe('useClapDetection media attempt ownership', () => {
	const originalMediaDevices = Object.getOwnPropertyDescriptor(
		navigator,
		'mediaDevices',
	)

	beforeEach(() => {
		jest.clearAllMocks()
		jest.mocked(getUserMediaBounded).mockReset()
		mockCoordinator.acquireMicrophone.mockReturnValue(true)
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia: jest.fn() },
		})
	})

	afterEach(() => {
		if (originalMediaDevices) {
			Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices)
		} else {
			Reflect.deleteProperty(navigator, 'mediaDevices')
		}
	})

	it('does not release a newer microphone lease when an older request rejects', async () => {
		const olderRequest = deferred<MediaStream>()
		const currentRequest = deferred<MediaStream>()
		jest
			.mocked(getUserMediaBounded)
			.mockReturnValueOnce(olderRequest.promise)
			.mockReturnValueOnce(currentRequest.promise)
		const { rerender, unmount } = renderHook(
			({ threshold }) =>
				useClapDetection({
					enabled: true,
					threshold,
					onDoubleclap: jest.fn(),
				}),
			{ initialProps: { threshold: 180 } },
		)
		await waitFor(() => expect(getUserMediaBounded).toHaveBeenCalledTimes(1))

		await act(async () => {
			rerender({ threshold: 181 })
			await Promise.resolve()
		})
		await waitFor(() => expect(getUserMediaBounded).toHaveBeenCalledTimes(2))
		expect(mockCoordinator.releaseMicrophone).toHaveBeenCalledTimes(1)

		await act(async () => {
			olderRequest.reject(new Error('superseded request failed'))
			await olderRequest.promise.catch(() => undefined)
			await Promise.resolve()
		})
		expect(mockCoordinator.releaseMicrophone).toHaveBeenCalledTimes(1)

		unmount()
		expect(mockCoordinator.releaseMicrophone).toHaveBeenCalledTimes(2)
	})
})
