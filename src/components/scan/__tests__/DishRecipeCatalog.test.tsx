import { execFileSync } from 'node:child_process'
import { fireEvent, render, screen } from '@testing-library/react'
import { api } from '@/lib/axios'
import { DishPhotoRetrievalPanel } from '../DishPhotoRetrievalPanel'

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
jest.mock('@/lib/axios', () => ({ api: { get: jest.fn() } }))
jest.mock('@/services/photo-intelligence', () => ({
	analyzeDishPhoto: async () => ({
		status: 'identified',
		dishName: 'Banana Bread',
		possibleDishes: [],
		ingredients: [],
		source: 'backend',
	}),
}))
jest.mock('@/services/photo-substitution', () => ({
	findPhotoDishSubstitutions: jest.fn(),
}))

// Opt-in public catalog check only. Never sends a photo, cookie or authorization header.
const catalog = process.env.CHEFKIX_CHECK_PUBLIC_CATALOG === '1' ? it : it.skip
catalog(
	'resolves a fixed dish result to an openable published ChefKix recipe',
	async () => {
		const read = (path: string) =>
			JSON.parse(
				execFileSync(
					'curl.exe',
					[
						'-q',
						'--max-time',
						'12',
						'-fsS',
						'https://desktop-buiavs5.tail3c6ec8.ts.net' + path,
					],
					{ encoding: 'utf8' },
				),
			)
		jest.mocked(api.get).mockImplementationOnce(async (path, options) => {
			expect(path).toBe('/api/v1/recipes')
			expect(options?.params).toMatchObject({
				query: 'Banana Bread',
				page: 0,
				size: 20,
			})
			return {
				data: read(
					'/api/v1/recipes?' +
						new URLSearchParams(
							Object.entries(
								options?.params as Record<string, string | number>,
							).map(([key, value]) => [key, String(value)]),
						),
				),
			} as Awaited<ReturnType<typeof api.get>>
		})
		const { container } = render(<DishPhotoRetrievalPanel />)
		fireEvent.change(container.querySelector('input[type=file]')!, {
			target: {
				files: [new File(['stub'], 'dish.jpg', { type: 'image/jpeg' })],
			},
		})
		fireEvent.click(
			await screen.findByRole('button', { name: 'dishLookupSubmit' }),
		)
		const link = await screen.findByRole('link', { name: 'Banana Bread' })
		const id = link
			.getAttribute('href')
			?.match(/^\/recipes\/([a-f0-9]{24})\?from=scan$/)?.[1]
		expect(id).toBeDefined()
		expect(read('/api/v1/recipes/' + id).data).toMatchObject({
			id,
			title: 'Banana Bread',
			recipeStatus: 'PUBLISHED',
		})
		expect(api.get).toHaveBeenCalledTimes(1)
	},
	30000,
)
