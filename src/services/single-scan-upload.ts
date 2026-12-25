export const MAX_SCAN_UPLOAD_BYTES = 10 * 1048576
const MAX_JPEG_SOURCE_BYTES = 20 * 1048576
const MAX_JPEG_PIXELS = 16000000
const MAX_NATIVE_SOURCE_PIXELS = 24000000
const MAX_NATIVE_BITMAP_PIXELS = 6400000
const JPEG_HEADER_BYTES = 131072
const MAX_JPEG_HEADER_BYTES = 524288

// Read only a bounded JPEG header before asking the browser to decode it.
function resizePlan(header: DataView): 'canvas' | 'native' | 'more' | null {
	if (header.byteLength < 2 || header.getUint16(0) !== 0xffd8) return null
	for (let i = 2; i < header.byteLength; ) {
		if (i + 4 > header.byteLength) return 'more'
		const marker = header.getUint16(i)
		const size = header.getUint16(i + 2)
		if (size < 2 || marker === 0xffda || marker < 0xff01) return null
		if (marker === 0xffc0 || marker === 0xffc2) {
			if (size < 8) return null
			if (i + 9 > header.byteLength) return 'more'
			const h = header.getUint16(i + 5)
			const w = header.getUint16(i + 7)
			const longest = Math.max(w, h)
			const shortest = Math.min(w, h)
			if (longest <= 1600 || shortest < 640) return null
			if (w * h <= MAX_JPEG_PIXELS) return 'canvas'
			// A bounded aspect ratio also bounds the native resize when EXIF swaps axes.
			if (w * h <= MAX_NATIVE_SOURCE_PIXELS && longest / shortest <= 2.5)
				return 'native'
			return null
		}
		if (i + 2 + size > header.byteLength) return 'more'
		i += 2 + size
	}
	return 'more'
}

export async function singleScanUpload(
	image: Blob,
	signal?: AbortSignal,
): Promise<Blob> {
	if (
		image.type !== 'image/jpeg' ||
		image.size < 1048576 ||
		image.size > MAX_JPEG_SOURCE_BYTES ||
		typeof createImageBitmap !== 'function' ||
		signal?.aborted
	)
		return image
	let bitmap: ImageBitmap | undefined
	try {
		const header = new DataView(
			await image.slice(0, JPEG_HEADER_BYTES).arrayBuffer(),
		)
		let plan = resizePlan(header)
		// Large phone JPEGs can place several metadata segments before SOF.
		if (
			plan === 'more' &&
			image.size > MAX_SCAN_UPLOAD_BYTES &&
			!signal?.aborted
		) {
			plan = resizePlan(
				new DataView(await image.slice(0, MAX_JPEG_HEADER_BYTES).arrayBuffer()),
			)
		}
		if (!plan || plan === 'more' || signal?.aborted) return image
		bitmap = await createImageBitmap(image, {
			imageOrientation: 'from-image',
			...(plan === 'native' && {
				resizeWidth: 1600,
				resizeQuality: 'high' as const,
			}),
		})
		const pixels = bitmap.width * bitmap.height
		if (
			pixels >
				(plan === 'native' ? MAX_NATIVE_BITMAP_PIXELS : MAX_JPEG_PIXELS) ||
			(plan === 'native' && Math.max(bitmap.width, bitmap.height) > 4000)
		)
			return image
		const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
		if (
			(plan === 'canvas' && scale >= 1) ||
			signal?.aborted ||
			Math.min(bitmap.width, bitmap.height) * scale < 640
		)
			return image
		const canvas = document.createElement('canvas')
		canvas.width = Math.round(bitmap.width * scale)
		canvas.height = Math.round(bitmap.height * scale)
		const ctx = canvas.getContext('2d')
		if (!ctx) return image
		ctx.imageSmoothingQuality = 'high'
		ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
		const jpeg = await new Promise<Blob | null>(resolve =>
			canvas.toBlob(resolve, 'image/jpeg', 0.92),
		)
		return jpeg?.type === 'image/jpeg' &&
			jpeg.size > 0 &&
			jpeg.size < image.size &&
			jpeg.size <= MAX_SCAN_UPLOAD_BYTES
			? jpeg
			: image
	} catch {
		return image
	} finally {
		bitmap?.close()
	}
}
