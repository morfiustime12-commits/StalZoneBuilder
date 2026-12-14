import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ItemIcon } from '@/components/ItemIcon'
import { CATEGORIES, categoryOf, getItem, itemClass, itemDescription, itemName, itemStatLines } from '@/lib/data'

export default async function ItemPage(props: PageProps<'/items/[id]'>) {
	const { id } = await props.params
	const item = getItem(id)
	if (!item) notFound()
	const cat = categoryOf(item)
	const lines = itemStatLines(item)

	return (
		<div className="max-w-3xl space-y-5">
			<Link href={`/items?cat=${cat}`} className="text-sm text-neutral-400 hover:text-accent">
				← {CATEGORIES[cat].label}
			</Link>
			<div className="flex items-center gap-4">
				<ItemIcon item={item} size={96} />
				<div>
					<h1 className="text-2xl font-bold">{itemName(item)}</h1>
					<div className="text-sm text-neutral-400">{itemClass(item)}</div>
				</div>
			</div>
			<table className="w-full text-sm">
				<tbody>
					{lines.map((l, i) => (
						<tr key={`${l.key}-${i}`} className="border-b border-line">
							<td className="py-1 pr-4 text-neutral-400">{l.name}</td>
							<td className="py-1 text-right" style={l.color && l.color !== 'EEEEEE' ? { color: `#${l.color}` } : undefined}>
								{l.value}
							</td>
						</tr>
					))}
				</tbody>
			</table>
			{itemDescription(item) && (
				<p className="whitespace-pre-line text-sm text-neutral-300">{itemDescription(item)}</p>
			)}
		</div>
	)
}
