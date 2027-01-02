import { AxiosError } from 'axios'
import { api } from '@/lib/axios'
import { getRoom } from '@/services/cookingRoom'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn() } }))

describe('room absence contract', () => {
	const mockGet = api.get as jest.Mock
	beforeEach(() => mockGet.mockReset())
	it.each([
		[
			404,
			{
				success: false,
				statusCode: 404,
				message: 'Cooking room not found or expired',
			},
			true,
		],
		[404, { success: false, statusCode: 404, message: 'Not found' }, false],
		[
			503,
			{
				success: false,
				statusCode: 404,
				message: 'Cooking room not found or expired',
			},
			false,
		],
	])(
		'recognizes only the exact authenticated service response',
		async (status, data, missing) => {
			mockGet.mockRejectedValue(
				new AxiosError('failed', undefined, undefined, undefined, {
					status,
					data,
				} as never),
			)
			expect((await getRoom('ROOM01')).roomMissing === true).toBe(missing)
		},
	)
})
