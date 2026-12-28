/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { CalendarPanel } from "./calendar-panel";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

const mutateAsync = jest.fn();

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

describe("calendar panel", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 28, 9, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("starts in month view with month and year dropdowns", () => {
    render(<CalendarPanel />);
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getByLabelText("Month")).toHaveValue("11");
    expect(screen.getByLabelText("Year")).toHaveValue("2026");
    expect(screen.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("Park picnic").length).toBeGreaterThan(0);
  });

  it("switches to week and day views", () => {
    render(<CalendarPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByText("Week view of family-visible events.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(screen.getByText("Day view of family-visible events.")).toBeInTheDocument();
    expect(screen.getAllByText("Liberty Park").length).toBeGreaterThan(0);
  });

  it("jumps with the month and year dropdowns", () => {
    render(<CalendarPanel />);
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2027" } });
    expect(screen.getByText("January 2027")).toBeInTheDocument();
    expect(screen.getAllByText("New Year brunch").length).toBeGreaterThan(0);
  });
});
