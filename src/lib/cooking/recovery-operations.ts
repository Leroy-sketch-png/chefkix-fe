import type { CookStepRecoveryRequest } from '@/services/ai'
import type { RecoveryProposal } from './step-recovery'

// Independent preparation, technique and stop phrases. No provider prose.
type Pair = [string, string]
const preparation = new Map<string, Pair>([
	['pause', ['Pause the current motion.', 'Tạm dừng thao tác.']],
	['off_heat', ['Take the pan off the heat.', 'Nhấc nồi khỏi bếp.']],
	['cover', ['Cover the dough.', 'Đậy bột lại.']],
	[
		'uncover',
		[
			'Lift the lid away from you to release steam.',
			'Mở nắp theo hướng ra xa người để thoát hơi.',
		],
	],
	['lower_heat', ['Lower the heat.', 'Hạ lửa.']],
])
type Method = {
	process: RegExp
	prepare: string[]
	until: string[]
	words: Pair
}
const methods = new Map<string, Method>([
	[
		'ease_simmer',
		{
			process: /\bsimmer|liu riu|nhỏ lửa|lửa nhỏ/iu,
			prepare: ['lower_heat'],
			until: ['gentle_bubbles'],
			words: [
				'Watch the surface and adjust the heat down gradually. Keep the original cooking time and doneness checks.',
				'Quan sát mặt nồi và hạ lửa từ từ. Giữ nguyên thời gian nấu và yêu cầu về độ chín.',
			],
		},
	],
	[
		'reduce',
		{
			process: /simmer|reduce|boil|heat|cook|đun|nấu|cô đặc|sôi/iu,
			prepare: ['lower_heat'],
			until: ['coats'],
			words: [
				'Simmer gently, stirring and checking a cooled spoonful as the liquid reduces.',
				'Đun liu riu và khuấy đều. Để nguội một ít trên thìa để kiểm tra độ sệt.',
			],
		},
	],
	[
		'blot',
		{
			process:
				/coat|cube|slice|cut|drain|dry|press|season|dredge|pat |thái|cắt|ép|ráo|thấm|áo bột|ướp/iu,
			prepare: ['pause'],
			until: ['blotted'],
			words: [
				'Gently press the wet surfaces between clean kitchen towels. Lift and check without crushing the pieces.',
				'Dùng khăn bếp sạch thấm nhẹ các mặt còn ướt. Nhấc khăn kiểm tra, tránh ép nát.',
			],
		},
	],
	[
		'loosen_water',
		{
			process: /mix|stir|blend|whisk|pur[eé]e|simmer|trộn|khuấy|xay|đánh|đun/iu,
			prepare: ['pause', 'off_heat'],
			until: ['pourable'],
			words: [
				'Stop any moving blades. Stir in plain water gradually, checking the flow after each addition.',
				'Tắt máy và chờ lưỡi dao dừng hẳn. Khuấy thêm từng chút nước lọc và kiểm tra độ chảy sau mỗi lần thêm.',
			],
		},
	],
	[
		'hydrate_water',
		{
			process: /knead|mix|pulse|work|nhào|nhồi|trộn/iu,
			prepare: ['pause'],
			until: ['cohesive'],
			words: [
				'Work in plain water little by little, checking the dough between additions with the mixer stopped.',
				'Trộn từng chút nước lọc vào bột. Tắt máy trước mỗi lần kiểm tra bột.',
			],
		},
	],
	[
		'whisk',
		{
			process:
				/dressing|vinaigrette|sốt trộn|sốt dầu|sauce|gravy|roux|nước sốt|sốt kem/iu,
			prepare: ['pause', 'off_heat'],
			until: ['emulsified', 'smooth'],
			words: [
				'Whisk briskly from the centre out to the sides.',
				'Đánh nhanh từ giữa ra sát thành tô.',
			],
		},
	],
	[
		'rest',
		{
			process: /roll|stretch|shape|cán|tạo hình|(?:dàn|kéo)(?: mép)? bột/iu,
			prepare: ['pause'],
			until: ['relaxed'],
			words: [
				'Cover the dough and let it rest briefly, then try a gentle stretch.',
				'Đậy bột lại, cho nghỉ một lát rồi kéo thử nhẹ.',
			],
		},
	],
	[
		'evaporate',
		{
			process:
				/simmer|steam|cook|saut[eé]|stir.fry|pan.fry|nấu|hấp|xào|áp chảo/iu,
			prepare: ['uncover', 'lower_heat'],
			until: ['no_pool'],
			words: [
				'Let excess water evaporate gently without a lid. Watch the bottom to avoid scorching.',
				'Để nước dư bay hơi trên lửa nhỏ, không đậy nắp. Canh đáy nồi để tránh khét.',
			],
		},
	],
	[
		'drain',
		{
			process: /filling|slaw|salad|drain|nhân|gỏi|trộn|ráo/iu,
			prepare: ['pause'],
			until: ['no_pool'],
			words: [
				'Tilt the bowl and drain only the loose vegetable liquid without crushing the vegetables.',
				'Nghiêng tô và chắt nước rau dư, không ép nát rau.',
			],
		},
	],
	[
		'continue_boil',
		{
			process: /boil|simmer|luộc|nước sôi/iu,
			prepare: ['lower_heat'],
			until: ['firm_center'],
			words: [
				'Keep the water gently boiling and cut a piece of pasta to check the centre.',
				'Giữ nước sôi nhẹ và cắt thử một miếng mì để kiểm tra lõi.',
			],
		},
	],
	[
		'continue_proof',
		{
			process: /proof|rise|ferment|ủ bột|ủ đến/iu,
			prepare: ['cover'],
			until: ['risen'],
			words: [
				'Keep the original proofing conditions. Compare the dough to its starting level without adding heat.',
				'Giữ điều kiện ủ theo công thức. So độ nở với mức ban đầu, không tăng nhiệt.',
			],
		},
	],
	[
		'spread',
		{
			process: /roast|baking sheet|khay nướng|nướng rau|nướng .{0,36}khay/iu,
			prepare: ['pause'],
			until: ['dry_surface'],
			words: [
				'Use oven gloves to take out the tray. Space the vegetables in one layer with tongs and resume roasting at the stated temperature.',
				'Dùng găng cách nhiệt lấy khay ra. Dùng kẹp dàn rau thành một lớp có khoảng trống và nướng tiếp ở nhiệt độ đã cho.',
			],
		},
	],
])
const endpoints = new Map<string, Pair>([
	[
		'gentle_bubbles',
		[
			'Check for small, occasional bubbles instead of a rolling boil.',
			'Kiểm tra để chỉ còn bọt nhỏ nổi lác đác, không sôi sùng sục.',
		],
	],
	[
		'coats',
		[
			'Stop when a thin layer clings to the back of the spoon.',
			'Dừng khi hỗn hợp bám thành lớp mỏng trên lưng thìa.',
		],
	],
	[
		'blotted',
		[
			'Check for a dry surface without visible beads of water.',
			'Kiểm tra bề mặt đã khô, không còn giọt nước.',
		],
	],
	[
		'pourable',
		[
			'Stop when it pours in a smooth, continuous stream.',
			'Dừng khi hỗn hợp chảy thành dòng đều, không đứt quãng.',
		],
	],
	[
		'cohesive',
		[
			'Stop as soon as the dough holds together without dry crumbs.',
			'Dừng khi bột vừa kết thành khối và không còn vụn khô.',
		],
	],
	[
		'emulsified',
		[
			'Check that the oil is dispersed and no slick remains.',
			'Kiểm tra dầu đã phân tán đều và không còn lớp dầu nổi.',
		],
	],
	[
		'smooth',
		[
			'Check that no lumps remain and finish the required cooking.',
			'Kiểm tra sốt đã mịn và nấu đủ theo yêu cầu.',
		],
	],
	[
		'relaxed',
		[
			'Check that the dough holds its shape without snapping back.',
			'Kiểm tra bột giữ hình và không co lại.',
		],
	],
	[
		'no_pool',
		[
			'Check that liquid no longer pools at the bottom.',
			'Kiểm tra đáy không còn đọng nước.',
		],
	],
	[
		'firm_center',
		[
			'Check for a firm centre with no chalky core.',
			'Kiểm tra mì vẫn săn và không còn lõi trắng cứng.',
		],
	],
	[
		'risen',
		[
			'Check the recipe’s rise target. Pause if the time limit is reached first.',
			'Kiểm tra độ nở theo công thức. Dừng lại nếu đã hết thời gian mà bột chưa đủ nở.',
		],
	],
	[
		'dry_surface',
		['Check for dry, browning edges.', 'Kiểm tra mép rau đã khô và vàng.'],
	],
])

export function operationVariants(
	value: unknown,
	request: CookStepRecoveryRequest,
	protectedIndices: ReadonlySet<number>,
): Record<'en' | 'vi', RecoveryProposal> | null {
	if (
		!request.action_mode ||
		!request.intent_only ||
		request.allergen_flags.length ||
		request.dietary_restrictions.length ||
		request.applied_swaps?.length ||
		protectedIndices.size ||
		!value ||
		typeof value !== 'object'
	)
		return null
	const op = value as Record<string, unknown>
	const index = request.current_step_index
	if (
		Object.keys(op).sort().join(',') !==
			'before,prepare,step,technique,until' ||
		op.step !== index ||
		request.completed_step_indices?.includes(index) ||
		[op.prepare, op.technique, op.until].some(
			k => typeof k !== 'string' || !/^[a-z_]+$/.test(k),
		)
	)
		return null
	const method = methods.get(String(op.technique))
	const prep = preparation.get(String(op.prepare))
	const endpoint = endpoints.get(String(op.until))
	const current = request.steps[index]?.instruction ?? ''
	if (op.technique === 'loosen_water' || op.technique === 'hydrate_water') {
		const plain = (name: string) => /^(?:water|nước)$/iu.test(name.trim())
		if (
			!request.ingredients.some(plain) ||
			!request.confirmed_available.some(plain)
		)
			return null
		if (
			op.technique === 'hydrate_water'
				? !/dough|khối bột|bột bánh|nhào bột/iu.test(current)
				: !/sauce|soup|gravy|pur[eé]e|súp|sốt|xốt|canh/iu.test(current)
		)
			return null
	}
	if (
		op.technique === 'blot' &&
		!/tofu|vegetable|mushroom|zucchini|cucumber|cabbage|spinach|tomato|potato|carrot|cauliflower|broccoli|onion|đậu phụ|đậu hũ|nấm|rau|bí ngòi|bắp cải|dưa chuột|cà rốt|cà chua|súp lơ|hành tây/iu.test(
			current,
		)
	)
		return null
	if (
		(op.technique === 'reduce' || op.technique === 'ease_simmer') &&
		!/sauce|soup|gravy|glaze|syrup|pur[eé]e|compote|súp|sốt|xốt|canh|si rô/iu.test(
			current,
		)
	)
		return null
	if (
		!method ||
		!prep ||
		!endpoint ||
		!method.process.test(current) ||
		!method.prepare.includes(String(op.prepare)) ||
		!method.until.includes(String(op.until))
	)
		return null
	if (
		op.technique === 'whisk' &&
		(op.until === 'emulsified') !==
			/dressing|vinaigrette|sốt trộn|sốt dầu/iu.test(current)
	)
		return null
	if (
		op.technique === 'evaporate' &&
		(op.prepare === 'uncover') !==
			/\bcovered\b|\bcover\b|lid on|đậy nắp/iu.test(
				current + ' ' + request.mistake,
			)
	)
		return null
	const next = request.steps[index + 1]
	if (
		op.before !== null &&
		(op.before !== index + 1 ||
			!next ||
			next.step_index !== op.before ||
			request.completed_step_indices?.includes(next.step_index))
	)
		return null
	const render = (locale: 'en' | 'vi') => {
		const i = locale === 'vi' ? 1 : 0
		const check = endpoint[i]
		const immediate = [prep[i], method.words[i], check].join(' ')
		return {
			immediate,
			summary:
				locale === 'vi'
					? 'Chỉ áp dụng trong phiên này. Giữ nguyên thời gian và yêu cầu an toàn. Tải lại sẽ xóa điều chỉnh này.'
					: 'This session only. Keep the original timing and safety requirements. Reloading clears this adjustment.',
			steps:
				op.before === null
					? []
					: [
							{
								step_index: next.step_index,
								instruction: check + ' ' + next.instruction,
							},
						],
		}
	}
	const en = render('en'),
		vi = render('vi')
	if ([en, vi].some(p => p.steps.some(s => s.instruction.length > 1200)))
		return null
	return { en, vi }
}
