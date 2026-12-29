"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Dashboard, DashboardWidget } from "@/lib/dashboard/layout";
import type { WeatherLocation, WeatherReport, WeatherUnit } from "@/lib/weather";

const key = (familyId: string, personId: string) => ["dashboard", familyId, personId];
const path = (familyId: string) => `/api/v1/families/${familyId}/dashboard`;

export function useDashboard(familyId: string, personId: string) {
  return useQuery({
    queryKey: key(familyId, personId),
    enabled: Boolean(familyId && personId),
    queryFn: async () => (await api<{ dashboard: Dashboard }>(path(familyId))).dashboard,
  });
}

export function useSaveDashboard(familyId: string, personId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (widgets: DashboardWidget[]) =>
      (await api<{ dashboard: Dashboard }>(path(familyId), { method: "PUT", body: JSON.stringify({ widgets }) }))
        .dashboard,
    onSuccess: (dashboard) => queryClient.setQueryData(key(familyId, personId), dashboard),
  });
}

export function useWeather(location: WeatherLocation | null, unit: WeatherUnit) {
  const query = new URLSearchParams({
    latitude: String(location?.latitude ?? ""),
    longitude: String(location?.longitude ?? ""),
    unit,
  }).toString();
  return useQuery({
    queryKey: ["weather", query],
    enabled: Boolean(location),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    queryFn: async () => (await api<{ weather: WeatherReport }>(`/api/v1/weather?${query}`)).weather,
  });
}

export function useWeatherLocations(search: string) {
  return useQuery({
    queryKey: ["weather-locations", search],
    enabled: search.length >= 2,
    staleTime: 60 * 60_000,
    queryFn: async () =>
      (await api<{ locations: WeatherLocation[] }>(`/api/v1/weather/locations?q=${encodeURIComponent(search)}`))
        .locations,
  });
}
