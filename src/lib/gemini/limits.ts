// Gemini quota helpers, taken from stalzone-render (assets/logic/keys.js).

export type GeminiErrorBody = {
	error?:
		| string
		| {
				message?: string
				details?: {
					retryDelay?: string
					violations?: { quotaId?: string; quotaMetric?: string }[]
				}[]
		  }
}

/** Parses a 429 response: is it the daily quota, and how long to wait (s). */
export function limitInfo(body: GeminiErrorBody | null | undefined) {
	const err = typeof body?.error === 'object' ? body.error : undefined
	const details = err?.details ?? []
	const ids = details
		.flatMap((d) => d.violations ?? [])
		.map((v) => v.quotaId || v.quotaMetric || '')
		.join(' ')
	const daily =
		/PerDay|per_day|daily/i.test(ids) || /per day|daily/i.test(err?.message ?? '')
	const delay = details.find((d) => d.retryDelay)?.retryDelay
	const n = delay ? Number.parseFloat(delay) : Number.NaN
	return { daily, retry: Number.isFinite(n) ? Math.ceil(n) + 1 : null, ids }
}

/** The key itself is broken (revoked, wrong, no access). */
export function isBadKey(status: number, body: GeminiErrorBody | null | undefined) {
	if (status === 401 || status === 403) return true
	if (status !== 400) return false
	const err = body?.error
	const text =
		(typeof err === 'string' ? err : (err?.message ?? '')) +
		JSON.stringify(typeof err === 'object' ? (err?.details ?? []) : [])
	return /api key|API_KEY_INVALID/i.test(text)
}

/** Daily quota resets at midnight Pacific time; +1 min margin. */
export function nextPacificMidnight(now = Date.now()) {
	const p = Object.fromEntries(
		new Intl.DateTimeFormat('en-US', {
			timeZone: 'America/Los_Angeles',
			hourCycle: 'h23',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
		})
			.formatToParts(new Date(now))
			.map((x) => [x.type, x.value])
	)
	const sec = (+p.hour % 24) * 3600 + +p.minute * 60 + +p.second
	return now + (86400 - sec) * 1000 + 60000 - (now % 1000)
}
