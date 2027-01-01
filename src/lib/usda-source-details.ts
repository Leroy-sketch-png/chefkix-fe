import manifest from '@/features/graph-explorer/data/usdaSourceDetailsManifest.json'

export type SourceNutrientDetail = {
	id: number
	nutrient: { id: number; name: string; unitName: string }
	amount?: number | null
	limitOfQuantification?: number
}
export type SourceFoodDetail = {
	fdcId: number
	description: string
	basis: '100 g' | '100 ml' | 'unknown'
	source: {
		archiveSha256: string
		recordSha256: string
		url: string
		dataType: string
	}
	foodNutrients: SourceNutrientDetail[]
	foodPortions: Array<{
		id: number
		amount?: number | null
		gramWeight?: number | null
		modifier?: string
		portionDescription?: string
		measureUnit?: { name?: string; abbreviation?: string }
	}>
}

export async function decodeUsdaSourceDetails(
	bytes: ArrayBuffer,
): Promise<SourceFoodDetail[]> {
	const digest = await crypto.subtle.digest('SHA-256', bytes)
	const sha = Array.from(new Uint8Array(digest), value =>
		value.toString(16).padStart(2, '0'),
	).join('')
	if (sha !== manifest.sha256)
		throw new Error('Source detail checksum mismatch')
	const value = JSON.parse(new TextDecoder().decode(bytes)) as {
		schema: string
		foods: SourceFoodDetail[]
	}
	if (
		value.schema !== manifest.schema ||
		value.foods.length !== manifest.foodCount
	)
		throw new Error('Source detail scope mismatch')
	return value.foods
}

let pending: Promise<SourceFoodDetail[]> | undefined
export async function getUsdaSourceDetail(fdcId: number) {
	if (!manifest.records.some(record => record.fdcId === fdcId))
		throw new Error('Food outside reviewed detail scope')
	if (!pending)
		pending = fetch(manifest.url)
			.then(async response => {
				if (!response.ok) throw new Error('Source details unavailable')
				return decodeUsdaSourceDetails(await response.arrayBuffer())
			})
			.catch(error => {
				pending = undefined
				throw error
			})
	const foods = await pending
	const expected = manifest.records.find(record => record.fdcId === fdcId)!
	const food = foods.find(row => row.fdcId === fdcId)
	if (
		!food ||
		food.source.archiveSha256 !== expected.source.archiveSha256 ||
		food.source.recordSha256 !== expected.source.recordSha256
	)
		throw new Error('Food source metadata mismatch')
	return food
}
