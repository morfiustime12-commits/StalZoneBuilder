// Gemini requests with key rotation and model fallback, adapted from
// stalzone-render (api/gemini.js, chatStream action).
//
// For each model in order, try every free key:
//   429 rate limit  -> mark the key (until quota reset) and try the next key
//   bad key         -> mark it as broken for a day and try the next key
//   404 / 5xx, or every key limited -> move on to the next model
// Works on Cloudflare Workers and Node (uses only fetch).

import { type GeminiErrorBody, isBadKey, limitInfo, nextPacificMidnight } from './limits'
import type { KeyPool } from './pool'

export const DEFAULT_CHAT_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']

export function parseModels(value: string | undefined): string[] {
	const list = (value ?? '')
		.split(',')
		.map((m) => m.trim().replace(/^models\//, ''))
		.filter((m) => /^[A-Za-z0-9._-]{1,120}$/.test(m))
	return list.length ? list : DEFAULT_CHAT_MODELS
}

export type ChatMessage = { role: 'user' | 'model'; text: string }

export type GeminiRequest = {
	systemInstruction?: string
	messages: ChatMessage[]
	temperature?: number
	maxOutputTokens?: number
}

export type GeminiResult =
	| { ok: true; response: Response; model: string; keyId: string }
	| { ok: false; status: number; error: string }

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export async function callGemini(
	pool: KeyPool,
	request: GeminiRequest,
	opts: { models?: string[]; stream?: boolean; fetchImpl?: typeof fetch; now?: () => number } = {}
): Promise<GeminiResult> {
	const models = opts.models?.length ? opts.models : DEFAULT_CHAT_MODELS
	const doFetch = opts.fetchImpl ?? fetch
	const now = opts.now ?? Date.now
	const body = JSON.stringify({
		...(request.systemInstruction ? { systemInstruction: { parts: [{ text: request.systemInstruction }] } } : {}),
		contents: request.messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
		generationConfig: { temperature: request.temperature ?? 0.3, maxOutputTokens: request.maxOutputTokens ?? 8192 },
	})

	if (!(await pool.keys()).length) return { ok: false, status: 503, error: 'В пуле нет активных ключей Gemini.' }

	let last: { status: number; error: string } = { status: 429, error: 'Все ключи Gemini сейчас на лимите.' }
	for (const model of models) {
		const url = opts.stream
			? `${BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
			: `${BASE}/${encodeURIComponent(model)}:generateContent`
		for (const key of await pool.candidates(now(), model)) {
			const res = await doFetch(url, {
				method: 'POST',
				headers: { 'x-goog-api-key': key.secret, 'Content-Type': 'application/json' },
				body,
			})
			if (res.ok) return { ok: true, response: res, model, keyId: key.id }

			const data = (await res.json().catch(() => ({}))) as GeminiErrorBody
			const message = (typeof data.error === 'object' ? data.error.message : data.error) || `Gemini HTTP ${res.status}`
			last = { status: res.status, error: message }

			if (res.status === 429) {
				const info = limitInfo(data)
				// Limits are per key and model; try the next key, then the next model.
				pool.mark(key.id, { until: info.daily ? nextPacificMidnight(now()) : now() + (info.retry ?? 60) * 1000, reason: info.ids }, model)
				continue
			}
			if (isBadKey(res.status, data)) {
				pool.mark(key.id, { until: now() + 86_400_000, bad: true, reason: message.slice(0, 160) })
				continue
			}
			if (res.status === 404 || res.status >= 500) break // next model
			return { ok: false, ...last } // 400 etc: the request itself is wrong
		}
	}
	return { ok: false, ...last }
}

/** Pulls the answer text out of a non-streaming generateContent response. */
export async function responseText(response: Response): Promise<string> {
	const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
	return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
}
