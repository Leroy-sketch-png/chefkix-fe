import { act, renderHook } from '@testing-library/react'
import { useWebRTC } from '../useWebRTC'
import { getUserMediaBounded } from '@/lib/media/get-user-media-bounded'

const mockStopAudio = jest.fn()

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
jest.mock('use-sound', () =>
	jest.fn(() => [jest.fn(), { stop: mockStopAudio }]),
)
jest.mock('sonner', () => ({ toast: { error: jest.fn(), info: jest.fn() } }))
jest.mock('@/store/authStore', () => ({
	useAuthStore: (selector: (state: { accessToken: null }) => unknown) =>
		selector({ accessToken: null }),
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

function mockStream() {
	const audioTrack = { enabled: true, stop: jest.fn() }
	return {
		stream: {
			getTracks: () => [audioTrack],
			getAudioTracks: () => [audioTrack],
		} as unknown as MediaStream,
		audioTrack,
	}
}

describe('useWebRTC media attempt ownership', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		jest.mocked(getUserMediaBounded).mockReset()
	})

	it('does not let an older failed camera request replace a newer audio stream', async () => {
		const olderRequest = deferred<MediaStream>()
		const currentRequest = deferred<MediaStream>()
		const currentMedia = mockStream()
		jest
			.mocked(getUserMediaBounded)
			.mockReturnValueOnce(olderRequest.promise)
			.mockReturnValueOnce(currentRequest.promise)
		const { result, unmount } = renderHook(() =>
			useWebRTC({
				conversationId: 'fixture-conversation',
				currentUserId: 'fixture-user',
				onClose: jest.fn(),
			}),
		)
		let olderAttempt!: Promise<boolean>
		let currentAttempt!: Promise<boolean>

		await act(async () => {
			olderAttempt = result.current.startMedia(true)
			currentAttempt = result.current.startMedia(false)
			await Promise.resolve()
		})
		await act(async () => {
			currentRequest.resolve(currentMedia.stream)
			await currentRequest.promise
			await currentAttempt
		})
		expect(result.current.mediaState).toBe('audio-only')

		await act(async () => {
			olderRequest.reject(
				new DOMException('No camera available', 'NotFoundError'),
			)
			await expect(olderAttempt).resolves.toBe(false)
		})

		expect(getUserMediaBounded).toHaveBeenCalledTimes(2)
		expect(result.current.mediaState).toBe('audio-only')
		expect(currentMedia.audioTrack.stop).not.toHaveBeenCalled()
		unmount()
		expect(currentMedia.audioTrack.stop).toHaveBeenCalledTimes(1)
	})

	it('stops a late stream when the call closes during permission', async () => {
		const pending = deferred<MediaStream>()
		const media = mockStream()
		jest.mocked(getUserMediaBounded).mockReturnValueOnce(pending.promise)
		const { result, unmount } = renderHook(() =>
			useWebRTC({
				conversationId: 'fixture-conversation',
				currentUserId: 'fixture-user',
				onClose: jest.fn(),
			}),
		)
		let attempt!: Promise<boolean>
		await act(async () => {
			attempt = result.current.startMedia(true)
			await Promise.resolve()
		})
		unmount()

		await act(async () => {
			pending.resolve(media.stream)
			await pending.promise
			await expect(attempt).resolves.toBe(false)
		})
		expect(media.audioTrack.stop).toHaveBeenCalledTimes(1)
	})
})
