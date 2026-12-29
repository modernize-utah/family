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
        personName: "Ben Lovelace",
        roundNumber: 1,
      },
    ],
  }),
  useDismissReadyAlert: () => ({ mutateAsync: dismissReady, isPending: false }),
}));

describe("AssignmentReminderBanner", () => {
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
