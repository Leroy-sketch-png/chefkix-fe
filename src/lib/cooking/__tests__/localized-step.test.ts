import {
	localizedRecoveryInstruction,
	localizedStepText,
} from '../localized-step'

// Exact titles and step labels from the authored seed, independent of the map.
const recipeTitles =
	`Pho Bo Ha Noi|Banh Mi Thit Nguoi|Bun Bo Hue|Tonkotsu Ramen|Japanese Gyoza|
Katsu Curry|Butter Chicken|Dal Makhani|Biryani Hyderabadi|Carbonara Classica|Cacio e Pepe|
Osso Buco alla Milanese|Kimchi Jjigae|Bibimbap|Korean Fried Chicken|Pad Thai|Thai Green Curry|
Carnitas|Tacos Al Pastor|Texas Brisket|Smash Burger|Shakshuka|Greek Moussaka|French Onion Soup|
Coq Au Vin|Falafel|Vegan Buddha Bowl|Mushroom Risotto|Garlic Fried Rice|Egg Drop Soup|
Protein Power Bowl|Overnight Oats|Jerk Chicken|Moroccan Lamb Tagine|Dumplings (Jiaozi)|
Spaghetti Aglio e Olio|Sourdough Bread|Creme Brulee|Banana Bread|Peri-Peri Chicken|Khao Soi|
Arepas|Miso Black Cod|Ube Pandesal`
		.split('|')
		.map(text => text.trim())

const stepTitles =
	`Char aromatics|Toast spices|Blanch bones|Build broth|Season broth|Assemble bowls|
Quick pickle veggies|Warm baguettes|Spread pate|Layer meats|Add toppings|Prepare lemongrass paste|
Bloom annatto oil|Assemble|Rolling boil|Make tare|Braise chashu|Marinated eggs|Assemble bowl|
Prepare filling|Fold gyoza|Pan-fry|Make curry|Bread the pork|Fry katsu|Plate|Marinate chicken|
Grill chicken|Make makhani sauce|Combine|Finish|Soak lentils|Pressure cook|Make tadka|Slow simmer|
Marinate meat|Par-cook rice|Layer|Dum cook|Render guanciale|Make egg mixture|Cook pasta|
Combine off heat|Serve immediately|Toast pepper|Emulsify|Sear shanks|Build base|Braise|
Make gremolata|Saute pork belly|Add kimchi|Add liquid and season|Simmer|Add tofu and serve|
Prepare namul (vegetables)|Cook bulgogi|Fry eggs|Brine chicken|Coat|First fry|Second fry|Glaze|
Soak noodles|Make pad thai sauce|Wok fire|Toss and finish|Crack the coconut cream|Build curry|
Season|Cube and season|Braise low and slow|Crisp edges|Make adobo marinade|Marinate pork|
Grill with pineapple|Assemble tacos|Trim brisket|Smoke|The stall|Rest|Make loose balls|
Smash on griddle|Cheese and stack|Build sauce|Make wells|Poach eggs|Prep eggplant|Make meat sauce|
Make bechamel|Layer and bake|Caramelize onions|Deglaze and build|Assemble and broil|
Marinate chicken|Sear and flambe|Braise in wine|Finish sauce|Soak chickpeas|Process|Shape and fry|
Roast vegetables|Cook quinoa|Make tahini dressing|Saute mushrooms|Toast rice|Cook risotto|
Mantecatura|Fry garlic|Fry rice|Add egg|Thicken broth|Stream eggs|Prep and roast|
Refrigerate overnight|Make jerk paste|Marinate|Grill low then high|Brown lamb|Build tagine|
Slow cook|Make dough|Make filling|Wrap dumplings|Cook (boil method)|Slice garlic|Cook garlic gently|
Toss with pasta|Autolyse|Add starter and salt|Stretch and fold|Bulk ferment|Shape and proof|
Score and bake|Infuse cream|Make custard|Bake in water bath|Torch the sugar|Mash bananas|Mix wet|
Fold in dry|Bake|Make peri-peri sauce|Spatchcock and marinate|Grill|Fry curry paste|Build soup|
Crispy noodle topping|Shape|Cook|Make miso glaze|Broil|Mix dough|Rise|Shape and bake`
		.split('|')
		.map(text => text.trim())

describe('localizedStepText', () => {
	it('keeps edited text and English unchanged while translating reviewed instructions', () => {
		const source =
			'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.'
		expect(localizedStepText(source, 'en')).toBe(source)
		expect(localizedStepText(source, 'vi')).toContain('dầu mè')
		expect(localizedStepText(source + ' Edited.', 'vi')).toBe(
			source + ' Edited.',
		)
	})
	it('covers every authored recipe and step title in Vietnamese', () => {
		expect(recipeTitles).toHaveLength(44)
		for (const text of [...recipeTitles, ...stepTitles]) {
			expect(localizedStepText(text, 'vi')).not.toBe(text)
			expect(localizedStepText(text, 'en')).toBe(text)
		}
		for (const text of stepTitles) {
			expect(localizedStepText(text.toLowerCase(), 'vi')).toBe(
				localizedStepText(text, 'vi'),
			)
		}
		expect(localizedStepText('Japanese Gyoza', 'vi-VN')).toBe('Gyoza Nhật Bản')
		expect(localizedStepText('Prepare filling', 'vi')).toBe('Chuẩn bị nhân')
		expect(localizedStepText('Juicy but not wet filling', 'vi')).toBe(
			'Nhân mọng nước nhưng không ướt',
		)
		expect(
			localizedStepText('Smooth, well-mixed filling that holds together', 'vi'),
		).toBe('Nhân mịn, trộn đều và kết dính')
	})

	it('preserves the Gyoza instructions, quantities, and cautions', () => {
		const chop =
			'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.'
		const fold =
			'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.'
		const fry =
			'Oil in hot pan, place gyoza flat-side down. Cook 2 min until golden. Add water, cover, steam 5 min. Uncover, cook until water evaporates and bottoms re-crisp.'
		expect(localizedStepText(chop, 'vi')).toBe(
			'Băm nhỏ bắp cải, trộn muối rồi vắt ráo nước. Trộn với thịt heo, tỏi, gừng, nước tương và dầu mè.',
		)
		expect(localizedStepText(fold, 'vi')).toContain('1 thìa cà phê')
		expect(localizedStepText(fold, 'vi')).toContain('5-7 nếp')
		expect(localizedStepText(fry, 'vi')).toContain('2 phút')
		expect(localizedStepText(fry, 'vi')).toContain('hấp 5 phút')
		expect(
			localizedStepText(
				'Squeeze the cabbage DRY - excess moisture makes soggy gyoza',
				'vi',
			),
		).toContain('THẬT RÁO')
		expect(
			localizedStepText('Overfilling = burst during cooking', 'vi'),
		).not.toBe('Overfilling = burst during cooking')
	})

	it('leaves unknown, edited, and non-Vietnamese text unchanged', () => {
		for (const text of [
			'PREPARE FILLING',
			'Prepare filling!',
			'Cook for 7 min',
			'constructor',
			'',
		]) {
			expect(localizedStepText(text, 'vi')).toBe(text)
		}
		expect(localizedStepText('Prepare filling', 'fr')).toBe('Prepare filling')
	})

	it('localizes only an exact authored suffix in recovery guidance', () => {
		const source =
			'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.'
		const guidance = `Use the adjusted filling. ${source}`
		expect(localizedRecoveryInstruction(guidance, source, 'vi')).toBe(
			'Use the adjusted filling. Cho 1 thìa cà phê nhân lên vỏ bánh. Làm ướt mép, gấp và xếp 5-7 nếp ở một bên.',
		)
		expect(
			localizedRecoveryInstruction(
				'Use the adjusted filling. An edited step with no source suffix.',
				source,
				'vi',
			),
		).toBe('Use the adjusted filling. An edited step with no source suffix.')
	})
})
