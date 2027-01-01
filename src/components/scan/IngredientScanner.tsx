'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { scanIngredientDisplay } from '@/lib/scan/ingredient-display'
import {
	AlertTriangle,
	Camera,
	Check,
	Compass,
	Gauge,
	ImagePlus,
	Loader2,
	RotateCcw,
	SwitchCamera,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
	cleanIngredientQuery,
	ingredientIdentityKey,
} from '@/lib/ingredient-identity'
import { getUserMediaBounded } from '@/lib/media/get-user-media-bounded'
import {
	chooseSingleIngredient,
	reviewableIngredientNames,
	SINGLE_SCAN_DETECTOR_THRESHOLD,
	VERIFIED_INGREDIENT_ID,
} from '@/lib/single-ingredient-scan'
import {
	detectIngredients,
	IngredientDetectionUnavailableError,
	IngredientDetectionPermanentError,
	IngredientScanImageTooLargeError,
} from '@/services/ingredient-detection'
import { MAX_SCAN_INGREDIENT_NAME_LENGTH } from '@/store/scanIngredientDraftStore'
import type {
	DetectionSpeed,
	IngredientDetection,
} from '@/lib/types/ingredient-detection'
import { IngredientDetectionOverlay } from './IngredientDetectionOverlay'
import { useAuthStore } from '@/store/authStore'
import { m02Timing } from '@/lib/scan/m02-timing'
import { matchingYoloEvidence } from '@/lib/ingredient-detection-evidence'
type CameraStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unsupported'
type CameraFacingMode = 'environment' | 'user'

interface IngredientScannerProps {
	className?: string
	confirmedIngredients?: string[]
	disableAdditionalConfirmations?: boolean
	onConfirmAndShow?: (name: string) => void
	onConfirmForSwap?: (name: string) => void
	onConfirmedScanIngredient?: (name: string) => void
	onConfirmedIngredientsChange?: (ingredients: string[]) => void
	canPrefillManualEntry?: boolean
	onRequestManualEntry?: (suggestedName?: string) => void
}

const getCameraError = (error: unknown) => {
	if (error instanceof DOMException && error.name === 'NotAllowedError') {
		return 'scanCameraBlocked'
	}
	if (error instanceof DOMException && error.name === 'NotFoundError') {
		return 'scanNoCamera'
	}
	if (error instanceof DOMException && error.name === 'TimeoutError') {
		return 'scanCameraTimedOut'
	}
	if (error instanceof DOMException && error.name === 'NotSupportedError') {
		return 'scanCameraUnsupported'
	}
	return 'scanCameraUnavailable'
}

const stopStreamTracks = (stream: MediaStream) => {
	stream.getTracks().forEach(track => track.stop())
}

const scanDisplayIdentityKey = (value: string) =>
	value.trim().replace(/\s+/gu, ' ').toLowerCase()

const dedupeDisplayedDetections = (detections: IngredientDetection[]) => {
	const representatives = new Map<string, IngredientDetection>()

	for (const detection of detections) {
		const key = scanDisplayIdentityKey(detection.name)
		const existing = representatives.get(key)
		const evidence = matchingYoloEvidence(detection)
		const existingEvidence = existing
			? matchingYoloEvidence(existing)
			: undefined
		if (
			!existing ||
			(Boolean(evidence) && !existingEvidence) ||
			(Boolean(evidence) === Boolean(existingEvidence) &&
				detection.confidence > existing.confidence)
		) {
			representatives.set(key, detection)
		}
	}

	return [...representatives.values()]
}

export function IngredientScanner({
	className,
	confirmedIngredients,
	disableAdditionalConfirmations = false,
	onConfirmAndShow,
	onConfirmForSwap,
	onConfirmedScanIngredient,
	onConfirmedIngredientsChange,
	canPrefillManualEntry = true,
	onRequestManualEntry,
}: IngredientScannerProps) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const isAuthenticated = useAuthStore(state => state.isAuthenticated)
	const isAuthHydrated = useAuthStore(state => state.isHydrated)
	const isAuthLoading = useAuthStore(state => state.isLoading)
	const canScan = isAuthHydrated && isAuthenticated && !isAuthLoading
	const videoRef = useRef<HTMLVideoElement>(null)
	const fileInputRef = useRef<HTMLInputElement>(null)
	const canvasRef = useRef<HTMLCanvasElement>(null)
	const streamRef = useRef<MediaStream | null>(null)
	const cameraAttemptRef = useRef(0)
	const cameraTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	const detectionAbortRef = useRef<AbortController | null>(null)
	const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle')
	const [cameraFacingMode, setCameraFacingMode] =
		useState<CameraFacingMode>('environment')
	const [hasVideoFrame, setHasVideoFrame] = useState(false)
	const [imageUrl, setImageUrl] = useState<string | null>(null)
	const [detections, setDetections] = useState<IngredientDetection[]>([])
	const [telemetry, setTelemetry] = useState<DetectionSpeed | null>(null)
	const [confidenceThreshold, setConfidenceThreshold] = useState<number>(0.2)
	const [singleIngredientMode, setSingleIngredientMode] = useState(false)
	const [lastImageBlob, setLastImageBlob] = useState<Blob | null>(null)
	const [settledImageBlob, setSettledImageBlob] = useState<Blob | null>(null)
	const [retryAvailable, setRetryAvailable] = useState(false)
	const [manualRecoveryAvailable, setManualRecoveryAvailable] = useState(true)
	const [isScanning, setIsScanning] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [applyScoreThreshold, setApplyScoreThreshold] = useState(true)
	const [confirmedDetectionIds, setConfirmedDetectionIds] = useState<string[]>(
		[],
	)
	const [correctionsByDetectionId, setCorrectionsByDetectionId] = useState<
		Record<string, string>
	>({})
	const [editingDetectionId, setEditingDetectionId] = useState<string | null>(
		null,
	)
	const [correctionDraft, setCorrectionDraft] = useState('')
	const [correctionError, setCorrectionError] = useState<string | null>(null)
	const previousConfirmedNamesRef = useRef<string[] | null>(null)
	const wasAuthenticatedRef = useRef(isAuthenticated)
	const correctionsByDetectionIdRef = useRef(correctionsByDetectionId)
	correctionsByDetectionIdRef.current = correctionsByDetectionId

	const displayedDetections = useMemo(() => {
		if (singleIngredientMode) {
			const candidate = chooseSingleIngredient(detections)
			return candidate ? [candidate] : []
		}
		const ordinary = detections.filter(
			detection => detection.id !== VERIFIED_INGREDIENT_ID,
		)
		const visible = applyScoreThreshold
			? ordinary.filter(
					detection => detection.confidence >= confidenceThreshold,
				)
			: ordinary
		return dedupeDisplayedDetections(visible)
	}, [
		detections,
		applyScoreThreshold,
		confidenceThreshold,
		singleIngredientMode,
	])
	const reviewNames = useMemo(
		() => reviewableIngredientNames(detections),
		[detections],
	)
	const confirmedNames = useMemo(() => {
		const seen = new Set<string>()
		return displayedDetections.flatMap(detection => {
			if (!confirmedDetectionIds.includes(detection.id)) return []
			const name = (correctionsByDetectionId[detection.id] ?? detection.name)
				.trim()
				.replace(/\s+/g, ' ')
			const key = ingredientIdentityKey(name)
			if (!name || seen.has(key)) return []
			seen.add(key)
			return [name]
		})
	}, [displayedDetections, confirmedDetectionIds, correctionsByDetectionId])

	useEffect(() => {
		const previousNames = previousConfirmedNamesRef.current
		for (const name of previousNames ?? []) {
			if (
				!confirmedNames.some(
					current =>
						ingredientIdentityKey(current) === ingredientIdentityKey(name),
				)
			) {
				m02Timing.unconfirm(name)
			}
		}
		previousConfirmedNamesRef.current = confirmedNames
		if (
			previousNames === null ||
			(previousNames.length === confirmedNames.length &&
				previousNames.every((name, index) => name === confirmedNames[index]))
		) {
			return
		}
		onConfirmedIngredientsChange?.(confirmedNames)
	}, [confirmedNames, onConfirmedIngredientsChange])

	// The review controls have committed to the DOM at this point.
	useEffect(() => {
		if (isScanning || !imageUrl) return
		if (displayedDetections.length) m02Timing.ready()
		else m02Timing.cancel()
	}, [singleIngredientMode, isScanning, imageUrl, displayedDetections])

	useEffect(() => {
		if (confirmedIngredients === undefined) return
		const allowedNames = new Set(
			confirmedIngredients.map(ingredientIdentityKey),
		)
		setConfirmedDetectionIds(current => {
			const next = current.filter(id => {
				const detection = displayedDetections.find(item => item.id === id)
				const name = detection
					? (correctionsByDetectionIdRef.current[id] ?? detection.name).trim()
					: ''
				return (
					detection !== undefined &&
					allowedNames.has(ingredientIdentityKey(name))
				)
			})
			return next.length === current.length ? current : next
		})
	}, [confirmedIngredients, displayedDetections])

	const openCorrection = (detection: IngredientDetection) => {
		setEditingDetectionId(detection.id)
		setCorrectionDraft(correctionsByDetectionId[detection.id] ?? detection.name)
		setCorrectionError(null)
	}

	const cancelCorrection = () => {
		setEditingDetectionId(null)
		setCorrectionDraft('')
		setCorrectionError(null)
	}

	const applyCorrection = (
		event: FormEvent<HTMLFormElement>,
		detection: IngredientDetection,
	) => {
		event.preventDefault()
		const correctedName = correctionDraft.trim().replace(/\s+/g, ' ')
		if (!correctedName) {
			setCorrectionError(t('scanCorrectionBlank'))
			return
		}
		if (
			correctedName.length > MAX_SCAN_INGREDIENT_NAME_LENGTH ||
			/[\u0000-\u001f\u007f]/.test(correctedName)
		) {
			setCorrectionError(
				t('scanCorrectionInvalid', {
					max: MAX_SCAN_INGREDIENT_NAME_LENGTH,
				}),
			)
			return
		}
		if (
			disableAdditionalConfirmations &&
			!confirmedDetectionIds.includes(detection.id)
		) {
			setCorrectionError(t('scanCorrectionLimit'))
			return
		}

		setCorrectionsByDetectionId(current => ({
			...current,
			[detection.id]: correctedName,
		}))
		setConfirmedDetectionIds(current =>
			current.includes(detection.id) ? current : [...current, detection.id],
		)
		setEditingDetectionId(null)
		setCorrectionDraft('')
		setCorrectionError(null)
		// Applying a correction explicitly confirms the corrected ingredient.
		m02Timing.confirm(correctedName)
		if (singleIngredientMode && onConfirmAndShow) {
			onConfirmAndShow(correctedName)
		}
	}

	const clearCameraTimeout = useCallback(() => {
		if (cameraTimeoutRef.current) {
			clearTimeout(cameraTimeoutRef.current)
			cameraTimeoutRef.current = null
		}
	}, [])

	const stopCamera = useCallback(() => {
		cameraAttemptRef.current += 1
		clearCameraTimeout()
		if (streamRef.current) stopStreamTracks(streamRef.current)
		streamRef.current = null
		setHasVideoFrame(false)
		if (videoRef.current) videoRef.current.srcObject = null
	}, [clearCameraTimeout])

	const startCamera = useCallback(
		async (requestedFacingMode: CameraFacingMode = cameraFacingMode) => {
			if (!canScan) return
			stopCamera()
			const attempt = cameraAttemptRef.current
			if (!navigator.mediaDevices?.getUserMedia) {
				setCameraStatus('unsupported')
				setError(t('scanCameraUnsupported'))
				return
			}

			setError(null)
			setCameraStatus('requesting')
			setHasVideoFrame(false)

			try {
				const stream = await getUserMediaBounded({
					video: {
						facingMode: { ideal: requestedFacingMode },
						width: { ideal: 1280 },
						height: { ideal: 960 },
					},
					audio: false,
				})
				if (cameraAttemptRef.current !== attempt) {
					stopStreamTracks(stream)
					return
				}
				streamRef.current = stream
				const video = videoRef.current
				if (!video) {
					stopCamera()
					setCameraStatus('idle')
					setError(t('scanCameraUnavailable'))
					return
				}
				video.srcObject = stream
				await video.play()
				if (
					cameraAttemptRef.current !== attempt ||
					streamRef.current !== stream
				) {
					stopStreamTracks(stream)
					return
				}
				setCameraStatus('ready')
				cameraTimeoutRef.current = setTimeout(() => {
					if (
						cameraAttemptRef.current !== attempt ||
						streamRef.current !== stream
					)
						return
					if (video.readyState < 2 || video.videoWidth === 0) {
						stopCamera()
						setCameraStatus('idle')
						setError(t('scanCameraPreviewUnavailable'))
					}
				}, 4000)
			} catch (cameraError) {
				if (cameraAttemptRef.current !== attempt) return
				stopCamera()
				setCameraStatus(
					cameraError instanceof DOMException &&
						cameraError.name === 'NotAllowedError'
						? 'denied'
						: 'idle',
				)
				setError(t(getCameraError(cameraError)))
			}
		},
		[cameraFacingMode, canScan, stopCamera, t],
	)

	const flipCamera = useCallback(() => {
		const nextFacingMode =
			cameraFacingMode === 'environment' ? 'user' : 'environment'
		setCameraFacingMode(nextFacingMode)
		void startCamera(nextFacingMode)
	}, [cameraFacingMode, startCamera])

	const handleVideoPlaying = useCallback(() => {
		if (
			!streamRef.current ||
			videoRef.current?.srcObject !== streamRef.current
		) {
			return
		}
		setHasVideoFrame(true)
		clearCameraTimeout()
	}, [clearCameraTimeout])

	useEffect(() => {
		return () => {
			detectionAbortRef.current?.abort()
			stopCamera()
		}
	}, [stopCamera])

	useEffect(() => {
		if (!isAuthHydrated) return
		if (isAuthenticated) {
			wasAuthenticatedRef.current = true
			return
		}
		if (!wasAuthenticatedRef.current) return
		wasAuthenticatedRef.current = false
		detectionAbortRef.current?.abort()
		detectionAbortRef.current = null
		stopCamera()
		onConfirmedIngredientsChange?.([])
		setCameraStatus('idle')
		setImageUrl(null)
		setLastImageBlob(null)
		setSettledImageBlob(null)
		setDetections([])
		setConfirmedDetectionIds([])
		setCorrectionsByDetectionId({})
		setEditingDetectionId(null)
		setCorrectionDraft('')
		setCorrectionError(null)
		setTelemetry(null)
		setRetryAvailable(false)
		setManualRecoveryAvailable(true)
		setIsScanning(false)
		setError(null)
	}, [
		isAuthHydrated,
		isAuthenticated,
		onConfirmedIngredientsChange,
		stopCamera,
	])

	useEffect(() => {
		return () => {
			if (imageUrl) URL.revokeObjectURL(imageUrl)
		}
	}, [imageUrl])

	const scanImage = useCallback(
		async (
			image: Blob,
			threshold = confidenceThreshold,
			requestedSingleIngredient = singleIngredientMode,
			preserveParentConfirmedIngredients = false,
		) => {
			if (!canScan) return
			m02Timing.begin()
			if (!preserveParentConfirmedIngredients)
				onConfirmedIngredientsChange?.([])
			detectionAbortRef.current?.abort()
			const controller = new AbortController()
			detectionAbortRef.current = controller
			setError(null)
			setDetections([])
			setSettledImageBlob(null)
			setConfirmedDetectionIds([])
			setCorrectionsByDetectionId({})
			setEditingDetectionId(null)
			setCorrectionDraft('')
			setCorrectionError(null)
			setTelemetry(null)
			setRetryAvailable(false)
			setManualRecoveryAvailable(true)
			setLastImageBlob(image)
			// Large originals compete with upload preparation for image decoding.
			const deferPreview = image.size >= 1024 * 1024
			setImageUrl(deferPreview ? null : URL.createObjectURL(image))
			setIsScanning(true)
			stopCamera()
			setCameraStatus('idle')

			try {
				const result = await detectIngredients(
					image,
					controller.signal,
					requestedSingleIngredient
						? SINGLE_SCAN_DETECTOR_THRESHOLD
						: threshold,
					requestedSingleIngredient,
					deferPreview
						? prepared => {
								if (!controller.signal.aborted)
									setImageUrl(URL.createObjectURL(prepared))
							}
						: undefined,
				)
				if (controller.signal.aborted) return
				setDetections(result.detections)
				setSettledImageBlob(image)
				setConfirmedDetectionIds([])
				if (result.speed) {
					setTelemetry(result.speed)
				}
				setRetryAvailable(false)
				setManualRecoveryAvailable(true)
				if (!requestedSingleIngredient)
					toast.success(
						t('scanFoundResults', { count: result.detections.length }),
					)
			} catch (scanError) {
				if (!controller.signal.aborted) {
					const permanentError =
						scanError instanceof IngredientDetectionPermanentError
					setRetryAvailable(
						!permanentError &&
							!(scanError instanceof IngredientScanImageTooLargeError),
					)
					setManualRecoveryAvailable(!permanentError)
					setError(
						scanError instanceof IngredientScanImageTooLargeError
							? t('scanFoodPhotoTooLarge')
							: scanError instanceof IngredientDetectionUnavailableError
								? t('scanDetectionUnavailableManual')
								: scanError instanceof Error && scanError.message
									? scanError.message
									: t('scanDetectionUnavailable'),
					)
				}
			} finally {
				if (detectionAbortRef.current === controller) {
					detectionAbortRef.current = null
					if (!controller.signal.aborted) setIsScanning(false)
				}
			}
		},
		[
			canScan,
			confidenceThreshold,
			onConfirmedIngredientsChange,
			singleIngredientMode,
			stopCamera,
			t,
		],
	)

	const recheckAsSingleIngredient = useCallback(() => {
		if (
			singleIngredientMode ||
			!settledImageBlob ||
			isScanning ||
			editingDetectionId !== null ||
			detectionAbortRef.current ||
			confirmedDetectionIds.length > 0
		)
			return
		setSingleIngredientMode(true)
		void scanImage(settledImageBlob, SINGLE_SCAN_DETECTOR_THRESHOLD, true, true)
	}, [
		confirmedDetectionIds.length,
		isScanning,
		settledImageBlob,
		editingDetectionId,
		scanImage,
		singleIngredientMode,
	])

	const handleThresholdChange = (newThreshold: number) => {
		setConfidenceThreshold(newThreshold)
		if (lastImageBlob && !isScanning) {
			void scanImage(lastImageBlob, newThreshold)
		}
	}

	const captureFrame = useCallback(() => {
		const video = videoRef.current
		const canvas = canvasRef.current
		if (!video || !canvas || video.videoWidth === 0) {
			setError(t('scanCameraNotReady'))
			return
		}

		canvas.width = video.videoWidth
		canvas.height = video.videoHeight
		const context = canvas.getContext('2d')
		if (!context) {
			setError(t('scanCaptureUnsupported'))
			return
		}

		context.drawImage(video, 0, 0, canvas.width, canvas.height)
		canvas.toBlob(
			blob => {
				if (blob) void scanImage(blob)
				else setError(t('scanEmptyFrame'))
			},
			'image/jpeg',
			0.9,
		)
	}, [scanImage, t])

	const handleFileChange = useCallback(
		(event: ChangeEvent<HTMLInputElement>) => {
			const file = event.target.files?.[0]
			if (file && canScan) void scanImage(file)
			event.target.value = ''
		},
		[canScan, scanImage],
	)

	const clearScan = () => {
		m02Timing.cancel()
		onConfirmedIngredientsChange?.([])
		setImageUrl(null)
		setDetections([])
		setConfirmedDetectionIds([])
		setCorrectionsByDetectionId({})
		setEditingDetectionId(null)
		setCorrectionDraft('')
		setCorrectionError(null)
		setTelemetry(null)
		setLastImageBlob(null)
		setSettledImageBlob(null)
		setRetryAvailable(false)
		setManualRecoveryAvailable(true)
		setError(null)
	}

	const resetScan = () => {
		clearScan()
		stopCamera()
		setCameraStatus('idle')
	}

	const retryLastScan = () => {
		if (
			!lastImageBlob ||
			!retryAvailable ||
			isScanning ||
			detectionAbortRef.current
		)
			return
		void scanImage(lastImageBlob)
	}

	const showCamera = !imageUrl && cameraStatus === 'ready' && hasVideoFrame
	const showEmptyState = !imageUrl && !showCamera
	const isConnecting =
		cameraStatus === 'requesting' ||
		(cameraStatus === 'ready' && !hasVideoFrame)

	return (
		<section
			className={cn('space-y-5', className)}
			aria-label={t('scanKitchenScanner')}
		>
			{canScan && (
				<div>
					<label className='inline-flex items-center gap-2 text-sm font-semibold text-text-primary'>
						<input
							type='checkbox'
							checked={singleIngredientMode}
							disabled={isScanning}
							onChange={event => {
								if (imageUrl) clearScan()
								setSingleIngredientMode(event.target.checked)
							}}
						/>
						{t('scanSingleIngredientMode')}
					</label>
					{singleIngredientMode && (
						<p className='mt-1 text-xs text-text-secondary'>
							{t('scanSingleIngredientHint')}
						</p>
					)}
				</div>
			)}
			<div className='relative aspect-[4/3] overflow-hidden rounded-3xl border border-border-subtle bg-gradient-to-br from-bg-elevated via-bg-card to-bg-elevated shadow-warm'>
				<video
					ref={videoRef}
					muted
					playsInline
					autoPlay
					onPlaying={handleVideoPlaying}
					aria-label={t('scanCameraPreview')}
					aria-hidden={!showCamera}
					className={cn(
						'absolute inset-0 size-full object-cover transition-opacity duration-500',
						!showCamera && 'opacity-0',
					)}
				/>
				{imageUrl && (
					<img
						src={imageUrl}
						alt={t('scanCapturedImage')}
						className='absolute inset-0 z-10 size-full object-cover'
					/>
				)}
				{imageUrl && displayedDetections.length > 0 && (
					<IngredientDetectionOverlay
						locale={locale}
						detections={displayedDetections}
					/>
				)}
				{showEmptyState && (
					<div className='absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-bg-elevated/95 via-bg-card/95 to-bg-elevated/95 p-6 text-center'>
						<div className='flex size-16 items-center justify-center rounded-2xl border border-brand/20 bg-brand/10 text-brand shadow-glow'>
							<Camera className='size-8' />
						</div>
						<p className='font-semibold text-text-primary'>
							{isConnecting ? t('scanConnectingTitle') : t('scanReadyTitle')}
						</p>
						<p className='max-w-xs text-sm text-text-secondary'>
							{isConnecting
								? t('scanConnectingDescription')
								: t('scanReadyDescription')}
						</p>
					</div>
				)}
				{showCamera && (
					<div className='pointer-events-none absolute inset-0 z-20'>
						<div className='absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm'>
							<span className='size-2 rounded-full bg-success shadow-[0_0_0_4px_rgba(34,197,94,0.2)]' />
							{t('scanLivePreview')} ·{' '}
							{t(
								cameraFacingMode === 'environment'
									? 'scanBackCamera'
									: 'scanFrontCamera',
							)}
						</div>
						<button
							type='button'
							onClick={flipCamera}
							disabled={isScanning}
							aria-label={t('scanFlipCamera')}
							title={t('scanFlipCamera')}
							className='pointer-events-auto absolute right-4 top-4 inline-flex size-10 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-white/80'
						>
							<SwitchCamera className='size-5' />
						</button>
						<div className='absolute inset-[18%] rounded-[2rem] border border-white/60 shadow-[0_0_0_999px_rgba(0,0,0,0.14)]' />
						<p className='absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm'>
							{t('scanFrameInstruction')}
						</p>
					</div>
				)}
				{isScanning && (
					<div className='absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-black/55 text-white backdrop-blur-sm'>
						<Loader2 className='size-8 animate-spin text-brand-light' />
						<span className='font-semibold'>{t('scanChecking')}</span>
					</div>
				)}
			</div>

			<canvas ref={canvasRef} className='hidden' aria-hidden='true' />
			<input
				ref={fileInputRef}
				type='file'
				accept='image/*'
				capture='environment'
				className='hidden'
				data-testid='ingredient-scanner-file-input'
				onChange={handleFileChange}
			/>

			{error && (
				<div
					className='flex min-w-0 flex-wrap items-start gap-3 rounded-2xl border border-warning/20 bg-warning/8 p-3 text-sm text-warning-vivid'
					role='alert'
				>
					<AlertTriangle className='mt-0.5 size-4 shrink-0' />
					<div className='min-w-0 flex-1 [overflow-wrap:anywhere]'>
						<span>{error}</span>
						{(retryAvailable ||
							(manualRecoveryAvailable && onRequestManualEntry)) && (
							<div className='mt-3 flex flex-wrap gap-2'>
								{retryAvailable && lastImageBlob && (
									<button
										type='button'
										disabled={isScanning}
										onClick={retryLastScan}
										className='min-h-10 rounded-lg border border-warning/40 px-3 py-2 font-semibold text-warning-vivid hover:bg-warning/10 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/50'
									>
										{t('scanRetryPhoto')}
									</button>
								)}
								{manualRecoveryAvailable && onRequestManualEntry && (
									<button
										type='button'
										onClick={() => onRequestManualEntry()}
										className='min-h-10 rounded-lg px-3 py-2 font-semibold text-warning-vivid underline underline-offset-2 hover:bg-warning/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/50'
									>
										{t('scanEnterIngredientManually')}
									</button>
								)}
							</div>
						)}
					</div>
				</div>
			)}

			<div className='flex flex-wrap gap-3'>
				{showCamera ? (
					<button
						type='button'
						onClick={captureFrame}
						disabled={isScanning}
						className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 font-semibold text-white shadow-warm transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						<Camera className='size-4' />
						{t('scanIngredients')}
					</button>
				) : (
					<button
						type='button'
						onClick={() => void startCamera()}
						disabled={!canScan || isConnecting || isScanning}
						className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 font-semibold text-white shadow-warm transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{isConnecting ? (
							<Loader2 className='size-4 animate-spin' />
						) : (
							<Camera className='size-4' />
						)}
						{isConnecting ? t('scanStartingCamera') : t('scanUseCamera')}
					</button>
				)}
				<button
					type='button'
					onClick={() => fileInputRef.current?.click()}
					disabled={!canScan || isScanning}
					className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated px-5 py-2.5 font-semibold text-text-primary transition-colors hover:bg-bg-card disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<ImagePlus className='size-4' />
					{t('scanUploadPhoto')}
				</button>
				{imageUrl && !isScanning && (
					<button
						type='button'
						onClick={resetScan}
						className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 font-semibold text-text-secondary transition-colors hover:bg-bg-elevated hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						<RotateCcw className='size-4' />
						{t('scanScanAnother')}
					</button>
				)}
			</div>
			{isAuthHydrated && !isAuthenticated && (
				<div className='flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-bg-elevated p-4'>
					<p className='text-sm leading-6 text-text-secondary'>
						{t('scanIngredientRequiresSignIn')}
					</p>
					<Link
						href='/auth/sign-in?returnTo=%2Fscan'
						className='inline-flex min-h-10 items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{t('scanSignInToScan')}
					</Link>
				</div>
			)}
			<p className='text-xs leading-5 text-text-muted'>
				{t('scanCameraPermissionHint')}
			</p>

			{imageUrl &&
				singleIngredientMode &&
				!error &&
				!isScanning &&
				displayedDetections.length === 0 && (
					<div className='space-y-2 rounded-xl border border-border-subtle bg-bg-card p-3 text-sm text-text-secondary'>
						<p role='status'>{t('scanSingleIngredientUncertain')}</p>
						{onRequestManualEntry && reviewNames.length > 0 && (
							<div className='space-y-2'>
								<p>{t('scanReviewPossibleNames')}</p>
								<div className='flex flex-wrap gap-2'>
									{reviewNames.map(name => (
										<button
											key={ingredientIdentityKey(name)}
											type='button'
											disabled={!canPrefillManualEntry}
											onClick={() => onRequestManualEntry(name)}
											className='min-h-10 rounded-lg border border-border px-3 text-brand disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
										>
											{t('scanReviewPossibleName', { ingredient: name })}
										</button>
									))}
								</div>
								{!canPrefillManualEntry && (
									<p>{t('scanReviewFinishManualEntry')}</p>
								)}
							</div>
						)}
						{onRequestManualEntry && (
							<button
								type='button'
								onClick={() => onRequestManualEntry()}
								className='min-h-10 rounded-lg px-2 font-medium text-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								{t('scanEnterIngredientManually')}
							</button>
						)}
					</div>
				)}
			{!isScanning &&
				detections.length > 0 &&
				(singleIngredientMode
					? displayedDetections.length > 0
					: detections.some(
							detection => detection.id !== VERIFIED_INGREDIENT_ID,
						)) && (
					<div className='space-y-4 rounded-2xl border border-success/20 bg-success/5 p-4'>
						<div className='flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-success'>
							<div className='flex items-center gap-2'>
								<Check className='size-4' />
								<span>
									{singleIngredientMode
										? t('scanSingleIngredientCandidate')
										: applyScoreThreshold
											? t('scanDetectionsAboveThreshold')
											: t('scanReturnedDetections')}
									:{' '}
									<strong>
										{t('scanDetectionCount', {
											count: displayedDetections.length,
										})}
									</strong>
								</span>
							</div>
							{!singleIngredientMode &&
								confirmedDetectionIds.length === 0 &&
								(settledImageBlob ? (
									<button
										type='button'
										disabled={isScanning || editingDetectionId !== null}
										onClick={recheckAsSingleIngredient}
										className='inline-flex min-h-10 items-center gap-2 rounded-lg border border-brand/30 px-3 py-2 text-xs font-semibold text-brand hover:bg-brand/10 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
									>
										<RotateCcw className='size-3.5' />
										{t('scanRecheckAsSingleIngredient')}
									</button>
								) : (
									<div className='flex flex-wrap items-center gap-2 text-xs font-medium text-text-secondary'>
										<span>{t('scanRecheckUnavailable')}</span>
										<button
											type='button'
											onClick={() => fileInputRef.current?.click()}
											className='min-h-10 rounded-lg border border-brand/30 px-3 py-2 text-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
										>
											{t('scanUploadPhoto')}
										</button>
									</div>
								))}
							{process.env.NODE_ENV === 'development' && telemetry && Number.isFinite(telemetry.total_ms) && (
								<details
									data-testid='telemetry-strip'
									className='text-xs text-text-secondary [&>span]:block'
								>
									<summary className='cursor-pointer'>
										{t('scanModelRuntime', {
											ms: new Intl.NumberFormat(locale, {
												maximumFractionDigits: 1,
											}).format(telemetry.total_ms),
										})}
									</summary>
									<span>
										{t('scanInferenceTime', { ms: telemetry.inference_ms })}
									</span>
									<span>
										{t('scanPreprocessTime', { ms: telemetry.preprocess_ms })}
									</span>
									<span>
										{t('scanPostprocessTime', { ms: telemetry.postprocess_ms })}
									</span>
								</details>
							)}
						</div>

						{!singleIngredientMode && (
							<label className='flex items-center gap-2 text-xs text-text-secondary'>
								<input
									type='checkbox'
									checked={applyScoreThreshold}
									onChange={event =>
										setApplyScoreThreshold(event.target.checked)
									}
								/>
								{t('scanApplyModelScoreThreshold')}
							</label>
						)}

						<div className='flex flex-wrap gap-2.5'>
							{displayedDetections.map(detection => {
								const correctedName = correctionsByDetectionId[detection.id]
								const selected = confirmedDetectionIds.includes(detection.id)
								const isEditing = editingDetectionId === detection.id
								const normalizedDraft = ingredientIdentityKey(correctionDraft)
								const duplicatesSelectedName =
									isEditing &&
									normalizedDraft.length > 0 &&
									displayedDetections.some(other => {
										if (
											other.id === detection.id ||
											!confirmedDetectionIds.includes(other.id)
										)
											return false
										return (
											ingredientIdentityKey(
												correctionsByDetectionId[other.id] ?? other.name,
											) === normalizedDraft
										)
									})
								const selectedName = correctedName ?? detection.name
								const originalLabel = scanIngredientDisplay(
									locale,
									detection.name,
								)
								const yoloEvidence = correctedName
									? undefined
									: matchingYoloEvidence(detection)

								return (
									<div
										key={detection.id}
										className='w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-sm shadow-sm'
									>
										<div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
											{!singleIngredientMode &&
												displayedDetections.length === 1 &&
												!selected &&
												!confirmedDetectionIds.length &&
												onConfirmForSwap && (
													<button
														type='button'
														disabled={
															disableAdditionalConfirmations || isEditing
														}
														className='min-h-11 rounded-lg border border-border px-3 py-2 font-semibold text-text-primary hover:bg-bg-hover disabled:opacity-50'
														onClick={() => {
															m02Timing.confirm(selectedName)
															setConfirmedDetectionIds([detection.id])
															onConfirmForSwap(
																selectedName.trim().replace(/\s+/g, ' '),
															)
														}}
													>
														{t('scanConfirmForSwap', {
															ingredient: scanIngredientDisplay(
																locale,
																selectedName,
															),
														})}
													</button>
												)}
											{singleIngredientMode &&
												onConfirmAndShow &&
												!selected && (
													<button
														type='button'
														disabled={
															disableAdditionalConfirmations || isEditing
														}
														className='min-h-11 rounded-lg bg-brand px-3 py-2 font-semibold text-white disabled:opacity-50'
														onClick={() => {
															m02Timing.confirm(selectedName)
															setConfirmedDetectionIds([detection.id])
															onConfirmAndShow(
																selectedName.trim().replace(/\s+/g, ' '),
															)
														}}
													>
														{t('scanConfirmGraph', {
															ingredient: scanIngredientDisplay(
																locale,
																selectedName,
															),
														})}
													</button>
												)}
											<label className='inline-flex items-center gap-2'>
												<input
													type='checkbox'
													aria-label={t('scanUseDetection', {
														ingredient: scanIngredientDisplay(
															locale,
															selectedName,
														),
													})}
													checked={selected}
													disabled={!selected && disableAdditionalConfirmations}
													onChange={event => {
														const checked = event.target.checked
														if (checked) m02Timing.confirm(selectedName)
														if (checked)
															onConfirmedScanIngredient?.(selectedName)
														else m02Timing.unconfirm(selectedName)
														setConfirmedDetectionIds(ids =>
															checked
																? [...ids, detection.id]
																: ids.filter(id => id !== detection.id),
														)
													}}
												/>
												<span className='font-semibold text-text-primary'>
													{scanIngredientDisplay(locale, selectedName)}
												</span>
											</label>
											<span className='text-xs text-text-muted'>
												{detection.method === 'local_vision_guard'
													? t('scanVisionGuardDetection')
													: detection.id === VERIFIED_INGREDIENT_ID
														? t('scanVerifiedIngredientReview')
														: detection.method === 'grain_evidence' ||
															  detection.id === 'dry-grain-evidence'
															? t('scanDryGrain')
															: detection.method === 'yolo'
																? t('scanYoloDetection', {
																		ingredient: originalLabel,
																	})
																: t('scanModelDetection', {
																		ingredient: originalLabel,
																	})}
											</span>
											{yoloEvidence && (
												<span className='text-xs text-text-muted'>
													{t('scanYoloBoxEvidence', {
														score: yoloEvidence.confidence.toFixed(2),
													})}
												</span>
											)}
											{!correctedName &&
												detection.method === 'local_vision_guard' &&
												!yoloEvidence && (
													<span className='text-xs text-text-muted'>
														{t('scanNoYoloBoxEvidence')}
													</span>
												)}
											{detection.id !== VERIFIED_INGREDIENT_ID && (
												<span className='text-xs text-text-muted'>
													{t(
														detection.id === 'dry-grain-evidence'
															? 'scanGrainScore'
															: 'scanModelScore',
														{
															score: detection.confidence.toFixed(2),
														},
													)}
												</span>
											)}
											<Link
												href={`/explore/graph?q=${encodeURIComponent(cleanIngredientQuery(selectedName))}`}
												className='inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline'
												title={t('scanExploreIngredientGraph', {
													ingredient: scanIngredientDisplay(
														locale,
														selectedName,
													),
												})}
											>
												<Compass className='size-3' />
												<span>{t('scanExploreGraph')}</span>
											</Link>
											<button
												type='button'
												aria-expanded={isEditing}
												aria-controls={`scan-correction-${detection.id}`}
												onClick={() =>
													isEditing
														? cancelCorrection()
														: openCorrection(detection)
												}
												className='min-h-9 rounded-lg px-2 text-xs font-medium text-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
											>
												{isEditing
													? t('scanCancelCorrection')
													: correctedName
														? t('scanEditCorrection')
														: t('scanCorrectName')}
											</button>
										</div>
										{correctedName && (
											<p className='mt-1 text-xs text-text-secondary'>
												{t('scanCorrectionApplied', {
													ingredient: correctedName,
												})}
											</p>
										)}
										{isEditing && (
											<form
												id={`scan-correction-${detection.id}`}
												aria-label={t('scanCorrectionForm', {
													ingredient: originalLabel,
												})}
												onSubmit={event => applyCorrection(event, detection)}
												className='mt-2 flex flex-wrap items-end gap-2'
											>
												<div className='min-w-40 flex-1'>
													<label
														htmlFor={`scan-correction-input-${detection.id}`}
														className='mb-1 block text-xs font-medium text-text-secondary'
													>
														{t('scanCorrectionInputLabel')}
													</label>
													<input
														id={`scan-correction-input-${detection.id}`}
														aria-describedby={
															correctionError
																? `scan-correction-error-${detection.id}`
																: undefined
														}
														aria-label={t('scanCorrectionInputLabel')}
														autoComplete='off'
														maxLength={MAX_SCAN_INGREDIENT_NAME_LENGTH}
														value={correctionDraft}
														placeholder={t('scanCorrectionPlaceholder')}
														onChange={event => {
															setCorrectionDraft(event.target.value)
															setCorrectionError(null)
														}}
														className='min-h-10 w-full rounded-lg border border-border bg-bg-card px-3 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
													/>
													{correctionError && (
														<p
															id={`scan-correction-error-${detection.id}`}
															role='alert'
															className='mt-1 text-xs text-warning-vivid'
														>
															{correctionError}
														</p>
													)}
												</div>
												<div className='flex items-center gap-2'>
													<button
														type='submit'
														className='min-h-10 rounded-lg bg-brand px-3 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
													>
														{t('scanUseCorrectedName')}
													</button>
												</div>
												{duplicatesSelectedName && (
													<p
														role='status'
														className='basis-full text-xs text-text-muted'
													>
														{t('scanCorrectionDuplicate')}
													</p>
												)}
											</form>
										)}
									</div>
								)
							})}
						</div>

						{/* Model-score controls do not establish precision or recall. */}
						{!singleIngredientMode && (
							<div className='mt-2 rounded-xl border border-border-subtle bg-bg-card/70 p-3'>
								<div className='flex items-center justify-between gap-2 text-xs'>
									<label
										htmlFor='threshold-slider'
										className='flex items-center gap-1.5 font-medium text-text-secondary'
									>
										<Gauge className='size-3.5 text-brand' />
										<span>
											{t('scanMinimumModelScore')}{' '}
											<strong>{confidenceThreshold.toFixed(2)}</strong>
										</span>
									</label>
									<span className='text-[11px] text-text-muted'>
										{t('scanDetectionThreshold')}
									</span>
								</div>
								<div className='mt-2 flex items-center gap-3'>
									<span className='font-mono text-[11px] text-text-muted'>
										0.10
									</span>
									<input
										id='threshold-slider'
										type='range'
										min='0.10'
										max='0.90'
										step='0.05'
										value={confidenceThreshold}
										onChange={e =>
											handleThresholdChange(parseFloat(e.target.value))
										}
										className='h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-bg-elevated accent-brand'
									/>
									<span className='font-mono text-[11px] text-text-muted'>
										0.90
									</span>
								</div>
								<p className='mt-1.5 text-[11px] text-text-muted'>
									{t('scanModelScoreDisclaimer')}
								</p>
							</div>
						)}
					</div>
				)}
		</section>
	)
}
