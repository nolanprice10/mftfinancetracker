// Input validation for fetch-stock-price. Kept free of Deno APIs so Node tests can import it.

const TICKER_RE = /^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/

const RANGE_INTERVALS: Record<string, string[]> = {
  '1d': ['5m', '15m'],
  '5d': ['15m', '1d'],
  '1mo': ['1d'],
  '3mo': ['1d'],
  '1y': ['1d'],
}

const CRYPTO_ALIASES: Record<string, string> = {
  BITCOIN: 'BTC-USD', BTC: 'BTC-USD',
  ETHEREUM: 'ETH-USD', ETH: 'ETH-USD',
  CARDANO: 'ADA-USD', ADA: 'ADA-USD',
  DOGECOIN: 'DOGE-USD', DOGE: 'DOGE-USD',
  LITECOIN: 'LTC-USD', LTC: 'LTC-USD',
  TETHER: 'USDT-USD', USDT: 'USDT-USD',
}

// Returns a Yahoo symbol, or null for anything that could reach another path or query.
export const normalizeTicker = (raw: unknown, type: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const upper = raw.trim().toUpperCase()
  const mapped = type === 'crypto'
    ? (CRYPTO_ALIASES[upper] || (/^[A-Z0-9]{1,5}$/.test(upper) ? `${upper}-USD` : upper))
    : upper
  return TICKER_RE.test(mapped) ? mapped : null
}

export const isAllowedRange = (range: string, interval: string) =>
  Object.prototype.hasOwnProperty.call(RANGE_INTERVALS, range) && RANGE_INTERVALS[range].includes(interval)
