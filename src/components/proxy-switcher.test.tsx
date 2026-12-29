/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import type { ProxyState } from "@/server/family/proxy";
import { ProxySwitcher } from "./proxy-switcher";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

const target = { slug: "", username: null, hasAccount: true, familyNames: ["Lovelace"] };
const mockProxy: ProxyState = {
  active: false,
  actingPerson: null,
  self: { displayName: "Mom", image: null },
  targets: [
    { ...target, personId: "person_byron", displayName: "byron 🐊", image: null },
    { ...target, personId: "person_ann", displayName: "Ann Marie King", image: "https://example.com/ann.jpg" },
  ],
};

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { proxy: mockProxy } }),
}));

jest.mock("../hooks/use-proxy", () => ({
  useStartProxy: () => ({ mutateAsync: jest.fn(), reset: jest.fn() }),
  useStopProxy: () => ({ mutateAsync: jest.fn() }),
}));

function openMenu() {
  render(<ProxySwitcher />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Switch Member" }), { key: "Enter" });
}

describe("ProxySwitcher", () => {
  it("shows an avatar before each name", () => {
    openMenu();
    for (const [name, initials] of [
      ["Yourself", "M"],
      ["byron 🐊", "B"],
    ]) {
      const avatar = screen.getByRole("menuitem", { name }).firstElementChild;
      expect(avatar).toHaveAttribute("data-slot", "avatar");
      expect(avatar).toHaveTextContent(new RegExp(`^${initials}$`));
    }
  });

  it("still opens the pincode prompt when a member is chosen", () => {
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Ann Marie King" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Enter Ann Marie King's pincode.");
  });
});
