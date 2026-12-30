/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CalendarPanel } from "./calendar-panel";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

const mutateAsync = jest.fn();
const push = jest.fn();
const replace = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
}));

jest.mock("../hooks/use-families", () => ({
  useDefaultFamily: () => ({
    isLoading: false,
    data: { id: "family_1", name: "Lovelace", slug: "lovelace" },
  }),
}));

const picnic: VisibleCalendarEvent = {
  id: "event_picnic",
  familyId: "family_1",
  sourceId: "source_1",
  title: "Park picnic",
  description: "",
  location: "Liberty Park",
  startsAt: new Date(2026, 11, 28, 12, 0).toISOString(),
  endsAt: new Date(2026, 11, 28, 14, 0).toISOString(),
  allDay: false,
  timeZone: "America/Denver",
  visibility: "default",
  status: "confirmed",
  destination: "family",
  sourceLabel: "Family",
  ownerPersonId: "person_ada",
  busyOnly: false,
  canEdit: true,
};

const newYear: VisibleCalendarEvent = {
  ...picnic,
  id: "event_new_year",
  title: "New Year brunch",
  startsAt: new Date(2027, 0, 1, 10, 0).toISOString(),
  endsAt: new Date(2027, 0, 1, 12, 0).toISOString(),
};

let mockEvents: VisibleCalendarEvent[];

jest.mock("../hooks/use-calendar", () => ({
  useCalendarEvents: () => ({ isLoading: false, isError: false, data: mockEvents }),
  useCalendarIntegration: () => ({ data: { connected: false, familyCalendar: { sourceId: "source_1" } } }),
  useCreateCalendarEvent: () => ({ mutateAsync, reset: jest.fn(), isPending: false, isError: false }),
  useUpdateCalendarEvent: () => ({ mutateAsync, reset: jest.fn(), isPending: false, isError: false }),
  useDeleteCalendarEvent: () => ({ mutateAsync, isPending: false }),
  useSyncCalendar: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock("../hooks/use-canvas", () => ({
  useCanvasIntegration: () => ({ data: { connected: false, calendarConnected: false } }),
}));

describe("calendar panel", () => {
  beforeEach(() => {
    mockEvents = [picnic, newYear];
    push.mockReset();
    replace.mockReset();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 28, 9, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("starts in month view with month and year dropdowns", () => {
    render(<CalendarPanel view="month" date="2026-12-28" />);
    expect(screen.getByRole("region", { name: "Schedule for Monday, December 28, 2026" })).toBeInTheDocument();
    expect(screen.getByLabelText("Month")).toHaveValue("11");
    expect(screen.getByLabelText("Year")).toHaveValue("2026");
    expect(screen.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("Park picnic").length).toBeGreaterThan(0);
    expect(screen.getByRole("complementary", { name: "Day schedule" })).toHaveTextContent("Liberty Park");
    expect(screen.getByRole("button", { name: "Create event" })).toBeInTheDocument();
    expect(screen.queryByText("Events from every synced family calendar. Private Google events show as busy to other members.")).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("selects a month day and keeps the month view in the route", () => {
    render(<CalendarPanel view="month" date="2026-12-28" />);
    fireEvent.click(screen.getByLabelText("Select January 1, 2027"));
    expect(push).toHaveBeenCalledWith("/calendar/month/2027-01-01");
  });

  it("puts today in the route when the calendar opens without a date", () => {
    render(<CalendarPanel />);
    expect(replace).toHaveBeenCalledWith("/calendar/month/2026-12-28");
  });

  it("shows a year view and selects a day for the side panel", () => {
    const { rerender } = render(<CalendarPanel view="month" date="2026-12-28" />);
    fireEvent.click(screen.getByRole("button", { name: "Year" }));
    expect(push).toHaveBeenCalledWith("/calendar/year/2026-12-28");

    rerender(<CalendarPanel view="year" date="2026-12-28" />);
    expect(screen.getByRole("button", { name: "Year" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("January").length).toBeGreaterThan(0);
    expect(screen.getAllByText("December").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText("Select December 30, 2026"));
    expect(push).toHaveBeenCalledWith("/calendar/year/2026-12-30");

    rerender(<CalendarPanel view="year" date="2026-12-28" />);
    expect(screen.getByRole("complementary", { name: "Day schedule" })).toHaveTextContent("Liberty Park");
  });

  it("switches to week and day views", () => {
    const { rerender } = render(<CalendarPanel view="month" date="2026-12-28" />);
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(push).toHaveBeenCalledWith("/calendar/week/2026-12-28");

    rerender(<CalendarPanel view="week" date="2026-12-28" />);
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(push).toHaveBeenCalledWith("/calendar/day/2026-12-28");

    rerender(<CalendarPanel view="day" date="2026-12-28" />);
    expect(screen.getByRole("button", { name: "Day" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("complementary", { name: "Day schedule" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Schedule for Monday, December 28, 2026" })).toHaveTextContent("Liberty Park");
    expect(screen.getByTestId("now-line")).toBeInTheDocument();
  });

  it.each(["year", "month", "week", "day"])("opens event details from the timeline in %s view and edits from there", (view) => {
    render(<CalendarPanel view={view} date="2026-12-28" />);
    expect(screen.getByTestId("now-line")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Park picnic/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Family");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Park picnic");
  });

  it.each(["month", "week"])("fills events with their person's profile color in %s view", (view) => {
    mockEvents = [
      { ...picnic, profileColor: "#facc15" },
      { ...picnic, id: "event_plain", title: "Plain" },
    ];
    render(<CalendarPanel view={view} date="2026-12-28" />);
    const cell = within(screen.getByLabelText("Select December 28, 2026"));
    const timeline = within(screen.getByRole("complementary", { name: "Day schedule" }));
    for (const area of [cell, timeline]) {
      expect(area.getByRole("button", { name: /Park picnic/ })).toHaveStyle({ backgroundColor: "#facc15", color: "#000000" });
    }
    expect(cell.getByRole("button", { name: /Plain/ })).not.toHaveAttribute("style");
    expect(timeline.getByRole("button", { name: /Plain/ })).toHaveClass("bg-blue-600");
  });

  it("shows one marker per profile color in year view", () => {
    mockEvents = [
      { ...picnic, profileColor: "#15803d" },
      { ...picnic, id: "event_2", profileColor: "#15803d" },
      { ...picnic, id: "event_3", profileColor: "#9333ea" },
    ];
    render(<CalendarPanel view="year" date="2026-12-28" />);
    const dots = within(screen.getByLabelText("Select December 28, 2026")).getAllByTestId("day-dot");
    expect(dots).toHaveLength(2);
    expect(dots[0]).toHaveStyle({ backgroundColor: "#15803d" });
    expect(dots[1]).toHaveStyle({ backgroundColor: "#9333ea" });
  });

  it("creates an event without a personal Google connection", async () => {
    mutateAsync.mockReset();
    render(<CalendarPanel view="month" date="2026-12-30" />);
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    expect(screen.getByLabelText("Start")).toHaveValue("2026-12-30T09:00");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Checkup" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2026-12-30T14:00" } });
    expect(screen.getByLabelText("End")).toHaveValue("2026-12-30T15:00");
    fireEvent.click(screen.getByLabelText("My calendar"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create event" }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Checkup", destination: "personal", startsAt: new Date(2026, 11, 30, 14).toISOString() }),
      ),
    );
  });

  it("keeps the length of an all-day event when editing", async () => {
    mutateAsync.mockReset();
    mockEvents = [{ ...picnic, allDay: true, startsAt: "2026-12-28T00:00:00.000Z", endsAt: "2026-12-29T00:00:00.000Z" }];
    render(<CalendarPanel view="day" date="2026-12-28" />);
    fireEvent.click(screen.getByRole("button", { name: /^Park picnic/ }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("End")).toHaveValue("2026-12-28");
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ endsAt: "2026-12-29T00:00:00.000Z" })));
  });

  it("offers .ics downloads for an event, a day, and a range", () => {
    mockEvents = [{ ...picnic, canEdit: false }, newYear];
    render(<CalendarPanel view="month" date="2026-12-28" />);
    expect(screen.getByRole("link", { name: "Download this day as .ics" }).getAttribute("href")).toContain("from=2026-12-28&to=2026-12-28");

    fireEvent.click(screen.getByRole("button", { name: /^Park picnic/ }));
    const link = screen.getByRole("link", { name: "Download .ics" });
    expect(link).toHaveAttribute("href", "/api/v1/families/family_1/calendar/export?eventId=event_picnic");
    expect(link).toHaveAttribute("download", "park-picnic.ics");
    fireEvent.keyDown(link, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Download calendar" }));
    const dialog = within(screen.getByRole("dialog", { name: "Download calendar" }));
    expect(dialog.getByLabelText("First day")).toHaveValue("2026-12-01");
    expect(dialog.getByLabelText("Last day")).toHaveValue("2026-12-31");
    expect(dialog.getByRole("status")).toHaveTextContent("1 event will be downloaded.");
    fireEvent.change(dialog.getByLabelText("Last day"), { target: { value: "2027-01-01" } });
    expect(dialog.getByRole("status")).toHaveTextContent("2 events");
    expect(dialog.getByRole("link", { name: "Download .ics" })).toHaveAttribute("download", "calendar-2026-12-01-to-2027-01-01.ics");
    fireEvent.change(dialog.getByLabelText("Last day"), { target: { value: "2026-12-02" } });
    expect(dialog.getByRole("button", { name: "Download .ics" })).toBeDisabled();
  });

  it("jumps with the month and year dropdowns", () => {
    const { rerender } = render(<CalendarPanel view="month" date="2026-12-28" />);
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "0" } });
    expect(push).toHaveBeenCalledWith("/calendar/month/2026-01-28");
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2027" } });
    expect(push).toHaveBeenCalledWith("/calendar/month/2027-12-28");

    rerender(<CalendarPanel view="month" date="2027-01-01" />);
    expect(screen.getByRole("region", { name: "Schedule for Friday, January 1, 2027" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Day schedule" })).toHaveTextContent("New Year brunch");
  });
});
