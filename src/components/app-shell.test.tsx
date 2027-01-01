/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { AppShell } from "./app-shell";

let pathname = "/home";

jest.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilies: () => ({
    data: [{ id: "family_1", name: "Lovelace", slug: "lovelace", default: true }],
  }),
}));

jest.mock("../hooks/use-member-info", () => ({
  useSharedWithMe: () => ({ data: [] }),
}));

jest.mock("../hooks/use-agent", () => ({
  useAgentStatus: () => ({ data: undefined }),
}));

jest.mock("../hooks/use-chat", () => ({
  useConversations: () => ({ data: { unreadCount: 0 } }),
}));

const meState: {
  data: {
    person: { id: string };
    profile: { image: string | null; profileColor?: string | null };
    proxy?: { active: boolean; actingPerson: { id: string; preferredName: string }; targets: [] };
  };
} = {
  data: {
    person: { id: "person_ada" },
    profile: { image: null },
  },
};

jest.mock("../hooks/use-me", () => ({
  useMe: () => meState,
}));

jest.mock("../hooks/use-turns", () => ({
  useResponsibilityReminders: () => ({ data: [] }),
  useDismissResponsibilityReminder: () => ({ mutateAsync: jest.fn() }),
  useReadyAlerts: () => ({ data: [] }),
  useDismissReadyAlert: () => ({ mutateAsync: jest.fn() }),
}));

jest.mock("../hooks/use-meals", () => ({
  useMyMealRequests: () => ({ data: [] }),
  useCloseMealRequest: () => ({ mutate: jest.fn() }),
}));

jest.mock("../hooks/use-proxy", () => ({
  useStartProxy: () => ({ mutateAsync: jest.fn() }),
  useStopProxy: () => ({ mutateAsync: jest.fn() }),
}));

jest.mock("../server/auth/actions", () => ({
  signOutAction: jest.fn(),
}));

describe("AppShell sidebar brand", () => {
  beforeEach(() => {
    pathname = "/home";
    meState.data.profile.image = null;
    meState.data.profile.profileColor = null;
    delete meState.data.proxy;
    window.localStorage.clear();
  });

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

  it("keeps the open sidebar compact and puts the collapse control on the right", () => {
    render(
      <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com" }}>
        <p>Workspace</p>
      </AppShell>,
    );

    const sidebar = screen.getByRole("navigation", { name: "App" }).closest("aside");
    expect(sidebar).toHaveClass("w-52");

    const collapse = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(collapse.parentElement).toHaveClass("justify-end");

    fireEvent.click(collapse);

    const expand = screen.getByRole("button", { name: "Expand sidebar" });
    expect(expand.parentElement).toHaveClass("justify-center");
    expect(screen.getByRole("navigation", { name: "App" }).closest("aside")).toHaveClass("w-16");
  });

  it("puts the theme switcher on the right of the footer", () => {
    render(
      <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com" }}>
        <p>Workspace</p>
      </AppShell>,
    );

    const switcher = screen.getByRole("button", { name: "Change theme" });
    expect(screen.getByRole("contentinfo").lastElementChild).toBe(switcher);
    expect(switcher).toHaveClass("ml-auto");
  });

  it.each(["/dashboard", "/messages/c1", "/profile/details", "/settings/theme", "/families/lovelace/members", "/calendar", "/meals"])(
    "shows the same footer on %s",
    (path) => {
      pathname = path;
      render(
        <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com" }}>
          <p>Workspace</p>
        </AppShell>,
      );

      const footer = screen.getByRole("contentinfo");
      expect(footer).toHaveTextContent("Lovelace");
      expect(footer.lastElementChild).toBe(screen.getByRole("button", { name: "Change theme" }));
    },
  );

  it("puts Dashboard first and links the logo to it", () => {
    render(
      <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com" }}>
        <p>Workspace</p>
      </AppShell>,
    );
    const first = screen.getByRole("navigation", { name: "App" }).querySelector("a");
    expect(first).toHaveTextContent("Dashboard");
    expect(first).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Family is Life" })).toHaveAttribute("href", "/dashboard");
  });

  it("uses the saved profile photo for the account avatar", () => {
    meState.data.profile.image = "https://example.public.blob.vercel-storage.com/avatars/user_ada/photo.jpg";
    render(
      <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com", image: "https://example.com/oauth.png" }}>
        <p>Workspace</p>
      </AppShell>,
    );

    expect(screen.getByRole("button", { name: "Account menu" }).querySelector("img")).toHaveAttribute(
      "src",
      "https://example.public.blob.vercel-storage.com/avatars/user_ada/photo.jpg",
    );
  });

  function accountAvatar() {
    render(
      <AppShell user={{ name: "Ada Lovelace", email: "ada@example.com", image: "https://example.com/oauth.png" }}>
        <p>Workspace</p>
      </AppShell>,
    );
    return screen.getByRole("button", { name: "Account menu" }).firstElementChild as HTMLElement;
  }

  const switched = { active: true, actingPerson: { id: "person_kid", preferredName: "Bridger 🐊" }, targets: [] as [] };

  it("shows the switched member's photo", () => {
    meState.data.proxy = switched;
    meState.data.profile.image = "https://example.com/kid.jpg";
    meState.data.profile.profileColor = "#2563eb";
    const avatar = accountAvatar();
    expect(avatar.querySelector("img")).toHaveAttribute("src", "https://example.com/kid.jpg");
    expect(avatar).toHaveStyle({ border: "4px solid #2563eb" });
    expect(avatar.style.backgroundColor).toBe("");
  });

  it("shows the switched member's initials on their profile color", () => {
    meState.data.proxy = switched;
    meState.data.profile.profileColor = "#2563eb";
    const avatar = accountAvatar();
    expect(avatar.querySelector("img")).toBeNull();
    expect(avatar.textContent).toBe("B");
    expect(avatar).toHaveStyle({ border: "4px solid #2563eb", backgroundColor: "#2563eb" });
  });
});
