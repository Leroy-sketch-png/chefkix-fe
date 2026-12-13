/** @jest-environment node */

import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/lib/server-backend-url', () => ({
	getServerBackendUrl: () => 'http://graph-backend',
}))

it.each(['Bearer test-token', undefined])(
	'forwards the signed-in identity and preserves the guest path (%s)',
	async authorization => {
		const body = JSON.stringify({
			ingredientToReplace: 'butter',
			dishIngredients: ['butter'],
			allergenConstraints: [],
		})
		const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
			Response.json({
				success: true,
				data: { status: 'allergen_profile_unavailable', candidates: [] },
			}),
		)
		try {
			const response = await POST(
				new NextRequest(
					'http://localhost/api/photo-intelligence/photo-substitutions',
					{
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							...(authorization ? { Authorization: authorization } : {}),
						},
						body,
					},
				),
			)
			const [url, request] = fetchMock.mock.calls[0]
			expect(url).toBe(
				'http://graph-backend/api/v1/knowledge/substitutions/from-photo',
			)
			expect(new Headers(request?.headers).get('authorization')).toBe(
				authorization ?? null,
			)
			expect(request?.body).toBe(body)
			expect(response.headers.get('Cache-Control')).toBe('no-store')
			await expect(response.json()).resolves.toMatchObject({
				data: { status: 'allergen_profile_unavailable', candidates: [] },
			})
		} finally {
			fetchMock.mockRestore()
		}
	},
)
