import { api } from '@/lib/axios'
import { getCookingPost } from '@/services/post'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn() } }))

const get = jest.mocked(api.get)
beforeEach(() => get.mockReset())

it.each([
	[
		{ userId: 'u', sessionId: 's', postId: 'p' },
		{ kind: 'found', postId: 'p' },
	],
	[{ userId: 'u', sessionId: 's', postId: null }, { kind: 'absent' }],
	[{ userId: 'u', sessionId: 's' }, { kind: 'absent' }],
	[{ userId: 'other', sessionId: 's' }, { kind: 'unavailable' }],
	[{ userId: 'u', sessionId: 'other' }, { kind: 'unavailable' }],
	[{ userId: 'u', sessionId: 's', postId: '' }, { kind: 'unavailable' }],
])(
	'requires an exact successful identity envelope: %j',
	async (data, expected) => {
		get.mockResolvedValue({
			status: 200,
			data: { success: true, data },
		} as never)
		expect(await getCookingPost('s', 'u')).toEqual(expected)
		expect(get).toHaveBeenCalledWith('/api/v1/posts/cooking-session/s')
	},
)

it('does not interpret a missing route or outage as absence', async () => {
	get.mockResolvedValue({
		status: 404,
		data: { success: true, data: { userId: 'u', sessionId: 's' } },
	} as never)
	expect(await getCookingPost('s', 'u')).toEqual({ kind: 'unavailable' })
	get.mockRejectedValue({ response: { status: 404 } })
	expect(await getCookingPost('s', 'u')).toEqual({ kind: 'unavailable' })
	get.mockRejectedValue(new Error('offline'))
	expect(await getCookingPost('s', 'u')).toEqual({ kind: 'unavailable' })
})
