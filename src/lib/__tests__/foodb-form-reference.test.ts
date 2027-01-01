import catalog from '@/features/graph-explorer/data/foodbFormReferences.json'
import evidence from '../../../../chefkix-monolith/culinary/src/main/resources/knowledge/foodb-form-evidence-v1.json'
import {
	foodbFormChoices,
	sharedFoodbFormCompounds,
	validateFoodbFormEvidence,
} from '../foodb-form-reference'

const response = (id: string) => ({
	...evidence,
	catalogSha256: catalog.catalogSha256,
	form: evidence.forms.find(row => row.formId === id),
})

it('uses the native food title to establish form instead of the coarse preparation metadata', () => {
	const raw = foodbFormChoices('raw coconut milk')
	expect(raw.length).toBeGreaterThan(0)
	expect(raw.every(row => /\braw\b/.test(row.originalName))).toBe(true)
	expect(raw.some(row => /canned|Beverages/.test(row.originalName))).toBe(false)
	expect(foodbFormChoices('raw almond milk')).toEqual([])
	expect(
		foodbFormChoices('all-purpose flour').every(row =>
			/all-purpose/.test(row.originalName),
		),
	).toBe(true)
})

it('retains exact forms, rejects mixtures and keeps unavailable forms visible', () => {
	expect(
		foodbFormChoices('garlic powder').some(row => row.status === 'available'),
	).toBe(true)
	expect(
		foodbFormChoices('rice noodles, cooked').every(row =>
			/cooked/.test(row.originalName),
		),
	).toBe(true)
	expect(foodbFormChoices('milk + vinegar')).toEqual([])
	expect(foodbFormChoices('Thai basil')).toEqual([])
	expect(
		foodbFormChoices('white pepper').some(
			row => row.status === 'excluded_by_export_policy',
		),
	).toBe(true)
})

it('validates every real form with its source provenance and positive row support', () => {
	for (const row of catalog.forms) {
		const form = validateFoodbFormEvidence(response(row.formId), row.formId)
		expect(form.status === 'available').toBe(form.compounds.length > 0)
	}
})

it('rejects changed source pins, changed form identity, duplicate compounds and zero supports', () => {
	const selected = catalog.forms.find(row => row.status === 'available')!
	const original = response(selected.formId)
	const changed = (mutate: (data: typeof original) => void) => {
		const clone = JSON.parse(JSON.stringify(original)) as typeof original
		mutate(clone)
		expect(() => validateFoodbFormEvidence(clone, selected.formId)).toThrow()
	}
	changed(data => {
		data.contentSha256 = 'wrong'
	})
	changed(data => {
		data.catalogSha256 = 'wrong'
	})
	changed(data => {
		data.form!.originalName = 'Whole parent food'
	})
	changed(data => {
		data.form!.compounds.push(data.form!.compounds[0])
	})
	changed(data => {
		data.form!.compounds[0].positiveRowSupport = 0
	})
	changed(data => {
		data.form!.compounds[0].sourceRowSamples = []
	})
})

it('compares compound IDs only after both exact forms have positive evidence', () => {
	const choices = catalog.forms
		.filter(row => row.status === 'available')
		.slice(0, 2)
	const [first, second] = choices.map(row =>
		validateFoodbFormEvidence(response(row.formId), row.formId),
	)
	const shared = sharedFoodbFormCompounds(first, second)!
	expect(
		shared.every(row =>
			second.compounds.some(
				other => other.id === row.id && other.name === row.name,
			),
		),
	).toBe(true)
	expect(
		sharedFoodbFormCompounds(first, {
			...second,
			status: 'excluded_by_export_policy',
			compounds: [],
		}),
	).toBeNull()
})
