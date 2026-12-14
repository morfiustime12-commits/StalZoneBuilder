'use client'

import { useMemo, useState } from 'react'
import { ItemIcon } from '@/components/ItemIcon'
import { computeBuildStats, type GameItems } from '@/lib/game/build'
import { findContSizeInBlocks, messageToString } from '@/lib/game/itemUtils'
import { getQualityByPercent } from '@/lib/game/artUtils'
import type { Art, Item } from '@/lib/game/types'

type ArtSlot = { item_id: string; percent: number; potential: number }

const name = (i: Item) => messageToString(i.name, 'ru') || i.id
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('ru-RU')
const byName = (a: Item, b: Item) => name(a).localeCompare(name(b), 'ru')

export function Calculator({ items }: { items: GameItems }) {
	const armors = useMemo(() => [...items.armors].sort(byName), [items])
	const containers = useMemo(() => [...items.containers].sort(byName), [items])
	const artefacts = useMemo(() => [...items.artefacts].sort(byName), [items])

	const [armorId, setArmorId] = useState('')
	const [armorLevel, setArmorLevel] = useState(15)
	const [containerId, setContainerId] = useState(containers[0]?.id ?? '')
	const [slots, setSlots] = useState<ArtSlot[]>([])

	const container = containers.find((c) => c.id === containerId)
	const capacity = container ? findContSizeInBlocks(container.infoBlocks) : 0
	const activeSlots = slots.slice(0, capacity)

	const result = useMemo(() => {
		const arts: Art[] = activeSlots
			.filter((s) => s.item_id)
			.map((s, i) => ({
				instance_id: String(i),
				item_id: s.item_id,
				percent: s.percent,
				potential: s.potential,
				selected_stats: [],
				quality_class: getQualityByPercent(s.percent),
			}))
		return computeBuildStats(
			{
				armor: armorId ? { id: armorId, level: armorLevel } : null,
				container: containerId ? { id: containerId, slots: [] } : null,
				arts,
			},
			items
		)
	}, [activeSlots, armorId, armorLevel, containerId, items])

	const setSlot = (i: number, patch: Partial<ArtSlot>) =>
		setSlots((prev) => {
			const next = [...prev]
			while (next.length <= i) next.push({ item_id: '', percent: 100, potential: 0 })
			next[i] = { ...(next[i] as ArtSlot), ...patch }
			return next
		})

	const field = 'rounded border border-line bg-bg px-2 py-1'

	return (
		<div className="grid gap-6 lg:grid-cols-[1fr_380px]">
			<div className="space-y-5">
				<section className="space-y-2 rounded border border-line bg-panel p-4">
					<h2 className="font-semibold">Броня</h2>
					<div className="flex flex-wrap items-center gap-3">
						<select className={field} value={armorId} onChange={(e) => setArmorId(e.target.value)}>
							<option value="">Без брони</option>
							{armors.map((a) => (
								<option key={a.id} value={a.id}>{name(a)}</option>
							))}
						</select>
						<label className="text-sm">
							Заточка{' '}
							<input type="number" min={0} max={15} value={armorLevel} onChange={(e) => setArmorLevel(clamp(+e.target.value, 0, 15))} className={`${field} w-16`} />
						</label>
					</div>
				</section>

				<section className="space-y-2 rounded border border-line bg-panel p-4">
					<h2 className="font-semibold">Контейнер</h2>
					<select className={field} value={containerId} onChange={(e) => setContainerId(e.target.value)}>
						{containers.map((c) => (
							<option key={c.id} value={c.id}>
								{name(c)} ({findContSizeInBlocks(c.infoBlocks)} слотов)
							</option>
						))}
					</select>
				</section>

				<section className="space-y-2 rounded border border-line bg-panel p-4">
					<h2 className="font-semibold">Артефакты</h2>
					{Array.from({ length: capacity }, (_, i) => {
						const s = slots[i] ?? { item_id: '', percent: 100, potential: 0 }
						const art = artefacts.find((a) => a.id === s.item_id)
						return (
							<div key={i} className="flex flex-wrap items-center gap-3">
								{art ? <ItemIcon item={art} size={36} /> : <div className="h-9 w-9 rounded bg-line" />}
								<select className={field} value={s.item_id} onChange={(e) => setSlot(i, { item_id: e.target.value })}>
									<option value="">Пусто</option>
									{artefacts.map((a) => (
										<option key={a.id} value={a.id}>{name(a)}</option>
									))}
								</select>
								<label className="text-sm">
									Качество %{' '}
									<input type="number" min={85} max={190} step={0.5} value={s.percent} onChange={(e) => setSlot(i, { percent: clamp(+e.target.value, 85, 190) })} className={`${field} w-20`} />
								</label>
								<label className="text-sm">
									Заточка{' '}
									<input type="number" min={0} max={15} value={s.potential} onChange={(e) => setSlot(i, { potential: clamp(+e.target.value, 0, 15) })} className={`${field} w-16`} />
								</label>
							</div>
						)
					})}
				</section>
			</div>

			<aside className="space-y-2 rounded border border-line bg-panel p-4 lg:sticky lg:top-4 lg:self-start">
				<h2 className="font-semibold">Итоговые характеристики</h2>
				{result.sorted.length === 0 && <p className="text-sm text-neutral-400">Выберите предметы.</p>}
				<table className="w-full text-sm">
					<tbody>
						{result.sorted.map(([key, val]) => {
							const limit = result.thresholdLimits[key]
							const raw = result.rawAccumulationStats[key] ?? 0
							const over = limit !== undefined && raw > limit
							return (
								<tr key={key} className="border-b border-line">
									<td className="py-1 pr-3 text-neutral-300">{result.displayNames[key] ?? key}</td>
									<td className={`py-1 text-right ${over ? 'text-bad' : ''}`}>
										{fmt(val)}
										{result.isPercent[key] ? '%' : ''}
									</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			</aside>
		</div>
	)
}

function clamp(n: number, min: number, max: number) {
	if (!Number.isFinite(n)) return min
	return Math.min(max, Math.max(min, n))
}
