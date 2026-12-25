import { singleScanUpload } from '../single-scan-upload'

describe('single ingredient upload', () => {
	const original = globalThis.createImageBitmap
	const photo = new Blob([new Uint8Array(1100000)], { type: 'image/jpeg' })
	const header = new Uint8Array([
		255, 216, 255, 192, 0, 17, 8, 8, 0, 12, 0, 3, 0,
	])
	const close = jest.fn()
	const decode = jest.fn()
	beforeEach(() => {
		globalThis.createImageBitmap = decode.mockResolvedValue({
			width: 2048,
			height: 3072,
			close,
		})
		jest
			.spyOn(photo, 'slice')
			.mockReturnValue({ arrayBuffer: async () => header.buffer } as Blob)
	})
	afterEach(() => {
		globalThis.createImageBitmap = original
		jest.restoreAllMocks()
		jest.clearAllMocks()
	})
	it('uses oriented dimensions and returns only smaller JPEGs', async () => {
		const drawImage = jest.fn()
		jest
			.spyOn(HTMLCanvasElement.prototype, 'getContext')
			.mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
		const output = new Blob(['jpeg'], { type: 'image/jpeg' })
		jest
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementationOnce(cb => cb(output))
			.mockImplementationOnce(cb => cb(null))
		expect(await singleScanUpload(photo)).toBe(output)
		expect(decode).toHaveBeenCalledWith(photo, {
			imageOrientation: 'from-image',
		})
		expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1067, 1600)
		expect(await singleScanUpload(photo)).toBe(photo)
		expect(close).toHaveBeenCalledTimes(2)
	})
	it('does not upscale or decode small, cancelled or malformed inputs', async () => {
		const small = new Blob(['tiny'], { type: 'image/jpeg' })
		expect(await singleScanUpload(small)).toBe(small)
		const c = new AbortController()
		c.abort()
		expect(await singleScanUpload(photo, c.signal)).toBe(photo)
		jest.mocked(photo.slice).mockReturnValueOnce({
			arrayBuffer: async () => new ArrayBuffer(4),
		} as Blob)
		expect(await singleScanUpload(photo)).toBe(photo)
		expect(decode).not.toHaveBeenCalled()
		decode
			.mockResolvedValueOnce({ width: 800, height: 600, close })
			.mockRejectedValueOnce(new Error('unsupported'))
		expect(await singleScanUpload(photo)).toBe(photo)
		expect(await singleScanUpload(photo)).toBe(photo)
	})
	it('requests bounded native resizing for a large phone JPEG', async () => {
		const dimensions = new Uint8Array([
			255,
			216,
			255,
			192,
			0,
			17,
			8,
			3753 >> 8,
			3753 & 255,
			5646 >> 8,
			5646 & 255,
			3,
		])
		jest
			.mocked(photo.slice)
			.mockReturnValue({ arrayBuffer: async () => dimensions.buffer } as Blob)
		decode.mockResolvedValue({ width: 1600, height: 1064, close })
		jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
			drawImage: jest.fn(),
		} as unknown as CanvasRenderingContext2D)
		const output = new Blob(['jpeg'], { type: 'image/jpeg' })
		jest
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementation(cb => cb(output))
		expect(await singleScanUpload(photo)).toBe(output)
		expect(decode).toHaveBeenCalledWith(photo, {
			imageOrientation: 'from-image',
			resizeWidth: 1600,
			resizeQuality: 'high',
		})
		decode.mockResolvedValue({ width: 5646, height: 3753, close })
		expect(await singleScanUpload(photo)).toBe(photo)
		expect(close).toHaveBeenCalledTimes(2)
	})
})
