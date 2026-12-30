import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'

// Display labels only: requests, confirmation and identity keys keep the source name.
export function scanIngredientDisplay(locale: string, name: string): string {
	if (locale.toLowerCase().split(/[-_]/)[0] !== 'vi') return name
	if (name.trim().toLowerCase() === 'rice') return 'Gạo'
	const translated = cookingIngredientDisplay('vi', name)
	return translated === name
		? name
		: translated.charAt(0).toLocaleUpperCase('vi') + translated.slice(1)
}
