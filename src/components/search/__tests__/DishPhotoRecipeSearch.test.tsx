import { act, fireEvent, render, screen } from '@testing-library/react'
import { DishPhotoRecipeSearch } from '../DishPhotoRecipeSearch'
import { retrieveRecipesFromDishPhoto } from '@/services/photo-intelligence'
import { useAuthStore } from '@/store/authStore'
import type { DishPhotoRetrievalResponse } from '@/lib/types/photo-intelligence'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/services/photo-intelligence', () => ({
	retrieveRecipesFromDishPhoto: jest.fn(),
}))

const retrieve = jest.mocked(retrieveRecipesFromDishPhoto)
const match = (recipeId: string, recipeTitle: string) => ({
	recipeId,
	recipeTitle,
	matchedIngredients: null,
	missingIngredients: null,
})
const response = (...matches: ReturnType<typeof match>[]) =>
	({ source: 'backend', matches }) as DishPhotoRetrievalResponse
const photoInput = () => screen.getByLabelText('dishPhotoSearchChoose')
const choosePhoto = (container: HTMLElement, name = 'dish.jpg') =>
	fireEvent.change(photoInput(), {
		target: { files: [new File(['photo'], name, { type: 'image/jpeg' })] },
	})
const runPhotoSearch = () =>
	fireEvent.click(screen.getByRole('button', { name: 'dishPhotoSearchSubmit' }))

beforeEach(() => {
	jest.clearAllMocks()
	useAuthStore.setState({ user: null })
})

it('waits for an explicit trigger and only links validated unique recipe matches', async () => {
	retrieve.mockResolvedValueOnce(
		response(
			match('recipe-123', 'Banana Bread'),
			match('recipe-123', 'Duplicate result'),
			match('../private', 'Unsafe ID'),
		),
	)
	const onManualSearch = jest.fn()
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={onManualSearch} />,
	)
	choosePhoto(container)
	expect(retrieve).not.toHaveBeenCalled()
	expect(
		screen.getByRole('button', { name: 'dishPhotoSearchSubmit' }),
	).toBeEnabled()

	runPhotoSearch()
	const recipeLink = await screen.findByRole('link', {
		name: /Banana Bread/,
	})
	expect(recipeLink).toHaveAttribute(
		'href',
		'/recipes/recipe-123?from=photo-search',
	)
	expect(screen.getAllByRole('link')).toHaveLength(1)
	expect(screen.queryByText('Unsafe ID')).toBeNull()
	expect(onManualSearch).not.toHaveBeenCalled()
	expect(retrieve).toHaveBeenCalledTimes(1)
	expect(retrieve).toHaveBeenCalledWith(
		expect.any(File),
		expect.any(AbortSignal),
	)
})

it('separates unavailable configuration from no-match and routes editable fallback to catalog search', async () => {
	retrieve.mockRejectedValueOnce(new Error('CLIP endpoint unavailable'))
	const onManualSearch = jest.fn()
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={onManualSearch} />,
	)
	choosePhoto(container)
	runPhotoSearch()
	await screen.findByRole('alert')
	expect(screen.getByRole('alert')).toHaveTextContent(
		'dishPhotoSearchUnavailable',
	)
	expect(screen.queryByText('dishPhotoSearchEmpty')).toBeNull()

	const manual = screen.getByLabelText('dishPhotoSearchManualLabel')
	fireEvent.change(manual, { target: { value: '  Pho   Bo  ' } })
	fireEvent.click(
		screen.getByRole('button', { name: 'dishPhotoSearchManualSubmit' }),
	)
	expect(onManualSearch).toHaveBeenCalledWith('Pho Bo')
})

it('releases a pending photo search on manual submit even if navigation is delayed', async () => {
	let resolve!: (reply: DishPhotoRetrievalResponse) => void
	retrieve.mockReturnValueOnce(
		new Promise(done => {
			resolve = done
		}),
	)
	const manual = jest.fn()
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={manual} />,
	)
	choosePhoto(container)
	runPhotoSearch()
	const signal = retrieve.mock.calls[0][1]
	fireEvent.click(screen.getByText('dishPhotoSearchManualToggle'))
	fireEvent.change(screen.getByLabelText('dishPhotoSearchManualLabel'), {
		target: { value: 'Phở' },
	})
	fireEvent.click(screen.getByText('dishPhotoSearchManualSubmit'))
	expect(manual).toHaveBeenCalledWith('Phở')
	expect(signal?.aborted).toBe(true)
	await act(async () => resolve(response(match('old', 'Old result'))))
	expect(screen.queryByRole('link')).toBeNull()
	expect(screen.queryByRole('status')).toBeNull()
	expect(screen.getByText('dishPhotoSearchSubmit')).toBeEnabled()
})

it('uses an honest empty state when the retrieval service returns no matches', async () => {
	retrieve.mockResolvedValueOnce(response())
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={jest.fn()} />,
	)
	choosePhoto(container)
	runPhotoSearch()
	await screen.findByText('dishPhotoSearchEmpty')
	expect(screen.queryByRole('alert')).toBeNull()
	expect(
		screen.getByLabelText('dishPhotoSearchManualLabel'),
	).toBeInTheDocument()
})

it('does not label malformed nonempty payloads as no-match', async () => {
	retrieve.mockResolvedValueOnce(response(match('../private', 'Unsafe ID')))
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={jest.fn()} />,
	)
	choosePhoto(container)
	runPhotoSearch()
	await screen.findByRole('alert')
	expect(screen.getByRole('alert')).toHaveTextContent(
		'dishPhotoSearchInvalidResponse',
	)
	expect(screen.queryByText('dishPhotoSearchEmpty')).toBeNull()
})

it('aborts and discards a late result when the selected photo changes', async () => {
	let finishFirst!: (value: DishPhotoRetrievalResponse) => void
	let finishSecond!: (value: DishPhotoRetrievalResponse) => void
	retrieve
		.mockImplementationOnce(
			() => new Promise(resolve => (finishFirst = resolve)),
		)
		.mockImplementationOnce(
			() => new Promise(resolve => (finishSecond = resolve)),
		)
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={jest.fn()} />,
	)
	choosePhoto(container, 'first.jpg')
	runPhotoSearch()
	const oldSignal = retrieve.mock.calls[0][1]

	choosePhoto(container, 'second.jpg')
	expect(oldSignal?.aborted).toBe(true)
	runPhotoSearch()

	await act(async () => {
		finishFirst(response(match('old', 'Old photo result')))
		finishSecond(response(match('new', 'New photo result')))
	})
	await screen.findByRole('link', { name: /New photo result/ })
	expect(screen.queryByText('Old photo result')).toBeNull()
})

it('aborts pending retrieval and clears its results when the signed-in account changes', async () => {
	let finish!: (value: DishPhotoRetrievalResponse) => void
	retrieve.mockImplementationOnce(
		() => new Promise(resolve => (finish = resolve)),
	)
	const { container } = render(
		<DishPhotoRecipeSearch onManualSearch={jest.fn()} />,
	)
	choosePhoto(container)
	runPhotoSearch()
	const signal = retrieve.mock.calls[0][1]

	act(() =>
		useAuthStore.setState({ user: { userId: 'another-account' } as never }),
	)
	expect(signal?.aborted).toBe(true)
	await act(async () =>
		finish(response(match('stale', 'Stale account result'))),
	)
	expect(screen.queryByText('Stale account result')).toBeNull()
	expect(
		screen.getByRole('button', { name: 'dishPhotoSearchSubmit' }),
	).toBeDisabled()
})
