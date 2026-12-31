import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearWeatherCache,
  fetchCurrentWeather,
  formatWeatherSummary,
  formatWeatherTemp,
  getCachedWeather,
  getWeatherLabel,
  mapWmoCodeToCondition,
  REYKJAVIK_COORDS,
} from '../domain/weather';
import { buildTextExport } from '../domain/textExport';

describe('weather domain', () => {
  afterEach(() => {
    clearWeatherCache();
  });

  it('maps WMO weather codes to minimalist Icelandic conditions', () => {
    expect(mapWmoCodeToCondition(0)).toBe('clear');
    expect(mapWmoCodeToCondition(2)).toBe('partly_cloudy');
    expect(mapWmoCodeToCondition(3)).toBe('cloudy');
    expect(mapWmoCodeToCondition(45)).toBe('fog');
    expect(mapWmoCodeToCondition(53)).toBe('drizzle');
    expect(mapWmoCodeToCondition(63)).toBe('rain');
    expect(mapWmoCodeToCondition(66)).toBe('sleet');
    expect(mapWmoCodeToCondition(73)).toBe('snow');
    expect(mapWmoCodeToCondition(95)).toBe('storm');
  });

  it('promotes dry conditions to windy when wind speed is strong (>= 15 m/s)', () => {
    expect(mapWmoCodeToCondition(0, 16)).toBe('windy');
    expect(mapWmoCodeToCondition(3, 15)).toBe('windy');
    // Precipitation takes precedence over windy
    expect(mapWmoCodeToCondition(63, 18)).toBe('rain');
    expect(mapWmoCodeToCondition(75, 20)).toBe('snow');
  });

  it('formats temperatures and Icelandic summaries cleanly', () => {
    expect(formatWeatherTemp(3.6)).toBe('4°');
    expect(formatWeatherTemp(-1.4)).toBe('-1°');
    expect(getWeatherLabel('partly_cloudy')).toBe('Léttskýjað');
    expect(
      formatWeatherSummary({
        condition: 'rain',
        tempC: 4,
        windMs: 9,
        fetchedAt: '2026-12-30T12:00:00.000Z',
      }),
    ).toBe('Rigning · 4°C · 9 m/s');
  });

  it('fetches from Open-Meteo and caches the snapshot', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 2.4,
          weather_code: 61,
          wind_speed_10m: 7.6,
          is_day: 1,
        },
      }),
    })) as unknown as typeof fetch;

    const first = await fetchCurrentWeather({
      fetchImpl: mockFetch,
      coords: REYKJAVIK_COORDS,
    });
    expect(first).not.toBeNull();
    expect(first?.condition).toBe('rain');
    expect(first?.tempC).toBe(2);
    expect(first?.windMs).toBe(8);
    expect(first?.isDay).toBe(true);
    expect(getCachedWeather()).toEqual(first);

    // Second call uses cache without calling fetch again
    const second = await fetchCurrentWeather({
      fetchImpl: mockFetch,
      coords: REYKJAVIK_COORDS,
    });
    expect(second).toEqual(first);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('returns null silently when offline or fetch fails', async () => {
    const failingFetch = vi.fn(async () => {
      throw new Error('Network error');
    }) as unknown as typeof fetch;

    const result = await fetchCurrentWeather({
      fetchImpl: failingFetch,
      coords: REYKJAVIK_COORDS,
    });
    expect(result).toBeNull();
  });

  it('includes weather in text export when present', () => {
    const text = buildTextExport({
      fromDateKey: '2026-12-01',
      toDateKey: '2026-12-31',
      thoughtRecords: [],
      quickMoods: [
        {
          id: 'm1',
          dateKey: '2026-12-30',
          createdAt: '2026-12-30T10:15:00.000Z',
          updatedAt: '2026-12-30T10:15:00.000Z',
          emotions: [{ id: 'e1', emotionId: 'rolegur', intensity: 7 }],
          note: 'Góður morgunn',
          weather: {
            condition: 'snow',
            tempC: -2,
            windMs: 5,
            isDay: true,
            fetchedAt: '2026-12-30T10:15:00.000Z',
          },
        },
      ],
      diaryEntries: [],
    });

    expect(text).toContain('[Snjókoma · -2°C · 5 m/s]');
  });
});
