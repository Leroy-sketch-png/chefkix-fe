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

	it('reads bounded extra metadata only for oversized JPEGs', async () => {
		const source = new Blob([new Uint8Array(11 * 1048576)], {
			type: 'image/jpeg',
		})
		const bytes = new Uint8Array(3 * 60004 + 16)
		const view = new DataView(bytes.buffer)
		view.setUint16(0, 0xffd8)
		let offset = 2
		for (const marker of [0xffe1, 0xffed, 0xffe2]) {
			view.setUint16(offset, marker)
			view.setUint16(offset + 2, 60002)
			offset += 60004
		}
		bytes.set([255, 192, 0, 17, 8, 13, 211, 13, 211, 3], offset)
		const slice = jest
			.spyOn(source, 'slice')
			.mockImplementation(
				(_start, end) =>
					({ arrayBuffer: async () => bytes.buffer.slice(0, end) }) as Blob,
			)
		decode.mockResolvedValue({ width: 3539, height: 3539, close })
		jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
			drawImage: jest.fn(),
		} as unknown as CanvasRenderingContext2D)
		const output = new Blob(['jpeg'], { type: 'image/jpeg' })
		jest
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementation(cb => cb(output))
		expect(await singleScanUpload(source)).toBe(output)
		expect(slice.mock.calls).toEqual([
			[0, 131072],
			[0, 524288],
		])
		expect(decode).toHaveBeenCalledWith(source, {
			imageOrientation: 'from-image',
		})
	})
	it('does not decode metadata beyond the bounded header or malformed segments', async () => {
		const source = new Blob([new Uint8Array(11 * 1048576)], {
			type: 'image/jpeg',
		})
		const bytes = new Uint8Array(9 * 60004 + 2)
		const view = new DataView(bytes.buffer)
		view.setUint16(0, 0xffd8)
		for (let offset = 2; offset + 4 <= bytes.length; offset += 60004) {
			view.setUint16(offset, 0xffe1)
			view.setUint16(offset + 2, 60002)
		}
		const slice = jest
			.spyOn(source, 'slice')
			.mockImplementation(
				(_start, end) =>
					({ arrayBuffer: async () => bytes.buffer.slice(0, end) }) as Blob,
			)
		expect(await singleScanUpload(source)).toBe(source)
		expect(slice).toHaveBeenCalledTimes(2)
		expect(decode).not.toHaveBeenCalled()
		view.setUint16(4, 1)
		slice.mockClear()
		expect(await singleScanUpload(source)).toBe(source)
		expect(slice).toHaveBeenCalledTimes(1)
		expect(decode).not.toHaveBeenCalled()
	})
})
