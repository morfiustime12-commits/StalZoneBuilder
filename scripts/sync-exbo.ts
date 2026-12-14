/**
 * Pulls item data from the official EXBO database
 * (https://github.com/EXBO-Studio/stalzone-database, Apache-2.0)
 * and writes compact JSON files to data/ plus item icons to public/icons/.
 *
 * Usage:
 *   npm run sync-data                 # clones the database into .cache/exbo
 *   npm run sync-data -- /path/to/db  # uses an existing checkout
 *
 * What it keeps:
 *   - artefacts, containers and armor from the `ru` region
 *   - only the ru and en text lines (smaller files)
 *   - for armor, the 16 upgrade levels (0..15) are merged into
 *     `numericVariants` elements, the shape the build calculator expects
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const REPO = 'https://github.com/EXBO-Studio/stalzone-database'
const REGION = 'ru'
const KEEP_LOCALES = ['ru', 'en']
const CATEGORIES = {
	artefacts: 'artefact',
	containers: 'containers',
	armor: 'armor',
} as const

const root = path.resolve(__dirname, '..')
const dbDir = path.resolve(process.argv[2] ?? path.join(root, '.cache/exbo'))

function ensureCheckout() {
	const sparse = [
		`/${REGION}/items/artefact/`,
		`/${REGION}/items/containers/`,
		`/${REGION}/items/armor/`,
		`/${REGION}/icons/artefact/`,
		`/${REGION}/icons/containers/`,
		`/${REGION}/icons/armor/`,
	]
	if (!fs.existsSync(path.join(dbDir, '.git'))) {
		fs.mkdirSync(path.dirname(dbDir), { recursive: true })
		execFileSync(
			'git',
			['clone', '--depth', '1', '--filter=blob:none', '--sparse', REPO, dbDir],
			{ stdio: 'inherit' }
		)
	} else if (process.argv[2] === undefined) {
		execFileSync('git', ['-C', dbDir, 'pull', '--ff-only'], {
			stdio: 'inherit',
		})
	}
	execFileSync(
		'git',
		['-C', dbDir, 'sparse-checkout', 'set', '--no-cone', ...sparse],
		{ stdio: 'inherit' }
	)
}

// biome-ignore lint/suspicious/noExplicitAny: raw EXBO JSON
type Json = any

/** Drops translations we do not use to keep the files small. */
function trimLocales(node: Json): Json {
	if (Array.isArray(node)) return node.map(trimLocales)
	if (node && typeof node === 'object') {
		const out: Json = {}
		for (const [k, v] of Object.entries(node)) {
			if ((k === 'lines' || k === 'value') && isLocaleMap(v)) {
				out[k] = Object.fromEntries(
					KEEP_LOCALES.filter((l) => l in (v as object)).map((l) => [
						l,
						(v as Record<string, string>)[l],
					])
				)
			} else {
				out[k] = trimLocales(v)
			}
		}
		return out
	}
	return node
}

function isLocaleMap(v: unknown): boolean {
	return (
		!!v &&
		typeof v === 'object' &&
		!Array.isArray(v) &&
		'ru' in (v as object) &&
		'en' in (v as object)
	)
}

function listItemFiles(dir: string): string[] {
	const out: string[] = []
	if (!fs.existsSync(dir)) return out
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === '_variants') continue
		const full = path.join(dir, entry.name)
		if (entry.isDirectory()) out.push(...listItemFiles(full))
		else if (entry.name.endsWith('.json')) out.push(full)
	}
	return out.sort()
}

function* walkElements(blocks: Json[]): Generator<Json> {
	for (const b of blocks ?? []) {
		if (b?.type === 'list' || b?.type === 'addStat') {
			yield* b.elements ?? []
		} else if (b?.type === 'grouped') {
			yield* walkElements(b.compact)
			yield* walkElements(b.detailed)
		}
	}
}

/**
 * Replaces numeric stat elements of the base armor item with
 * numericVariants holding the value at each upgrade level 0..15.
 */
function mergeArmorVariants(item: Json, file: string): Json {
	const variantsDir = path.join(
		path.dirname(file),
		'_variants',
		path.basename(file, '.json')
	)
	if (!fs.existsSync(variantsDir)) return item

	const levels: Json[] = [item]
	for (let lvl = 1; lvl <= 15; lvl++) {
		const f = path.join(variantsDir, `${lvl}.json`)
		if (!fs.existsSync(f)) break
		levels.push(JSON.parse(fs.readFileSync(f, 'utf8')))
	}
	if (levels.length < 2) return item

	const valuesByKey = new Map<string, number[]>()
	levels.forEach((lvlItem, lvl) => {
		for (const el of walkElements(lvlItem.infoBlocks)) {
			if (el?.type !== 'numeric' || el.name?.type !== 'translation') continue
			const arr = valuesByKey.get(el.name.key) ?? []
			// Upgraded variants also list the upgrade bonus under the same key
			// further down; the first occurrence is the total value.
			if (arr[lvl] !== undefined) continue
			arr[lvl] = Number(el.value)
			valuesByKey.set(el.name.key, arr)
		}
	})

	for (const el of walkElements(item.infoBlocks)) {
		if (el?.type !== 'numeric' || el.name?.type !== 'translation') continue
		const vals = valuesByKey.get(el.name.key)
		if (!vals || vals.length !== levels.length) continue
		if (vals.every((v) => v === vals[0])) continue
		el.type = 'numericVariants'
		el.value = vals
	}
	return item
}

function main() {
	ensureCheckout()
	const itemsRoot = path.join(dbDir, REGION, 'items')
	const iconsRoot = path.join(dbDir, REGION, 'icons')
	const dataDir = path.join(root, 'data')
	const publicIcons = path.join(root, 'public', 'icons')
	fs.mkdirSync(dataDir, { recursive: true })

	for (const [outName, category] of Object.entries(CATEGORIES)) {
		const files = listItemFiles(path.join(itemsRoot, category))
		const items: Json[] = []
		for (const file of files) {
			let item = JSON.parse(fs.readFileSync(file, 'utf8'))
			if (category === 'armor') item = mergeArmorVariants(item, file)
			item = trimLocales(item)

			const rel = path.relative(itemsRoot, file).replace(/\.json$/, '')
			const iconSrc = path.join(iconsRoot, `${rel}.png`)
			if (fs.existsSync(iconSrc)) {
				const iconDst = path.join(publicIcons, `${rel}.png`)
				fs.mkdirSync(path.dirname(iconDst), { recursive: true })
				fs.copyFileSync(iconSrc, iconDst)
				item.icon = `/icons/${rel}.png`
			}
			items.push(item)
		}
		fs.writeFileSync(
			path.join(dataDir, `${outName}.json`),
			`${JSON.stringify(items)}\n`
		)
		console.log(`${outName}: ${items.length} items`)
	}

	const rev = execFileSync('git', ['-C', dbDir, 'log', '-1', '--format=%H %cI'])
		.toString()
		.trim()
	fs.writeFileSync(
		path.join(dataDir, 'source.json'),
		`${JSON.stringify({ repo: REPO, region: REGION, commit: rev.split(' ')[0], date: rev.split(' ')[1] }, null, 2)}\n`
	)
	console.log(`source: ${rev}`)
}

main()
