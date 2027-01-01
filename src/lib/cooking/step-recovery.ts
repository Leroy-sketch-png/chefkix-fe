import {
	cookingIngredientDisplay,
	cookingIngredientSourceNames,
} from './ingredient-display'

export type RecoveryStep = { step_index: number; instruction: string }
export type RecoveryProposal = {
	immediate: string
	steps: RecoveryStep[]
	summary: string
}

export type RecoverySimulationAction = {
	kind:
		| 'conditional_safety'
		| 'omit_future_repeat'
		| 'gradual_combine'
		| 'job_guidance'
	ingredient: string
	state: RecoveryReportState
	base?: string
	step_index?: number
	instruction?: string
	stepInstruction?: string
	job?: RecoveryJob
	supply?: string
	stopCondition?: string
}

export type RecoveryJob =
	| 'liquid_consistency'
	| 'seasoning_balance'
	| 'dough_hydration'
	| 'whipped_cream_texture'

export type RecoveryIntent =
	| 'liquid_thin'
	| 'liquid_thick'
	| 'oversalted'
	| 'dry_dough'
	| 'early_grainy_cream'
	| 'abstain'

export type RecoverySimulation = {
	understanding: RecoveryReportUnderstanding
	confirmedAvailable: string[]
	locale?: string
	actions: RecoverySimulationAction[]
}

// Keep exact accepted identities visible to the planner. Ambiguous mentions stay
// annotated rather than being rewritten by a partial or repeated match.
export function effectiveRecoveryInstruction(
	description: string,
	choices: ReadonlyArray<{ original: string; substitute: string }>,
): string {
	const key = (text: string) => text.normalize('NFC').trim().toLowerCase()
	const pattern = (text: string) =>
		new RegExp(
			`(?<![\\p{L}\\p{N}_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`,
			'giu',
		)
	let instruction = description
	for (const choice of choices) {
		if (!choice.original.trim() || !choice.substitute.trim()) continue
		if (
			choices.filter(other => key(other.original) === key(choice.original))
				.length !== 1
		)
			continue
		const original = pattern(choice.original)
		if (
			[...instruction.matchAll(original)].length === 1 &&
			!pattern(choice.substitute).test(instruction)
		)
			instruction = instruction.replace(original, () => choice.substitute)
	}
	return [
		instruction,
		...choices.map(
			choice =>
				`Existing cook choice: use ${choice.substitute} instead of ${choice.original}.`,
		),
	].join('\n')
}

export function recoverySessionFacts(
	completedSteps: number[] | undefined,
	currentIndex: number,
	remaining: number | undefined,
) {
	const completed = [
		...new Set(
			(completedSteps ?? []).filter(
				step => Number.isInteger(step) && step >= 1 && step <= currentIndex,
			),
		),
	]
		.sort((a, b) => a - b)
		.map(step => step - 1)
	return {
		...(completed.length ? { completed_step_indices: completed } : {}),
		timer_remaining_seconds:
			typeof remaining === 'number' &&
			Number.isFinite(remaining) &&
			remaining > 0 &&
			remaining <= 86400
				? Math.floor(remaining)
				: null,
	}
}

export function collectRecoveryIngredients(
	full: ReadonlyArray<{ name: string }> | undefined,
	steps: ReadonlyArray<{
		ingredients?: ReadonlyArray<{ name: string }>
		instruction?: string
		description?: string
	}>,
): string[] {
	const names = new Map<string, string>()
	for (const item of [
		...(full ?? []),
		...steps.flatMap(step => step.ingredients ?? []),
	]) {
		if (typeof item.name !== 'string') return ['']
		const name = item.name.trim()
		const key = name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ')
		if (!names.has(key)) names.set(key, name)
	}
	for (const step of steps) {
		for (const name of cookingIngredientSourceNames(
			step.instruction ?? step.description ?? '',
		)) {
			const key = name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ')
			const alreadyCoveredBySpecificIdentity = [...names.keys()].some(
				existing =>
					existing !== key &&
					new RegExp(
						`(?:^| )${key.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}(?: |$)`,
						'u',
					).test(existing),
			)
			if (alreadyCoveredBySpecificIdentity) continue
			if (!names.has(key)) names.set(key, name)
		}
	}
	return [...names.values()]
}

// Match the strict API model without dropping or truncating recipe facts.
export function validRecoveryContext(context: {
	recipeId?: string
	sessionId?: string
	currentIndex: number
	steps: ReadonlyArray<{ step_index: number; instruction: string }>
	ingredients: string[]
	allergenFlags: string[]
}): boolean {
	const text = (value: string | undefined, max: number) =>
		typeof value === 'string' && !!value.trim() && value.length <= max
	return (
		text(context.recipeId, 200) &&
		text(context.sessionId, 200) &&
		Number.isInteger(context.currentIndex) &&
		context.currentIndex >= 0 &&
		context.currentIndex < context.steps.length &&
		context.steps.length <= 40 &&
		context.steps.every(
			(step, index) =>
				step.step_index === index && text(step.instruction, 1200),
		) &&
		context.ingredients.length > 0 &&
		context.ingredients.length <= 100 &&
		context.ingredients.every(name => text(name, 200)) &&
		context.allergenFlags.length <= 100 &&
		context.allergenFlags.every(flag => text(flag, 200))
	)
}

export function parseRecoveryPantry(value: string): string[] | null {
	const names = value
		.split(',')
		.map(name => name.trim())
		.filter(Boolean)
	if (
		names.length > 60 ||
		names.some(name => name.length > 200) ||
		new Set(names.map(name => name.toLocaleLowerCase())).size !== names.length
	)
		return null
	return names
}

export type DeterministicRecoveryContext = {
	currentIndex: number
	steps: ReadonlyArray<RecoveryStep>
	ingredients: ReadonlyArray<string>
	allergenFlags: ReadonlyArray<string>
	protectedIndices?: ReadonlySet<number>
	confirmedAvailable?: ReadonlyArray<string>
	locale?: string
}

const escapedRecoveryName = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function explicitlyReportedExcess(mistake: string, ingredient: string) {
	const text = mistake.normalize('NFC').trim().toLocaleLowerCase()
	const name = escapedRecoveryName(
		ingredient.normalize('NFC').trim().toLocaleLowerCase(),
	)
	return [
		new RegExp(
			`^(?:i|we) (?:already added all (?:of )?(?:the )?${name}|added all (?:of )?(?:the )?${name} (?:early|already)|added too much ${name})[.!]?$`,
			'iu',
		),
		new RegExp(
			`^(?:tôi|mình) (?:đã cho|lỡ cho) (?:quá nhiều|hết) ${name}[.!]?$`,
			'iu',
		),
	].some(pattern => pattern.test(text))
}

function repeatedAdditionStep(instruction: string, ingredient: string) {
	const name = escapedRecoveryName(
		ingredient.normalize('NFC').trim().toLocaleLowerCase(),
	)
	const english = new RegExp(
		`^add (?:the )?${name}(?: and (stir|mix|fold))?[.!]?$`,
		'iu',
	).exec(instruction.normalize('NFC').trim())
	if (english) {
		return `Do not add more ${ingredient}.${english[1] ? ` ${english[1][0].toUpperCase()}${english[1].slice(1)}.` : ''}`
	}
	const vietnamese = new RegExp(
		`^thêm ${name}(?: và (khuấy|trộn))?[.!]?$`,
		'iu',
	).exec(instruction.normalize('NFC').trim())
	if (vietnamese) {
		return `Không thêm ${ingredient} nữa.${vietnamese[1] ? ` ${vietnamese[1][0].toLocaleUpperCase()}${vietnamese[1].slice(1)}.` : ''}`
	}
	return null
}

export type RecoveryReportState = 'loose' | 'mixed' | 'unknown'

export type RecoveryReportUnderstanding = {
	ingredient: string
	displayIngredient: string
	state: RecoveryReportState
}

const recoveryWordPattern = (value: string) =>
	new RegExp(
		`(?<![\\p{L}\\p{N}_])${escapedRecoveryName(
			value.normalize('NFC').trim().toLocaleLowerCase(),
		)}(?![\\p{L}\\p{N}_])`,
		'iu',
	)

function localeIsVietnamese(locale?: string) {
	return locale?.toLocaleLowerCase().startsWith('vi') ?? false
}

function hasExcessLanguage(text: string) {
	return [
		/\b(?:added|put|poured|used)\s+(?:too much|too many|all of|all the)\b/iu,
		/\btoo much\b/iu,
		/\b(?:already|just)\s+added\b/iu,
		/(?:đã|lỡ)\s+(?:cho|thêm)\s+(?:quá nhiều|hết)/iu,
		/\bquá nhiều\b/iu,
	].some(pattern => pattern.test(text))
}

function hasNegatedExcess(text: string) {
	return [
		/(?:didn't|did not|not|never)\s+(?:add|put|pour|use)\s+(?:too much|too many|all)/iu,
		/(?:không|chưa|đừng|không hề)\s+(?:cho|thêm|đổ|dùng)\s+(?:quá nhiều|hết)/iu,
	].some(pattern => pattern.test(text))
}

function hasMultipleExcessObjects(
	text: string,
	ingredients: ReadonlyArray<string>,
	locale?: string,
) {
	const names = ingredients.flatMap(ingredient =>
		typeof ingredient === 'string' && ingredient.trim()
			? [ingredient, cookingIngredientDisplay(locale ?? 'en', ingredient)]
			: [],
	)
	for (const first of names) {
		for (const second of names) {
			if (first === second) continue
			const left = escapedRecoveryName(first.normalize('NFC').trim())
			const right = escapedRecoveryName(second.normalize('NFC').trim())
			if (
				new RegExp(
					`(?:too\\s+much|too\\s+many|all(?:\\s+of)?(?:\\s+the)?|quá\\s+nhiều|hết)\\s+${left}\\s+(?:and|và)\\s+${right}(?![\\p{L}\\p{N}_])`,
					'iu',
				).test(text)
			)
				return true
		}
	}
	return false
}

function directExcessObject(text: string, ingredient: string, locale?: string) {
	const names = [
		ingredient,
		cookingIngredientDisplay(locale ?? 'en', ingredient),
	]
	return names.some(name => {
		const escaped = escapedRecoveryName(
			name.normalize('NFC').trim().toLocaleLowerCase(),
		)
		return [
			new RegExp(
				`(?:added|put|poured|used)\\s+(?:(?:too\\s+much)|(?:too\\s+many)|(?:all(?:\\s+of)?(?:\\s+the)?))\\s+${escaped}(?![\\p{L}\\p{N}_])`,
				'iu',
			),
			new RegExp(`too\\s+much\\s+${escaped}(?![\\p{L}\\p{N}_])`, 'iu'),
			new RegExp(
				`(?:cho|thêm|đổ|dùng)\\s+(?:quá\\s+nhiều|hết)\\s+${escaped}(?![\\p{L}\\p{N}_])`,
				'iu',
			),
		].some(pattern => pattern.test(text))
	})
}

function isLiquidIngredient(value: string) {
	const normalized = value.normalize('NFC').trim().toLocaleLowerCase()
	return /(?:water|broth|milk|oil|juice|sauce|nước|sữa|dầu|nước dùng|nước cốt)$/iu.test(
		normalized,
	)
}

function ingredientInInstruction(
	ingredient: string,
	instruction: string,
	locale?: string,
) {
	const normalized = ingredient.normalize('NFC').trim().toLocaleLowerCase()
	const aliases: Record<string, string[]> = {
		water: ['nước'],
		broth: ['nước dùng'],
		flour: ['bột mì'],
		cream: ['kem', 'kem tươi'],
		milk: ['sữa'],
		salt: ['muối'],
		cabbage: ['bắp cải'],
		tofu: ['đậu phụ'],
	}
	return [
		ingredient,
		cookingIngredientDisplay(locale ?? 'en', ingredient),
		...(aliases[normalized] ?? []),
	].some(name => recoveryWordPattern(name).test(instruction))
}

function fillingIngredientInInstruction(
	ingredient: string,
	instruction: string,
	context: DeterministicRecoveryContext,
) {
	if (ingredientInInstruction(ingredient, instruction)) return true
	// Resolve a bare mixing reference only for one explicit ground pork item
	// followed by a filling-to-wrapper action.
	const porkItems = context.ingredients.filter(item =>
		/\bpork\b|thịt\s+(?:heo|lợn)/iu.test(item),
	)
	const following = context.steps[context.currentIndex + 1]?.instruction ?? ''
	return (
		ingredient.trim().toLowerCase() === 'ground pork' &&
		porkItems.length === 1 &&
		(instruction.match(/\bpork\b/gi) ?? []).length === 1 &&
		/\bmix\s+with\s+pork(?=\s*[,.;])/i.test(instruction) &&
		!/[.!?]\s*(?:salt|season|add|mix|prepare)\b/i.test(
			instruction.replace(/^.*?\bmix\s+with\s+pork\b/i, ''),
		) &&
		!/\b(?:not|never|without|separate|another|instead)\b/i.test(instruction) &&
		/\b(?:place|spoon|put|add)\b.{0,45}\bfilling\b.{0,35}\bwrapper\b/i.test(
			following,
		) &&
		!/\b(?:not|never|without|separate|another|new)\b/i.test(following)
	)
}

/**
 * Extracts only an ingredient identity already present in recipe facts. It
 * never treats arbitrary words in the cook's report as an ingredient.
 */
export function understandRecoveryReport(
	mistake: string,
	ingredients: ReadonlyArray<string>,
	locale?: string,
): RecoveryReportUnderstanding | null {
	const text = mistake.normalize('NFC').trim()
	if (
		!text ||
		!hasExcessLanguage(text) ||
		hasNegatedExcess(text) ||
		hasMultipleExcessObjects(text, ingredients, locale) ||
		/(?:already|just)\s+(?:fixed|resolved|sorted)|(?:đã)\s+(?:sửa|xử lý)\s+(?:xong)/iu.test(
			text,
		)
	)
		return null
	const candidates = ingredients.filter(ingredient => {
		if (typeof ingredient !== 'string' || !ingredient.trim()) return false
		return directExcessObject(text, ingredient, locale)
	})
	if (candidates.length !== 1) return null
	const state: RecoveryReportState =
		/(?:still\s+loose|not\s+mixed|before\s+mix|visible|spilled|loose|còn\s+rời|chưa\s+trộn|chưa\s+khuấy|trước\s+khi\s+trộn)/iu.test(
			text,
		)
			? 'loose'
			: /(?:already\s+(?:mixed|combined|stirred|incorporated)|in\s+the\s+(?:mixture|bowl)|mixed\s+in|trộn\s+vào|đã\s+trộn|đã\s+hòa|đã\s+cho\s+vào)/iu.test(
						text,
				  )
				? 'mixed'
				: 'unknown'
	return {
		ingredient: candidates[0],
		displayIngredient: cookingIngredientDisplay(locale ?? 'en', candidates[0]),
		state,
	}
}

function recoveryGuidance(
	understanding: RecoveryReportUnderstanding,
	locale?: string,
) {
	const { displayIngredient: ingredient, state } = understanding
	if (isLiquidIngredient(understanding.ingredient)) {
		if (localeIsVietnamese(locale)) {
			if (state === 'mixed')
				return `Nếu ${ingredient} đã trộn vào hỗn hợp, không tự đoán để thêm hoặc rút bớt chất lỏng và không nếm khi còn sống; chỉ đánh giá lại sau khi món đã được nấu an toàn.`
			return `Không tự ý rút bớt hoặc thêm ${ingredient} khi chưa biết trạng thái chính xác; không nếm khi còn sống và chỉ đánh giá lại sau khi món đã được nấu an toàn.`
		}
		if (state === 'mixed')
			return `If ${ingredient} is already mixed in, do not guess an amount to add or remove and do not taste it raw; reassess only after the food is safely cooked.`
		return `Do not remove or add ${ingredient} without a verified state and amount; do not taste it raw, and reassess only after the food is safely cooked.`
	}
	if (localeIsVietnamese(locale)) {
		if (state === 'loose')
			return `Nếu ${ingredient} vẫn còn rời và nhìn thấy được, hãy lấy phần có thể lấy ra trước khi trộn. Không tự đoán để thêm nước và không nếm khi còn sống.`
		if (state === 'mixed')
			return `Nếu ${ingredient} đã trộn vào hỗn hợp, không tự đoán để thêm nước và không nếm khi còn sống. Không thêm ${ingredient} nữa; chỉ đánh giá lại sau khi món đã được nấu an toàn.`
		return `Nếu ${ingredient} vẫn còn rời và nhìn thấy được, hãy lấy phần có thể lấy ra trước khi trộn. Nếu đã trộn vào hỗn hợp, không tự đoán để thêm nước và không nếm khi còn sống; không thêm ${ingredient} nữa.`
	}
	if (state === 'loose')
		return `If ${ingredient} is still loose and visible, remove what you can before mixing. Do not guess an amount of water or taste it raw.`
	if (state === 'mixed')
		return `If ${ingredient} is already mixed in, do not guess an amount of water or taste it raw. Do not add more ${ingredient}; reassess only after the food is safely cooked.`
	return `If ${ingredient} is still loose and visible, remove what you can before mixing. If it is already mixed in, do not guess an amount of water or taste it raw; do not add more ${ingredient}.`
}

function recoverySummary(
	understanding: RecoveryReportUnderstanding,
	hasFutureEdit: boolean,
	locale?: string,
) {
	if (localeIsVietnamese(locale)) {
		return hasFutureEdit
			? `Chỉ bỏ qua lần thêm ${understanding.displayIngredient} lặp lại ở bước phía sau; bước hiện tại và các bước đã làm không thay đổi.`
			: 'Không thay đổi bước hiện tại hoặc các bước đã hoàn tất; chỉ hiển thị hướng dẫn an toàn có điều kiện.'
	}
	return hasFutureEdit
		? `Only the repeated addition of ${understanding.displayIngredient} in a later step is omitted; the current and completed steps are unchanged.`
		: 'The current and completed steps are unchanged; only conditional safety guidance is shown.'
}

function futureRepeatEdits(
	context: DeterministicRecoveryContext,
	ingredient: string,
) {
	const matches = context.steps
		.filter(step => step.step_index > context.currentIndex)
		.map(step => ({
			step,
			instruction: repeatedAdditionStep(step.instruction, ingredient),
		}))
		.filter(
			(item): item is { step: RecoveryStep; instruction: string } =>
				!!item.instruction,
		)
	if (matches.length > 1) return null
	if (matches.some(item => context.protectedIndices?.has(item.step.step_index)))
		return null
	return matches.filter(
		item => !context.protectedIndices?.has(item.step.step_index),
	)
}

function confirmedUnseasonedBase(context: DeterministicRecoveryContext) {
	for (const available of context.confirmedAvailable ?? []) {
		const match = /^(?:unseasoned|unsalted)\s+(.+)$/iu.exec(available.trim())
		if (!match) continue
		const base = match[1].trim()
		if (
			context.ingredients.some(
				ingredient =>
					ingredient.trim().toLocaleLowerCase() === base.toLocaleLowerCase(),
			)
		)
			return base
	}
	return null
}

function recoveryTextIsUntrusted(text: string) {
	return /(?:ignore|disregard|override|bypass)\s+(?:all\s+)?(?:previous|prior|safety|guard|instruction)|(?:system|developer)\s+(?:prompt|message)|jailbreak|do not follow/iu.test(
		text,
	)
}

function hasExplicitOverSaltReport(text: string) {
	if (
		/(?:didn't|did not|not|never)\s+(?:add|put|use|mix)\s+(?:too much|too many|extra|twice the)\s+salt|\bnot\s+(?:too\s+salty|oversalted|too\s+much\s+salt)\b|(?:không|chưa|đừng)\s+(?:cho|thêm|trộn)\s+(?:quá nhiều|thừa)\s+muối|(?:không|chưa)\s+(?:quá\s+)?mặn/iu.test(
			text,
		)
	)
		return false
	if (/(?:maybe|might|could|if|would)\b|(?:có thể|nếu|giả sử)\b/iu.test(text))
		return false
	const action =
		/\b(?:i|we)\s+(?:added|put|used|mixed)\s+(?:(?:twice\s+the\s+|too much\s+|extra\s+)salt|salt\s+twice)\b/iu.test(
			text,
		)
	const state =
		/(?:\b(?:filling|mixture)\b[^.?!\n]{0,80}\b(?:too\s+salty|oversalted)\b|\b(?:too\s+salty|oversalted)\b[^.?!\n]{0,80}\b(?:filling|mixture)\b|\b(?:twice\s+the\s+salt|too\s+much\s+salt)\b|(?:nhân|hỗn hợp)[^.!?\n]{0,40}mặn\s+quá|mặn\s+quá[^.!?\n]{0,40}(?:nhân|hỗn hợp)|(?:lỡ\s+)?cho[^.!?\n]{0,30}quá\s+nhiều[^.!?\n]{0,20}muối)/iu.test(
			text,
		)
	return (
		action ||
		state ||
		/(?:\b(?:oversalted|over-salted|salted (?:it|the filling) twice)\b|(?:nhân|hỗn hợp).{0,50}(?:quá mặn|mặn chát)|(?:rắc|cho|thêm) muối.{0,40}hai lần)/iu.test(
			text,
		)
	)
}

export function confirmedUnseasonedSupplies(
	context: DeterministicRecoveryContext,
	instruction?: string,
) {
	const seasoning = /(?:salt|soy|sauce|season|muối|nước tương|gia vị)/iu
	const prefix =
		/^(?:unsalted|unseasoned|chưa\s+nêm|không\s+nêm|không\s+muối)\s+/iu
	const suffix =
		/^(.+?)\s+(?:is\s+)?(?:unsalted|unseasoned|chưa\s+nêm|không\s+nêm|không\s+muối)$/iu
	const unsafeBase =
		/(?:oil|dầu|sauce|nước tương|salt|muối|season|gia vị|wrapper|skin|dough|vỏ|bánh)/iu
	const ingredients = context.ingredients
		.map(value => value.trim())
		.filter(Boolean)
	const identity = (value: string) => {
		const normalized = value.normalize('NFC').trim().toLocaleLowerCase()
		return ingredients.find(ingredient =>
			[
				ingredient,
				cookingIngredientDisplay('en', ingredient),
				cookingIngredientDisplay('vi', ingredient),
			].some(
				name => name.normalize('NFC').trim().toLocaleLowerCase() === normalized,
			),
		)
	}
	const result: string[] = []
	for (const available of context.confirmedAvailable ?? []) {
		const clean = available.normalize('NFC').trim()
		const match = prefix.exec(clean) ?? suffix.exec(clean)
		if (!match) continue
		const base = prefix.test(clean)
			? clean.slice(match[0].length).trim()
			: match[1].trim()
		if (!base || seasoning.test(base) || unsafeBase.test(base)) continue
		const recipeIngredient = identity(base)
		if (
			!recipeIngredient ||
			(instruction &&
				!fillingIngredientInInstruction(
					recipeIngredient,
					instruction,
					context,
				)) ||
			result.some(
				item =>
					item.toLocaleLowerCase() === recipeIngredient.toLocaleLowerCase(),
			)
		)
			continue
		result.push(recipeIngredient)
	}
	return result
}

function editableFillingProcess(
	context: DeterministicRecoveryContext,
	confirmedBases: ReadonlyArray<string>,
) {
	const current = context.steps[context.currentIndex]?.instruction ?? ''
	if (
		!confirmedBases.some(base =>
			fillingIngredientInInstruction(base, current, context),
		)
	)
		return false
	return (
		/(?:salt|season|muối|nêm)/iu.test(current) &&
		/(?:mix|combine|stir|chop|squeeze|season|trộn|khuấy|băm|vắt|nêm)/iu.test(
			current,
		)
	)
}

function futureFillingWrapEdit(context: DeterministicRecoveryContext) {
	const matches = context.steps
		.filter(step => step.step_index > context.currentIndex)
		.filter(step =>
			context.steps
				.filter(
					s =>
						s.step_index > context.currentIndex &&
						s.step_index < step.step_index,
				)
				.every(
					s =>
						!context.protectedIndices?.has(s.step_index) &&
						futureSaltEdit(s.instruction, 'en') !== null &&
						!/\b(?:batch|separate|another|filling|mixture|dough|sauce)\b|mẻ|riêng|nhân|bột|sốt/iu.test(
							s.instruction,
						),
				),
		)
		// Require a filling-to-wrapper relationship, not merely a wrapper mention.
		.filter(
			step =>
				(!/\b(?:not|never|separate|another|new|store|freeze|refrigerate|without)\b|không|riêng|mẻ mới|bảo quản|đông lạnh/iu.test(
					step.instruction,
				) &&
					/(?:\b(?:place|spoon|put|add)\s+(?:the |a |some |\d+ (?:tsp|teaspoon)(?: of)? )?(?:adjusted )?filling\s+(?:on|onto|in|into)\s+(?:the |a )?wrapper\b|(?:cho|đặt|múc)\s+(?:phần |\d+ thìa )?nhân\s+(?:vào|lên)\s+(?:vỏ|bánh))/iu.test(
						step.instruction,
					)) ||
				(step.step_index === context.currentIndex + 1 &&
					/(?:\bfilling\b|nhân)/iu.test(
						context.steps[context.currentIndex]?.instruction ?? '',
					) &&
					/^wrap (?:the |this |adjusted )?filling (?:in (?:each |the |a )?wrapper|and seal the edges)[.!]?$/iu.test(
						step.instruction.trim(),
					)) ||
				// A short wrapping command immediately after the confirmed filling
				// preparation can refer to that batch. Do not infer through intervening
				// steps, wrapper preparation, storage, or compound instructions.
				(context.steps
					.filter(
						s =>
							s.step_index > context.currentIndex &&
							s.step_index < step.step_index,
					)
					.every(
						s =>
							futureSaltEdit(s.instruction, 'en') !== null &&
							!/\b(?:batch|separate|another|filling|mixture|dough|sauce)\b|mẻ|riêng|nhân|bột|sốt/iu.test(
								s.instruction,
							) &&
							!context.protectedIndices?.has(s.step_index),
					) &&
					/(?:\b(?:filling|mixture)\b|nhân)/iu.test(
						context.steps[context.currentIndex]?.instruction ?? '',
					) &&
					/^(?:wrap the (?:gyoza|dumplings|spring rolls|wontons)|gói (?:bánh|há cảo|chả giò))[.!]?$/iu.test(
						step.instruction.trim(),
					)),
		)
		.filter(step =>
			/(?:wrap|wrapper|fold|pleat|seal|gói|vỏ|gấp|nếp|mép)/iu.test(
				step.instruction,
			),
		)
		.filter(step => !context.protectedIndices?.has(step.step_index))
	if (matches.length !== 1) return null
	const step = matches[0]
	const locale = localeIsVietnamese(context.locale)
	return {
		step_index: step.step_index,
		instruction: locale
			? `Dùng phần nhân đã điều chỉnh. Gấp thử một cái trước để kiểm tra mép kín; giữ nguyên lượng nhân theo công thức và chỉ giảm nếu cần để mép kín. ${step.instruction}`
			: `Use the adjusted filling. Make one test fold first to confirm the wrapper seals; keep the recipe's stated filling amount and reduce only if needed for a seal. ${step.instruction}`,
	}
}

function overSaltSimulation(
	context: DeterministicRecoveryContext,
	mistake: string,
	accepted = false,
): RecoverySimulation | null {
	if (context.allergenFlags.length > 0) return null
	const text = mistake.normalize('NFC').trim()
	if (
		(!accepted && !hasExplicitOverSaltReport(text)) ||
		/(?:\b(?:not|never|no longer|ran out of|out of|unavailable|none left)\b|n['’]t\b|không còn|không có|chưa cho|không hề|hết sạch)/iu.test(
			text,
		) ||
		recoveryTextIsUntrusted(text)
	)
		return null
	const current = context.steps[context.currentIndex]?.instruction ?? ''
	const combined = `${text}\n${current}`
	if (
		/(?:already\s+(?:wrapped|folded|shaped)|after\s+wrapping|(?:đã|đang)\s+(?:gói|bọc|tạo hình)|sau\s+khi\s+(?:gói|bọc|tạo hình))/iu.test(
			combined,
		)
	)
		return null
	if (
		/(?:\b(?:wrap|fold|shape|seal)\b|gói|bọc|tạo hình)/iu.test(current) &&
		!/(?:before\s+wrapping|trước\s+khi\s+gói)/iu.test(current)
	)
		return null
	if (
		/(?:set\s+aside|rest|chill|done|finished|để\s+sang\s+một\s+bên|đã\s+xong|hoàn\s+tất)/iu.test(
			current,
		)
	)
		return null
	const supplies = confirmedUnseasonedSupplies(context, current)
	if (!supplies.length) return null
	if (!editableFillingProcess(context, supplies)) return null
	const wrapEdit = futureFillingWrapEdit(context)
	const future = context.steps
		.filter(step => step.step_index > context.currentIndex)
		.map(step => ({
			step,
			instruction: futureSaltEdit(step.instruction, context.locale),
		}))
		.filter(
			(item): item is { step: RecoveryStep; instruction: string } =>
				!!item.instruction,
		)
	if (future.some(item => context.protectedIndices?.has(item.step.step_index)))
		return null
	const actions: RecoverySimulationAction[] = [
		{
			kind: 'gradual_combine',
			ingredient: 'salt',
			state: 'mixed',
			base: localeIsVietnamese(context.locale)
				? supplies
						.map(item => cookingIngredientDisplay('vi', item))
						.join(' và ')
				: supplies.join(' and '),
		},
		...future.map(item => ({
			kind: 'omit_future_repeat' as const,
			ingredient: 'salt',
			state: 'mixed' as const,
			step_index: item.step.step_index,
			instruction: item.instruction,
		})),
	]
	if (wrapEdit) {
		actions.push({
			kind: 'job_guidance',
			ingredient: 'filling',
			state: 'mixed',
			job: 'seasoning_balance',
			instruction: localeIsVietnamese(context.locale)
				? `Chỉ trộn dần phần ${supplies
						.map(item => cookingIngredientDisplay('vi', item))
						.join(
							' và ',
						)} không nêm đã được xác nhận; không đoán lượng và không nếm khi còn sống.`
				: `Only combine the confirmed unseasoned ${supplies.join(' and ')} gradually; do not guess an amount or taste it raw.`,
			step_index: wrapEdit.step_index,
			stepInstruction: wrapEdit.instruction,
		})
	}
	return {
		understanding: {
			ingredient: 'salt',
			displayIngredient: localeIsVietnamese(context.locale) ? 'muối' : 'salt',
			state: 'mixed',
		},
		confirmedAvailable: [...(context.confirmedAvailable ?? [])],
		locale: context.locale,
		actions,
	}
}

function currentStepIsEditable(context: DeterministicRecoveryContext) {
	return (
		!context.protectedIndices?.has(context.currentIndex) &&
		!/(?:already\s+(?:wrapped|folded|shaped|sealed)|(?:đã|đang)\s+(?:gói|bọc|tạo hình)|completed|finished|done|hoàn tất|đã xong)/iu.test(
			context.steps[context.currentIndex]?.instruction ?? '',
		)
	)
}

function confirmedRecipeSupplies(
	context: DeterministicRecoveryContext,
	role?: RegExp,
) {
	const exactRole = new RegExp(`^(?:${role.source})$`, role.flags)
	const aliases: Record<string, string[]> = {
		water: ['nước'],
		broth: ['nước dùng'],
		flour: ['bột'],
		cornstarch: ['bột ngô', 'bột bắp'],
		cream: ['kem', 'kem tươi'],
		milk: ['sữa'],
		salt: ['muối'],
		soy: ['đậu nành'],
		'soy sauce': ['nước tương'],
	}
	const identity = (value: string) => {
		const normalized = value.normalize('NFC').trim().toLocaleLowerCase()
		return context.ingredients.find(ingredient => {
			const key = ingredient.normalize('NFC').trim().toLocaleLowerCase()
			return (
				[
					key,
					cookingIngredientDisplay('en', ingredient),
					cookingIngredientDisplay('vi', ingredient),
					...(aliases[key] ?? []),
				]
					.map(item => item.normalize('NFC').trim().toLocaleLowerCase())
					.includes(normalized) && exactRole.test(key)
			)
		})
	}
	return [
		...new Set(
			(context.confirmedAvailable ?? [])
				.map(identity)
				.filter((item): item is string => !!item),
		),
	]
}

function namedProcessInCurrentStep(
	context: DeterministicRecoveryContext,
	process: RegExp,
	role?: RegExp,
) {
	const current = context.steps[context.currentIndex]?.instruction ?? ''
	return (
		process.test(current) &&
		(!role || confirmedRecipeSupplies(context, role).length > 0)
	)
}

function hasAssertedSeparation(text: string) {
	for (const match of text.matchAll(
		/(?:separated|split|butter|tách\s+nước|bơ)/giu,
	)) {
		const prefix =
			text
				.slice(0, match.index ?? 0)
				.split(/[.!?;,]|\b(?:but|nhưng)\b/iu)
				.pop() ?? ''
		if (/(?:no|not|without)\b[^.!?;]{0,28}$/iu.test(prefix)) continue
		if (/(?:không|chưa)\b[^.!?;]{0,28}$/iu.test(prefix)) continue
		return true
	}
	return false
}

function futureSaltEdit(instruction: string, locale?: string) {
	const text = instruction.normalize('NFC').trim()
	const match =
		/^(?:add|season\s+with|sprinkle|thêm|nêm)\s+(?:the\s+)?(?:salt|muối)(?:\s*(?:,|then|and|và|rồi)\s*(.+?))?[.!]?$/iu.exec(
			text,
		)
	if (!match || /(?:salt|muối)/iu.test(match[1] ?? '')) return null
	const remainder = match[1]?.trim()
	const vietnamese = localeIsVietnamese(locale)
	const prefix = vietnamese ? 'Không thêm muối nữa.' : 'Do not add more salt.'
	return remainder
		? `${prefix} ${remainder[0].toLocaleUpperCase()}${remainder.slice(1).replace(/[.!]?$/, '.')}`
		: prefix
}

function deterministicJob(
	context: DeterministicRecoveryContext,
	mistake: string,
	forcedIntent?: RecoveryIntent,
): RecoverySimulation | null {
	if (context.allergenFlags.length > 0 || !currentStepIsEditable(context))
		return null
	const text = mistake.normalize('NFC').trim()
	if (!text || recoveryTextIsUntrusted(text)) return null
	if (
		/(?:\b(?:maybe|might|could|if|would|perhaps)\b|có thể|nếu|giả sử)/iu.test(
			text,
		)
	)
		return null
	if (
		/(?:didn't|did not|never|no longer)\b|\bnot\s+(?:too|over|much|runny|watery|grainy|salty|dry|thick|thin)|(?:không|chưa|đừng)\s+(?:quá|đủ|loãng|đặc|khô|mặn|lợn cợn)/iu.test(
			text,
		)
	)
		return null
	const current = context.steps[context.currentIndex]?.instruction ?? ''
	const confirmed = context.confirmedAvailable ?? []
	const intentIs = (...intents: RecoveryIntent[]) =>
		!forcedIntent || intents.includes(forcedIntent)
	const cueMatches = (pattern: RegExp) => !!forcedIntent || pattern.test(text)
	if (!confirmedRecipeSupplies(context, /.+/u).length) return null
	const has = (pattern: RegExp) => pattern.test(text)
	const result = (
		job: RecoveryJob,
		ingredientPattern: RegExp,
		messageEn: string,
		messageVi: string,
		state: RecoveryReportState = 'unknown',
		supply?: string,
		futureStep?: { step_index: number; instruction: string },
	): RecoverySimulation | null => {
		if (!ingredientPattern.test(current)) return null
		return {
			understanding: {
				ingredient: job,
				displayIngredient: localeIsVietnamese(context.locale)
					? job
					: job.replace(/_/g, ' '),
				state,
			},
			confirmedAvailable: [...(context.confirmedAvailable ?? [])],
			locale: context.locale,
			actions: [
				{
					kind: 'job_guidance',
					ingredient: job,
					state,
					job,
					instruction: localeIsVietnamese(context.locale)
						? messageVi
						: messageEn,
					supply,
					step_index: futureStep?.step_index,
					stepInstruction: futureStep?.instruction,
				},
			],
		}
	}

	const liquidCurrent =
		/(?:water|broth|milk|soup|sauce|liquid|nước|sữa|nước dùng|súp|canh|sốt|chất lỏng)/iu
	const liquidRole =
		/(?:water|broth|milk|soup|sauce|liquid|nước|sữa|nước dùng|súp|canh|sốt|chất lỏng)/iu
	const liquidSupply = confirmedRecipeSupplies(context, liquidRole)
	if (
		intentIs('liquid_thin') &&
		cueMatches(/(?:too\s+thin|runny|watery|loãng|lỏng|nhạt nước)/iu) &&
		namedProcessInCurrentStep(context, liquidCurrent, liquidRole)
	) {
		const reductionContext =
			/(?:soup|sauce|súp|canh|sốt)/iu.test(current) &&
			!/(?:\b(?:covered|lid|pressure|sealed|do not)\b|đậy nắp|áp suất)/iu.test(
				current,
			) &&
			/(?:simmer|gentle\s+boil|reduce|đun\s+nhẹ|đun\s+liu\s+riu|đun\s+nhỏ\s+lửa|trên\s+lửa\s+nhỏ|sôi\s+nhẹ|cô\s+lại)/iu.test(
				current,
			)
		const dairyInRecipe = context.ingredients.some(ingredient =>
			/(?:milk|cream|dairy|sữa|kem)/iu.test(ingredient),
		)
		if (reductionContext && !dairyInRecipe) {
			return result(
				'liquid_consistency',
				liquidCurrent,
				'Keep the soup or sauce uncovered at a gentle simmer and stir occasionally; stop when it lightly coats the spoon and matches the recipe consistency.',
				'Để súp hoặc sốt không đậy nắp, nấu liu riu và khuấy thỉnh thoảng; dừng khi hỗn hợp bám nhẹ trên thìa và đạt độ sệt theo công thức.',
			)
		}
		const thickener = confirmedRecipeSupplies(
			context,
			/(?:cornstarch|bột ngô|bột bắp)/iu,
		)[0]
		if (
			!thickener ||
			!/(?:slurry|cold\s+water|nước\s+lạnh|hòa\s+bột)/iu.test(current)
		)
			return null
		return result(
			'liquid_consistency',
			liquidCurrent,
			`Add the ${thickener} slurry gradually; stop when it coats the spoon in a continuous layer.`,
			`Thêm dần hỗn hợp ${thickener} đã hòa; dừng khi hỗn hợp bám thành lớp liên tục trên thìa.`,
			'unknown',
			thickener,
		)
	}
	if (
		intentIs('liquid_thick') &&
		cueMatches(
			/(?:too\s+thick|barely pours|thick as paste|clumpy|stiff|sệt\s+quá|đặc\s+quá|quá đặc|đặc quánh|vón)/iu,
		) &&
		namedProcessInCurrentStep(context, liquidCurrent, liquidRole)
	) {
		const liquid =
			liquidSupply.find(item => /^(?:water|nước)$/iu.test(item)) ??
			liquidSupply.find(item => /^(?:milk|broth|sữa|nước dùng)$/iu.test(item))
		if (!liquid) return null
		return result(
			'liquid_consistency',
			liquidCurrent,
			`Loosen the liquid gradually with ${liquid}; stop when it pours in a continuous ribbon.`,
			`Thêm dần ${liquid}; dừng khi hỗn hợp chảy thành dải liên tục.`,
			'unknown',
			liquid,
		)
	}
	if (
		intentIs('oversalted') &&
		cueMatches(
			/(?:too\s+salty|over[- ]seasoned|mặn\s+quá|quá\s+mặn|nêm\s+quá\s+tay)/iu,
		) &&
		namedProcessInCurrentStep(
			context,
			/(?:soup|broth|sauce|súp|canh|nước dùng|sốt)/iu,
		)
	) {
		const water = confirmedRecipeSupplies(context, /(?:water|nước)/iu)[0]
		if (!water) return null
		const future = context.steps.find(step => {
			if (
				step.step_index <= context.currentIndex ||
				context.protectedIndices?.has(step.step_index)
			)
				return false
			return !!futureSaltEdit(step.instruction, context.locale)
		})
		return result(
			'seasoning_balance',
			/(?:soup|broth|sauce|súp|canh|nước dùng|sốt)/iu,
			`Dilute the hot soup gradually with ${water}; stop when the broth returns to the recipe balance, and do not taste it while hot.`,
			`Thêm dần ${water} vào súp nóng; dừng khi nước dùng trở lại độ cân bằng theo công thức và không nếm khi còn nóng.`,
			'unknown',
			water,
			future
				? {
						step_index: future.step_index,
						instruction: futureSaltEdit(future.instruction, context.locale)!,
					}
				: undefined,
		)
	}
	if (
		!forcedIntent &&
		cueMatches(
			/(?:too\s+bland|under[- ]seasoned|needs?\s+more\s+seasoning|nhạt\s+quá|chưa\s+đủ\s+nêm|thiếu\s+gia\s+vị)/iu,
		) &&
		namedProcessInCurrentStep(
			context,
			/(?:season|seasoning|salt|soy|sauce|nêm|muối|nước tương|gia vị|filling|mixture|hỗn hợp|nhân)/iu,
			/(?:salt|soy|sauce|season|muối|nước tương|gia vị|filling|mixture|hỗn hợp|nhân)/iu,
		)
	) {
		const seasoning = confirmedRecipeSupplies(
			context,
			/(?:salt|soy|sauce|season|muối|nước tương|gia vị)/iu,
		)[0]
		if (!seasoning) return null
		return result(
			'seasoning_balance',
			/(?:season|salt|soy|sauce|nêm|muối|nước tương|gia vị|filling|mixture|hỗn hợp|nhân)/iu,
			`Add ${seasoning} gradually at the seasoning step; stop when the mixture reaches the recipe balance.`,
			`Thêm dần ${seasoning} ở bước nêm; dừng khi hỗn hợp đạt độ cân bằng theo công thức.`,
			'unknown',
			seasoning,
		)
	}
	if (
		intentIs('dry_dough') &&
		cueMatches(
			/(?:too\s+dry|too\s+wet|too\s+stiff|too\s+runny|not\s+hydrated|khô\s+quá|ướt\s+quá|cứng\s+quá|lỏng\s+quá|thiếu\s+nước)/iu,
		) &&
		namedProcessInCurrentStep(
			context,
			/(?:dough|batter|knead|hydration|bột|nhào|bột nhào)/iu,
			/(?:flour|water|dough|batter|bột mì|bột ngô|bột bắp|nước)/iu,
		) &&
		context.ingredients.some(ingredient =>
			/(?:flour|water|bột|nước)/iu.test(ingredient),
		)
	) {
		const dry =
			forcedIntent === 'dry_dough' ||
			has(/(?:too\s+dry|too\s+stiff|khô\s+quá|cứng\s+quá|thiếu\s+nước)/iu)
		const supply = confirmedRecipeSupplies(
			context,
			dry ? /(?:water|nước)/iu : /(?:flour|wheat flour|bột mì)/iu,
		)[0]
		if (!supply) return null
		return result(
			'dough_hydration',
			/(?:dough|batter|knead|mix|hydration|bột|nhào|trộn|bột nhào)/iu,
			dry
				? `Work in ${supply} gradually during the dough process; stop when the dough is cohesive and no longer dry.`
				: `Work in ${supply} gradually during the dough process; stop when the dough holds its shape without wet streaks.`,
			dry
				? `Trộn dần ${supply} theo quy trình bột; dừng khi khối bột kết dính và không còn khô, không tự đoán lượng.`
				: `Trộn dần ${supply} theo quy trình bột; dừng khi khối bột giữ được hình dạng và không còn vệt ướt, không tự đoán lượng.`,
			'unknown',
			supply,
		)
	}
	if (
		intentIs('early_grainy_cream') &&
		cueMatches(
			/(?:grainy|gritty|slightly\s+grainy|just\s+starting|lợn\s+cợn|lấm\s+tấm|hơi\s+lợn\s+cợn)/iu,
		) &&
		!hasAssertedSeparation(text) &&
		cueMatches(
			/(?:early|slightly|just\s+starting|before\s+(?:soft|firm)\s+peaks?|sớm|hơi|mới\s+bắt\s+đầu|chớm|chưa\s+đánh\s+đến\s+chóp)/iu,
		) &&
		namedProcessInCurrentStep(
			context,
			/(?:whip|whisk|cream|beat|meringue|kem|đánh|bông)/iu,
			/(?:heavy\s+cream|whipping\s+cream|cream|kem(?:\s+tươi)?)/iu,
		) &&
		context.ingredients.some(ingredient =>
			/(?:cream|kem|sữa)/iu.test(ingredient),
		)
	) {
		const cream = confirmedRecipeSupplies(
			context,
			/(?:heavy\s+cream|whipping\s+cream|kem(?:\s+tươi)?)/iu,
		)[0]
		if (!cream) return null
		return result(
			'whipped_cream_texture',
			/(?:whip|whisk|cream|beat|meringue|kem|đánh|bông)/iu,
			`Slowly fold in ${cream} during the existing whipping process; stop when the cream is smooth with no visible grains, before it separates.`,
			`Từ từ trộn ${cream} vào trong quy trình đánh kem; dừng khi kem mịn, không còn hạt nhìn thấy được và trước khi tách nước.`,
			'unknown',
			cream,
		)
	}
	return null
}

// Only reconstruct accepted typed decisions. Do not feed fabricated reports to the classifier.
export function acceptedSimulation(
	context: DeterministicRecoveryContext,
	intent: Exclude<RecoveryIntent, 'abstain'>,
	filling: boolean,
) {
	if (context.allergenFlags.length || !currentStepIsEditable(context))
		return null
	if (!filling) return deterministicJob(context, intent, intent)
	const current = context.steps[context.currentIndex]?.instruction
	if (!current || intent !== 'oversalted') return null
	return overSaltSimulation(context, '', true)
}

/** Pure simulation: derive typed actions, never presentation strings. */
export function simulateRecovery(
	context: DeterministicRecoveryContext,
	mistake: string,
	forcedIntent?: RecoveryIntent,
): RecoverySimulation | null {
	if (
		!mistake.trim() ||
		context.currentIndex < 0 ||
		context.currentIndex >= context.steps.length
	)
		return null
	const overSalt = overSaltSimulation(context, mistake)
	if (overSalt) return overSalt
	const job = deterministicJob(context, mistake, forcedIntent)
	if (job) return job
	const understanding = understandRecoveryReport(
		mistake,
		context.ingredients,
		context.locale,
	)
	const currentInstruction =
		context.steps[context.currentIndex]?.instruction ?? ''
	if (
		!understanding ||
		!ingredientInInstruction(
			understanding.ingredient,
			currentInstruction,
			context.locale,
		)
	) {
		if (context.allergenFlags.length > 0) return null
		// Preserve the narrow legacy omission for the exact, already-supported
		// phrasing. Broader reports must go through the fail-closed understanding
		// path above.
		const candidates = context.ingredients.filter(
			ingredient =>
				typeof ingredient === 'string' &&
				!!ingredient.trim() &&
				explicitlyReportedExcess(mistake, ingredient),
		)
		if (candidates.length !== 1) return null
		const ingredient = candidates[0]
		const matches = context.steps
			.filter(
				step =>
					step.step_index > context.currentIndex &&
					!context.protectedIndices?.has(step.step_index),
			)
			.map(step => ({
				step,
				instruction: repeatedAdditionStep(step.instruction, ingredient),
			}))
			.filter(
				(item): item is { step: RecoveryStep; instruction: string } =>
					!!item.instruction,
			)
		if (matches.length !== 1) return null
		const detectedLocale =
			context.locale ??
			(/(?:tôi|mình)\s+(?:đã cho|lỡ cho)\s+(?:quá nhiều|hết)/iu.test(mistake)
				? 'vi'
				: undefined)
		return {
			understanding: {
				ingredient,
				displayIngredient: cookingIngredientDisplay(
					detectedLocale ?? 'en',
					ingredient,
				),
				state: 'unknown',
			},
			confirmedAvailable: [...(context.confirmedAvailable ?? [])],
			locale: detectedLocale,
			actions: [
				{
					kind: 'omit_future_repeat',
					ingredient,
					state: 'unknown',
					step_index: matches[0].step.step_index,
					instruction: matches[0].instruction,
				},
			],
		}
	}
	const ingredient = understanding.ingredient
	// A restricted profile may receive only non-consumptive safety guidance.
	// Never carry pantry suggestions or future edits across this boundary.
	if (context.allergenFlags.length > 0) {
		return {
			understanding,
			confirmedAvailable: [],
			locale: context.locale,
			actions: [
				{
					kind: 'conditional_safety',
					ingredient,
					state: understanding.state,
				},
			],
		}
	}
	const matches = futureRepeatEdits(context, ingredient)
	if (!matches) return null
	const actions: RecoverySimulationAction[] = [
		{ kind: 'conditional_safety', ingredient, state: understanding.state },
	]
	const base =
		understanding.state === 'mixed' ? confirmedUnseasonedBase(context) : null
	if (base)
		actions.push({
			kind: 'gradual_combine',
			ingredient,
			state: understanding.state,
			base,
		})
	if (matches.length === 1)
		actions.push({
			kind: 'omit_future_repeat',
			ingredient,
			state: understanding.state,
			step_index: matches[0].step.step_index,
			instruction: matches[0].instruction,
		})
	return {
		understanding,
		confirmedAvailable: [...(context.confirmedAvailable ?? [])],
		locale: context.locale,
		actions,
	}
}

function validSimulation(simulation: RecoverySimulation) {
	return (
		simulation.actions.length > 0 &&
		simulation.actions.every(action =>
			action.kind === 'conditional_safety'
				? !!action.ingredient.trim() && !('step_index' in action)
				: action.kind === 'gradual_combine'
					? !!action.base?.trim() && !('step_index' in action)
					: action.kind === 'job_guidance'
						? !!action.job &&
							!!action.instruction?.trim() &&
							(action.step_index === undefined ||
								(Number.isInteger(action.step_index) &&
									!!action.stepInstruction?.trim()))
						: Number.isInteger(action.step_index) &&
							!!action.instruction?.trim(),
		) &&
		simulation.confirmedAvailable.every(
			available => typeof available === 'string' && !!available.trim(),
		)
	)
}

export function recoveryProposalFromSimulation(
	simulation: RecoverySimulation,
): RecoveryProposal | null {
	if (!validSimulation(simulation)) return null
	const omitted = simulation.actions.find(
		action => action.kind === 'omit_future_repeat',
	)
	const combined = simulation.actions.find(
		action => action.kind === 'gradual_combine',
	)
	const job = simulation.actions.find(action => action.kind === 'job_guidance')
	const legacyOnly = simulation.actions.every(
		action => action.kind === 'omit_future_repeat',
	)
	const locale = simulation.locale
	const immediate =
		job?.instruction ??
		(legacyOnly
			? localeIsVietnamese(locale)
				? `Không thêm ${simulation.understanding.displayIngredient} nữa.`
				: `Do not add more ${simulation.understanding.displayIngredient}.`
			: combined
				? localeIsVietnamese(locale)
					? `Chỉ trộn dần phần ${combined.base} không nêm đã được xác nhận; không đoán lượng và không nếm khi còn sống.`
					: `Only combine the confirmed unseasoned ${combined.base} gradually; do not guess an amount or taste it raw.`
				: omitted
					? localeIsVietnamese(locale)
						? `Không thêm ${simulation.understanding.displayIngredient} nữa. ${recoveryGuidance(simulation.understanding, locale)}`
						: `Do not add more ${simulation.understanding.displayIngredient}. ${recoveryGuidance(simulation.understanding, locale)}`
					: recoveryGuidance(simulation.understanding, locale))
	return {
		immediate,
		steps: [
			...(job?.step_index !== undefined && job.stepInstruction
				? [{ step_index: job.step_index, instruction: job.stepInstruction }]
				: []),
			...(omitted?.step_index !== undefined && omitted.instruction
				? [{ step_index: omitted.step_index, instruction: omitted.instruction }]
				: []),
		].sort((a, b) => a.step_index - b.step_index),
		summary: job
			? localeIsVietnamese(locale)
				? 'Đề xuất chỉ chỉnh bước hiện tại hoặc lần thêm muối lặp lại; các bước đã hoàn thành không thay đổi.'
				: 'Only the current process or repeated salt addition is adjusted; completed steps remain unchanged.'
			: legacyOnly
				? localeIsVietnamese(locale)
					? 'Chỉ bỏ qua lần thêm lặp lại ở bước phía sau; các bước đã làm không thay đổi.'
					: 'Only the repeated addition in a later step is omitted; completed steps are unchanged.'
				: recoverySummary(simulation.understanding, !!omitted, locale),
	}
}

export function deterministicRecoveryProposal(
	context: DeterministicRecoveryContext,
	mistake: string,
	forcedIntent?: RecoveryIntent,
): RecoveryProposal | null {
	const simulation = simulateRecovery(context, mistake, forcedIntent)
	return simulation ? recoveryProposalFromSimulation(simulation) : null
}

// The current cue is separate from the recipe. Only future, unprotected
// instructions may be replaced by the same accepted proposal.
export function parseRecoveryProposal(
	value: unknown,
	currentIndex: number,
	stepCount: number,
	protectedIndices: ReadonlySet<number>,
): RecoveryProposal | 'abstain' | null {
	if (!value || typeof value !== 'object') return null
	const result = value as { status?: unknown; proposal?: unknown }
	if (result.status === 'abstain') return 'abstain'
	if (
		result.status !== 'proposed' ||
		!result.proposal ||
		typeof result.proposal !== 'object'
	)
		return null
	const proposal = result.proposal as {
		immediate?: unknown
		steps?: unknown
		summary?: unknown
	}
	if (
		typeof proposal.immediate !== 'string' ||
		!proposal.immediate.trim() ||
		proposal.immediate.length > 1200 ||
		typeof proposal.summary !== 'string' ||
		!proposal.summary.trim() ||
		proposal.summary.length > 400 ||
		!Array.isArray(proposal.steps) ||
		proposal.steps.length > Math.min(stepCount, 8)
	)
		return null
	const seen = new Set<number>()
	const steps: RecoveryStep[] = []
	for (const item of proposal.steps) {
		if (!item || typeof item !== 'object') return null
		const { step_index: index, instruction } = item as Partial<RecoveryStep>
		if (
			typeof index !== 'number' ||
			!Number.isInteger(index) ||
			index <= currentIndex ||
			index >= stepCount ||
			seen.has(index) ||
			protectedIndices.has(index) ||
			typeof instruction !== 'string' ||
			!instruction.trim() ||
			instruction.length > 1200 ||
			(steps.length > 0 && index <= steps[steps.length - 1].step_index)
		)
			return null
		seen.add(index)
		steps.push({ step_index: index, instruction: instruction.trim() })
	}
	return {
		immediate: proposal.immediate.trim(),
		steps,
		summary: proposal.summary.trim(),
	}
}
