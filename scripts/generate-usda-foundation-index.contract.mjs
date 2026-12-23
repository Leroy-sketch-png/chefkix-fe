import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createFoundationIndex } from './generate-usda-foundation-index.mjs'
const sourceRow = () => ({
	id: 10,
	nutrient: { id: 1003, name: 'Protein', unitName: 'g' },
	amount: 0,
})
const sourceFood = () => ({
	fdcId: 1,
	dataType: 'Foundation',
	description: ' Source form  ',
	foodNutrients: [sourceRow()],
})
const build = foods =>
	createFoundationIndex(
		Buffer.from(JSON.stringify({ FoundationFoods: foods })),
		{ archiveSha256: 'a'.repeat(64), release: 'Foundation fixture' },
	)
test('preserves forms without selected nutrients and exact source descriptions', () => {
	const d = build([
		sourceFood(),
		{ ...sourceFood(), fdcId: 2, foodNutrients: [] },
	])
	assert.equal(d.foods.length, 2)
	assert.equal(d.foods[0].description, ' Source form  ')
	assert.deepEqual(d.foods[1].nutrients, {})
	assert.equal(d.source.foodCount, 2)
	assert.equal(d.foods[0].nutrients[1003].amount, 0)
	assert.equal(d.foods[0].nutrients[1003].min, null)
})
test('retains missing, zero, negative and LOQ values independently', () => {
	for (const fields of [
		{ amount: null },
		{ amount: 0 },
		{ amount: -0.475 },
		{ amount: 0, limitOfQuantification: 0.2 },
		{ amount: 0, limitOfQuantification: 0 },
	]) {
		const result = build([
			{ ...sourceFood(), foodNutrients: [{ ...sourceRow(), ...fields }] },
		]).foods[0].nutrients[1003]
		for (const [key, value] of Object.entries(fields))
			assert.equal(result[key], value)
	}
})
test('refuses duplicate food IDs and nutrient rows instead of overwriting', () => {
	assert.throws(() => build([sourceFood(), sourceFood()]), /Duplicate FDC/)
	assert.throws(
		() =>
			build([
				{
					...sourceFood(),
					foodNutrients: [sourceRow(), { ...sourceRow(), id: 11 }],
				},
			]),
		/Duplicate/,
	)
	assert.throws(
		() => build([sourceFood(), { ...sourceFood(), fdcId: 2 }]),
		/Duplicate/,
	)
})
test('refuses malformed source namespaces, units and numeric fields', () => {
	for (const f of [
		{ ...sourceFood(), fdcId: 0 },
		{ ...sourceFood(), fdcId: '1' },
		{ ...sourceFood(), dataType: 'Branded' },
	])
		assert.throws(() => build([f]))
	for (const row of [
		{ ...sourceRow(), id: null },
		{ ...sourceRow(), amount: '0' },
		{ ...sourceRow(), dataPoints: -1 },
		{ ...sourceRow(), dataPoints: 1.2 },
		{ ...sourceRow(), nutrient: { id: 1003, name: 'Protein', unitName: '' } },
	])
		assert.throws(() => build([{ ...sourceFood(), foodNutrients: [row] }]))
})
test('requires archive provenance and derives the JSON digest from actual bytes', () => {
	const bytes = Buffer.from(JSON.stringify({ FoundationFoods: [sourceFood()] }))
	assert.throws(
		() => createFoundationIndex(bytes, { release: 'test' }),
		/Archive/,
	)
	const a = build([sourceFood()])
	const b = build([{ ...sourceFood(), description: 'changed' }])
	assert.notEqual(a.source.jsonSha256, b.source.jsonSha256)
	assert.equal(a.source.archiveSha256, 'A'.repeat(64))
})
