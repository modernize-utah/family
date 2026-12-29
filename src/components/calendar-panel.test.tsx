/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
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

jest.mock("../hooks/use-calendar", () => ({
  useCalendarEvents: () => ({ isLoading: false, isError: false, data: [picnic, newYear] }),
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
