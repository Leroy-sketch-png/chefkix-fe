import Link from 'next/link'
import { ImageWithFallback } from '@/components/ui/image-with-fallback'
import type { Author } from '@/lib/types/recipe'

export function isKnownAuthor(viewerId?: string, authorId?: string): boolean {
	return Boolean(viewerId?.trim() && authorId?.trim() && viewerId === authorId)
}

// An incomplete author response must not create a link to /undefined or imply
// that a display name is an account handle. Keep attribution visible without
// inventing a profile when the service cannot identify one.
export function RecipeAuthorByline({
	author,
	fallbackName,
}: {
	author: Partial<Author>
	fallbackName: string
}) {
	const name =
		author.displayName?.trim() || author.username?.trim() || fallbackName
	const username = author.username?.trim()
	const userId = author.userId?.trim()
	const profileId =
		userId && /^[A-Za-z0-9_-]+$/.test(userId) ? userId : undefined
	const className =
		'group/author inline-flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-bg-elevated'
	const content = (
		<>
			<ImageWithFallback
				src={author.avatarUrl || ''}
				alt=''
				fallbackType='avatar'
				width={48}
				height={48}
				className='size-12 rounded-full object-cover ring-2 ring-border ring-offset-2 ring-offset-bg-card'
			/>
			<div>
				<p className='font-semibold text-text-primary'>{name}</p>
				{username && <p className='text-sm text-text-muted'>@{username}</p>}
			</div>
		</>
	)
	return profileId ? (
		<Link href={`/${profileId}`} className={className}>
			{content}
		</Link>
	) : (
		<div className='inline-flex items-center gap-3 p-2'>{content}</div>
	)
}
