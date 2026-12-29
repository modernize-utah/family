"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CalendarIntegrationStatus, VisibleCalendarEvent } from "@/server/calendar/types";

export function useCalendarIntegration() {
  return useQuery({
    queryKey: ["integrations", "google-calendar"],
    queryFn: () => api<CalendarIntegrationStatus>("/api/v1/integrations/google-calendar"),
  });
}

export function useDisconnectGoogleCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/v1/integrations/google-calendar/disconnect", { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "google-calendar"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useSelectPersonalCalendars() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (calendarIds: string[]) =>
      api<CalendarIntegrationStatus>("/api/v1/integrations/google-calendar/calendars", {
        method: "PUT",
        body: JSON.stringify({ calendarIds }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "google-calendar"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useSetFamilyCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (calendarId: string) =>
      api<CalendarIntegrationStatus>("/api/v1/integrations/google-calendar/family-calendar", {
        method: "PUT",
        body: JSON.stringify({ calendarId }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "google-calendar"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useCalendarEvents(familyId: string) {
  return useQuery({
    queryKey: ["calendar", familyId, "events"],
    enabled: Boolean(familyId),
    queryFn: async () => {
      const body = await api<{ events: VisibleCalendarEvent[] }>(`/api/v1/families/${familyId}/calendar/events`);
      return body.events;
    },
  });
}

export function useCreateCalendarEvent(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      title: string;
      description?: string;
      location?: string;
      startsAt: string;
      endsAt: string;
      allDay?: boolean;
      timeZone?: string;
      destination: "personal" | "family";
    }) =>
      api<{ event: VisibleCalendarEvent }>(`/api/v1/families/${familyId}/calendar/events`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["calendar", familyId, "events"] });
    },
  });
}

export function useUpdateCalendarEvent(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      title: string;
      description?: string;
      location?: string;
      startsAt: string;
      endsAt: string;
      allDay?: boolean;
      timeZone?: string;
      destination: "personal" | "family";
    }) =>
      api<{ event: VisibleCalendarEvent }>(`/api/v1/families/${familyId}/calendar/events/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["calendar", familyId, "events"] });
    },
  });
}

export function useDeleteCalendarEvent(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) =>
      api(`/api/v1/families/${familyId}/calendar/events/${eventId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["meals", familyId] });
      await queryClient.invalidateQueries({ queryKey: ["calendar", familyId, "events"] });
    },
  });
}

export function useSyncCalendar(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/api/v1/families/${familyId}/calendar/sync`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["calendar", familyId, "events"] });
    },
  });
}
