import { seedInstructionsVi } from './seed-instructions-vi'
import { recoveryDisplayCopy } from './recovery-copy'
import reviewedSeedStepsVi from '../seed-step-vi.json'
import {
	localizedRecipeStep,
	localizedReviewedNote,
} from '../recipe-localization'

// Exact, reviewed phrases only. Unknown or edited instructions stay verbatim.
const VI_TITLES: Readonly<Record<string, string>> = {
	'Pho Bo Ha Noi': 'Phở bò Hà Nội',
	'Banh Mi Thit Nguoi': 'Bánh mì thịt nguội',
	'Bun Bo Hue': 'Bún bò Huế',
	'Tonkotsu Ramen': 'Ramen Tonkotsu',
	'Japanese Gyoza': 'Gyoza Nhật Bản',
	'Katsu Curry': 'Cà ri katsu',
	'Butter Chicken': 'Gà cà ri bơ',
	'Dal Makhani': 'Đậu lăng Dal Makhani',
	'Biryani Hyderabadi': 'Biryani kiểu Hyderabad',
	'Carbonara Classica': 'Carbonara cổ điển',
	'Cacio e Pepe': 'Mì Cacio e Pepe',
	'Osso Buco alla Milanese': 'Osso Buco kiểu Milan',
	'Kimchi Jjigae': 'Canh kimchi Jjigae',
	Bibimbap: 'Cơm trộn Bibimbap',
	'Korean Fried Chicken': 'Gà rán Hàn Quốc',
	'Pad Thai': 'Mì xào Pad Thai',
	'Thai Green Curry': 'Cà ri xanh Thái Lan',
	Carnitas: 'Thịt heo Carnitas',
	'Tacos Al Pastor': 'Tacos thịt heo Al Pastor',
	'Texas Brisket': 'Ức bò hun khói kiểu Texas',
	'Smash Burger': 'Burger bò ép giòn',
	Shakshuka: 'Trứng sốt cà chua Shakshuka',
	'Greek Moussaka': 'Moussaka Hy Lạp',
	'French Onion Soup': 'Súp hành tây kiểu Pháp',
	'Coq Au Vin': 'Gà hầm rượu vang (Coq Au Vin)',
	Falafel: 'Chả đậu gà Falafel',
	'Vegan Buddha Bowl': 'Bowl rau củ thuần chay Buddha',
	'Mushroom Risotto': 'Risotto nấm',
	'Garlic Fried Rice': 'Cơm chiên tỏi',
	'Egg Drop Soup': 'Súp trứng',
	'Protein Power Bowl': 'Bowl giàu đạm',
	'Overnight Oats': 'Yến mạch ngâm qua đêm',
	'Jerk Chicken': 'Gà nướng Jerk',
	'Moroccan Lamb Tagine': 'Tagine cừu kiểu Maroc',
	'Dumplings (Jiaozi)': 'Bánh chẻo (Jiaozi)',
	'Spaghetti Aglio e Olio': 'Spaghetti tỏi và dầu ô liu',
	'Sourdough Bread': 'Bánh mì men chua',
	'Creme Brulee': 'Kem trứng đường cháy (Crème brûlée)',
	'Banana Bread': 'Bánh mì chuối',
	'Peri-Peri Chicken': 'Gà Peri-Peri',
	'Khao Soi': 'Mì Khao Soi',
	Arepas: 'Bánh ngô Arepas',
	'Miso Black Cod': 'Cá tuyết đen sốt miso',
	'Ube Pandesal': 'Bánh mì khoai tím Ube Pandesal',
}

const VI_STEPS: Readonly<Record<string, string>> = {
	'Char aromatics': 'Nướng xém nguyên liệu tạo hương',
	'Toast spices': 'Rang gia vị',
	'Blanch bones': 'Chần xương',
	'Build broth': 'Nấu nước dùng',
	'Season broth': 'Nêm nước dùng',
	'Assemble bowls': 'Xếp nguyên liệu vào tô',
	'Quick pickle veggies': 'Muối chua rau củ nhanh',
	'Warm baguettes': 'Làm nóng bánh mì',
	'Spread pate': 'Phết pa-tê',
	'Layer meats': 'Xếp các lớp thịt',
	'Add toppings': 'Thêm đồ ăn kèm',
	'Prepare lemongrass paste': 'Làm sả xay',
	'Bloom annatto oil': 'Phi hạt điều màu lấy dầu',
	Assemble: 'Xếp nguyên liệu',
	'Rolling boil': 'Đun sôi mạnh',
	'Make tare': 'Pha nước nêm tare',
	'Braise chashu': 'Om thịt chashu',
	'Marinated eggs': 'Ngâm trứng với nước ướp',
	'Assemble bowl': 'Xếp nguyên liệu vào tô',
	'Prepare filling': 'Chuẩn bị nhân',
	'Fold gyoza': 'Gấp gyoza',
	'Pan-fry': 'Chiên áp chảo',
	'Make curry': 'Nấu cà ri',
	'Bread the pork': 'Áo bột và vụn bánh mì cho thịt heo',
	'Fry katsu': 'Chiên katsu',
	Plate: 'Bày ra đĩa',
	'Marinate chicken': 'Ướp gà',
	'Grill chicken': 'Nướng gà',
	'Juicy, well-seasoned chicken': 'Thịt gà mềm mọng, thấm đều gia vị',
	'Make makhani sauce': 'Nấu sốt makhani',
	Combine: 'Trộn chung',
	Finish: 'Hoàn tất',
	'Soak lentils': 'Ngâm đậu lăng',
	'Pressure cook': 'Nấu bằng nồi áp suất',
	'Make tadka': 'Phi gia vị làm tadka',
	'Slow simmer': 'Ninh nhỏ lửa',
	'Marinate meat': 'Ướp thịt',
	'Par-cook rice': 'Nấu sơ gạo',
	Layer: 'Xếp từng lớp',
	'Dum cook': 'Ủ chín trong nồi đậy kín',
	'Render guanciale': 'Rán guanciale cho ra mỡ',
	'Make egg mixture': 'Trộn hỗn hợp trứng',
	'Cook pasta': 'Luộc mì',
	'Combine off heat': 'Trộn khi đã tắt bếp',
	'Serve immediately': 'Dùng ngay',
	'Toast pepper': 'Rang tiêu',
	Emulsify: 'Khuấy tạo nhũ tương',
	'Sear shanks': 'Áp chảo thịt bắp',
	'Build base': 'Nấu phần nền',
	Braise: 'Hầm nhỏ lửa',
	'Make gremolata': 'Làm gremolata',
	'Saute pork belly': 'Xào thịt ba chỉ',
	'Add kimchi': 'Thêm kimchi',
	'Add liquid and season': 'Thêm nước và nêm gia vị',
	Simmer: 'Nấu liu riu',
	'Add tofu and serve': 'Thêm đậu phụ và dùng ngay',
	'Prepare namul (vegetables)': 'Chuẩn bị rau namul',
	'Cook bulgogi': 'Nấu bulgogi',
	'Fry eggs': 'Chiên trứng',
	'Brine chicken': 'Ngâm gà trong nước muối',
	Coat: 'Áo bột',
	'First fry': 'Chiên lần một',
	'Second fry': 'Chiên lần hai',
	Glaze: 'Phủ sốt',
	'Soak noodles': 'Ngâm mì',
	'Make pad thai sauce': 'Pha sốt pad thai',
	'Wok fire': 'Xào trên chảo nóng',
	'Toss and finish': 'Đảo đều và hoàn tất',
	'Crack the coconut cream': 'Nấu kem dừa đến khi tách dầu',
	'Build curry': 'Nấu phần cà ri',
	Season: 'Nêm gia vị',
	'Cube and season': 'Thái miếng và ướp gia vị',
	'Braise low and slow': 'Hầm lâu trên lửa nhỏ',
	'Crisp edges': 'Làm giòn các cạnh',
	'Make adobo marinade': 'Pha nước ướp adobo',
	'Marinate pork': 'Ướp thịt heo',
	'Grill with pineapple': 'Nướng cùng dứa',
	'Assemble tacos': 'Xếp nhân vào tacos',
	'Trim brisket': 'Sơ chế ức bò',
	Smoke: 'Hun khói',
	'The stall': 'Giai đoạn nhiệt chững lại',
	Rest: 'Để thịt nghỉ',
	'Make loose balls': 'Vo thịt thành viên lỏng tay',
	'Smash on griddle': 'Ép thịt trên mặt chảo',
	'Cheese and stack': 'Thêm phô mai và xếp bánh',
	'Build sauce': 'Nấu sốt',
	'Make wells': 'Tạo hõm trong sốt',
	'Poach eggs': 'Nấu trứng chín trong sốt',
	'Prep eggplant': 'Sơ chế cà tím',
	'Make meat sauce': 'Nấu sốt thịt',
	'Make bechamel': 'Nấu sốt bechamel',
	'Layer and bake': 'Xếp lớp và nướng',
	'Caramelize onions': 'Om hành đến khi chuyển màu caramen',
	'Deglaze and build': 'Hòa tan lớp nâu đáy nồi và nấu súp',
	'Assemble and broil': 'Xếp vào bát và nướng mặt trên',
	'Sear and flambe': 'Áp chảo và đốt rượu',
	'Braise in wine': 'Hầm trong rượu vang',
	'Finish sauce': 'Hoàn thiện sốt',
	'Soak chickpeas': 'Ngâm đậu gà',
	Process: 'Xay nguyên liệu',
	'Shape and fry': 'Tạo hình và chiên',
	'Roast vegetables': 'Nướng rau củ',
	'Cook quinoa': 'Nấu hạt quinoa',
	'Make tahini dressing': 'Pha sốt tahini',
	'Saute mushrooms': 'Xào nấm',
	'Toast rice': 'Rang gạo',
	'Cook risotto': 'Nấu risotto',
	Mantecatura: 'Trộn bơ và phô mai vào risotto (mantecatura)',
	'Fry garlic': 'Phi tỏi',
	'Fry rice': 'Chiên cơm',
	'Add egg': 'Thêm trứng',
	'Thicken broth': 'Làm sánh nước dùng',
	'Stream eggs': 'Rót trứng thành dòng mảnh',
	'Prep and roast': 'Sơ chế và nướng',
	Refrigerate: 'Để lạnh',
	'Refrigerate overnight': 'Để trong tủ lạnh qua đêm',
	'Make jerk paste': 'Làm hỗn hợp gia vị jerk',
	Marinate: 'Ướp',
	'Grill low then high': 'Nướng lửa nhỏ rồi tăng lửa',
	'Brown lamb': 'Áp chảo thịt cừu cho vàng',
	'Build tagine': 'Xếp nguyên liệu vào nồi tagine',
	'Slow cook': 'Nấu chậm',
	'Make dough': 'Làm bột',
	'Make filling': 'Làm nhân',
	'Wrap dumplings': 'Gói bánh',
	'Cook (boil method)': 'Luộc bánh',
	'Slice garlic': 'Thái tỏi',
	'Cook garlic gently': 'Làm chín tỏi trên lửa nhỏ',
	'Toss with pasta': 'Trộn với mì',
	Autolyse: 'Ủ bột với nước',
	'Add starter and salt': 'Thêm men cái và muối',
	'Stretch and fold': 'Kéo và gấp bột',
	'Bulk ferment': 'Ủ bột lần đầu',
	'Shape and proof': 'Tạo hình và ủ bột',
	'Score and bake': 'Rạch mặt bánh và nướng',
	'Infuse cream': 'Ủ kem với hương liệu',
	'Make custard': 'Pha kem trứng',
	'Bake in water bath': 'Nướng cách thủy',
	'Torch the sugar': 'Khò đường',
	'Mash bananas': 'Nghiền chuối',
	'Mix wet': 'Trộn nguyên liệu ướt',
	'Fold in dry': 'Trộn nhẹ nguyên liệu khô vào',
	Bake: 'Nướng',
	'Make peri-peri sauce': 'Làm sốt peri-peri',
	'Spatchcock and marinate': 'Xẻ gà dẹt và ướp',
	Grill: 'Nướng',
	'Fry curry paste': 'Xào hỗn hợp cà ri',
	'Build soup': 'Nấu nước súp',
	'Crispy noodle topping': 'Làm mì giòn ăn kèm',
	Shape: 'Tạo hình',
	Cook: 'Nấu',
	'Make miso glaze': 'Pha sốt miso phủ mặt',
	Broil: 'Nướng lửa trên',
	'Mix dough': 'Trộn bột',
	Rise: 'Ủ bột nở',
	'Shape and bake': 'Tạo hình và nướng',
}

const VI_GYOZA_TEXT: Readonly<Record<string, string>> = {
	'Pan-fried dumplings with crispy bottoms and juicy pork filling. The perfect bite-sized revelation.':
		'Gyoza áp chảo có đáy giòn và nhân thịt heo mọng nước. Mỗi miếng nhỏ là một bất ngờ đầy hương vị.',
	'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.':
		'Băm nhỏ bắp cải, trộn muối rồi vắt ráo nước. Trộn với thịt heo, tỏi, gừng, nước tương và dầu mè.',
	'Squeeze the cabbage DRY - excess moisture makes soggy gyoza':
		'Vắt bắp cải THẬT RÁO - quá nhiều nước sẽ làm gyoza bị nhão',
	'Smooth, well-mixed filling that holds together':
		'Nhân mịn, trộn đều và kết dính',
	'Juicy but not wet filling': 'Nhân mọng nước nhưng không ướt',
	'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.':
		'Cho 1 thìa cà phê nhân lên vỏ bánh. Làm ướt mép, gấp và xếp 5-7 nếp ở một bên.',
	'Practice makes perfect. Flat bottom needed for the crispy base.':
		'Luyện tập để gấp đều hơn. Cần đáy phẳng để chiên giòn.',
	'Crescent-shaped with uniform pleats along one edge':
		'Hình bán nguyệt, các nếp gấp đều dọc một mép',
	'Overfilling = burst during cooking':
		'Cho quá nhiều nhân sẽ khiến bánh bục khi nấu',
	'Consistent shape and seal': 'Bánh đều hình và kín mép',
	'Oil in hot pan, place gyoza flat-side down. Cook 2 min until golden. Add water, cover, steam 5 min. Uncover, cook until water evaporates and bottoms re-crisp.':
		'Cho dầu vào chảo nóng, đặt gyoza xuống với đáy phẳng úp vào chảo. Chiên 2 phút đến khi vàng. Thêm nước, đậy nắp, hấp 5 phút. Mở nắp, nấu đến khi nước cạn và đáy giòn trở lại.',
	'The steam-then-crisp technique is the whole secret':
		'Bí quyết là hấp trước rồi chiên giòn',
	'Golden crispy bottom, translucent steamed top':
		'Đáy vàng giòn, mặt trên hấp trong',
	'Crispy bottom, juicy inside': 'Đáy giòn, bên trong mọng nước',
	'Originally from China, gyoza was adapted by Japanese soldiers returning from Manchuria after WWII. The lighter filling and pan-frying technique became distinctly Japanese.':
		'Có nguồn gốc từ Trung Quốc, gyoza được các binh sĩ Nhật trở về từ Mãn Châu sau Thế chiến II biến tấu. Nhân thanh nhẹ hơn và kỹ thuật áp chảo tạo nên nét riêng của Nhật Bản.',
	'Tokyo, Japan': 'Tokyo, Nhật Bản',
	'Ground pork': 'Thịt heo xay',
	Cabbage: 'Bắp cải',
	'Gyoza wrappers': 'Vỏ bánh gyoza',
	Garlic: 'Tỏi',
	Ginger: 'Gừng',
	'Green onion': 'Hành lá',
}

// The seed stores action as the lowercased step title.
const VI_ACTIONS = new Map(
	Object.entries(VI_STEPS).map(([text, translation]) => [
		text.toLowerCase(),
		translation,
	]),
)

export function localizedStepText(
	text: string,
	locale: string,
	title?: string,
	description?: string,
): string {
	if (locale.trim().toLowerCase().split(/[-_]/)[0] !== 'vi') return text
	if (title && description != null) {
		const reviewed = localizedRecipeStep(title, description, text, locale)
		if (reviewed !== text) return reviewed
		const note = localizedReviewedNote(text, locale, title, description)
		if (note !== text) return note
	}
	const reviewed: Readonly<Record<string, string>> = reviewedSeedStepsVi
	for (const phrases of [VI_TITLES, VI_STEPS, VI_GYOZA_TEXT]) {
		if (Object.prototype.hasOwnProperty.call(phrases, text))
			return phrases[text]
	}
	return (
		VI_ACTIONS.get(text) ??
		(Object.prototype.hasOwnProperty.call(reviewed, text)
			? reviewed[text]
			: Object.prototype.hasOwnProperty.call(seedInstructionsVi, text)
				? seedInstructionsVi[text]
				: text)
	)
}

/** Localize only the unchanged source-step suffix of provider guidance. */
export function localizedRecoveryInstruction(
	instruction: string,
	originalStep: string,
	locale: string,
): string {
	return recoveryDisplayCopy(
		localizeRecoveryInstruction(instruction, originalStep, locale),
	)
}

function localizeRecoveryInstruction(
	instruction: string,
	originalStep: string,
	locale: string,
): string {
	if (
		locale.trim().toLowerCase().split(/[-_]/)[0] !== 'vi' ||
		!instruction ||
		!originalStep
	)
		return instruction
	const localizedSource = localizedStepText(originalStep, locale)
	if (localizedSource === originalStep) return instruction
	const sourceIndex = instruction.indexOf(originalStep)
	if (sourceIndex < 0) return instruction
	return `${instruction.slice(0, sourceIndex)}${localizedSource}${instruction.slice(
		sourceIndex + originalStep.length,
	)}`
}
