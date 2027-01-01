/** @jest-environment node */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webcrypto } from 'node:crypto'
import { TextDecoder } from 'node:util'
import {
	decodeUsdaSourceDetails,
	getUsdaSourceDetail,
} from '../usda-source-details'

Object.defineProperty(globalThis, 'crypto', {
	value: webcrypto,
	configurable: true,
})
Object.defineProperty(globalThis, 'TextDecoder', {
	value: TextDecoder,
	configurable: true,
})
const payload = () =>
	Uint8Array.from(
		readFileSync(
			resolve(process.cwd(), 'public/data/usda-source-details-v1.json'),
		),
	).buffer

it('verifies complete source bytes and exposes all 9485 nutrient rows and 289 portions', async () => {
	const foods = await decodeUsdaSourceDetails(payload())
	expect(foods).toHaveLength(136)
	expect(foods.reduce((n, f) => n + f.foodNutrients.length, 0)).toBe(9485)
	expect(foods.reduce((n, f) => n + f.foodPortions.length, 0)).toBe(289)
	const flax = foods.find(f => f.fdcId === 169414)!
	expect(flax.foodPortions.find(p => p.id === 84818)?.gramWeight).toBe(7)
	expect(flax.foodPortions.find(p => p.id === 84816)?.gramWeight).toBe(10.3)
	expect(foods.find(f => f.fdcId === 2422263)?.basis).toBe('100 ml')
})

it('rejects tampered source data before displaying any nutrient', async () => {
	const bytes = new Uint8Array(payload())
	bytes[0] = 32
	await expect(decodeUsdaSourceDetails(bytes.buffer)).rejects.toThrow(
		'checksum',
	)
})

it('rejects IDs outside the reviewed source scope before requesting data', async () => {
	await expect(getUsdaSourceDetail(123)).rejects.toThrow('outside reviewed')
})
