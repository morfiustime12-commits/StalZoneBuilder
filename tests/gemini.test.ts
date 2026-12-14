import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callGemini, isBadKey, KeyPool, limitInfo, MemoryKeyStore, nextPacificMidnight, type PoolKey, responseText } from '../src/lib/gemini'

const key = (id: string): PoolKey => ({ id, label: id, secret: `secret-${id}-xxxxxxxxxxxxxxxxxxxx`, active: true, addedAt: '' })
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const ok = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] } }] })
const daily429 = { error: { message: 'quota', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }

function fakeFetch(handler: (model: string, secret: string) => Response) {
	const calls: string[] = []
	const f = (async (url: string, init: RequestInit) => {
		const model = decodeURIComponent(String(url).split('/models/')[1]!.split(':')[0]!)
		const secret = (init.headers as Record<string, string>)['x-goog-api-key']!
		calls.push(`${model}/${secret.split('-')[1]}`)
		return handler(model, secret)
	}) as typeof fetch
	return { f, calls }
}

test('limitInfo: daily vs per-minute, retry delay', () => {
	assert.equal(limitInfo(daily429).daily, true)
	const m = limitInfo({ error: { details: [{ retryDelay: '17s', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }] } })
	assert.deepEqual([m.daily, m.retry], [false, 18])
})

test('isBadKey', () => {
	assert.equal(isBadKey(403, {}), true)
	assert.equal(isBadKey(400, { error: { message: 'API key not valid. API_KEY_INVALID' } }), true)
	assert.equal(isBadKey(400, { error: { message: 'bad request' } }), false)
})

test('nextPacificMidnight is in the future, within a day', () => {
	const now = Date.UTC(2026, 11, 14, 22, 0, 0)
	const t = nextPacificMidnight(now)
	assert.ok(t > now && t - now <= 86_400_000 + 60_000)
})

test('rotates to the next key on 429 and remembers the limit', async () => {
	const pool = new KeyPool(new MemoryKeyStore([key('a'), key('b')]))
	const { f, calls } = fakeFetch((_m, s) => (s.includes('-a-') ? json(429, daily429) : ok('hi')))
	const r1 = await callGemini(pool, { messages: [{ role: 'user', text: 'x' }] }, { models: ['m1'], fetchImpl: f })
	assert.ok(r1.ok && r1.keyId === 'b')
	assert.equal(await responseText((r1 as { response: Response }).response), 'hi')
	await callGemini(pool, { messages: [{ role: 'user', text: 'x' }] }, { models: ['m1'], fetchImpl: f })
	assert.deepEqual(calls, ['m1/a', 'm1/b', 'm1/b']) // key a is skipped the second time
})

test('falls back to the next model when every key is limited, limited key still serves other models', async () => {
	const pool = new KeyPool(new MemoryKeyStore([key('a')]))
	const { f, calls } = fakeFetch((m) => (m === 'm1' ? json(429, daily429) : ok('ok')))
	const r = await callGemini(pool, { messages: [{ role: 'user', text: 'x' }] }, { models: ['m1', 'm2'], fetchImpl: f })
	assert.ok(r.ok && r.model === 'm2')
	assert.deepEqual(calls, ['m1/a', 'm2/a'])
})

test('skips a broken key, stops on a bad request', async () => {
	const pool = new KeyPool(new MemoryKeyStore([key('a'), key('b')]))
	const { f } = fakeFetch((_m, s) => (s.includes('-a-') ? json(403, { error: { message: 'denied' } }) : json(400, { error: { message: 'bad payload' } })))
	const r = await callGemini(pool, { messages: [{ role: 'user', text: 'x' }] }, { models: ['m1', 'm2'], fetchImpl: f })
	assert.deepEqual(r, { ok: false, status: 400, error: 'bad payload' })
	assert.ok((await pool.list()).find((k) => k.id === 'a')?.bad)
})

test('pool add/import/remove with duplicate check', async () => {
	const pool = new KeyPool(new MemoryKeyStore())
	await pool.add('AIzaSyEXAMPLEEXAMPLEEXAMPLE1', 'Мой')
	await assert.rejects(pool.add('AIzaSyEXAMPLEEXAMPLEEXAMPLE1'), /уже есть/)
	assert.equal(await pool.import([{ key: 'AIzaSyEXAMPLEEXAMPLEEXAMPLE1' }, { key: 'AIzaSyEXAMPLEEXAMPLEEXAMPLE2' }, { key: 'short' }]), 1)
	const list = await pool.list()
	assert.equal(list.length, 2)
	assert.ok(!('secret' in list[0]!))
	await pool.remove(list[0]!.id)
	assert.equal((await pool.list()).length, 1)
})
