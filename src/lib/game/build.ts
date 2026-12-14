// Framework-free version of StalHub's useBuildStats hook
// (https://github.com/oarer/stalhub, GPL-3.0,
// src/features/calcs/ui/builds/model/components/hooks/useBuildStats.ts).
// Boosts, reactions and sickness are left out for now.

import {
	applyContainerModifiers,
	type BuildStats,
	buildAllStatKeys,
	buildDisplayNamesMap,
	computeArtifactStats,
	computeIsPercentMap,
	getContainerModifiers,
	getStatsFromItem,
} from './buildStatsUtils'
import { BUILD_HIDDEN_STAT_KEYS, getThresholdLimits } from './itemStatsUtils'
import type { Build, Item, Locale } from './types'

export type GameItems = {
	armors: Item[]
	containers: Item[]
	artefacts: Item[]
}

export type BuildResult = {
	/** Final stats: armor + container + artifacts after container modifiers */
	stats: BuildStats
	/** Artifact sums before container modifiers */
	rawArtifactStats: BuildStats
	/** Artifact + container accumulation, to compare with thresholdLimits */
	rawAccumulationStats: BuildStats
	thresholdLimits: Record<string, number>
	displayNames: Record<string, string>
	isPercent: Record<string, boolean>
	/** Non-zero visible stats, sorted by display name */
	sorted: [string, number][]
}

const byId = (items: Item[]) => new Map(items.map((i) => [i.id, i] as const))

export function computeBuildStats(
	build: Build,
	items: GameItems,
	locale: Locale = 'ru'
): BuildResult {
	const armorsById = byId(items.armors)
	const containersById = byId(items.containers)
	const artefactsById = byId(items.artefacts)

	const containerItem = build.container?.id
		? containersById.get(build.container.id)
		: undefined
	const { effectiveness, innerProtection } =
		getContainerModifiers(containerItem)

	const allStatKeys = buildAllStatKeys(
		build,
		armorsById,
		containersById,
		artefactsById,
		new Map()
	)

	const rawArtifactStats: BuildStats = {}
	for (const art of build.arts) {
		const artStats = computeArtifactStats(art, artefactsById, locale)
		for (const [key, val] of Object.entries(artStats)) {
			if (val !== 0) rawArtifactStats[key] = (rawArtifactStats[key] ?? 0) + val
		}
	}

	const rawAccumulationStats: BuildStats = { ...rawArtifactStats }
	if (containerItem) {
		for (const [key, val] of Object.entries(
			getStatsFromItem(containerItem, allStatKeys)
		)) {
			if (key.includes('accumulation') && val !== 0) {
				rawAccumulationStats[key] = (rawAccumulationStats[key] ?? 0) + val
			}
		}
	}

	const stats: BuildStats = {}
	const add = (src: BuildStats) => {
		for (const [key, val] of Object.entries(src)) {
			stats[key] = (stats[key] ?? 0) + val
		}
	}

	const armorItem = build.armor?.id
		? armorsById.get(build.armor.id)
		: undefined
	if (armorItem && build.armor) {
		add(getStatsFromItem(armorItem, allStatKeys, build.armor.level ?? 0))
	}
	if (containerItem) add(getStatsFromItem(containerItem, allStatKeys))
	add(applyContainerModifiers(rawArtifactStats, effectiveness, innerProtection))

	const allItems = [...items.armors, ...items.containers, ...items.artefacts]
	const displayNames = buildDisplayNamesMap(allStatKeys, allItems, locale)

	const sorted = Object.entries(stats)
		.filter(([key, val]) => val !== 0 && !BUILD_HIDDEN_STAT_KEYS.has(key))
		.sort(([a], [b]) =>
			(displayNames[a] ?? a).localeCompare(displayNames[b] ?? b)
		)

	return {
		stats,
		rawArtifactStats,
		rawAccumulationStats,
		thresholdLimits: getThresholdLimits(containerItem),
		displayNames,
		isPercent: computeIsPercentMap(build.arts, artefactsById, locale),
		sorted,
	}
}
