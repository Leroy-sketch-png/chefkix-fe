import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from '@testing-library/react'
import { IngredientScanner } from '@/components/scan/IngredientScanner'
import { useAuthStore } from '@/store/authStore'
import {
	detectIngredients,
	IngredientDetectionUnavailableError,
	IngredientDetectionPermanentError,
} from '@/services/ingredient-detection'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations:
		() => (key: string, values?: Record<string, string | number>) => {
			const messages: Record<string, string> = {
				scanReviewPossibleName: 'Review {ingredient}',
				scanUseDetection: 'Use {ingredient} in recipe search',
				scanModelDetection: 'Model detected: {ingredient}',
				scanYoloDetection: 'YOLO suggested: {ingredient}',
				scanYoloBoxEvidence: 'Matching YOLO box: {score}',
				scanNoYoloBoxEvidence: 'No matching YOLO box was provided.',
				scanVisionGuardDetection:
					'Local image check suggested this ingredient. Confirm before searching.',
				scanModelScore: 'Model score: {score}',
				scanVerifiedIngredientReview:
					'Suggested from photo. Confirm before searching.',
				scanSingleIngredientUncertain:
					'We could not pick one ingredient with enough confidence. Try a clearer photo or enter the ingredient below.',
				scanCorrectionApplied:
					'Your correction: {ingredient} (not model-scored)',
				scanCorrectName: 'Correct name',
				scanEditCorrection: 'Edit correction',
				scanCancelCorrection: 'Cancel correction',
				scanCorrectionForm: 'Correct detected ingredient {ingredient}',
				scanCorrectionInputLabel: 'Ingredient name you see',
				scanCorrectionPlaceholder: 'e.g., parsnip',
				scanUseCorrectedName: 'Use corrected name',
				scanCorrectionDuplicate:
					'This name is already selected; it will be searched once.',
				scanCorrectionBlank: 'Enter an ingredient name, or cancel.',
				scanCorrectionInvalid:
					'Use a name up to {max} characters without control characters.',
				scanCorrectionLimit:
					'You selected the maximum number of ingredients. Remove one before adding this correction.',
				scanRecheckAsSingleIngredient: 'Recheck as one ingredient',
				scanRecheckUnavailable:
					'The original photo is unavailable. Select it again to recheck.',
				scanRetryPhoto: 'Try this photo again',
				scanEnterIngredientManually: 'Enter an ingredient manually',
				scanIngredientRequiresSignIn:
					'Sign in before scanning ingredient photos.',
				scanSignInToScan: 'Sign in to scan ingredients',
			}
			const template = messages[key] ?? key
			return values
				? template.replace(/\{([^}]+)\}/g, (_, name: string) =>
						String(values[name] ?? ''),
					)
				: template
		},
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
		useAuthStore.setState({
			isAuthenticated: true,
			isHydrated: true,
			isLoading: false,
		})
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
		cleanup()
		if (originalMediaDevices) {
			Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices)
		} else {
			Reflect.deleteProperty(navigator, 'mediaDevices')
		}
		jest.restoreAllMocks()
	})

	it('requires sign-in before ingredient scan, camera access, or upload', () => {
		useAuthStore.setState({
			isAuthenticated: false,
			isHydrated: true,
			isLoading: false,
		})
		jest.mocked(detectIngredients).mockReset()
		const { container } = render(<IngredientScanner />)

		expect(
			screen.getByText('Sign in before scanning ingredient photos.'),
		).toBeInTheDocument()
		expect(
			screen.getByRole('link', { name: 'Sign in to scan ingredients' }),
		).toHaveAttribute('href', '/auth/sign-in?returnTo=%2Fscan')
		expect(screen.getByRole('button', { name: 'scanUseCamera' })).toBeDisabled()
		expect(
			screen.getByRole('button', { name: 'scanUploadPhoto' }),
		).toBeDisabled()
		expect(container.querySelector('video')).toHaveAttribute(
			'aria-hidden',
			'true',
		)
		fireEvent.click(screen.getByRole('button', { name: 'scanUseCamera' }))

		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' })],
			},
		})
		expect(detectIngredients).not.toHaveBeenCalled()
		expect(getUserMedia).not.toHaveBeenCalled()
	})

	it('clears photo detections when the signed-in user logs out', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:logout-scan')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'private-scan-detection',
					name: 'Butter',
					confidence: 0.8,
					boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
				},
			],
		})
		try {
			render(<IngredientScanner />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'butter.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('checkbox', {
				name: 'Use Butter in recipe search',
			})

			act(() =>
				useAuthStore.setState({
					isAuthenticated: false,
					isHydrated: true,
					isLoading: false,
				}),
			)
			await waitFor(() =>
				expect(
					screen.queryByRole('checkbox', {
						name: 'Use Butter in recipe search',
					}),
				).not.toBeInTheDocument(),
			)
			expect(
				screen.getByText('Sign in before scanning ingredient photos.'),
			).toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('removes the idle camera video from the accessibility tree', () => {
		const { container } = render(<IngredientScanner />)
		expect(container.querySelector('video')).toHaveAttribute(
			'aria-hidden',
			'true',
		)
	})

	it('returns to the camera or upload choice without requesting camera access on reset', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:reset-choice')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'reset-lemon',
					name: 'lemon',
					confidence: 0.9,
					boundingBox: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 },
				},
			],
		})
		try {
			render(<IngredientScanner />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'lemon.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('checkbox', {
				name: 'Use lemon in recipe search',
			})
			fireEvent.click(screen.getByRole('button', { name: 'scanScanAnother' }))
			expect(
				screen.getByRole('button', { name: 'scanUseCamera' }),
			).toBeEnabled()
			expect(
				screen.getByRole('button', { name: 'scanUploadPhoto' }),
			).toBeEnabled()
			expect(getUserMedia).not.toHaveBeenCalled()
			fireEvent.click(screen.getByRole('button', { name: 'scanUseCamera' }))
			await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1))
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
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

	it('returns the camera control to idle when an uploaded photo stops a live preview', async () => {
		const stream = createStream()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:upload-after-camera')
		URL.revokeObjectURL = jest.fn()
		getUserMedia.mockResolvedValueOnce(stream.stream)
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'uploaded-lemon',
					name: 'lemon',
					confidence: 0.9,
					boundingBox: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 },
				},
			],
		})
		try {
			render(<IngredientScanner />)
			fireEvent.click(screen.getByRole('button', { name: 'scanUseCamera' }))
			await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1))
			fireEvent.playing(screen.getByLabelText('scanCameraPreview'))
			await waitFor(() =>
				screen.getByRole('button', { name: 'scanIngredients' }),
			)

			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'lemon.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('checkbox', {
				name: 'Use lemon in recipe search',
			})

			expect(stream.stop).toHaveBeenCalledTimes(1)
			expect(
				screen.getByRole('button', { name: 'scanUseCamera' }),
			).toBeEnabled()
			expect(
				screen.queryByRole('button', { name: 'scanStartingCamera' }),
			).not.toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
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

	it('keeps raw confidence separate from a corrected name and handles blank, duplicate, and cancel', async () => {
		const onConfirmedIngredientsChange = jest.fn()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:correction-scan')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'yolov8_food_ingredients',
			detections: [
				{
					id: 'detection-carrot',
					name: 'carrot',
					confidence: 0.814,
					boundingBox: { x: 0.1, y: 0.2, width: 0.2, height: 0.2 },
				},
				{
					id: 'detection-tofu',
					name: 'tofu',
					confidence: 0.73,
					boundingBox: { x: 0.5, y: 0.2, width: 0.2, height: 0.2 },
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
					files: [new File(['fixture'], 'carrots.jpg', { type: 'image/jpeg' })],
				},
			})
			const tofuCheckbox = await screen.findByRole('checkbox', {
				name: 'Use tofu in recipe search',
			})
			fireEvent.click(tofuCheckbox)
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith(['tofu']),
			)

			fireEvent.click(
				screen.getAllByRole('button', { name: 'Correct name' })[0],
			)
			const correctionInput = screen.getByRole('textbox', {
				name: 'Ingredient name you see',
			})
			fireEvent.change(correctionInput, { target: { value: '   ' } })
			fireEvent.click(
				screen.getByRole('button', { name: 'Use corrected name' }),
			)
			expect(await screen.findByRole('alert')).toHaveTextContent(
				'Enter an ingredient name, or cancel.',
			)
			expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith(['tofu'])
			fireEvent.click(screen.getByRole('button', { name: 'Cancel correction' }))
			expect(
				screen.getByRole('checkbox', { name: 'Use tofu in recipe search' }),
			).toBeChecked()
			expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith(['tofu'])

			fireEvent.click(
				screen.getAllByRole('button', { name: 'Correct name' })[0],
			)
			fireEvent.change(
				screen.getByRole('textbox', { name: 'Ingredient name you see' }),
				{ target: { value: 'TOFU' } },
			)
			expect(
				await screen.findByText(
					'This name is already selected; it will be searched once.',
				),
			).toBeInTheDocument()
			fireEvent.click(
				screen.getByRole('button', { name: 'Use corrected name' }),
			)
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith(['TOFU']),
			)
			expect(screen.getByText('Model detected: carrot')).toBeInTheDocument()
			expect(screen.getByText('Model score: 0.81')).toBeInTheDocument()
			expect(
				screen.getByText('Your correction: TOFU (not model-scored)'),
			).toBeInTheDocument()
			expect(
				screen.getByRole('checkbox', { name: 'Use TOFU in recipe search' }),
			).toBeChecked()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('sends canonical-equivalent scan detections once while keeping distinct accented words', async () => {
		const onConfirmedIngredientsChange = jest.fn()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		const nfc = 'cà rốt'
		const nfd = nfc.normalize('NFD')
		URL.createObjectURL = jest.fn(() => 'blob:unicode-scan')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'yolov8_food_ingredients',
			detections: [nfd, nfc, 'cà tím', 'ca rot'].map((name, index) => ({
				id: `unicode-${index}`,
				name,
				confidence: 0.8 - index / 10,
				boundingBox: { x: 0.1 + index / 5, y: 0.2, width: 0.1, height: 0.1 },
			})),
		})
		try {
			const { container } = render(
				<IngredientScanner
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'unicode.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByText(`Model detected: ${nfd}`)
			const detectionBoxes = Array.from(
				container.querySelectorAll<HTMLInputElement>(
					'input[type="checkbox"][aria-label^="Use "]',
				),
			)
			expect(detectionBoxes.map(box => box.getAttribute('aria-label'))).toEqual(
				[
					`Use ${nfd} in recipe search`,
					'Use cà rốt in recipe search',
					'Use cà tím in recipe search',
					'Use ca rot in recipe search',
				],
			)
			fireEvent.click(detectionBoxes[0])
			fireEvent.click(detectionBoxes[1])
			fireEvent.click(detectionBoxes[2])
			fireEvent.click(detectionBoxes[3])
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith([
					nfd,
					'cà tím',
					'ca rot',
				]),
			)
			expect(container.textContent).toContain(`Model detected: ${nfd}`)
			expect(container.textContent).toContain(`Model detected: ${nfc}`)
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('collapses same-name scan cards while keeping the strongest spatial representative', async () => {
		const onConfirmedIngredientsChange = jest.fn()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:duplicate-scan')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'lemon-low',
					name: ' Lemon ',
					confidence: 0.61,
					boundingBox: { x: 0.05, y: 0.1, width: 0.2, height: 0.2 },
				},
				{
					id: 'lemon-high',
					name: 'lemon',
					confidence: 0.91,
					boundingBox: { x: 0.55, y: 0.2, width: 0.25, height: 0.3 },
				},
				{
					id: 'kiwi',
					name: 'kiwi',
					confidence: 0.88,
					boundingBox: { x: 0.2, y: 0.6, width: 0.2, height: 0.2 },
				},
			],
		})
		try {
			const { container } = render(
				<IngredientScanner
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [
						new File(['fixture'], 'duplicate.jpg', { type: 'image/jpeg' }),
					],
				},
			})
			await screen.findByText('Model detected: lemon')
			const detectionBoxes = screen.getAllByRole('checkbox', {
				name: /Use .* in recipe search/,
			})
			expect(detectionBoxes).toHaveLength(2)
			expect(detectionBoxes.map(box => box.getAttribute('aria-label'))).toEqual(
				['Use lemon in recipe search', 'Use kiwi in recipe search'],
			)
			expect(container.querySelectorAll('svg rect')).toHaveLength(2)
			expect(
				Number(container.querySelector('svg rect')?.getAttribute('x')),
			).toBeCloseTo(55)
			expect(container.textContent).toContain('Model detected: lemon')
			fireEvent.click(detectionBoxes[0])
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenLastCalledWith([
					'lemon',
				]),
			)
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('offers uncertain names for manual review without confirming a scan', async () => {
		const onRequestManualEntry = jest.fn()
		const onConfirmedIngredientsChange = jest.fn()
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:review')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: '1',
					name: 'carrot',
					confidence: 0.43,
					boundingBox: { x: 0, y: 0, width: 1, height: 1 },
				},
				{
					id: '2',
					name: 'potato',
					confidence: 0.35,
					boundingBox: { x: 0, y: 0, width: 1, height: 1 },
				},
			],
		})
		try {
			const { rerender } = render(
				<IngredientScanner
					onRequestManualEntry={onRequestManualEntry}
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'scanSingleIngredientMode' }),
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByText(
				'We could not pick one ingredient with enough confidence. Try a clearer photo or enter the ingredient below.',
			)
			const review = screen.getByRole('button', { name: 'Review carrot' })
			fireEvent.click(review)
			expect(onRequestManualEntry).toHaveBeenCalledWith('carrot')
			expect(onConfirmedIngredientsChange).not.toHaveBeenCalledWith(['carrot'])
			expect(
				screen.queryByRole('checkbox', { name: /Use carrot/ }),
			).not.toBeInTheDocument()
			rerender(
				<IngredientScanner
					canPrefillManualEntry={false}
					onRequestManualEntry={onRequestManualEntry}
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			expect(
				screen.getByRole('button', { name: 'Review carrot' }),
			).toBeDisabled()
			expect(
				screen.getByText('scanReviewFinishManualEntry'),
			).toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it.each([
		['yolo', 'YOLO suggested: carrot'],
		['grain_evidence', 'scanDryGrain'],
		[
			'local_vision_guard',
			'Local image check suggested this ingredient. Confirm before searching.',
		],
		[undefined, 'Model detected: carrot'],
	] as const)(
		'labels %s evidence without inferring YOLO',
		async (method, label) => {
			const create = URL.createObjectURL
			const revoke = URL.revokeObjectURL
			URL.createObjectURL = jest.fn(() => 'blob:method')
			URL.revokeObjectURL = jest.fn()
			jest.mocked(detectIngredients).mockResolvedValue({
				source: 'backend',
				detections: [
					{
						id:
							method === 'local_vision_guard'
								? 'verified-ingredient'
								: method === 'grain_evidence'
									? 'dry-grain-evidence'
									: 'detection-1',
						name: 'carrot',
						confidence: 0.8,
						boundingBox: { x: 0, y: 0, width: 1, height: 1 },
						...(method ? { method } : {}),
					},
				],
			})
			try {
				render(<IngredientScanner />)
				if (method === 'local_vision_guard')
					fireEvent.click(
						screen.getByRole('checkbox', { name: 'scanSingleIngredientMode' }),
					)
				fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
					target: {
						files: [
							new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' }),
						],
					},
				})
				expect(await screen.findByText(label)).toBeInTheDocument()
				if (method === 'local_vision_guard')
					expect(
						screen.getByText('No matching YOLO box was provided.'),
					).toBeInTheDocument()
				if (method !== 'yolo')
					expect(screen.queryByText(/YOLO suggested:/)).not.toBeInTheDocument()
			} finally {
				cleanup()
				URL.createObjectURL = create
				URL.revokeObjectURL = revoke
			}
		},
	)

	it('shows matching YOLO evidence only for the original guarded name', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:evidence')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'verified-ingredient',
					name: 'carrot',
					confidence: 0.8,
					method: 'local_vision_guard',
					boundingBox: { x: 0, y: 0, width: 1, height: 1 },
					detectorEvidence: {
						method: 'yolo',
						name: 'carrot',
						confidence: 0.8,
						boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
					},
				},
			],
		})
		try {
			render(<IngredientScanner />)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'scanSingleIngredientMode' }),
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' })],
				},
			})
			expect(
				await screen.findByText('Matching YOLO box: 0.80'),
			).toBeInTheDocument()
			fireEvent.click(screen.getByRole('button', { name: 'Correct name' }))
			fireEvent.change(
				screen.getByRole('textbox', { name: 'Ingredient name you see' }),
				{
					target: { value: 'potato' },
				},
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'Use corrected name' }),
			)
			await waitFor(() =>
				expect(screen.queryByText(/Matching YOLO box/)).not.toBeInTheDocument(),
			)
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('requires confirmation for an unscored guarded single suggestion', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:verified')
		URL.revokeObjectURL = jest.fn()
		const onConfirmAndShow = jest.fn()
		const onConfirmedIngredientsChange = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			detections: [
				{
					id: 'verified-ingredient',
					name: 'carrot',
					confidence: 0,
					boundingBox: { x: 0, y: 0, width: 1, height: 1 },
				},
			],
		})
		try {
			render(
				<IngredientScanner
					onConfirmAndShow={onConfirmAndShow}
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'scanSingleIngredientMode' }),
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' })],
				},
			})
			expect(
				await screen.findByText(
					'Suggested from photo. Confirm before searching.',
				),
			).toBeInTheDocument()
			expect(screen.queryByText(/Model score:/)).not.toBeInTheDocument()
			expect(onConfirmAndShow).not.toHaveBeenCalled()
			expect(onConfirmedIngredientsChange).not.toHaveBeenCalledWith(['carrot'])
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Use carrot in recipe search' }),
			)
			await waitFor(() =>
				expect(onConfirmedIngredientsChange).toHaveBeenCalledWith(['carrot']),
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
			expect(screen.getAllByRole('checkbox')).toEqual([
				screen.getByRole('checkbox', { name: 'scanSingleIngredientMode' }),
			])
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('offers one explicit same-photo retry and manual recovery after a transport error', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:retry-photo')
		URL.revokeObjectURL = jest.fn()
		const onRequestManualEntry = jest.fn()
		jest
			.mocked(detectIngredients)
			.mockReset()
			.mockRejectedValueOnce(new Error('Unable to connect to the server.'))
			.mockResolvedValueOnce({ source: 'backend', detections: [] })
		try {
			render(<IngredientScanner onRequestManualEntry={onRequestManualEntry} />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'rice.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('alert')
			const retry = screen.getByRole('button', { name: 'Try this photo again' })
			fireEvent.click(
				screen.getByRole('button', { name: 'Enter an ingredient manually' }),
			)
			expect(onRequestManualEntry).toHaveBeenCalledTimes(1)
			fireEvent.click(retry)
			fireEvent.click(retry)
			await waitFor(() => expect(detectIngredients).toHaveBeenCalledTimes(2))
			expect(screen.queryByRole('alert')).not.toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('does not offer redundant recovery actions after a permanent client rejection', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:permanent-error')
		URL.revokeObjectURL = jest.fn()
		const onRequestManualEntry = jest.fn()
		jest
			.mocked(detectIngredients)
			.mockReset()
			.mockRejectedValueOnce(
				new IngredientDetectionPermanentError(
					'The provided data is invalid.',
					422,
				),
			)
		try {
			render(<IngredientScanner onRequestManualEntry={onRequestManualEntry} />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'invalid.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByRole('alert')
			expect(
				screen.queryByRole('button', { name: 'Try this photo again' }),
			).not.toBeInTheDocument()
			expect(
				screen.queryByRole('button', {
					name: 'Enter an ingredient manually',
				}),
			).not.toBeInTheDocument()
			expect(onRequestManualEntry).not.toHaveBeenCalled()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('rechecks an unconfirmed multi result in single mode without clearing the photo', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:recheck')
		URL.revokeObjectURL = jest.fn()
		const onConfirmedIngredientsChange = jest.fn()
		jest
			.mocked(detectIngredients)
			.mockReset()
			.mockResolvedValueOnce({
				source: 'backend',
				detections: [
					{
						id: 'lemon',
						name: 'lemon',
						confidence: 0.82,
						boundingBox: { x: 0, y: 0, width: 0.4, height: 0.4 },
					},
					{
						id: 'kiwi',
						name: 'kiwi',
						confidence: 0.78,
						boundingBox: { x: 0.5, y: 0, width: 0.4, height: 0.4 },
					},
				],
			})
			.mockResolvedValueOnce({
				source: 'backend',
				detections: [
					{
						id: 'verified-ingredient',
						name: 'rice',
						confidence: 0,
						boundingBox: { x: 0, y: 0, width: 1, height: 1 },
					},
				],
			})
		try {
			render(
				<IngredientScanner
					confirmedIngredients={['salt']}
					onConfirmedIngredientsChange={onConfirmedIngredientsChange}
				/>,
			)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'rice.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByText('Model detected: lemon')
			onConfirmedIngredientsChange.mockClear()
			const recheck = screen.getByRole('button', {
				name: 'Recheck as one ingredient',
			})
			fireEvent.click(
				screen.getAllByRole('button', { name: 'Correct name' })[0],
			)
			expect(recheck).toBeDisabled()
			fireEvent.click(screen.getByRole('button', { name: 'Cancel correction' }))
			expect(recheck).not.toBeDisabled()
			fireEvent.click(recheck)
			fireEvent.click(recheck)
			await waitFor(() => expect(detectIngredients).toHaveBeenCalledTimes(2))
			expect(onConfirmedIngredientsChange).not.toHaveBeenCalled()
			expect(jest.mocked(detectIngredients).mock.calls[0][3]).toBe(false)
			expect(jest.mocked(detectIngredients).mock.calls[1][3]).toBe(true)
			expect(screen.getByAltText('scanCapturedImage')).toBeInTheDocument()
			expect(
				await screen.findByText(
					'Suggested from photo. Confirm before searching.',
				),
			).toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('clears stale multi results but keeps the photo when single recheck fails', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:recheck-failure')
		URL.revokeObjectURL = jest.fn()
		jest
			.mocked(detectIngredients)
			.mockReset()
			.mockResolvedValueOnce({
				source: 'backend',
				detections: [
					{
						id: 'lemon',
						name: 'lemon',
						confidence: 0.82,
						boundingBox: { x: 0, y: 0, width: 0.4, height: 0.4 },
					},
				],
			})
			.mockRejectedValueOnce(new Error('Unable to connect to the server.'))
		try {
			render(<IngredientScanner />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'rice.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByText('Model detected: lemon')
			fireEvent.click(
				screen.getByRole('button', { name: 'Recheck as one ingredient' }),
			)
			await screen.findByRole('alert')
			expect(
				screen.queryByText('Model detected: lemon'),
			).not.toBeInTheDocument()
			expect(screen.getByAltText('scanCapturedImage')).toBeInTheDocument()
			expect(jest.mocked(detectIngredients).mock.calls[1][3]).toBe(true)
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})

	it('does not carry an unchecked correction into a repeated detection id', async () => {
		const create = URL.createObjectURL
		const revoke = URL.revokeObjectURL
		URL.createObjectURL = jest.fn(() => 'blob:recheck-correction')
		URL.revokeObjectURL = jest.fn()
		jest
			.mocked(detectIngredients)
			.mockReset()
			.mockResolvedValueOnce({
				source: 'backend',
				detections: [
					{
						id: 'ingredient-1',
						name: 'lemon',
						confidence: 0.82,
						boundingBox: { x: 0, y: 0, width: 0.4, height: 0.4 },
					},
				],
			})
			.mockResolvedValueOnce({
				source: 'backend',
				detections: [
					{
						id: 'ingredient-1',
						name: 'rice',
						confidence: 0,
						boundingBox: { x: 0, y: 0, width: 1, height: 1 },
					},
				],
			})
		try {
			render(<IngredientScanner />)
			fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
				target: {
					files: [new File(['fixture'], 'rice.jpg', { type: 'image/jpeg' })],
				},
			})
			await screen.findByText('Model detected: lemon')
			fireEvent.click(screen.getByRole('button', { name: 'Correct name' }))
			fireEvent.change(
				screen.getByRole('textbox', { name: 'Ingredient name you see' }),
				{ target: { value: 'coconut' } },
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'Use corrected name' }),
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Use coconut in recipe search' }),
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'Recheck as one ingredient' }),
			)
			await screen.findByText(
				'We could not pick one ingredient with enough confidence. Try a clearer photo or enter the ingredient below.',
			)
			expect(
				screen.queryByText(/Your correction: coconut/),
			).not.toBeInTheDocument()
			expect(
				screen.queryByRole('checkbox', { name: 'Use rice in recipe search' }),
			).not.toBeInTheDocument()
		} finally {
			cleanup()
			URL.createObjectURL = create
			URL.revokeObjectURL = revoke
		}
	})
})
