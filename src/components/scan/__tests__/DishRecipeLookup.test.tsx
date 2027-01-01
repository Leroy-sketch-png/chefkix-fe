import { DishRecipeLookup } from '../DishRecipeLookup'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { DishPhotoRetrievalPanel } from '../DishPhotoRetrievalPanel'
import { analyzeDishPhoto } from '@/services/photo-intelligence'
import { getAllRecipes, type PaginatedRecipeResponse } from '@/services/recipe'
import { useAuthStore } from '@/store/authStore'

jest.mock('next-intl', () => ({ useLocale: ()=>'en', useTranslations: () => (key: string) => key }))
jest.mock('@/services/photo-intelligence', () => ({
	analyzeDishPhoto: jest.fn(),
}))
jest.mock('@/services/recipe', () => ({ getAllRecipes: jest.fn() }))
jest.mock('@/services/photo-substitution', () => ({
	findPhotoDishSubstitutions: jest.fn(),
}))

const lookup = jest.mocked(getAllRecipes)
const scan = jest.mocked(analyzeDishPhoto)
const identified = {
	status: 'identified' as const,
	dishName: 'Banana Bread',
	source: 'backend' as const,
	possibleDishes: [],
	ingredients: [],
}
const published = {
	title: 'Banana Bread',
	id: '6afd5f083c6d3b37d144bd18',
	recipeStatus: 'PUBLISHED',
}
const payload = (...rows: unknown[]) =>
	({ success: true, data: rows }) as PaginatedRecipeResponse
const upload = (container: HTMLElement) =>
	fireEvent.change(container.querySelector('input[type=file]')!, {
		target: { files: [new File(['stub'], 'dish.jpg', { type: 'image/jpeg' })] },
	})
const search = () =>
	fireEvent.click(screen.getByRole('button', { name: 'dishLookupSubmit' }))
beforeEach(() => {
	jest.clearAllMocks()
	scan.mockResolvedValue(identified)
})

it('turns a fixed photo analysis into a confirmed title search and opens the catalog recipe, not a score', async () => {
	lookup.mockResolvedValueOnce(
		payload(
			{ ...published, id: 'two', title: 'Banana Bread Muffins' },
			published,
			published,
			{ ...published, id: 'other', title: 'Toast' },
			{ ...published, id: 'private', recipeStatus: 'DRAFT' },
			{ ...published, id: '../wrong' },
		),
	)
	const { container } = render(<DishPhotoRetrievalPanel />)
	upload(container)
	await screen.findByDisplayValue('Banana Bread')
	expect(lookup).not.toHaveBeenCalled()
	search()
	const links = await screen.findAllByRole('link')
	expect(links).toHaveLength(2)
	expect(links[0]).toHaveAttribute(
		'href',
		'/recipes/' + published.id + '?from=scan',
	)
	expect(lookup).toHaveBeenCalledWith(
		{ query: 'Banana Bread', page: 0, size: 20 },
		{ signal: expect.any(AbortSignal) },
	)
	expect(scan).toHaveBeenCalledTimes(1)
	expect(screen.queryByText(/%/)).toBeNull()
})

it('does not treat uncertain guesses as facts and lets the cook correct the name', async () => {
	scan.mockResolvedValueOnce({ ...identified, status: 'uncertain' })
	lookup
		.mockResolvedValueOnce(payload())
		.mockResolvedValueOnce(payload(published))
	const { container } = render(<DishPhotoRetrievalPanel />)
	upload(container)
	const name = await screen.findByLabelText('dishLookupName')
	expect(name).toHaveValue('')
	fireEvent.change(name, { target: { value: 'Bread roll' } })
	search()
	await screen.findByText('dishLookupEmpty')
	fireEvent.change(name, { target: { value: 'Banana Bread' } })
	search()
	await screen.findByRole('link')
	expect(scan).toHaveBeenCalledTimes(1)
})

it.each(['edit', 'replace', 'account'])(
	'discards stale results after %s',
	async action => {
		let finish!: (p: PaginatedRecipeResponse) => void
		lookup.mockImplementationOnce(
			() =>
				new Promise(resolve => {
					finish = resolve
				}),
		)
		const { container } = render(<DishPhotoRetrievalPanel />)
		upload(container)
		const name = await screen.findByLabelText('dishLookupName')
		search()
		const signal = lookup.mock.calls[0][1]?.signal
		if (action === 'edit')
			fireEvent.change(name, { target: { value: 'Other' } })
		if (action === 'replace') {
			scan.mockResolvedValueOnce({
				...identified,
				status: 'not_food',
				dishName: null,
			})
			upload(container)
			await screen.findByText('scanFoodAnalysisNotFood')
			expect(screen.queryByLabelText('dishLookupName')).toBeNull()
		}
		if (action === 'account')
			act(() =>
				useAuthStore.setState({
					user: { userId: 'second' } as NonNullable<
						ReturnType<typeof useAuthStore.getState>['user']
					>,
				}),
			)
		expect(signal?.aborted).toBe(true)
		await act(async () => finish(payload(published)))
		expect(screen.queryByRole('link')).toBeNull()
	},
)

it('distinguishes search failure from an empty result and retries without resending the image', async () => {
	lookup
		.mockRejectedValueOnce(new Error('offline'))
		.mockResolvedValueOnce(payload(published))
	const { container } = render(<DishPhotoRetrievalPanel />)
	upload(container)
	await screen.findByDisplayValue('Banana Bread')
	search()
	await screen.findByText('dishLookupError')
	search()
	await screen.findByRole('link')
	expect(scan).toHaveBeenCalledTimes(1)
})

it('offers the same verified title matches to the substitution card and clears them when the query changes',async()=>{
    const publish=jest.fn()
    lookup.mockResolvedValueOnce(payload(published,{...published,id:'hidden',recipeStatus:'DRAFT'}))
    render(<DishRecipeLookup initialName='Banana Bread' onMatches={publish}/>)
    search()
    await screen.findByRole('link')
    expect(publish).toHaveBeenLastCalledWith([{recipeId:published.id,recipeTitle:'Banana Bread'}])
    fireEvent.change(screen.getByLabelText('dishLookupName'),{target:{value:'Soup'}})
    expect(publish).toHaveBeenLastCalledWith([])
})
