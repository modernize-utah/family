export type WeatherUnit = "fahrenheit" | "celsius";
export type WeatherLocation = { name: string; latitude: number; longitude: number };
export type WeatherReport = {
  current: { temperature: number; code: number; isDay: boolean };
  days: Array<{ date: string; code: number; high: number; low: number }>;
};

export type WeatherKind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

/** Groups WMO weather codes. */
export function describeWeather(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: "clear", label: "Clear" };
  if (code <= 2) return { kind: "partly", label: "Partly cloudy" };
  if (code === 3) return { kind: "cloudy", label: "Cloudy" };
  if (code <= 48) return { kind: "fog", label: "Fog" };
  if (code <= 57) return { kind: "drizzle", label: "Drizzle" };
  if (code <= 67) return { kind: "rain", label: "Rain" };
  if (code <= 77) return { kind: "snow", label: "Snow" };
  if (code <= 82) return { kind: "rain", label: "Showers" };
  if (code <= 86) return { kind: "snow", label: "Snow showers" };
  return { kind: "storm", label: "Thunderstorm" };
}
