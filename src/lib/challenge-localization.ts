// Match the complete catalog wording so new rules never inherit an old translation.
const daily = [
	[
		'Italian Day 🍝',
		'Cook an Italian dish in an hour or less',
		'Ngày món Ý',
		'Nấu một món Ý trong tối đa 60 phút',
	],
	[
		'Veggie Friday 🥗',
		'Cook a vegetarian dish',
		'Thứ Sáu ăn chay',
		'Nấu một món chay',
	],
	[
		'French Flair 🥐',
		'Cook a French dish in an hour or less',
		'Hương vị Pháp',
		'Nấu một món Pháp trong tối đa 60 phút',
	],
	[
		'Mediterranean Vibes 🫒',
		'Cook a Mediterranean favorite',
		'Vị Địa Trung Hải',
		'Nấu một món Địa Trung Hải yêu thích',
	],
	[
		'Quick Meal ⚡',
		'Cook a meal in 30 minutes or less',
		'Bữa ăn nhanh',
		'Nấu một bữa trong tối đa 30 phút',
	],
	[
		'Taco Tuesday 🌮',
		'Cook a Mexican dish in an hour or less',
		'Thứ Ba taco',
		'Nấu một món Mexico trong tối đa 60 phút',
	],
	[
		'Asian Fusion 🥢',
		'Cook a dish from an Asian cuisine',
		'Bếp châu Á',
		'Nấu một món châu Á',
	],
	[
		'Indian Spices 🍛',
		'Cook an Indian dish in an hour or less',
		'Gia vị Ấn Độ',
		'Nấu một món Ấn Độ trong tối đa 60 phút',
	],
	[
		'Plant Power 🌱',
		'Cook a vegan dish',
		'Bữa ăn thuần chay',
		'Nấu một món thuần chay',
	],
	[
		'Chicken Challenge 🍗',
		'Cook with chicken today',
		'Thử tài nấu gà',
		'Hôm nay nấu một món với thịt gà',
	],
	[
		'Seafood Day 🦐',
		'Cook with fish or shellfish today',
		'Ngày hải sản',
		'Nấu một món với cá hoặc hải sản có vỏ',
	],
	[
		'Express Cook 🏃',
		'Cook a meal in 20 minutes or less',
		'Vào bếp siêu tốc',
		'Nấu một bữa trong tối đa 20 phút',
	],
	[
		'Spice It Up 🌶️',
		'Cook with chili, pepper, or another spicy ingredient',
		'Thêm vị cay',
		'Nấu với ớt, tiêu hoặc gia vị cay khác',
	],
	[
		'American Classics 🍔',
		'Cook an American classic',
		'Món Mỹ kinh điển',
		'Nấu một món Mỹ kinh điển',
	],
] as const

export function localizedDailyChallenge<
	T extends { title: string; description: string },
>(challenge: T, locale: string) {
	if (!/^vi(?:$|[-_])/i.test(locale)) return challenge
	const entry = daily.find(
		([title, description]) =>
			challenge.title === title && challenge.description === description,
	)
	return entry
		? { ...challenge, title: entry[2], description: entry[3] }
		: challenge
}
