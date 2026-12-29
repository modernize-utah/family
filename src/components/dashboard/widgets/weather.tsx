"use client";

import { useState } from "react";
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from "lucide-react";
import { Field, SelectField, useWidgetTitle, WidgetQuery, WidgetSetup, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWeather, useWeatherLocations } from "@/hooks/use-dashboard";
import { parseDateKey } from "@/lib/calendar-view";
import { describeWeather, type WeatherKind } from "@/lib/weather";

const ICONS: Record<WeatherKind, LucideIcon> = {
  clear: Sun, partly: CloudSun, cloudy: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning,
};

const degrees = (value: number) => `${Math.round(value)}°`;

export default function WeatherWidget({ settings, openSettings }: WidgetProps<"weather">) {
  const query = useWeather(settings.location, settings.unit);
  useWidgetTitle(settings.location?.name);
  if (!settings.location) {
    return <WidgetSetup message="Pick a city to see its weather." action="Choose a city" onSetup={openSettings} />;
  }
  return (
    <WidgetQuery query={query} label="Weather">
      {({ current, days }) => {
        const { kind, label } = describeWeather(current.code);
        const Icon = kind === "clear" && !current.isDay ? Moon : ICONS[kind];
        return (
          <div className="flex min-h-0 flex-1 flex-col justify-around gap-2 overflow-y-auto px-3 pb-3">
            <div className="flex items-center gap-3">
              <Icon className="size-10 shrink-0" strokeWidth={1.5} aria-hidden />
              <p className="text-3xl font-semibold tabular-nums">{degrees(current.temperature)}</p>
              <p className="min-w-0 text-muted-foreground">{label}</p>
            </div>
            <ul className="grid grid-cols-5 gap-1 text-center text-xs">
              {days.map((day, index) => {
                const forecast = describeWeather(day.code);
                const DayIcon = ICONS[forecast.kind];
                return (
                  <li key={day.date} className="flex flex-col items-center gap-1">
                    <span className="text-muted-foreground">{index === 0 ? "Today" : parseDateKey(day.date)?.toLocaleDateString(undefined, { weekday: "short" })}</span>
                    <DayIcon className="size-4" role="img" aria-label={forecast.label} />
                    <span className="tabular-nums">
                      {degrees(day.high)} <span className="block text-muted-foreground @sm:inline">{degrees(day.low)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="self-end text-[10px] text-muted-foreground hover:underline">
              Weather data by Open-Meteo.com
            </a>
          </div>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"weather">) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const results = useWeatherLocations(search);
  const find = () => setSearch(text.trim());
  return (
    <>
      <Field label="City" hint={settings.location ? `Showing ${settings.location.name}.` : "Search for a city."}>
        {(id) => (
          <div className="flex gap-2">
            <Input
              id={id}
              value={text}
              maxLength={80}
              placeholder="City name"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  find();
                }
              }}
            />
            <Button type="button" variant="outline" disabled={text.trim().length < 2} onClick={find}>
              Search
            </Button>
          </div>
        )}
      </Field>
      {results.isFetching ? <p className="text-sm text-muted-foreground">Searching…</p> : null}
      {results.isError ? <p role="alert" className="text-sm text-destructive">{results.error.message}</p> : null}
      {results.data?.length === 0 ? <p className="text-sm text-muted-foreground">No cities found.</p> : null}
      {results.data && results.data.length > 0 ? (
        <ul className="flex flex-col rounded-lg border border-border p-1">
          {results.data.map((location) => (
            <li key={`${location.latitude},${location.longitude}`}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onChange({ location });
                  setSearch("");
                  setText("");
                }}
              >
                {location.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <SelectField label="Units" value={settings.unit} options={[["fahrenheit", "Fahrenheit (°F)"], ["celsius", "Celsius (°C)"]]} onChange={(unit) => onChange({ unit })} />
    </>
  );
}
