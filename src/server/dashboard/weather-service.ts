import { z } from "zod";
import type { WeatherLocation, WeatherReport } from "@/lib/weather";
import { ValidationError } from "@/server/tenancy/errors";

export type WeatherService = ReturnType<typeof createWeatherService>;

export class WeatherUnavailableError extends Error {}

const CACHE_MS = 15 * 60 * 1000;
const CACHE_LIMIT = 500;
type Cache = Map<string, { expires: number; value: unknown }>;
// Services are built per request, so the cache lives outside them.
const sharedCache: Cache = new Map();

const geocodeSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        admin1: z.string().optional(),
        country: z.string().optional(),
        country_code: z.string().optional(),
      }),
    )
    .default([]),
});

const forecastSchema = z.object({
  current: z.object({ temperature_2m: z.number(), weather_code: z.number(), is_day: z.number() }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number().nullable()),
    temperature_2m_max: z.array(z.number().nullable()),
    temperature_2m_min: z.array(z.number().nullable()),
  }),
});

const round = (value: number) => Math.round(value * 100) / 100;

function coordinate(value: string | undefined, limit: number) {
  const parsed = value?.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed) || Math.abs(parsed) > limit) {
    throw new ValidationError("Choose a valid location");
  }
  return round(parsed);
}

export function createWeatherService(fetcher: typeof fetch = fetch, cache: Cache = sharedCache) {
  async function load<T>(url: URL, map: (body: unknown) => T): Promise<T> {
    const key = url.toString();
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) {
      return hit.value as T;
    }
    let value: T;
    try {
      const response = await fetcher(key, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        throw new Error(`Weather service returned ${response.status}`);
      }
      value = map(await response.json());
    } catch {
      throw new WeatherUnavailableError("Weather is unavailable right now");
    }
    cache.delete(key);
    if (cache.size >= CACHE_LIMIT) {
      cache.delete(cache.keys().next().value!);
    }
    cache.set(key, { expires: Date.now() + CACHE_MS, value });
    return value;
  }

  return {
    async search(query: string | undefined): Promise<WeatherLocation[]> {
      const name = (query ?? "").trim().toLowerCase();
      if (name.length < 2 || name.length > 80) {
        throw new ValidationError("Enter a city name");
      }
      const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
      url.search = new URLSearchParams({ name, count: "6", language: "en", format: "json" }).toString();
      return load(url, (body) =>
        geocodeSchema.parse(body).results.map((place) => ({
          name: [place.name, place.admin1, place.country_code === "US" ? "" : place.country]
            .filter((part, index, parts) => part && parts.indexOf(part) === index)
            .join(", ")
            .slice(0, 120),
          latitude: round(place.latitude),
          longitude: round(place.longitude),
        })),
      );
    },

    async forecast(input: { latitude?: string; longitude?: string; unit?: string }): Promise<WeatherReport> {
      const unit = input.unit ?? "fahrenheit";
      if (unit !== "fahrenheit" && unit !== "celsius") {
        throw new ValidationError("Choose fahrenheit or celsius");
      }
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({
        latitude: String(coordinate(input.latitude, 90)),
        longitude: String(coordinate(input.longitude, 180)),
        current: "temperature_2m,weather_code,is_day",
        daily: "weather_code,temperature_2m_max,temperature_2m_min",
        temperature_unit: unit,
        timezone: "auto",
        forecast_days: "5",
      }).toString();
      return load(url, (body) => {
        const { current, daily } = forecastSchema.parse(body);
        return {
          current: { temperature: current.temperature_2m, code: current.weather_code, isDay: current.is_day === 1 },
          days: daily.time.flatMap((date, index) => {
            const code = daily.weather_code[index];
            const high = daily.temperature_2m_max[index];
            const low = daily.temperature_2m_min[index];
            return code == null || high == null || low == null ? [] : [{ date, code, high, low }];
          }),
        };
      });
    },
  };
}
