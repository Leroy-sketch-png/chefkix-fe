#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const nutrientIds = [1003, 1004, 1005, 1008, 1089, 1093]
const digest = bytes =>
	createHash('sha256').update(bytes).digest('hex').toUpperCase()
const positiveId = value => Number.isSafeInteger(value) && value > 0
const record = value =>
	value !== null && typeof value === 'object' && !Array.isArray(value)
const nullableNumber = (value, field) => {
	if (value === null || value === undefined) return null
	if (typeof value !== 'number' || !Number.isFinite(value))
		throw new Error(`Invalid ${field}`)
	return value
}

/** Preserve source identities and missing fields. Never invent an archive pin. */
export function createFoundationIndex(sourceBytes, { archiveSha256, release }) {
	if (!/^[A-Fa-f0-9]{64}$/.test(archiveSha256 ?? '') || !release?.trim())
		throw new Error('Archive SHA-256 and source release are required')
	const source = JSON.parse(sourceBytes)
	if (
		!record(source) ||
		!Array.isArray(source.FoundationFoods) ||
		!source.FoundationFoods.length
	)
		throw new Error('Expected a nonempty FoundationFoods source')
	const foodIds = new Set(),
		rowIds = new Set()
	const foods = source.FoundationFoods.map(food => {
		if (
			!record(food) ||
			food.dataType !== 'Foundation' ||
			!positiveId(food.fdcId) ||
			typeof food.description !== 'string' ||
			!food.description.trim() ||
			!Array.isArray(food.foodNutrients)
		)
			throw new Error('Invalid Foundation food record')
		if (foodIds.has(food.fdcId)) throw new Error('Duplicate FDC food ID')
		foodIds.add(food.fdcId)
		const nutrients = {}
		for (const row of food.foodNutrients) {
			if (!record(row) || !record(row.nutrient) || !positiveId(row.nutrient.id))
				throw new Error('Invalid nutrient identity')
			const nutrientId = row.nutrient.id
			if (!nutrientIds.includes(nutrientId)) continue
			if (!positiveId(row.id) || rowIds.has(row.id) || nutrients[nutrientId])
				throw new Error('Duplicate or invalid source nutrient row')
			if (
				typeof row.nutrient.name !== 'string' ||
				!row.nutrient.name.trim() ||
				typeof row.nutrient.unitName !== 'string' ||
				!row.nutrient.unitName.trim()
			)
				throw new Error('Missing nutrient name or unit')
			rowIds.add(row.id)
			const dataPoints = nullableNumber(row.dataPoints, 'dataPoints')
			if (
				dataPoints !== null &&
				(!Number.isSafeInteger(dataPoints) || dataPoints < 0)
			)
				throw new Error('Invalid sample count')
			const derivation = row.foodNutrientDerivation?.description ?? null
			if (derivation !== null && typeof derivation !== 'string')
				throw new Error('Invalid derivation')
			nutrients[String(nutrientId)] = {
				foodNutrientId: row.id,
				nutrientId,
				name: row.nutrient.name,
				unitName: row.nutrient.unitName,
				amount: nullableNumber(row.amount, 'amount'),
				dataPoints,
				min: nullableNumber(row.min, 'min'),
				max: nullableNumber(row.max, 'max'),
				median: nullableNumber(row.median, 'median'),
				derivation,
				limitOfQuantification: nullableNumber(
					row.limitOfQuantification,
					'limitOfQuantification',
				),
			}
		}
		// Empty selected profiles are still real source foods, not missing identities.
		return {
			fdcId: food.fdcId,
			description: food.description,
			basis: '100 g',
			nutrients,
		}
	}).sort((a, b) => a.fdcId - b.fdcId)
	return {
		source: {
			url: 'https://fdc.nal.usda.gov/download-datasets/',
			release,
			archiveSha256: archiveSha256.toUpperCase(),
			jsonSha256: digest(sourceBytes),
			foodCount: foods.length,
			nutrientIds,
			basis: '100 g',
			loqPolicy:
				'Preserve source limitOfQuantification when present; absent source fields remain null.',
		},
		foods,
	}
}

async function main() {
	const [inputPath, outputPath, archivePath, labelsPath] = process.argv.slice(2)
	if (!inputPath || !outputPath || !archivePath)
		throw new Error(
			'Usage: node scripts/generate-usda-foundation-index.mjs <Foundation-json> <index-json> <source-zip> [labels-json]',
		)
	const match = basename(inputPath).match(
		/^FoodData_Central_foundation_food_json_(\d{4}-\d{2}-\d{2})\.json$/,
	)
	if (!match)
		throw new Error('Source filename must identify the Foundation release date')
	if (
		[inputPath, archivePath].some(p => resolve(p) === resolve(outputPath)) ||
		(labelsPath &&
			[inputPath, archivePath, outputPath].some(
				p => resolve(p) === resolve(labelsPath),
			))
	)
		throw new Error('Output paths must not overwrite an input or each other')
	const [sourceBytes, archiveBytes] = await Promise.all([
		readFile(inputPath),
		readFile(archivePath),
	])
	if (archiveBytes.length < 4 || archiveBytes.readUInt32LE(0) !== 0x04034b50)
		throw new Error('Expected the source ZIP archive')
	const index = createFoundationIndex(sourceBytes, {
		archiveSha256: digest(archiveBytes),
		release: `Foundation Foods JSON ${match[1]}`,
	})
	await writeFile(outputPath, JSON.stringify(index, null, '\t') + '\n', 'utf8')
	if (labelsPath)
		await writeFile(
			labelsPath,
			JSON.stringify(
				index.foods.map(({ fdcId, description }) => ({ fdcId, description })),
				null,
				'\t',
			) + '\n',
			'utf8',
		)
	console.log(
		`wrote ${index.foods.length} foods / ${index.foods.reduce((n, f) => n + Object.keys(f.nutrients).length, 0)} nutrient rows`,
	)
}
if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
	main().catch(error => {
		console.error(error.message)
		process.exitCode = 1
	})
