import { api } from '@/lib/axios'
import { installOfflineInterceptor } from '../offlineInterceptor'
import { syncQueuedRequests } from '../syncService'
import { queueRequest, removeQueuedRequest } from '../offlineDb'
jest.mock('@/lib/axios', () => ({
	api: { request: jest.fn(), interceptors: { response: { use: jest.fn() } } },
}))
jest.mock('../offlineDb', () => ({
	isIndexedDBAvailable: () => true,
	queueRequest: jest.fn(),
	removeQueuedRequest: jest.fn(),
	getQueueCount: () => 0,
	getQueuedRequests: () =>
		['recovery', 'recovery/undo', 'navigate'].map((path, id) => ({
			id,
			url: '/api/v1/cooking-sessions/123/' + path,
			method: 'POST',
		})),
}))
it('excludes new and legacy recovery writes while preserving navigation replay', async () => {
	Object.defineProperty(navigator, 'onLine', {
		configurable: true,
		value: false,
	})
	installOfflineInterceptor()
	const reject = jest.mocked(api.interceptors.response.use).mock.calls[0][1]!
	for (const path of ['recovery', 'recovery/undo?x=1']) {
		const error = {
			config: { url: '/api/v1/cooking-sessions/123/' + path, method: 'post' },
		}
		await expect(reject(error)).rejects.toBe(error)
	}
	expect(queueRequest).not.toHaveBeenCalled()
	await reject({
		config: { url: '/api/v1/cooking-sessions/123/navigate', method: 'post' },
	})
	expect(queueRequest).toHaveBeenCalledTimes(1)
	expect(await syncQueuedRequests()).toEqual({
		success: 1,
		failed: 0,
		remaining: 0,
	})
	expect(api.request).toHaveBeenCalledTimes(1)
	expect(api.request).toHaveBeenCalledWith(
		expect.objectContaining({ url: '/api/v1/cooking-sessions/123/navigate' }),
	)
	expect(removeQueuedRequest).toHaveBeenCalledTimes(3)
})
