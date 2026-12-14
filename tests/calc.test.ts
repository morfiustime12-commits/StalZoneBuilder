import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import armors from '../data/armor.json'
import artefacts from '../data/artefacts.json'
import containers from '../data/containers.json'
import { computeBuildStats } from '../src/lib/game/build'
import { applyContainerModifiers } from '../src/lib/game/buildStatsUtils'
import { calcXfromVPRClamped } from '../src/lib/game/artCalculations'
import { computeArtifactStatsFromParsed } from '../src/lib/game/computeArtifactStats'
import { parseItemStats } from '../src/lib/game/parseArtifact'
import { InfoColor, type Item } from '../src/lib/game/types'

const items = {
	armors: armors as unknown as Item[],
	containers: containers as unknown as Item[],
	artefacts: artefacts as unknown as Item[],
}

test('quality 85% gives the minimum, 100% the maximum, above 100% scales the max', () => {
	assert.equal(calcXfromVPRClamped(10, 20, 85, false), 10)
	assert.equal(calcXfromVPRClamped(10, 20, 100, false), 20)
	assert.equal(calcXfromVPRClamped(10, 20, 92.5, false), 15)
	assert.equal(calcXfromVPRClamped(10, 20, 130, false), 26)
})

test('potential formula matches EXBO upgrade variants', (t) => {
	// EXBO publishes each artifact at upgrade levels 1..15 in _variants.
	// At quality 100% our stat must equal the variant's max value.
	const dir = '.cache/exbo/ru/items/artefact/gravity/_variants/1k4q'
	if (!fs.existsSync(dir)) return t.skip('run npm run sync-data first')
	const base = items.artefacts.find((a) => a.id === '1k4q')
	assert.ok(base)
	const parsed = parseItemStats(base, 'ru')
	for (const level of [5, 10, 15]) {
		const variant = JSON.parse(fs.readFileSync(`${dir}/${level}.json`, 'utf8')) as Item
		const vParsed = parseItemStats(variant, 'ru')
		const stats = computeArtifactStatsFromParsed(
			{ instance_id: 'x', item_id: '1k4q', percent: 100, potential: level, selected_stats: [], quality_class: InfoColor.ART_QUALITY_COMMON },
			parsed
		)
		for (const [key, range] of Object.entries(vParsed.statRanges)) {
			if (range.color.toUpperCase() === 'C15252') continue
			assert.ok(Math.abs(stats[key]!.final - range.v100) < 0.01, `${key} at +${level}: ${stats[key]!.final} vs ${range.v100}`)
		}
	}
})

test('container efficiency scales every stat, including negatives', () => {
	const out = applyContainerModifiers({ 'stalker.artefact_properties.factor.bleeding_accumulation': -18.2 }, 1.15, 0)
	assert.ok(Math.abs(out['stalker.artefact_properties.factor.bleeding_accumulation']! - -20.93) < 0.001)
})

test('inner protection only reduces harmful accumulation, frost is untouched', () => {
	const out = applyContainerModifiers(
		{
			'stalker.artefact_properties.factor.radiation_accumulation': 10,
			'stalker.artefact_properties.factor.psycho_accumulation': -4,
			'stalker.artefact_properties.factor.frost_accumulation': 5,
		},
		1.2,
		0.5
	)
	assert.equal(out['stalker.artefact_properties.factor.radiation_accumulation'], 5)
	assert.equal(out['stalker.artefact_properties.factor.psycho_accumulation'], -4)
	assert.equal(out['stalker.artefact_properties.factor.frost_accumulation'], 5)
})

test('a full build adds armor, container and artifacts', () => {
	const container = items.containers.find((c) => c.id === '1p2r')!
	const res = computeBuildStats(
		{
			armor: { id: '0rn7d', level: 15 },
			container: { id: container.id, slots: [] },
			arts: [{ instance_id: 'a', item_id: '5rg1', percent: 100, potential: 0, selected_stats: [], quality_class: InfoColor.ART_QUALITY_COMMON }],
		},
		items
	)
	const bullet = res.stats['stalker.artefact_properties.factor.bullet_dmg_factor']!
	// armor +15 (337.008) + artifact max 11.6 * container efficiency 1.325
	assert.ok(Math.abs(bullet - (337.008 + 11.6 * 1.325)) < 0.01, String(bullet))
	// radiation from artifact 25 * (1 - 0.95)
	assert.ok(Math.abs(res.stats['stalker.artefact_properties.factor.radiation_accumulation']! - 1.25) < 0.01)
	assert.ok(res.sorted.length > 5)
})
