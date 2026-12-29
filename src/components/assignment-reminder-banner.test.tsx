/**
 * @jest-environment jsdom
 */
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { AssignmentReminderBanner } from "./assignment-reminder-banner";

const dismissReady = jest.fn();

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

jest.mock("../hooks/use-turns", () => ({
  useResponsibilityReminders: () => ({ data: [] }),
  useDismissResponsibilityReminder: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useReadyAlerts: () => ({
    data: [
      {
        id: "turn_1:task_1:person_ben:1",
        familyId: "family_1",
        familySlug: "lovelace",
        turnId: "turn_1",
        turnSlug: "kids-hallway",
        title: "Kid's Hallway",
        taskId: "task_1",
        taskTitle: "Tub",
        personId: "person_ben",
        personName: "Ben",
        roundNumber: 1,
      },
    ],
  }),
  useDismissReadyAlert: () => ({ mutateAsync: dismissReady, isPending: false }),
}));

const declineMealRequest = jest.fn();
let mockMealRequests: object[] = [];
jest.mock("next/navigation", () => ({ usePathname: () => "/home" }));
jest.mock("../hooks/use-meals", () => ({
  useMyMealRequests: () => ({ data: mockMealRequests }),
  useCloseMealRequest: () => ({ mutate: declineMealRequest, isPending: false }),
}));

describe("AssignmentReminderBanner", () => {
  afterEach(() => {
    mockMealRequests = [];
  });

  it("lets a member respond to or decline a meal suggestion request", () => {
    mockMealRequests = [{ id: "mreq_1", familyId: "family_1", requestedByName: "Mom", date: null }];
    render(<AssignmentReminderBanner />);
    expect(screen.getByRole("link", { name: "Mom asked you for a dinner suggestion" })).toHaveAttribute(
      "href",
      "/meals?request=mreq_1",
    );
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(declineMealRequest).toHaveBeenCalledWith({ familyId: "family_1", requestId: "mreq_1", action: "decline" });
  });

  it("alerts parents when a responsibility is ready for check", () => {
    dismissReady.mockResolvedValue([]);
    render(<AssignmentReminderBanner />);

    expect(screen.getByText(/Ready for check:/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ben → Tub" })).toHaveAttribute("href", "/responsibilities/kids-hallway");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss alert" }));
    expect(dismissReady).toHaveBeenCalledWith({
      familyId: "lovelace",
      turnSlug: "kids-hallway",
      taskId: "task_1",
      personId: "person_ben",
    });
  });
});
