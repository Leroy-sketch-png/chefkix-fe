import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from '@testing-library/react'
import { IngredientScanner } from '@/components/scan/IngredientScanner'
import { aiApi } from '@/lib/axios'
import { useAuthStore } from '@/store/authStore'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/lib/axios', () => ({ aiApi: { post: jest.fn() } }))

describe('ingredient scanner upload limits', () => {
	const originalBitmap = globalThis.createImageBitmap
	const originalCreateUrl = URL.createObjectURL
	const originalRevokeUrl = URL.revokeObjectURL
	const close = jest.fn()
	const decode = jest.fn()
	const post = jest.mocked(aiApi.post)

	beforeEach(() => {
		useAuthStore.setState({
			isAuthenticated: true,
			isHydrated: true,
			isLoading: false,
		})
		URL.createObjectURL = jest.fn(() => 'blob:scan')
		URL.revokeObjectURL = jest.fn()
		globalThis.createImageBitmap = decode.mockResolvedValue({
			width: 4000,
			height: 3000,
			close,
		})
		post.mockResolvedValue({
			data: { success: true, data: { detections: [] } },
		})
	})

	afterEach(() => {
		cleanup()
		globalThis.createImageBitmap = originalBitmap
		URL.createObjectURL = originalCreateUrl
		URL.revokeObjectURL = originalRevokeUrl
		jest.restoreAllMocks()
		jest.clearAllMocks()
	})

	function photo(size: number, width = 4000, height = 3000) {
		const file = new File([new Uint8Array(size)], 'phone.jpg', {
			type: 'image/jpeg',
		})
		const header = new Uint8Array([
			255,
			216,
			255,
			192,
			0,
			17,
			8,
			height >> 8,
			height & 255,
			width >> 8,
			width & 255,
			3,
		])
		jest
			.spyOn(file, 'slice')
			.mockReturnValue({ arrayBuffer: async () => header.buffer } as Blob)
		return file
	}

	it('prepares a bounded phone photo at the actual file input before posting', async () => {
		const prepared = new Blob(['prepared jpeg'], { type: 'image/jpeg' })
		jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
			drawImage: jest.fn(),
		} as unknown as CanvasRenderingContext2D)
		jest
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementation(cb => cb(prepared))
		const confirm = jest.fn()
		const original = photo(11 * 1048576)
		render(<IngredientScanner onConfirmedIngredientsChange={confirm} />)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: { files: [original] },
		})
		await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
		expect(URL.createObjectURL).toHaveBeenCalledWith(prepared)
		expect(URL.createObjectURL).not.toHaveBeenCalledWith(original)
		const body = post.mock.calls[0][1] as FormData
		expect((body.get('image') as File).size).toBe(prepared.size)
		expect(decode).toHaveBeenCalledWith(expect.any(File), {
			imageOrientation: 'from-image',
		})
		expect(confirm).not.toHaveBeenCalledWith(
			expect.arrayContaining([expect.any(String)]),
		)
	})

	it.each([
		['oversized source', 21 * 1048576, 4000, 3000],
		['excessive dimensions', 11 * 1048576, 8000, 6000],
	])(
		'rejects %s without decoding or sending',
		async (_name, size, width, height) => {
			render(<IngredientScanner />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: { files: [photo(size, width, height)] },
			})
			expect(await screen.findByRole('alert')).toHaveTextContent(
				'scanFoodPhotoTooLarge',
			)
			expect(decode).not.toHaveBeenCalled()
			expect(post).not.toHaveBeenCalled()
		},
	)
})
