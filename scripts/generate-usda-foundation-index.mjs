#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const [, , inputPath, outputPath, archiveSha256Arg, jsonSha256Arg] =
	process.argv
if (!inputPath || !outputPath) {
	console.error(
		'Usage: node scripts/generate-usda-foundation-index.mjs <fdc-json> <index-json> [archive-sha256] [json-sha256]',
	)
	process.exit(2)
}

const nutrientIds = [1003, 1004, 1005, 1008, 1089, 1093]
const sourceBytes = await readFile(inputPath)
const source = JSON.parse(sourceBytes)
const records = Array.isArray(source)
	? source
	: (source.FoundationFoods ?? source.foods ?? source.Foods ?? [])

const numberOrNull = value =>
	typeof value === 'number' && Number.isFinite(value) ? value : null

const rowsFor = record => {
	const rows = record.foodNutrients ?? record.nutrients ?? []
	return rows.reduce((result, row) => {
		const nutrientId = Number(row.nutrientId ?? row.nutrient?.id)
		if (!nutrientIds.includes(nutrientId)) return result
		result[String(nutrientId)] = {
			foodNutrientId: Number(row.foodNutrientId ?? row.id),
			nutrientId,
			name: String(row.nutrientName ?? row.nutrient?.name ?? ''),
			unitName: String(row.unitName ?? row.nutrient?.unitName ?? ''),
			amount: numberOrNull(row.amount),
			dataPoints: numberOrNull(row.dataPoints),
			min: numberOrNull(row.min),
			max: numberOrNull(row.max),
			median: numberOrNull(row.median),
			derivation:
				row.foodNutrientDerivation?.description ??
				row.derivation?.description ??
				(typeof row.derivation === 'string' ? row.derivation : null),
			limitOfQuantification: numberOrNull(row.limitOfQuantification),
		}
		return result
	}, {})
}

const foods = records
	.filter(record => Number.isInteger(Number(record.fdcId ?? record.id)))
	.map(record => ({
		fdcId: Number(record.fdcId ?? record.id),
		description: String(record.description ?? record.name ?? '').trim(),
		basis: '100 g',
		nutrients: rowsFor(record),
	}))
	.filter(food => food.description && Object.keys(food.nutrients).length > 0)
	.sort((a, b) => a.fdcId - b.fdcId)

const computedJsonSha256 = createHash('sha256')
	.update(sourceBytes)
	.digest('hex')
	.toUpperCase()
const archiveSha256 = archiveSha256Arg?.toUpperCase() ?? computedJsonSha256
const jsonSha256 = jsonSha256Arg?.toUpperCase() ?? computedJsonSha256
const output = {
	source: {
		url: 'https://fdc.nal.usda.gov/download-datasets/',
		release: 'input-pinned-by-caller',
		archiveSha256,
		jsonSha256,
		foodCount: foods.length,
		nutrientIds,
		basis: '100 g',
		loqPolicy:
			'amount 0 with a limitOfQuantification remains < threshold; missing amount remains unknown',
	},
	foods,
}

await writeFile(outputPath, `${JSON.stringify(output, null, '\t')}\n`, 'utf8')
console.log(
	`wrote ${foods.length} foods / ${foods.reduce((n, food) => n + Object.keys(food.nutrients).length, 0)} nutrient rows`,
)
