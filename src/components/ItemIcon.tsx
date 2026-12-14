/* eslint-disable @next/next/no-img-element */
import type { Item } from '@/lib/game/types'

export function ItemIcon({ item, size = 48 }: { item: Item; size?: number }) {
	if (!item.icon) return <div style={{ width: size, height: size }} className="rounded bg-line" />
	return (
		<img
			src={item.icon}
			alt=""
			width={size}
			height={size}
			className="shrink-0 rounded bg-black/30 object-contain"
			loading="lazy"
		/>
	)
}
