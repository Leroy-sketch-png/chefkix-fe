'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useLocale } from 'next-intl'
import { getCurrentSession } from '@/services/cookingSession'
import { getRecipeById } from '@/services/recipe'
import { useAuthStore } from '@/store/authStore'
import type { Recipe, Step } from '@/lib/types/recipe'

export type ScanStepContext = { recipeId: string; stepNumber: number }
export type ScanRecipeChoice = { recipeId: string; recipeTitle: string }

function includesIngredient(step: Step, ingredient: string) {
	const norm = (s: string) => s.normalize('NFC').toLowerCase().trim()
	const key = norm(ingredient)
	if (step.ingredients?.some(i => norm(i.name) === key)) return true
	const words = norm(step.description ?? '').split(/[^\p{L}\p{N}-]+/u).join(' ')
	return (' ' + words + ' ').includes(' ' + key + ' ')
}

export function ScanRecipeStep({ original, matches = [], children }: {
	original: string
	matches?: ScanRecipeChoice[]
	children: (context?: ScanStepContext) => ReactNode
}) {
	const vi = useLocale().startsWith('vi')
	const owner = useAuthStore(s => s.user?.userId)
	const [session,setSession] = useState<{owner:string; id:string; title:string; step:number}>()
	const [choice,setChoice] = useState<string>()
	const [selectedStep,setSelectedStep] = useState<number>()
	const [lookup,setLookup] = useState<{key:string; recipe?:Recipe}>()
	useEffect(() => {
		if (!owner) return
		let current = true
		void getCurrentSession({timeoutMs:6000}).then(r => {
			if (current && r.success && r.data?.recipeId)
				setSession({owner,id:r.data.recipeId,title:r.data.recipe?.title || r.data.recipeId, step:r.data.currentStep})
		}).catch(() => {})
		return () => {current=false}
	},[owner])
	const active = session?.owner === owner ? session : undefined
	const validChoice = choice === '' || choice === active?.id || matches.some(m => m.recipeId === choice)
	const id = (validChoice ? choice : undefined) ?? active?.id ?? ''
	const key = JSON.stringify([owner,id])
	useEffect(() => {
		if (!id || !owner) return
		let current=true
		void getRecipeById(id,{timeoutMs:8000}).then(r => {
			if (current) setLookup({key,recipe:r.success && r.data?.id === id ? r.data : undefined})
		}).catch(() => {if(current) setLookup({key})})
		return () => {current=false}
	},[id,key,owner])
	const recipe = lookup?.key === key ? lookup.recipe : undefined
	const steps = recipe?.steps?.filter(step => includesIngredient(step,original)) ?? []
	const selected = steps.find(s => s.stepNumber === (selectedStep ?? (id === active?.id ? active.step : 0)))
	const recipes = new Map(matches.map(m => [m.recipeId,m.recipeTitle]))
	if (active) recipes.set(active.id,active.title)
	return <>
		{recipes.size > 0 && <details className='mb-2 rounded border border-border-subtle p-2 text-xs' data-testid='scan-recipe-context'>
			<summary className='cursor-pointer font-medium'>{selected ? recipe?.title+' · '+(vi?'Bước ':'Step ')+selected.stepNumber : (vi?'Lấy lượng và cách nấu từ công thức':'Use a recipe step')}</summary>
			<label className='mt-2 block'>{vi?'Công thức':'Recipe'}
				<select aria-label={vi?'Công thức':'Recipe'} value={id} onChange={e=>{setChoice(e.target.value);setSelectedStep(undefined)}} className='ml-2 rounded border p-1'>
					<option value=''>{vi?'Chỉ dùng nguyên liệu đã xác nhận':'Confirmed ingredient only'}</option>
					{Array.from(recipes,([value,title])=><option key={value} value={value}>{title}</option>)}
				</select>
			</label>
			{steps.length > 0 && <label className='mt-2 block'>{vi?'Bước có nguyên liệu này':'Step using this ingredient'}
				<select data-testid='scan-recipe-step' value={selected?.stepNumber ?? ''} onChange={e=>setSelectedStep(Number(e.target.value))} className='ml-2 rounded border p-1'>
					<option value=''>{vi?'Chọn bước':'Choose step'}</option>
					{steps.map(s=><option key={s.stepNumber} value={s.stepNumber}>{s.stepNumber} · {s.title || s.description}</option>)}
				</select>
			</label>}
			{id && lookup?.key===key && !steps.length && <p className='mt-1'>{vi?'Chưa tìm được bước ghi rõ nguyên liệu này.':'No step identifying this ingredient was found.'}</p>}
		</details>}
		{children(selected ? {recipeId:id,stepNumber:selected.stepNumber} : undefined)}
	</>
}

