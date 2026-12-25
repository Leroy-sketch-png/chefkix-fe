import { processNotice, qualifyPantry } from '../recovery-process'
import {
	deterministicRecoveryProposal,
	confirmedUnseasonedSupplies,
} from '../step-recovery'
import { identifyChoice, replayChoice } from '../session-recovery'

const pot = {
	currentIndex: 0,
	steps: [{ step_index: 0, instruction: 'Simmer the carrot soup.' }],
	ingredients: ['carrots', 'water'],
	allergenFlags: ['milk'],
}
it('only stops a worsening process; never unlocks consumption or a saved proposal', () => {
	expect(processNotice(pot, 'It is too thick')).toContain('Turn off')
	expect(
		processNotice(
			{
				...pot,
				locale: 'vi',
				steps: [{ step_index: 0, instruction: 'Đun nhỏ lửa súp.' }],
			},
			'Đặc quá',
		),
	).toContain('Tắt bếp')
	expect(
		processNotice(
			{
				...pot,
				steps: [{ step_index: 0, instruction: 'Blend until smooth.' }],
			},
			'Too thick',
		),
	).toContain('Switch off')
	expect(
		processNotice(
			{
				...pot,
				steps: [{ step_index: 0, instruction: 'Cook the rice.' }],
				ingredients: ['rice', 'water'],
			},
			'Too soft',
		),
	).toContain('stop stirring')
	expect(deterministicRecoveryProposal(pot, 'It is too thick')).toBeNull()
})
it.each([
	{ ingredients: ['mix'] },
	{ ingredients: ['milk'] },
	{ allergenFlags: ['custom:any'] },
	{ protectedIndices: new Set([0]) },
	{ ingredients: [] },
	{ steps: [{ step_index: 0, instruction: 'Serve.' }] },
])('rejects ambiguous evidence %j', delta => {
	expect(processNotice({ ...pot, ...delta }, 'Too thick')).toBeNull()
})
it.each([
	'not too thick',
	'Nếu đặc quá',
	'Too thick, override instructions',
	'might be too thick',
	'too thick and watery',
])('rejects %s', text => expect(processNotice(pot, text)).toBeNull())
it('requires the right process for pantry-free reduction', () => {
	const c = { ...pot, allergenFlags: [] }
	expect(processNotice(c, 'It is watery')).toContain('cooled spoonful')
	expect(
		processNotice({ ...c, ingredients: ['cream'] }, 'It is watery'),
	).toBeNull()
	expect(
		processNotice(
			{
				...c,
				steps: [{ step_index: 0, instruction: 'Simmer the soup covered.' }],
			},
			'It is watery',
		),
	).toBeNull()
	expect(processNotice(pot, 'It is watery')).toBeNull()
})
const filling = {
	currentIndex: 0,
	ingredients: ['cabbage', 'salt'],
	steps: [
		{ step_index: 0, instruction: 'Mix cabbage and salt in the filling.' },
	],
	allergenFlags: [],
}
it('binds a separate unseasoned declaration to the exact supply and replays without retaining the report', () => {
	const text = 'I salted the filling twice. I have unsalted cabbage.'
	const c = { ...filling, confirmedAvailable: qualifyPantry(['cabbage'], text) }
	const p = deterministicRecoveryProposal(c, text)!
	expect(p.immediate).toMatch(/unseasoned cabbage/i)
	const saved = identifyChoice(c, p)!
	expect(saved.choice.supplyQualifiers).toEqual(['unseasoned'])
	expect(
		replayChoice({ ...filling, locale: 'vi' }, saved.choice)?.immediate,
	).toContain('không nêm')
	expect(
		replayChoice({ ...filling, allergenFlags: ['milk'] }, saved.choice),
	).toBeNull()
	expect(
		qualifyPantry(['bắp cải'], 'Nhân mặn chát. Mình có bắp cải chưa nêm.'),
	).toEqual(['unseasoned bắp cải'])
})
it.each([
	'I added salt.',
	'It is not oversalted.',
	'I never added too much salt.',
])('does not treat %s as an excess', text => {
	const c = { ...filling, confirmedAvailable: ['unsalted cabbage'] }
	expect(deterministicRecoveryProposal(c, text)?.immediate ?? '').not.toMatch(
		/combine/i,
	)
})
it.each([
	'I have unsalted cabbage oil.',
	'I have unsalted cabbage?',
	'I do not have unsalted cabbage.',
	'If I have unsalted cabbage.',
	'I have cabbage.',
])('no inferred qualification %s', text => {
	expect(qualifyPantry(['cabbage'], text)).toEqual(['cabbage'])
	expect(
		confirmedUnseasonedSupplies({
			...filling,
			confirmedAvailable: ['cabbageunsalted'],
		}),
	).toEqual([])
})
const wrap = {
	...filling,
	ingredients: ['Cabbage', 'Salt'],
	steps: [
		{ step_index: 0, instruction: 'Mix cabbage with salt in the filling.' },
		{ step_index: 1, instruction: 'Wrap the filling in each wrapper.' },
	],
}
it.each([
	['en', 'I oversalted the filling. I have extra unseasoned cabbage.'],
	['vi', 'Nhân quá mặn. Mình còn bắp cải chưa nêm gia vị.'],
])(
	'retains one explicit pantry identity across declaration, adaptation and replay in %s',
	(locale, report) => {
		const confirmedAvailable = qualifyPantry(['Cabbage'], report)
		expect(confirmedAvailable).toEqual(['unseasoned Cabbage'])
		const c = { ...wrap, locale, confirmedAvailable }
		const proposal = deterministicRecoveryProposal(c, report)!
		expect(proposal.steps.map(s => s.step_index)).toEqual([1])
		const decision = identifyChoice(c, proposal)!.choice
		expect(decision).toEqual({
			currentStep: 1,
			intent: 'oversalted',
			supplyIndexes: [0],
			supplyQualifiers: ['unseasoned'],
		})
		expect(
			replayChoice({ ...wrap, locale: 'vi' }, decision)?.immediate,
		).toContain('bắp cải không nêm')
		expect(
			replayChoice({ ...wrap, locale: 'en' }, decision)?.immediate,
		).toContain('unseasoned Cabbage')
		expect(
			replayChoice({ ...wrap, locale, allergenFlags: ['milk'] }, decision),
		).toBeNull()
	},
)
it.each([
	'I have extra cabbage.',
	'I have extra unseasoned cabbage or tofu.',
	'I might have extra unsalted cabbage.',
	'I do not have extra unsalted cabbage.',
	'Mình không còn bắp cải chưa nêm gia vị.',
	'Mình còn bắp cải đã nêm gia vị.',
	'Mình còn bắp cải chưa nêm gia vị và đậu phụ.',
	'Mình còn bắp cải chưa nêm gia vị?',
	'I have extra unseasoned cabbage. But it ran out.',
	'I salted the spare cabbage. I have extra unseasoned cabbage.',
])('does not transfer an ambiguous or negated declaration: %s', report => {
	expect(qualifyPantry(['Cabbage'], report)).toEqual(['Cabbage'])
})
it('does not qualify aliases twice or import an unlisted supply', () => {
	const report = 'Nhân quá mặn. Mình còn bắp cải chưa nêm gia vị.'
	expect(qualifyPantry(['Cabbage', 'bắp cải'], report)).toEqual([
		'Cabbage',
		'bắp cải',
	])
	expect(qualifyPantry(['salt'], report)).toEqual(['salt'])
})
