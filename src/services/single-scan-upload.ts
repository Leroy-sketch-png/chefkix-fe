// Read only a bounded JPEG header. Leave unknown layouts to the original path.
function canResize(header: DataView) {
	if (header.getUint16(0) !== 0xffd8) return false
	for (let i = 2; i + 9 < header.byteLength; ) {
		const marker = header.getUint16(i)
		const size = header.getUint16(i + 2)
		if (size < 2 || marker === 0xffda || marker < 0xff00) return false
		if (marker === 0xffc0 || marker === 0xffc2) {
			const h = header.getUint16(i + 5)
			const w = header.getUint16(i + 7)
			return Math.max(w, h) > 1600 && Math.min(w, h) >= 640 && w * h <= 16000000
		}
		i += 2 + size
	}
	return false
}

export async function singleScanUpload(
	image: Blob,
	signal?: AbortSignal,
): Promise<Blob> {
	if (
		image.type !== 'image/jpeg' ||
		image.size < 1048576 ||
		image.size > 10 * 1048576 ||
		typeof createImageBitmap !== 'function' ||
		signal?.aborted
	)
		return image
	let bitmap: ImageBitmap | undefined
	try {
		const header = new DataView(await image.slice(0, 131072).arrayBuffer())
		if (!canResize(header) || signal?.aborted) return image
		bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' })
		const scale = 1600 / Math.max(bitmap.width, bitmap.height)
		if (
			scale >= 1 ||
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
			jpeg.size < image.size
			? jpeg
			: image
	} catch {
		return image
	} finally {
		bitmap?.close()
	}
}
