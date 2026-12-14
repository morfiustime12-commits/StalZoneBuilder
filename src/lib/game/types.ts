// Ported from StalHub (https://github.com/oarer/stalhub), GPL-3.0.
// Originals: src/entities/items/model/item.type.ts, src/types/artifact.type.ts,
// src/types/build.type.ts (trimmed to what the build calculator needs).

export enum InfoColor {
	DEFAULT = 'DEFAULT',
	QUEST_ITEM = 'QUEST_ITEM',
	RANK_NEWBIE = 'RANK_NEWBIE',
	RANK_STALKER = 'RANK_STALKER',
	RANK_VETERAN = 'RANK_VETERAN',
	RANK_MASTER = 'RANK_MASTER',
	RANK_LEGEND = 'RANK_LEGEND',
	ART_QUALITY_COMMON = 'ART_QUALITY_COMMON',
	ART_QUALITY_UNCOMMON = 'ART_QUALITY_UNCOMMON',
	ART_QUALITY_SPECIAL = 'ART_QUALITY_SPECIAL',
	ART_QUALITY_RARE = 'ART_QUALITY_RARE',
	ART_QUALITY_EXCLUSIVE = 'ART_QUALITY_EXCLUSIVE',
	ART_QUALITY_LEGENDARY = 'ART_QUALITY_LEGENDARY',
	ART_QUALITY_UNIQUE = 'ART_QUALITY_UNIQUE',
}
export const infoColorMap: Record<InfoColor, string> = {
	[InfoColor.DEFAULT]: '#FFFFFF',
	[InfoColor.QUEST_ITEM]: '#ABF1F1',
	[InfoColor.RANK_NEWBIE]: '#9DEB9D',
	[InfoColor.RANK_STALKER]: '#9F9FED',
	[InfoColor.RANK_VETERAN]: '#BF5BAD',
	[InfoColor.RANK_MASTER]: '#EA9D9E',
	[InfoColor.RANK_LEGEND]: '#FFD700',
	[InfoColor.ART_QUALITY_COMMON]: '#B8BCC5',
	[InfoColor.ART_QUALITY_UNCOMMON]: '#22C55E',
	[InfoColor.ART_QUALITY_SPECIAL]: '#6366F1',
	[InfoColor.ART_QUALITY_RARE]: '#BF5BAD',
	[InfoColor.ART_QUALITY_EXCLUSIVE]: '#F87171',
	[InfoColor.ART_QUALITY_LEGENDARY]: '#FFD700',
	[InfoColor.ART_QUALITY_UNIQUE]: '#FCB3CD',
}

export const colorPriority: Record<InfoColor, number> = {
	[InfoColor.DEFAULT]: 0,

	[InfoColor.RANK_NEWBIE]: 1,
	[InfoColor.ART_QUALITY_COMMON]: 1,

	[InfoColor.RANK_STALKER]: 2,
	[InfoColor.ART_QUALITY_UNCOMMON]: 2,

	[InfoColor.RANK_VETERAN]: 3,
	[InfoColor.ART_QUALITY_SPECIAL]: 3,

	[InfoColor.RANK_MASTER]: 4,
	[InfoColor.ART_QUALITY_RARE]: 4,

	[InfoColor.RANK_LEGEND]: 5,
	[InfoColor.ART_QUALITY_EXCLUSIVE]: 5,

	[InfoColor.ART_QUALITY_LEGENDARY]: 6,
	[InfoColor.ART_QUALITY_UNIQUE]: 7,

	[InfoColor.QUEST_ITEM]: 8,
}

export type ArtQuality =
	| InfoColor.ART_QUALITY_COMMON
	| InfoColor.ART_QUALITY_UNCOMMON
	| InfoColor.ART_QUALITY_SPECIAL
	| InfoColor.ART_QUALITY_RARE
	| InfoColor.ART_QUALITY_EXCLUSIVE
	| InfoColor.ART_QUALITY_LEGENDARY
	| InfoColor.ART_QUALITY_UNIQUE

export type Locale = 'ru' | 'en' | 'es' | 'fr' | 'ko'
export type ItemName = Partial<Record<Locale, string>>
export const LOCALE = ['ru', 'en', 'es', 'fr', 'ko'] as const
export const VALID_LOCALES = new Set<string>(LOCALE)

type LocalizedString = {
	[K in Locale]?: string
}

type MessageText = {
	type: 'text'
	text: string
}

export type MessageTranslation = {
	type: 'translation'
	key: string
	args: object
	lines: { [key: string]: string }
}

export type Message = MessageText | MessageTranslation

enum BindState {
	NONE = 'NONE',
	NON_DROP = 'NON_DROP',
	PERSONAL_ON_USE = 'PERSONAL_ON_USE',
	PERSONAL_ON_GET = 'PERSONAL_ON_GET',
	PERSONAL = 'PERSONAL',
	PERSONAL_UNTIL = 'PERSONAL_UNTIL',
	PERSONAL_DROP_ON_GET = 'PERSONAL_DROP_ON_GET',
	PERSONAL_DROP = 'PERSONAL_DROP',
}

export type ItemBindStatus = BindState | { state: BindState }

type FormattedBlock = {
	formatted?: {
		value?: LocalizedString
		nameColor?: string
		valueColor?: string
	}
}

export type TextInfoBlock = {
	type: 'text'
	title: Message
	text: Message
}

export type ElementListBlock = {
	type: 'list'
	title: Message
	elements: InfoElement[]
}

export type AddStatBlock = {
	type: 'addStat'
	title: Message
	elements: InfoElement[]
}

export type ShowAllToggleBlock = {
	type: 'show-all-toggle'
}

export type GroupedBlock = {
	type: 'grouped'
	compact: ElementListBlock[]
	detailed: ElementListBlock[]
}

type PriceElement = {
	type: 'price'
	currency: string
	amount: number
} & FormattedBlock

type ItemElement = {
	type: 'item'
	name: Message
} & FormattedBlock

type TextElement = {
	type: 'text'
	text: Message
} & FormattedBlock

type StringKVElement = {
	type: 'key-value'
	key: Message
	value: Message
} & FormattedBlock

export type NumericElement = {
	type: 'numeric'
	name: Message
	value: number
} & FormattedBlock

export type NumericRangeElement = {
	type: 'range'
	name: Message
	key?: string
	min: number
	max: number
} & FormattedBlock

type Usage = {
	type: 'usage'
	name: Message
	value: number
} & FormattedBlock

export type NumericVariantsElement = {
	type: 'numericVariants'
	name: Message
	value: number[] | [number, number][]
	nameColor?: string
	valueColor?: string
} & FormattedBlock

export type ThresholdElement = {
	type: 'threshold'
	name: Message
	value: number
	limit: number
	withinLimit: boolean
} & FormattedBlock

export type InfoElement =
	| PriceElement
	| ItemElement
	| TextElement
	| StringKVElement
	| NumericElement
	| NumericRangeElement
	| NumericVariantsElement
	| ThresholdElement
	| Usage

export type DamageDistanceInfoBlock = {
	type: 'damage'
	startDamage: number
	damageDecreaseStart: number
	endDamage: number
	damageDecreaseEnd: number
	maxDistance: number
} & FormattedBlock

export type InfoBlock =
	| TextInfoBlock
	| ElementListBlock
	| DamageDistanceInfoBlock
	| NumericVariantsElement
	| AddStatBlock
	| ShowAllToggleBlock
	| GroupedBlock

interface Model {
	model?: string
	diff?: string
	emi?: string
	nrm?: string
	spek?: string
}
export interface Item {
	id: string
	category: string
	name: Message
	color: InfoColor
	icon?: string
	uno?: boolean
	status?: ItemBindStatus
	infoBlocks: InfoBlock[]
	model?: Model
}


export type ParsedItem = {
	statRanges: Record<
		string,
		{ v0: number; v100: number; color: string; isPercent?: boolean }
	>
	baseStats: Record<string, number>
	addStats: Record<
		string,
		{ v0: number; v100: number; color: string; isPercent?: boolean }
	>
	displayNames: Record<string, string>
	localizedToKey: Record<string, string>
}

export type StatBreakdown = {
	key: string
	V: number
	P: number
	R: number
	X_before_potential: number
	potentialK: number
	X_after_potential: number
	addFromSelected: number
	final: number
	color?: string
	addColor?: string
	isPercent?: boolean
}

export type Art = {
	instance_id: string
	item_id: string
	/** Artifact quality percent, e.g. 85..190 */
	percent: number
	/** Upgrade ("potential") level 0..15 */
	potential: number
	selected_stats: (string | null)[]
	quality_class: ArtQuality
}

export type Armor = {
	id: string
	/** Upgrade level 0..15 */
	level: number
}

export type Container = {
	id: string
	slots: (string | null)[]
}

export type Build = {
	arts: Art[]
	armor: Armor | null
	container?: Container | null
	boost?: Record<string, string | null>
}
