import {
  computeMetalPurityFactor,
  TROY_OZ_TO_GRAMS,
} from '../../shared/financeEngine';

export interface LiveMetalRates {
  date: string;
  fetchedAt: string;
  gold24kPerGram: number;
  silver999PerGram: number;
  platinum999PerGram: number;
}

const CACHE_KEY = 'semmai_metal_rates_v1';
const PRIMARY_URL =
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/inr.min.json';
const FALLBACK_URL =
  'https://latest.currency-api.pages.dev/v1/currencies/inr.min.json';

export function getCachedMetalRates(): LiveMetalRates | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveMetalRates;
    return parsed?.gold24kPerGram > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchLiveMetalRates(force = false): Promise<LiveMetalRates> {
  const cached = getCachedMetalRates();
  if (!force && cached) {
    const ageMs = Date.now() - Date.parse(cached.fetchedAt || '');
    if (!Number.isNaN(ageMs) && ageMs < 6 * 3600 * 1000) {
      return cached;
    }
  }

  let json: { date?: string; inr?: Record<string, number> } | null = null;
  try {
    const res = await fetch(PRIMARY_URL);
    if (!res.ok) throw new Error('Primary rate CDN failed');
    json = await res.json();
  } catch {
    const res2 = await fetch(FALLBACK_URL);
    if (!res2.ok) {
      throw new Error(`Could not fetch live metal prices (${res2.status})`);
    }
    json = await res2.json();
  }

  const inrMap = json?.inr || {};
  const xauPerInr = Number(inrMap.xau);
  const xagPerInr = Number(inrMap.xag);
  const xptPerInr = Number(inrMap.xpt);

  if (!xauPerInr || xauPerInr <= 0) {
    throw new Error('Live Gold rate unavailable in response');
  }

  const rates: LiveMetalRates = {
    date: String(json?.date || new Date().toISOString().slice(0, 10)),
    fetchedAt: new Date().toISOString(),
    gold24kPerGram: Number(((1 / xauPerInr) / TROY_OZ_TO_GRAMS).toFixed(2)),
    silver999PerGram:
      xagPerInr > 0 ? Number(((1 / xagPerInr) / TROY_OZ_TO_GRAMS).toFixed(2)) : 0,
    platinum999PerGram:
      xptPerInr > 0 ? Number(((1 / xptPerInr) / TROY_OZ_TO_GRAMS).toFixed(2)) : 0,
  };

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(rates));
  } catch {
    // ignore storage quota
  }
  return rates;
}

export function getMetalRatePerGram(
  rates: LiveMetalRates | null,
  metalType: 'gold' | 'silver' | 'platinum' | 'other' = 'gold',
  purity = '24K'
): number {
  if (!rates || metalType === 'other') return 0;
  const base =
    metalType === 'silver'
      ? rates.silver999PerGram
      : metalType === 'platinum'
      ? rates.platinum999PerGram
      : rates.gold24kPerGram;
  if (!base || base <= 0) return 0;
  return Number((base * computeMetalPurityFactor(purity)).toFixed(2));
}
