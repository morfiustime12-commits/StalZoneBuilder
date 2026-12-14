// Gemini API key pool, adapted from stalzone-render
// (api/gemini-chat-keys.js, assets/logic/keys.js).
// Keys are tried in order; a key on a rate limit is skipped until its
// cooldown ends, a broken key is skipped until it is re-enabled.

export type PoolKey = {
	id: string
	label: string
	secret: string
	active: boolean
	addedAt: string
}

/** Key info that is safe to show in the browser (no secret). */
export type PublicKey = { id: string; label: string; active: boolean; coolingUntil?: number; bad?: boolean }

/** Where the pool is kept (D1 table, env variable, memory in tests). */
export interface KeyStore {
	load(): Promise<PoolKey[]>
	save(keys: PoolKey[]): Promise<void>
}

type Mark = { until: number; bad?: boolean; reason?: string }

export class KeyPool {
	/** Cooldown marks by key id. Lives as long as the server process. */
	private marks = new Map<string, Mark>()

	constructor(private store: KeyStore) {}

	async keys(): Promise<PoolKey[]> {
		return (await this.store.load()).filter((k) => k.secret && k.active !== false)
	}

	/** First active key that is not cooling down, or null if all are. */
	async pick(now = Date.now()): Promise<PoolKey | null> {
		return (await this.keys()).find((k) => !((this.marks.get(k.id)?.until ?? 0) > now)) ?? null
	}

	/**
	 * Active keys that are not cooling down, in pool order. Rate limits are
	 * per model, so a key limited on one model can still serve another.
	 */
	async candidates(now = Date.now(), model?: string): Promise<PoolKey[]> {
		const cooling = (id: string) => (this.marks.get(id)?.until ?? 0) > now
		return (await this.keys()).filter((k) => !cooling(k.id) && !(model && cooling(`${k.id}:${model}`)))
	}

	/** When the earliest cooling key frees up (0 if none are cooling). */
	async soonestFree(): Promise<number> {
		const until = (await this.keys()).map((k) => this.marks.get(k.id)?.until ?? 0)
		return until.length ? Math.min(...until) : 0
	}

	/** Marks a whole key (broken), or a key on one model (rate limit). */
	mark(id: string, mark: Mark, model?: string) {
		this.marks.set(model ? `${id}:${model}` : id, mark)
	}

	async list(now = Date.now()): Promise<PublicKey[]> {
		return (await this.store.load()).map((k) => {
			const m = this.marks.get(k.id)
			return {
				id: k.id,
				label: k.label,
				active: k.active !== false,
				...(m && m.until > now ? { coolingUntil: m.until, bad: m.bad } : {}),
			}
		})
	}

	/** Adds one key. Throws a readable error if it is invalid or a duplicate. */
	async add(secret: string, label?: string): Promise<PublicKey[]> {
		const keys = await this.store.load()
		const s = secret.trim()
		if (s.length < 20 || s.length > 512) throw new PoolError('Ключ Gemini выглядит некорректно.', 400)
		const hash = await digest(s)
		for (const k of keys) if ((await digest(k.secret)) === hash) throw new PoolError('Этот ключ уже есть в пуле.', 409)
		keys.push({ id: newId(), label: (label ?? '').trim().slice(0, 40) || `Gemini ${keys.length + 1}`, secret: s, active: true, addedAt: new Date().toISOString() })
		await this.store.save(keys)
		return this.list()
	}

	/** Adds up to 50 keys at once, skipping invalid ones and duplicates. */
	async import(items: { key: string; label?: string }[]): Promise<number> {
		const keys = await this.store.load()
		const hashes = new Set(await Promise.all(keys.map((k) => digest(k.secret))))
		let added = 0
		for (const [i, item] of items.slice(0, 50).entries()) {
			const s = typeof item?.key === 'string' ? item.key.trim() : ''
			if (s.length < 20 || s.length > 512) continue
			const h = await digest(s)
			if (hashes.has(h)) continue
			hashes.add(h)
			keys.push({ id: newId(), label: String(item.label || `Импорт ${i + 1}`).trim().slice(0, 40), secret: s, active: true, addedAt: new Date().toISOString() })
			added++
		}
		if (!added) throw new PoolError('Новых допустимых ключей не найдено.', 400)
		await this.store.save(keys)
		return added
	}

	async remove(id: string) {
		const keys = await this.store.load()
		const next = keys.filter((k) => k.id !== id)
		if (next.length === keys.length) throw new PoolError('Ключ не найден.', 404)
		await this.store.save(next)
		this.marks.delete(id)
	}

	async setActive(id: string, active: boolean) {
		const keys = await this.store.load()
		const key = keys.find((k) => k.id === id)
		if (!key) throw new PoolError('Ключ не найден.', 404)
		key.active = active
		if (active) this.marks.delete(id)
		await this.store.save(keys)
	}
}

export class PoolError extends Error {
	constructor(message: string, public status: number) {
		super(message)
	}
}

/** Keeps the pool in memory; for tests and local runs. */
export class MemoryKeyStore implements KeyStore {
	constructor(private keys: PoolKey[] = []) {}
	async load() {
		return structuredClone(this.keys)
	}
	async save(keys: PoolKey[]) {
		this.keys = structuredClone(keys)
	}
}

/** Read-only pool from an env variable: GEMINI_KEYS="key1,key2,...". */
export class EnvKeyStore implements KeyStore {
	constructor(private value: string | undefined) {}
	async load(): Promise<PoolKey[]> {
		return (this.value ?? '')
			.split(/[\s,]+/)
			.filter(Boolean)
			.map((secret, i) => ({ id: `env${i + 1}`, label: `Ключ ${i + 1}`, secret, active: true, addedAt: '' }))
	}
	async save() {
		throw new PoolError('Ключи из переменной окружения меняются только в настройках хостинга.', 400)
	}
}

function newId() {
	const b = crypto.getRandomValues(new Uint8Array(12))
	return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function digest(s: string) {
	const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
	return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}
