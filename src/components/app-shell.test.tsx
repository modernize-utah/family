/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { AppShell } from "./app-shell";

jest.mock("next/navigation", () => ({
  usePathname: () => "/home",
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilies: () => ({
    data: [{ id: "family_1", name: "Lovelace", slug: "lovelace", default: true }],
  }),
}));

jest.mock("../hooks/use-chat", () => ({
  useConversations: () => ({ data: { unreadCount: 0 } }),
}));

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { person: { id: "person_ada" } } }),
}));

jest.mock("../hooks/use-turns", () => ({
  useResponsibilityReminders: () => ({ data: [] }),
  useDismissResponsibilityReminder: () => ({ mutateAsync: jest.fn() }),
  useReadyAlerts: () => ({ data: [] }),
  useDismissReadyAlert: () => ({ mutateAsync: jest.fn() }),
}));

jest.mock("../hooks/use-proxy", () => ({
  useStartProxy: () => ({ mutateAsync: jest.fn() }),
  useStopProxy: () => ({ mutateAsync: jest.fn() }),
}));

jest.mock("../server/auth/actions", () => ({
  signOutAction: jest.fn(),
}));

describe("AppShell sidebar brand", () => {
  it("keeps the small icon when collapsed and shows Family is Life when open", () => {
    render(
      <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com" }}>
        <p>Workspace</p>
      </AppShell>,
    );

    const openLogo = screen.getByRole("link", { name: "Family is Life" });
    expect(openLogo.querySelector("img")).toHaveAttribute("src", expect.stringContaining("icon-logo.png"));
    expect(screen.getByText("Family is Life")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    expect(screen.queryByText("Family is Life")).not.toBeInTheDocument();
    const collapsedLogo = screen.getByRole("link", { name: "Family" });
    expect(collapsedLogo.querySelector("img")).toHaveAttribute("src", expect.stringContaining("icon-logo.png"));

    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));

    expect(screen.getByRole("link", { name: "Family is Life" }).querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("icon-logo.png"),
    );
    expect(screen.getByText("Family is Life")).toBeInTheDocument();
  });
});
