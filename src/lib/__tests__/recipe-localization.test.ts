import content from '../recipe-content-vi.json'
import newContent from '../new-recipe-content-vi.json'
import { localizedStepText } from '../cooking/localized-step'
import {
	localizedRecipeDescription,
	localizedRecipeIngredient,
	localizedRecipeStep,
	localizedRecipeTitle,
	localizedRecipeUnit,
	localizedReviewedNote,
	reviewedRecipeSearchQuery,
} from '../recipe-localization'

describe('reviewed recipe display localization', () => {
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

	it('resolves an unambiguous Vietnamese recipe prefix to its original search title', () => {
		expect(reviewedRecipeSearchQuery('phở bò')).toBe('Pho Bo')
		expect(reviewedRecipeSearchQuery('Pho Bo Ha Noi')).toBe('Pho Bo Ha Noi')
		expect(reviewedRecipeSearchQuery('bún')).toBe('bún')
		expect(reviewedRecipeSearchQuery('bún chả')).toBe('bún chả')
		expect(reviewedRecipeSearchQuery('một món chưa biết')).toBe(
			'một món chưa biết',
		)
	})
})
