import content from './recipe-content-vi.json'
import newContent from './new-recipe-content-vi.json'
import notes from './recipe-notes-vi.json'
import kitchenContent from './m444-vietnamese-content.json'

type RecipeTranslation = {
	title: string
	titleVi?: string
	description: string
	descriptionVi?: string
	ingredients: { name: string; nameVi?: string }[]
	steps: {
		title?: string
		titleVi?: string
		description?: string
		descriptionVi?: string
	}[]
}
const allRecipes: RecipeTranslation[] = [
	...content.recipes,
	...newContent.recipes,
	...kitchenContent.recipes,
]
const recipes = new Map<string, RecipeTranslation>(
	allRecipes.map(recipe => [recipe.title, recipe]),
)

// Search only reviewed transliterations. Preserve the query's breadth rather
// than replacing a prefix with one full title. If a reviewed translation is
// not a direct transliteration, leave the native search untouched.
export function reviewedRecipeSearchQuery(query: string): string {
	const normalize = (value: string) =>
		value.normalize('NFC').trim().toLocaleLowerCase('vi').replace(/\s+/g, ' ')
	const fold = (value: string) =>
		normalize(value)
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.replace(/đ/g, 'd')
	const needle = normalize(query)
	// Exact reviewed kitchen aliases can differ from the English display title.
	const kitchenAlias = kitchenContent.recipes.find(recipe => normalize(recipe.titleVi) === needle)
	if (kitchenAlias) return kitchenAlias.title
	if (!needle || !/[\u0300-\u036fđ]/i.test(needle.normalize('NFD')))
		return query
	const matches = allRecipes.filter(recipe => {
		const title = normalize(recipe.titleVi || '')
		return title === needle || title.startsWith(`${needle} `)
	})
	if (
		!matches.length ||
		matches.some(recipe => {
			const source = fold(recipe.title)
			return source !== fold(needle) && !source.startsWith(`${fold(needle)} `)
		})
	)
		return query
	// Keep the user's token count; a broader native search can still find
	// recipes outside the reviewed catalog.
	return matches[0].title
		.split(/\s+/)
		.slice(0, needle.split(' ').length)
		.join(' ')
}

const isVietnamese = (locale: string) =>
	locale.trim().toLowerCase().split(/[-_]/)[0] === 'vi'

// Exact source strings only. These are display labels, never identifiers or
// request values. A supplied description fences same-title user recipes.
function translationFor(title: string, description?: string | null) {
	const recipe = recipes.get(title)
	return recipe && (description == null || recipe.description === description)
		? recipe
		: undefined
}

export function localizedRecipeTitle(
	title: string,
	locale: string,
	description?: string | null,
): string {
	if (!isVietnamese(locale)) return title
	return translationFor(title, description)?.titleVi || title
}

export function localizedRecipeDescription(
	title: string,
	description: string,
	locale: string,
): string {
	if (!isVietnamese(locale)) return description
	return translationFor(title, description)?.descriptionVi || description
}

export function localizedRecipeIngredient(
	title: string,
	description: string,
	name: string,
	locale: string,
): string {
	if (!isVietnamese(locale)) return name
	return (
		translationFor(title, description)?.ingredients.find(
			item => item.name === name,
		)?.nameVi || name
	)
}

export function localizedRecipeStep(
	title: string,
	description: string,
	text: string,
	locale: string,
): string {
	if (!isVietnamese(locale)) return text
	const steps = translationFor(title, description)?.steps
	for (const step of steps ?? []) {
		if (step.title === text && step.titleVi) return step.titleVi
		if (step.description === text && step.descriptionVi)
			return step.descriptionVi
	}
	return text
}

const noteLabels = new Map(notes.notes.map(note => [note.source, note.vi]))
export function localizedReviewedNote(
	text: string,
	locale: string,
	title?: string,
	description?: string,
): string {
	return isVietnamese(locale) &&
		title &&
		description != null &&
		translationFor(title, description)
		? noteLabels.get(text) || text
		: text
}

const creditedPhotoSlugs = new Set([
	"thit-kho-trung",
	"che-chuoi-bot-bang",
	'ca-phe-sua-da',
	'goi-cuon-tom-thit',
	'banh-xeo',
	'com-tam-suon-nuong',
	'bun-cha-ha-noi',
	'che-dau-den',
])

// Credit only the exact bundled photo, never an unrelated creator upload.
export function recipePhotoCredit(
	cover?: string,
	origin = typeof window === 'undefined'
		? process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
		: window.location.origin,
): string | undefined {
	if (!cover) return undefined
	let path = cover
	if (!cover.startsWith('/')) {
		// Require an exact bundled path on this app's origin, not a remote
		// image with a similar filename or an encoded/redirecting path.
		const absolute = cover.match(
			/^https?:\/\/[^/?#]+(\/chefkix-bep\/[a-z0-9-]+\.webp)$/,
		)
		if (!absolute) return undefined
		try {
			const url = new URL(cover)
			if (url.username || url.password || url.origin !== new URL(origin).origin)
				return undefined
			path = absolute[1]
		} catch {
			return undefined
		}
	}
	const match = path.match(/^\/chefkix-bep\/([a-z0-9-]+)\.webp$/)
	return match && creditedPhotoSlugs.has(match[1])
		? `/chefkix-bep/credits.html#${match[1]}`
		: undefined
}

const unitsVi: Record<string, string> = {
	box: 'hộp',
	bunch: 'bó',
	cloves: 'tép',
	cup: 'cốc',
	cups: 'cốc',
	glass: 'ly',
	handful: 'nắm',
	leaves: 'lá',
	'l plus soaking water': 'lít, thêm nước ngâm',
	liter: 'lít',
	large: 'lớn',
	medium: 'vừa',
	piece: 'miếng',
	pieces: 'miếng',
	pinch: 'nhúm',
	slices: 'lát',
	sprigs: 'nhánh',
	stalks: 'cọng',
	stick: 'thanh',
	tablespoon: 'thìa canh',
	tbsp: 'thìa canh',
	teaspoon: 'thìa cà phê',
	tsp: 'thìa cà phê',
	whole: 'nguyên',
}

export function localizedRecipeUnit(
	unit: string,
	locale: string,
	ingredientName?: string,
): string {
	if (!isVietnamese(locale)) return unit
	const key = unit.toLowerCase()
	if (key === 'sheets') {
		return ingredientName?.trim().toLowerCase() === 'rice paper wrappers'
			? 'lá'
			: 'tờ'
	}
	return unitsVi[key] || unit
}

export function localizedRecipeDifficulty(
	value: string | null | undefined,
	locale: string,
): string {
	if (value == null) return ''
	if (!isVietnamese(locale)) return value
	switch (value.trim().toLowerCase()) {
		case 'beginner':
			return 'Dành cho người mới'
		case 'easy':
			return 'Dễ'
		case 'intermediate':
		case 'medium':
			return 'Trung bình'
		case 'advanced':
			return 'Nâng cao'
		case 'hard':
			return 'Khó'
		case 'expert':
			return 'Chuyên gia'
		default:
			return value
	}
}
