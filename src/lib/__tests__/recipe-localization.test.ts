import content from '../recipe-content-vi.json'
import newContent from '../new-recipe-content-vi.json'
import { localizedStepText } from '../cooking/localized-step'
import {
	localizedRecipeDescription,
	localizedRecipeDifficulty,
	localizedRecipeIngredient,
	localizedRecipeStep,
	localizedRecipeTitle,
	localizedRecipeUnit,
	localizedReviewedNote,
	recipePhotoCredit,
	reviewedRecipeSearchQuery,
} from '../recipe-localization'

describe('reviewed recipe display localization', () => {
	it('localizes difficulty labels without changing English or unknown values', () => {
		for (const [source, vi] of [
			['Beginner', 'Dành cho người mới'],
			['Intermediate', 'Trung bình'],
			['Advanced', 'Nâng cao'],
			['Expert', 'Chuyên gia'],
			['Easy', 'Dễ'],
			['Medium', 'Trung bình'],
			['Hard', 'Khó'],
			['INTERMEDIATE', 'Trung bình'],
		]) {
			expect(localizedRecipeDifficulty(source, 'vi')).toBe(vi)
			expect(localizedRecipeDifficulty(source, 'en')).toBe(source)
		}
		expect(localizedRecipeDifficulty('Custom level', 'vi')).toBe('Custom level')
		expect(localizedRecipeDifficulty(undefined, 'vi')).toBe('')
		expect(localizedRecipeDifficulty(null, 'en')).toBe('')
	})

	it('localizes measured units without changing English or guessing sheet context', () => {
		const cases: [string, string | undefined, string][] = [
			['glass', 'Ice', 'ly'],
			['handful', 'Mint and perilla', 'nắm'],
			['leaves', 'Lettuce', 'lá'],
			['sheets', 'Rice paper wrappers', 'lá'],
			['sheets', undefined, 'tờ'],
			['L plus soaking water', 'Water', 'lít, thêm nước ngâm'],
		]
		for (const [unit, ingredient, expected] of cases) {
			expect(localizedRecipeUnit(unit, 'vi', ingredient)).toBe(expected)
			expect(localizedRecipeUnit(unit, 'en', ingredient)).toBe(unit)
		}
		expect(localizedRecipeUnit('unknown measure', 'vi')).toBe('unknown measure')
	})

	it('round-trips every public source title, description, ingredient and step without mutating source', () => {
		const before = JSON.stringify(content)
		let ingredients = 0
		let steps = 0
		for (const recipe of content.recipes) {
			expect(localizedRecipeTitle(recipe.title, 'vi', recipe.description)).toBe(
				recipe.titleVi || recipe.title,
			)
			expect(localizedRecipeTitle(recipe.title, 'en', recipe.description)).toBe(
				recipe.title,
			)
			expect(
				localizedRecipeDescription(recipe.title, recipe.description, 'vi'),
			).toBe(recipe.descriptionVi || recipe.description)
			expect(
				localizedRecipeDescription(recipe.title, recipe.description, 'en'),
			).toBe(recipe.description)
			for (const item of recipe.ingredients) {
				ingredients++
				expect(
					localizedRecipeIngredient(
						recipe.title,
						recipe.description,
						item.name,
						'vi',
					),
				).toBe(item.nameVi || item.name)
				expect(
					localizedRecipeIngredient(
						recipe.title,
						recipe.description,
						item.name,
						'en',
					),
				).toBe(item.name)
			}
			for (const step of recipe.steps) {
				steps++
				const title = 'title' in step ? step.title : ''
				for (const text of [title, step.description]) {
					expect(
						localizedRecipeStep(recipe.title, recipe.description, text, 'en'),
					).toBe(text)
				}
				expect(
					localizedRecipeStep(
						recipe.title,
						recipe.description,
						step.description,
						'vi',
					),
				).toBe(step.descriptionVi || step.description)
				expect(
					localizedStepText(
						step.description,
						'en',
						recipe.title,
						recipe.description,
					),
				).toBe(step.description)
				if (step.descriptionVi) {
					expect(
						localizedStepText(
							step.description,
							'vi',
							recipe.title,
							recipe.description,
						),
					).toBe(step.descriptionVi)
				}
			}
		}
		expect([content.recipes.length, ingredients, steps]).toEqual([43, 258, 166])
		expect(JSON.stringify(content)).toBe(before)
	})

	it('leaves edited or unknown recipes and source units alone in English', () => {
		const recipe = content.recipes[0]
		expect(localizedRecipeTitle(recipe.title, 'vi', 'edited description')).toBe(
			recipe.title,
		)
		expect(
			localizedRecipeIngredient(
				recipe.title,
				'edited description',
				recipe.ingredients[0].name,
				'vi',
			),
		).toBe(recipe.ingredients[0].name)
		expect(localizedRecipeUnit('tablespoon', 'vi')).toBe('thìa canh')
		expect(localizedRecipeUnit('tablespoon', 'en')).toBe('tablespoon')
		expect(localizedReviewedNote('unknown user note', 'vi')).toBe(
			'unknown user note',
		)
	})

	it('does not create recipe records for the six reviewed future display mappings', () => {
		expect(newContent.recipes).toHaveLength(6)
		for (const recipe of newContent.recipes) {
			expect(localizedRecipeTitle(recipe.title, 'vi', recipe.description)).toBe(
				recipe.titleVi || recipe.title,
			)
			expect(localizedRecipeTitle(recipe.title, 'en', recipe.description)).toBe(
				recipe.title,
			)
		}
	})

	it('keeps both languages and source identities for the six reviewed dishes', () => {
		const before = JSON.stringify(newContent)
		for (const recipe of newContent.recipes) {
			expect(
				localizedRecipeDescription(recipe.title, recipe.description, 'vi'),
			).toBe(recipe.descriptionVi)
			expect(
				localizedRecipeDescription(recipe.title, recipe.description, 'en'),
			).toBe(recipe.description)
			for (const item of recipe.ingredients) {
				expect(
					localizedRecipeIngredient(
						recipe.title,
						recipe.description,
						item.name,
						'vi',
					),
				).toBe(item.nameVi)
				expect(
					localizedRecipeIngredient(
						recipe.title,
						recipe.description,
						item.name,
						'en',
					),
				).toBe(item.name)
			}
			for (const step of recipe.steps) {
				for (const [source, translated] of [
					[step.title, step.titleVi],
					[step.description, step.descriptionVi],
				]) {
					expect(
						localizedRecipeStep(recipe.title, recipe.description, source, 'vi'),
					).toBe(translated)
					expect(
						localizedRecipeStep(recipe.title, recipe.description, source, 'en'),
					).toBe(source)
				}
			}
			expect(
				localizedRecipeTitle(
					recipe.title,
					'vi',
					'Unrelated creator description',
				),
			).toBe(recipe.title)
		}
		expect(JSON.stringify(newContent)).toBe(before)
	})

	it('resolves an unambiguous Vietnamese recipe prefix to its original search title', () => {
		expect(reviewedRecipeSearchQuery('phở bò')).toBe('Pho Bo')
		expect(reviewedRecipeSearchQuery('Pho Bo Ha Noi')).toBe('Pho Bo Ha Noi')
		expect(reviewedRecipeSearchQuery('bún')).toBe('bún')
		expect(reviewedRecipeSearchQuery('bún chả')).toBe('bún chả')
		expect(reviewedRecipeSearchQuery('một món chưa biết')).toBe(
			'một món chưa biết',
		)
	})

	it('credits only exact bundled photos, whether relative or on the app origin', () => {
		const origin = 'https://example.test'
		for (const slug of [
			'ca-phe-sua-da',
			'goi-cuon-tom-thit',
			'banh-xeo',
			'com-tam-suon-nuong',
			'bun-cha-ha-noi',
			'che-dau-den',
		]) {
			const path = `/chefkix-bep/${slug}.webp`
			const credit = `/chefkix-bep/credits.html#${slug}`
			expect(recipePhotoCredit(path, origin)).toBe(credit)
			expect(recipePhotoCredit(`${origin}${path}`, origin)).toBe(credit)
			expect(
				recipePhotoCredit(`https://other.test${path}`, origin),
			).toBeUndefined()
			expect(
				recipePhotoCredit(`https://user@example.test${path}`, origin),
			).toBeUndefined()
			expect(recipePhotoCredit(`//example.test${path}`, origin)).toBeUndefined()
			expect(recipePhotoCredit(`${origin}${path}?v=1`, origin)).toBeUndefined()
		}
		expect(
			recipePhotoCredit('/chefkix-bep/unknown.webp', origin),
		).toBeUndefined()
	})
})
