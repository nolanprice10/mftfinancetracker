// Quote + chart history proxy for Yahoo Finance.
// Requires a signed-in user (verify_jwt = true in config.toml); only the site origins get CORS.
import { normalizeTicker, isAllowedRange } from './validate.ts'

const DEFAULT_ORIGINS = [
  'https://myfinancetracker.us.com',
  'https://www.myfinancetracker.us.com',
  'http://localhost:8080',
]
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || DEFAULT_ORIGINS.join(','))
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQUESTS = 45
// shortcut: per-isolate memory, so the limit is approximate; move to a table or KV if abuse shows up.
const requestLog = new Map<string, number[]>()

const corsHeadersFor = (req: Request): Record<string, string> => {
  const origin = req.headers.get('origin') || ''
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
  if (allowedOrigins.includes(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

const json = (req: Request, body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json', ...extra },
  })

// The platform has already verified the JWT; key the limit on its subject, not on spoofable IP headers.
const requesterKey = (req: Request) => {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (payload?.sub) return `user:${payload.sub}`
  } catch {
    // fall through
  }
  return 'anonymous'
}

const consumeRateLimit = (key: string) => {
  const now = Date.now()
  const active = (requestLog.get(key) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS)
  if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLog.set(key, active)
    return Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - active[0])) / 1000))
  }
  active.push(now)
  requestLog.set(key, active)
  return 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeadersFor(req) })
  }
  if (req.method !== 'POST') {
    return json(req, { success: false, error: 'Method not allowed' }, 405)
  }

  // verify_jwt also accepts the public anon key, which has no user; only signed-in users may call.
  const requester = requesterKey(req)
  if (requester === 'anonymous') {
    return json(req, { success: false, error: 'Sign in required' }, 401)
  }

  const retryAfter = consumeRateLimit(requester)
  if (retryAfter) {
    return json(req, { success: false, error: `Rate limit exceeded. Retry in ${retryAfter}s.` }, 429, {
      'Retry-After': String(retryAfter),
    })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json(req, { success: false, error: 'Invalid JSON body' }, 400)
  }

  const ticker = normalizeTicker(body.ticker, body.type)
  const range = typeof body.range === 'string' ? body.range : '1mo'
  const interval = typeof body.interval === 'string' ? body.interval : '1d'
  if (!ticker) {
    return json(req, { success: false, error: 'Invalid ticker symbol' }, 400)
  }
  if (!isAllowedRange(range, interval)) {
    return json(req, { success: false, error: 'Unsupported range/interval' }, 400)
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}` +
    `?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MyFinanceTracker/1.0)', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      return json(req, { success: false, error: `Quote provider returned ${response.status}` }, 502)
    }

    const data = await response.json()
    const result = data?.chart?.result?.[0]
    const price = Number(result?.meta?.regularMarketPrice)
    if (!result || !Number.isFinite(price)) {
      return json(req, { success: false, error: 'Price not found' }, 404)
    }

    const previousClose = Number(result.meta.chartPreviousClose)
    const change = Number.isFinite(previousClose) && previousClose > 0
      ? ((price - previousClose) / previousClose) * 100
      : 0
    const timestamps: number[] = result.timestamp || []
    const closes: (number | null)[] = result.indicators?.quote?.[0]?.close || []
    // Only real data points: no synthesized history when the provider returns too few.
    const history = timestamps
      .map((ts, i) => ({ date: new Date(ts * 1000).toISOString(), price: closes[i] }))
      .filter((p): p is { date: string; price: number } => typeof p.price === 'number' && Number.isFinite(p.price))
      .map((p) => ({ date: p.date, price: Number(p.price.toFixed(2)) }))
      .sort((a, b) => a.date.localeCompare(b.date))

    return json(req, {
      success: true,
      source: 'yahoo',
      ticker,
      price: Number(price.toFixed(2)),
      change24h: Number(change.toFixed(2)),
      currency: result.meta.currency || 'USD',
      history,
    })
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError'
    return json(req, { success: false, error: timedOut ? 'Quote provider timed out' : 'Quote lookup failed' }, 502)
  }
})
