import armorJson from '../../data/armor.json'
import artefactsJson from '../../data/artefacts.json'
import containersJson from '../../data/containers.json'
import sourceJson from '../../data/source.json'
import type { GameItems } from './game/build'
import { collectListElements, messageToString } from './game/itemUtils'
import { HIDDEN_STAT_KEYS } from './game/itemStatsUtils'
import type { InfoBlock, Item, Locale } from './game/types'

export const LOCALE: Locale = 'ru'

export const armors = armorJson as unknown as Item[]
export const artefacts = artefactsJson as unknown as Item[]
export const containers = containersJson as unknown as Item[]
export const dataSource = sourceJson as {
	repo: string
	commit: string
	date: string
}

export const CATEGORIES = {
	artefacts: { label: 'Артефакты', items: artefacts },
	containers: { label: 'Контейнеры', items: containers },
	armor: { label: 'Броня', items: armors },
} as const
export type CategoryKey = keyof typeof CATEGORIES

const allById = new Map<string, Item>(
	[...artefacts, ...containers, ...armors].map((i) => [i.id, i])
)

export function getItem(id: string): Item | undefined {
	return allById.get(id)
}

export function categoryOf(item: Item): CategoryKey {
	if (item.category.startsWith('artefact')) return 'artefacts'
	if (item.category.startsWith('containers')) return 'containers'
	return 'armor'
}

export function itemName(item: Item): string {
	return messageToString(item.name, LOCALE) || item.id
}

/** Group label from the tooltip ("Класс"), e.g. "Гравитационные". */
export function itemClass(item: Item): string {
	for (const el of collectListElements(item.infoBlocks)) {
		if (
			el.type === 'key-value' &&
			el.key.type === 'translation' &&
			el.key.key === 'core.tooltip.info.category'
		) {
			return messageToString(el.value, LOCALE)
		}
	}
	return ''
}

/** In-game lore description (the longest text block). */
export function itemDescription(item: Item): string {
	let best = ''
	for (const b of item.infoBlocks as InfoBlock[]) {
		if (b.type !== 'text') continue
		const s = messageToString(b.text, LOCALE).replace(/\\n/g, '\n')
		if (s.length > best.length) best = s
	}
	return best
}

/** Hidden in the calculator, but useful on the item page. */
const SHOWN_KEYS = new Set([
	'core.tooltip.info.weight',
	'stalker.tooltip.backpack.stat_name.effectiveness',
	'stalker.tooltip.backpack.stat_name.inner_protection',
	'stalker.tooltip.backpack.info.size',
])

export type StatLine = { key: string; name: string; value: string; color?: string }

/** Stat lines as shown in the game tooltip (formatted text from EXBO). */
export function itemStatLines(item: Item): StatLine[] {
	const out: StatLine[] = []
	for (const el of collectListElements(item.infoBlocks)) {
		if (!('name' in el) || el.name.type !== 'translation') continue
		if (el.type === 'item') continue
		if (HIDDEN_STAT_KEYS.has(el.name.key) && !SHOWN_KEYS.has(el.name.key)) continue
		const formatted = el.formatted?.value?.[LOCALE]
		let value = formatted ?? ''
		if (!value && el.type === 'numericVariants') {
			const v = el.value as number[]
			value = `${round(v[0] as number)} → ${round(v[v.length - 1] as number)} (+15)`
		}
		if (!value && 'value' in el) value = String(el.value)
		const name = messageToString(el.name, LOCALE)
		if (!name || !value) continue
		out.push({
			key: el.name.key,
			name,
			value,
			color: el.formatted?.valueColor,
		})
	}
	return out
}

const round = (n: number) => Math.round(n * 100) / 100

/** Items without lore text, for sending to the browser calculator. */
export function calcItems(): GameItems {
	const strip = (items: Item[]) =>
		items.map((i) => ({
			...i,
			infoBlocks: i.infoBlocks.filter((b) => b.type !== 'text'),
		}))
	return {
		armors: strip(armors),
		containers: strip(containers),
		artefacts: strip(artefacts),
	}
}
