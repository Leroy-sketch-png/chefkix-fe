import {
	compareExactFoundationFoods,
	findExactFoundationFood,
	formatFoundationAmount,
	formatFoundationDelta,
	nutrientDisplayState,
	normalizeFoundationLabel,
	usdaMacroRows,
	usdaNutrientDelta,
	type UsdaFoundationFood,
	type UsdaFoundationNutrient,
} from '@/lib/usda-foundation'
import index from '@/features/graph-explorer/data/usdaFoundationIndex.json'

const nutrient = (
	amount: number | null,
	limitOfQuantification: number | null = null,
): UsdaFoundationNutrient => ({
	foodNutrientId: 1,
	nutrientId: 1003,
	name: 'Protein',
	unitName: 'g',
	amount,
	dataPoints: null,
	min: null,
	max: null,
	median: null,
	derivation: null,
	limitOfQuantification,
})
const food = (
	fdcId: number,
	description: string,
	value = nutrient(1),
): UsdaFoundationFood => ({
	fdcId,
	description,
	basis: '100 g',
	nutrients: { '1003': { ...value, foodNutrientId: fdcId * 10 } },
})

it('keeps all four macros and one-sided source zeroes without inventing missing amounts', () => {
	const first = { ...food(1, 'fat-only record'), nutrients: { '1004': { ...nutrient(81.5), nutrientId: 1004 } } }
	const second = food(2, 'complete record')
	second.nutrients = Object.fromEntries([[1008, 900, 'KCAL'], [1003, 0, 'G'], [1005, 0, 'G'], [1004, 100, 'G']].map(([id, amount, unit]) => [String(id), { ...nutrient(Number(amount)), nutrientId: Number(id), unitName: String(unit) }]))
	const rows = usdaMacroRows(first, second)
	expect(rows.map(row => row.key)).toEqual(['calories', 'protein', 'carbs', 'fat'])
	expect(rows[0].first).toBeUndefined()
	expect(rows[0].second?.amount).toBe(900)
	expect(rows[1].first).toBeUndefined()
	expect(rows[1].second?.amount).toBe(0)
	expect(rows[2].second?.amount).toBe(0)
	expect(first.nutrients).not.toHaveProperty('1003')
})

it('preserves different energy methods without reporting an exact difference', () => {
	const first = { ...food(1, 'general energy'), nutrients: { '1008': { ...nutrient(700), nutrientId: 1008, unitName: 'kcal' } } }
	const second = { ...food(2, 'specific Atwater energy'), nutrients: { '2048': { ...nutrient(720), nutrientId: 2048, unitName: 'KCAL' } } }
	const row = usdaMacroRows(first, second)[0]
	expect(row.first?.nutrientId).toBe(1008)
	expect(row.second?.nutrientId).toBe(2048)
	expect(usdaNutrientDelta(row.first!, row.second!)).toBeNull()
})

it('uses a common measured energy method when both source records provide it', () => {
	const first = { ...food(1, 'first'), nutrients: { '1008': { ...nutrient(700), nutrientId: 1008, unitName: 'kcal' }, '2048': { ...nutrient(710), nutrientId: 2048, unitName: 'kcal' } } }
	const second = { ...food(2, 'second'), nutrients: { '2048': { ...nutrient(720), nutrientId: 2048, unitName: 'kcal' } } }
	const row = usdaMacroRows(first, second)[0]
	expect(row.first?.amount).toBe(710)
	expect(usdaNutrientDelta(row.first!, row.second!)).toBe(10)
})

it('does not infer calories from kilojoules or calculate a difference from nonfinite values', () => {
	const first = { ...food(1, 'kilojoules only'), nutrients: { '1008': { ...nutrient(3000), nutrientId: 1008, unitName: 'kJ' } } }
	const second = { ...food(2, 'invalid amount'), nutrients: { '1008': { ...nutrient(Infinity), nutrientId: 1008, unitName: 'kcal' } } }
	const row = usdaMacroRows(first, second)[0]
	expect(row.first).toBeUndefined()
	expect(nutrientDisplayState(row.second!)).toBe('unknown')
})

it.each([Infinity, -Infinity, NaN, undefined, '1'])(
	'withholds invalid numeric amounts %s in both difference directions',
	amount => {
		const invalid = { ...nutrient(0), amount } as UsdaFoundationNutrient
		expect(nutrientDisplayState(invalid)).toBe('unknown')
		expect(formatFoundationAmount(invalid)).toBe('unknown')
		expect(formatFoundationDelta(invalid, nutrient(1))).toBeNull()
		expect(formatFoundationDelta(nutrient(1), invalid)).toBeNull()
	},
)
it.each([0, -0.2, NaN, Infinity, -Infinity, undefined])(
	'does not promote unknown or invalid LOQ %s to exact zero',
	loq => {
		const value = {
			...nutrient(0),
			limitOfQuantification: loq,
		} as UsdaFoundationNutrient
		expect(nutrientDisplayState(value)).toBe('unknown')
		expect(formatFoundationDelta(value, nutrient(1))).toBeNull()
		expect(formatFoundationDelta(nutrient(1), value)).toBeNull()
	},
)
it.each([
	[0, 0.2],
	[null, 0.2],
	[1, 0.2],
])(
	'withholds exact deltas for censored, missing or contradictory LOQ amounts %s/%s',
	(amount, loq) => {
		const value = nutrient(amount, loq)
		expect(formatFoundationDelta(value, nutrient(1))).toBeNull()
		expect(formatFoundationDelta(nutrient(1), value)).toBeNull()
	},
)
it('keeps zero, missing, negative-source and censored values distinct', () => {
	expect(nutrientDisplayState(nutrient(0))).toBe('reportedZero')
	expect(nutrientDisplayState(nutrient(null))).toBe('unknown')
	expect(nutrientDisplayState(nutrient(-0.475))).toBe('reportedNegative')
	expect(formatFoundationAmount(nutrient(-0.475))).toBe('-0.475 g')
	expect(formatFoundationDelta(nutrient(-0.475), nutrient(1))).toBeNull()
	expect(nutrientDisplayState(nutrient(0, 0.2))).toBe('loq')
	expect(formatFoundationAmount(nutrient(0, 0.2))).toBe('< 0.2 g')
	expect(formatFoundationAmount(nutrient(null), 'Không xác định')).toBe(
		'Không xác định',
	)
})
it.each([
	[1, 2, '+1'],
	[2, 1, '-1'],
	[0, 0, '0'],
	[1, 1.000001, '0'],
	[1.000001, 1, '0'],
	[0, 0.0001, '+0.0001'],
])(
	'formats finite exact differences without signed zero %s to %s',
	(a, b, expected) => {
		expect(formatFoundationDelta(nutrient(a), nutrient(b))).toBe(expected)
	},
)
it('refuses cross-unit, cross-nutrient, blank units and invalid source row identities', () => {
	expect(
		formatFoundationDelta(nutrient(1), { ...nutrient(1), unitName: 'mg' }),
	).toBeNull()
	expect(
		formatFoundationDelta(nutrient(1), { ...nutrient(1), nutrientId: 1004 }),
	).toBeNull()
	expect(
		formatFoundationDelta(
			{ ...nutrient(1), unitName: '' },
			{ ...nutrient(1), unitName: '' },
		),
	).toBeNull()
	for (const change of [
		{ foodNutrientId: NaN },
		{ foodNutrientId: 0 },
		{ nutrientId: 1004 },
		{ unitName: '' },
	]) {
		const invalid = food(1, 'a')
		Object.assign(invalid.nutrients['1003'], change)
		expect(
			compareExactFoundationFoods([invalid, food(2, 'b')], 'a', 'b'),
		).toBeNull()
	}
})
it('rejects duplicate or invalid FDC IDs even when descriptions differ', () => {
	expect(
		findExactFoundationFood([food(1, 'a'), food(1, 'b')], 'a'),
	).toBeUndefined()
	for (const id of [0, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
		expect(findExactFoundationFood([food(id, 'a')], 'a')).toBeUndefined()
})
it('keeps all pinned forms and tests every ordered unambiguous source-form pair', () => {
	const foods = index.foods as UsdaFoundationFood[]
	const groups = new Map<string, UsdaFoundationFood[]>()
	for (const f of foods) {
		const key = normalizeFoundationLabel(f.description)
		groups.set(key, [...(groups.get(key) || []), f])
	}
	const unique = foods.filter(
		f => groups.get(normalizeFoundationLabel(f.description))!.length === 1,
	)
	for (const f of foods)
		expect(findExactFoundationFood(foods, f.description)?.fdcId).toBe(
			groups.get(normalizeFoundationLabel(f.description))!.length === 1
				? f.fdcId
				: undefined,
		)
	let pairs = 0,
		negative = 0,
		zero = 0,
		empty = 0
	const failures: string[] = []
	for (const f of foods) {
		if (!Object.keys(f.nutrients).length) empty++
		for (const n of Object.values(f.nutrients)) {
			if (n.amount === 0) zero++
			if (n.amount !== null && n.amount < 0) {
				negative++
				if (formatFoundationAmount(n) !== `${n.amount} ${n.unitName}`)
					failures.push(`negative ${f.fdcId}`)
			}
		}
	}
	for (const first of unique)
		for (const second of unique) {
			pairs++
			const pair = compareExactFoundationFoods(
				first === second ? [first] : [first, second],
				first.description,
				second.description,
			)
			const expected = Object.entries(first.nutrients).filter(
				([id, n]) =>
					second.nutrients[id] && second.nutrients[id].unitName === n.unitName,
			)
			if (first === second || expected.length === 0) {
				if (pair !== null)
					failures.push(`unexpected ${first.fdcId}/${second.fdcId}`)
				continue
			}
			if (!pair || pair.rows.length !== expected.length) {
				failures.push(`missing ${first.fdcId}/${second.fdcId}`)
				continue
			}
			for (const [id, n] of expected) {
				const m = second.nutrients[id]
				const actual = formatFoundationDelta(n, m)
				const eligible =
					n.amount !== null &&
					m.amount !== null &&
					n.amount >= 0 &&
					m.amount >= 0 &&
					n.limitOfQuantification === null &&
					m.limitOfQuantification === null
				const rounded = eligible
					? Number((m.amount! - n.amount!).toFixed(4))
					: null
				const delta =
					rounded === null ? null : `${rounded > 0 ? '+' : ''}${rounded}`
				if (actual !== delta)
					failures.push(`delta ${first.fdcId}/${second.fdcId}/${id}`)
			}
		}
	expect(foods).toHaveLength(424)
	expect(empty).toBe(8)
	expect(zero).toBe(171)
	expect(negative).toBe(10)
	expect(pairs).toBe(unique.length ** 2)
	expect(pairs).toBeGreaterThan(170000)
	expect(failures.slice(0, 20)).toEqual([])
}, 60000)
