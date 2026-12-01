import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from '@testing-library/react'
import { IngredientScanner } from '@/components/scan/IngredientScanner'
import {
	detectIngredients,
	IngredientDetectionUnavailableError,
} from '@/services/ingredient-detection'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('@/services/ingredient-detection', () => ({
	...jest.requireActual('@/services/ingredient-detection'),
	detectIngredients: jest.fn(),
}))

describe('IngredientScanner camera controls', () => {
	const originalMediaDevices = Object.getOwnPropertyDescriptor(
		navigator,
		'mediaDevices',
	)
	const getUserMedia = jest.fn()
	const createStream = () => {
		const stop = jest.fn()
		return {
			stream: { getTracks: () => [{ stop }] } as unknown as MediaStream,
			stop,
		}
	}
	const deferredStream = () => {
		let resolve!: (value: MediaStream) => void
		const promise = new Promise<MediaStream>(done => {
			resolve = done
		})
		return { promise, resolve }
	}

	beforeEach(() => {
		getUserMedia
			.mockReset()
			.mockImplementation(async () => createStream().stream)
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia },
		})
		jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
	})

	afterEach(() => {
		if (originalMediaDevices) {
			Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices)
		} else {
			Reflect.deleteProperty(navigator, 'mediaDevices')
		}
		jest.restoreAllMocks()
	})

	it('switches from the back camera to the front camera', async () => {
		const backCamera = createStream()
		const frontCamera = createStream()
		getUserMedia
			.mockReset()
			.mockResolvedValueOnce(backCamera.stream)
			.mockResolvedValueOnce(frontCamera.stream)
		render(<IngredientScanner />)

		fireEvent.click(screen.getByRole('button', { name: 'scanUseCamera' }))
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1))
		expect(getUserMedia).toHaveBeenLastCalledWith(
			expect.objectContaining({
				video: expect.objectContaining({
					facingMode: { ideal: 'environment' },
				}),
			}),
		)

		fireEvent.playing(screen.getByLabelText('scanCameraPreview'))
		await waitFor(() => screen.getByRole('button', { name: 'scanFlipCamera' }))
		fireEvent.click(screen.getByRole('button', { name: 'scanFlipCamera' }))

		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2))
		expect(backCamera.stop).toHaveBeenCalledTimes(1)
		expect(frontCamera.stop).not.toHaveBeenCalled()
		expect(getUserMedia).toHaveBeenLastCalledWith(
			expect.objectContaining({
				video: expect.objectContaining({
					facingMode: { ideal: 'user' },
				}),
			}),
		)
	})

	it('stops a late camera grant when the scanner unmounts during permission', async () => {
		const pending = deferredStream()
		const stopTrack = jest.fn()
		getUserMedia.mockReturnValueOnce(pending.promise)
		const { unmount } = render(<IngredientScanner />)

		fireEvent.click(screen.getByRole('button', { name: 'scanUseCamera' }))
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1))
		unmount()

		await act(async () => {
			pending.resolve({
				getTracks: () => [{ stop: stopTrack }],
			} as unknown as MediaStream)
			await pending.promise
		})

		expect(stopTrack).toHaveBeenCalledTimes(1)
		expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
	})

	it('retains returned tofu and searches only confirmed detections without inventing a recipe', async () => {
		const onConfirmedIngredientsChange = jest.fn()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:test-scan')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'fixture-carrot',
					name: 'Carrot',
					confidence: 0.5,
					boundingBox: { x: 0, y: 0, width: 0.2, height: 0.2 },
				},
				{
					id: 'fixture-tofu',
					name: 'Tofu',
					confidence: 0.33,
					boundingBox: { x: 0.5, y: 0.5, width: 0.2, height: 0.2 },
				},
			],
		})
		try {
			render(
				<IngredientScanner
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			expect(onConfirmedIngredientsChange).not.toHaveBeenCalled()
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('checkbox', { name: 'Use Tofu in recipe search' })
			expect(
				screen.queryByRole('link', { name: 'Search recipes' }),
			).not.toBeInTheDocument()
			expect(
				screen.queryByText(/96%|ZERO-ALLERGEN|Instant Recipe/),
			).not.toBeInTheDocument()
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Use Carrot in recipe search' }),
			)
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith([
					'Carrot',
				]),
			)
			expect(
				screen.queryByRole('link', { name: 'Search recipes' }),
			).not.toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('passes only the cook-confirmed carrot from the real detector result and clears it when unchecked', async () => {
		const onConfirmedIngredientsChange = jest.fn()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:carrot-scan')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'yolov8_food_ingredients',
			detections: [
				{
					id: 'detection-1',
					name: 'carrot',
					confidence: 0.814,
					boundingBox: { x: 0.12, y: 0.2, width: 0.24, height: 0.3 },
				},
			],
		})
		try {
			render(
				<IngredientScanner
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'carrot.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('checkbox', {
				name: 'Use carrot in recipe search',
			})
			jest.mocked(onConfirmedIngredientsChange).mockClear()

			const carrot = screen.getByRole('checkbox', {
				name: 'Use carrot in recipe search',
			})
			fireEvent.click(carrot)
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith([
					'carrot',
				]),
			)
			fireEvent.click(carrot)
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith([]),
			)
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('explains the unavailable detector without pretending a photo was scanned', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:test-unavailable')
		URL.revokeObjectURL = jest.fn()
		jest
			.mocked(detectIngredients)
			.mockRejectedValue(new IngredientDetectionUnavailableError())
		try {
			render(<IngredientScanner />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' })],
				},
			})
			expect(await screen.findByRole('alert')).toHaveTextContent(
				'scanDetectionUnavailableManual',
			)
			expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})
})
