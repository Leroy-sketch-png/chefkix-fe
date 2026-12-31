import catalog from '@/features/graph-explorer/data/foodbFormReferences.json'
import {
	parseIngredientReference,
	sourceHasQualifiers,
} from './ingredient-reference'

export type FoodbFormDescriptor = {
	formId: string
	parentFoodId: string
	parentFoodName: string
	parentFoodExport: boolean
	originalName: string
	part: string | null
	preparation: string | null
	ingredients: string[]
	status: string
	quality: Record<string, number>
}
export type FoodbFormEvidence = FoodbFormDescriptor & {
	compounds: Array<{
		id: string
		name: string
		positiveRowSupport: number
		sourceRowSamples: number[]
	}>
}
const forms = catalog.forms as FoodbFormDescriptor[]

export function foodbFormChoices(label: string) {
	const parsed = parseIngredientReference(label)
	if (parsed.components.length) return []
	return forms.filter(
		form =>
			form.ingredients.includes(parsed.name) &&
			sourceHasQualifiers(form.originalName, parsed.qualifiers),
	)
}

function record(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function validateFoodbFormEvidence(
	value: unknown,
	formId: string,
): FoodbFormEvidence {
	const expected = forms.find(form => form.formId === formId)
	if (
		!expected ||
		!record(value) ||
		value.schema !== catalog.schema ||
		value.catalogSha256 !== catalog.catalogSha256 ||
		value.contentSha256 !== catalog.contentSha256 ||
		value.archiveSha256 !== catalog.archiveSha256 ||
		value.sourceRelease !== catalog.sourceRelease ||
		!record(value.form)
	)
		throw new Error('Unverified food form source')
	const form = value.form
	for (const key of [
		'formId',
		'parentFoodId',
		'parentFoodName',
		'parentFoodExport',
		'originalName',
		'part',
		'preparation',
		'status',
	] as const) {
		if (form[key] !== expected[key])
			throw new Error('Food form identity changed')
	}
	if (
		JSON.stringify(form.ingredients) !== JSON.stringify(expected.ingredients) ||
		!record(form.quality) ||
		Object.keys(form.quality).length !== Object.keys(expected.quality).length ||
		Object.entries(expected.quality).some(
			([key, count]) =>
				form.quality &&
				(form.quality as Record<string, unknown>)[key] !== count,
		) ||
		!Array.isArray(form.compounds)
	)
		throw new Error('Food form evidence changed')
	const ids = new Set<string>()
	let support = 0
	for (const compound of form.compounds) {
		if (
			!record(compound) ||
			typeof compound.id !== 'string' ||
			!/^foodb:1\.0:compound-id:[1-9]\d*$/.test(compound.id) ||
			ids.has(compound.id) ||
			typeof compound.name !== 'string' ||
			!compound.name.trim() ||
			!Number.isSafeInteger(compound.positiveRowSupport) ||
			(compound.positiveRowSupport as number) <= 0 ||
			!Array.isArray(compound.sourceRowSamples) ||
			!compound.sourceRowSamples.length ||
			compound.sourceRowSamples.length > 3 ||
			compound.sourceRowSamples.some(
				row => !Number.isSafeInteger(row) || row <= 0,
			)
		) {
			throw new Error('Invalid positive compound evidence')
		}
		ids.add(compound.id)
		support += compound.positiveRowSupport as number
	}
	if (
		support !== (expected.quality.positiveExportRows ?? 0) ||
		(expected.status === 'available') !== ids.size > 0 ||
		(ids.size > 0 && !expected.parentFoodExport)
	)
		throw new Error('Contradictory food form evidence')
	return form as FoodbFormEvidence
}

export function sharedFoodbFormCompounds(
	first: FoodbFormEvidence,
	second: FoodbFormEvidence,
) {
	if (first.status !== 'available' || second.status !== 'available') return null
	const other = new Map(
		second.compounds.map(compound => [compound.id, compound.name]),
	)
	return first.compounds.filter(
		compound => other.get(compound.id) === compound.name,
	)
}
