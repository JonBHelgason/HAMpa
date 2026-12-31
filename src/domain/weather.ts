import type { WeatherCondition, WeatherSnapshot } from '../db/schema';

export interface WeatherCoords {
  latitude: number;
  longitude: number;
}

export const REYKJAVIK_COORDS: WeatherCoords = {
  latitude: 64.1466,
  longitude: -21.9426,
};

export const WEATHER_LABELS: Record<WeatherCondition, string> = {
  clear: 'Heiðskírt',
  partly_cloudy: 'Léttskýjað',
  cloudy: 'Skýjað',
  fog: 'Þoka',
  drizzle: 'Súld',
  rain: 'Rigning',
  sleet: 'Slydda',
  snow: 'Snjókoma',
  storm: 'Þrumuveður',
  windy: 'Hvasst',
};

const WEATHER_CACHE_KEY = 'hampa_weather_cache_v1';
const COORDS_CACHE_KEY = 'hampa_weather_coords_v1';
const WEATHER_TTL_MS = 15 * 60 * 1000;
const COORDS_TTL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const GEO_TIMEOUT_MS = 4000;

interface CachedWeather {
  snapshot: WeatherSnapshot;
  storedAt: number;
}

interface CachedCoords {
  coords: WeatherCoords;
  storedAt: number;
}

let memoryWeatherCache: CachedWeather | null = null;
let inflightRequest: Promise<WeatherSnapshot | null> | null = null;

/** Map Open-Meteo WMO weather interpretation code to HAMpa's minimalist condition set. */
export function mapWmoCodeToCondition(
  wmoCode: number,
  windMs?: number,
): WeatherCondition {
  let base: WeatherCondition;
  if (wmoCode === 0) {
    base = 'clear';
  } else if (wmoCode === 1 || wmoCode === 2) {
    base = 'partly_cloudy';
  } else if (wmoCode === 3) {
    base = 'cloudy';
  } else if (wmoCode === 45 || wmoCode === 48) {
    base = 'fog';
  } else if (
    wmoCode === 51 ||
    wmoCode === 53 ||
    wmoCode === 55 ||
    wmoCode === 56 ||
    wmoCode === 57
  ) {
    base = 'drizzle';
  } else if (wmoCode === 66 || wmoCode === 67) {
    base = 'sleet';
  } else if (
    wmoCode === 61 ||
    wmoCode === 63 ||
    wmoCode === 65 ||
    wmoCode === 80 ||
    wmoCode === 81 ||
    wmoCode === 82
  ) {
    base = 'rain';
  } else if (
    wmoCode === 71 ||
    wmoCode === 73 ||
    wmoCode === 75 ||
    wmoCode === 77 ||
    wmoCode === 85 ||
    wmoCode === 86
  ) {
    base = 'snow';
  } else if (wmoCode === 95 || wmoCode === 96 || wmoCode === 99) {
    base = 'storm';
  } else {
    base = 'cloudy';
  }

  if (
    typeof windMs === 'number' &&
    windMs >= 15 &&
    (base === 'clear' || base === 'partly_cloudy' || base === 'cloudy')
  ) {
    return 'windy';
  }

  return base;
}

export function getWeatherLabel(condition: WeatherCondition): string {
  return WEATHER_LABELS[condition] ?? 'Skýjað';
}

export function formatWeatherTemp(tempC: number): string {
  return `${Math.round(tempC)}°`;
}

export function formatWeatherSummary(weather: WeatherSnapshot): string {
  const parts = [
    getWeatherLabel(weather.condition),
    `${Math.round(weather.tempC)}°C`,
  ];
  if (typeof weather.windMs === 'number' && Number.isFinite(weather.windMs)) {
    parts.push(`${Math.round(weather.windMs)} m/s`);
  }
  return parts.join(' · ');
}

function safeReadStorage<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getCachedWeather(nowMs = Date.now()): WeatherSnapshot | null {
  if (memoryWeatherCache && nowMs - memoryWeatherCache.storedAt < WEATHER_TTL_MS) {
    return memoryWeatherCache.snapshot;
  }
  const stored = safeReadStorage<CachedWeather>(WEATHER_CACHE_KEY);
  if (stored && nowMs - stored.storedAt < WEATHER_TTL_MS && stored.snapshot) {
    memoryWeatherCache = stored;
    return stored.snapshot;
  }
  return null;
}

export function clearWeatherCache(): void {
  memoryWeatherCache = null;
  inflightRequest = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(WEATHER_CACHE_KEY);
      window.localStorage.removeItem(COORDS_CACHE_KEY);
    }
  } catch {
    // Ignore
  }
}

async function resolveCoordinates(): Promise<WeatherCoords> {
  const nowMs = Date.now();
  const cached = safeReadStorage<CachedCoords>(COORDS_CACHE_KEY);
  if (cached && nowMs - cached.storedAt < COORDS_TTL_MS && cached.coords) {
    return cached.coords;
  }

  if (
    typeof navigator !== 'undefined' &&
    'geolocation' in navigator &&
    navigator.geolocation
  ) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: GEO_TIMEOUT_MS,
          maximumAge: COORDS_TTL_MS,
        });
      });
      const coords: WeatherCoords = {
        latitude: Math.round(pos.coords.latitude * 100) / 100,
        longitude: Math.round(pos.coords.longitude * 100) / 100,
      };
      safeWriteStorage(COORDS_CACHE_KEY, { coords, storedAt: Date.now() });
      return coords;
    } catch {
      // Permission denied, unavailable, or timed out — fall back to Reykjavík
    }
  }

  return REYKJAVIK_COORDS;
}

export interface FetchWeatherOptions {
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
  coords?: WeatherCoords;
}

interface OpenMeteoCurrentResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    is_day?: number;
  };
}

/**
 * Fetches current weather silently from Open-Meteo (no API key needed).
 * Uses a 15-minute cache, deduplicates concurrent calls, and never throws.
 */
export async function fetchCurrentWeather(
  options: FetchWeatherOptions = {},
): Promise<WeatherSnapshot | null> {
  const { forceRefresh = false, fetchImpl = fetch, coords } = options;

  if (!forceRefresh) {
    const cached = getCachedWeather();
    if (cached) return cached;
    if (inflightRequest) return inflightRequest;
  }

  const run = async (): Promise<WeatherSnapshot | null> => {
    try {
      const target = coords ?? (await resolveCoordinates());
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', String(target.latitude));
      url.searchParams.set('longitude', String(target.longitude));
      url.searchParams.set(
        'current',
        'temperature_2m,weather_code,wind_speed_10m,is_day',
      );
      url.searchParams.set('wind_speed_unit', 'ms');
      url.searchParams.set('timezone', 'auto');

      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller
        ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
        : null;

      try {
        const res = await fetchImpl(url.toString(), {
          signal: controller?.signal,
        });
        if (!res.ok) return null;
        const data = (await res.json()) as OpenMeteoCurrentResponse;
        const current = data.current;
        if (
          !current ||
          typeof current.temperature_2m !== 'number' ||
          typeof current.weather_code !== 'number'
        ) {
          return null;
        }

        const windMs =
          typeof current.wind_speed_10m === 'number' &&
          Number.isFinite(current.wind_speed_10m)
            ? Math.round(current.wind_speed_10m)
            : undefined;

        const snapshot: WeatherSnapshot = {
          condition: mapWmoCodeToCondition(current.weather_code, windMs),
          tempC: Math.round(current.temperature_2m),
          ...(windMs !== undefined ? { windMs } : {}),
          wmoCode: current.weather_code,
          isDay: current.is_day !== 0,
          fetchedAt: new Date().toISOString(),
        };

        const entry: CachedWeather = { snapshot, storedAt: Date.now() };
        memoryWeatherCache = entry;
        safeWriteStorage(WEATHER_CACHE_KEY, entry);
        return snapshot;
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
      }
    } catch {
      return null;
    } finally {
      inflightRequest = null;
    }
  };

  inflightRequest = run();
  return inflightRequest;
}
