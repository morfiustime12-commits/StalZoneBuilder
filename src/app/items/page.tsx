import Link from 'next/link'
import { ItemIcon } from '@/components/ItemIcon'
import { CATEGORIES, type CategoryKey, itemClass, itemName } from '@/lib/data'

export default async function ItemsPage(props: PageProps<'/items'>) {
	const { cat } = await props.searchParams
	const key: CategoryKey = typeof cat === 'string' && cat in CATEGORIES ? (cat as CategoryKey) : 'artefacts'
	const items = [...CATEGORIES[key].items].sort((a, b) =>
		(itemClass(a) + itemName(a)).localeCompare(itemClass(b) + itemName(b), 'ru')
	)
	const groups = new Map<string, typeof items>()
	for (const it of items) {
		const g = itemClass(it) || 'Прочее'
		groups.set(g, [...(groups.get(g) ?? []), it])
	}

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap gap-2">
				{(Object.keys(CATEGORIES) as CategoryKey[]).map((k) => (
					<Link
						key={k}
						href={`/items?cat=${k}`}
						className={`rounded border px-3 py-1 text-sm ${k === key ? 'border-accent text-accent' : 'border-line'}`}
					>
						{CATEGORIES[k].label} ({CATEGORIES[k].items.length})
					</Link>
				))}
			</div>
			{[...groups].map(([group, list]) => (
				<section key={group} className="space-y-2">
					<h2 className="text-lg font-semibold text-neutral-300">{group}</h2>
					<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
						{list.map((it) => (
							<Link
								key={it.id}
								href={`/items/${it.id}`}
								className="flex items-center gap-3 rounded border border-line bg-panel p-2 hover:border-accent"
							>
								<ItemIcon item={it} />
								<span>{itemName(it)}</span>
							</Link>
						))}
					</div>
				</section>
			))}
		</div>
	)
}
