/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { ListTabs } from "./list-tabs";

jest.mock("../../hooks/use-me", () => ({
  useMe: () => ({ data: { userId: "user_ada", person: { id: "person_ada" } } }),
}));

const tabs = [
  { id: "members", label: "Members", href: "/families/lovelace/members", icon: "users" as const },
  { id: "tree", label: "Tree", href: "/families/lovelace/tree", icon: "git-branch" as const },
];

describe("list tabs", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("collapses the panel and restores that choice for the same user", () => {
    const { unmount } = render(
      <ListTabs label="Family" tabs={tabs} activeId="tree">
        <p>Tree canvas</p>
      </ListTabs>,
    );

    expect(screen.getByText("Members")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Collapse Family tabs" }));
    expect(screen.queryByText("Members")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("family.panel.collapsed.user_ada.Family")).toBe("1");

    unmount();
    render(
      <ListTabs label="Family" tabs={tabs} activeId="tree">
        <p>Tree canvas</p>
      </ListTabs>,
    );
    expect(screen.getByRole("button", { name: "Expand Family tabs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Members" })).toBeInTheDocument();
  });
});
