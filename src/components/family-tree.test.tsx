/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { FamilyTree } from "./family-tree";

const pedigree = {
  familyId: "family_1",
  rootPersonId: "jason",
  canEdit: true,
  unplacedPersonIds: [],
  links: [
    { from: "jason", to: "naomi", type: "couple" },
    { from: "stephen", to: "jason", type: "parent_child" },
  ],
  people: [
    {
      personId: "jason",
      givenName: "Jason",
      familyName: "Baddley",
      displayName: "Jason",
      sex: "Male",
      birthDate: null,
      living: true,
      image: null,
      profileColor: null,
      household: true,
      relation: "Self",
      relationGroup: "other",
    },
    {
      personId: "naomi",
      givenName: "Naomi",
      familyName: "Stewart",
      displayName: "Naomi",
      sex: "Female",
      birthDate: null,
      living: true,
      image: null,
      profileColor: null,
      household: true,
      relation: "Spouse",
      relationGroup: "other",
    },
    {
      personId: "stephen",
      givenName: "Stephen",
      familyName: "Baddley",
      displayName: "Stephen",
      suffix: "Sr.",
      sex: "Male",
      birthDate: null,
      living: true,
      image: null,
      profileColor: null,
      household: false,
      relation: "Dad",
      relationGroup: "parents",
    },
  ],
};

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { userId: "user_jason", person: { id: "jason" } } }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilyMembers: () => ({
    isLoading: false,
    data: [
      {
        personId: "jason",
        kinship: "spouse",
        person: {
          id: "jason",
          userId: "user_jason",
          givenName: "Jason",
          middleName: "",
          familyName: "Baddley",
          displayName: "Jason Baddley",
          slug: "jason",
          altEmail: "",
          phone: "",
          living: true,
          email: null,
          username: null,
          birthDate: null,
          sex: "Male",
        },
      },
    ],
  }),
  useUpdateMember: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock("../hooks/use-extended-family", () => ({
  useExtendedFamilyContacts: () => ({
    isLoading: false,
    data: [
      {
        id: "efc_stephen",
        personId: "stephen",
        deceased: false,
        person: {
          id: "stephen",
          userId: null,
          givenName: "Stephen",
          middleName: "Ray",
          familyName: "Baddley",
          suffix: "Sr.",
          maidenName: "",
          displayName: "Stephen Baddley Sr.",
          slug: "stephen",
          altEmail: "",
          phone: "",
          living: true,
          email: null,
          username: null,
          birthDate: null,
          sex: "Male",
        },
      },
    ],
  }),
  useSaveExtendedFamilyContact: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

const mockTree = { pendingCount: 0, syncError: null as string | null };

jest.mock("../hooks/use-pedigree", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    useFamilyTreeState: () => {
      const [collapse, setCollapse] = React.useState({ ancestors: [] as string[], descendants: [] as string[] });
      const [rootPersonId, setRootPersonId] = React.useState(pedigree.rootPersonId);
      return {
        view: { ...pedigree, rootPersonId },
        collapse,
        pendingCount: mockTree.pendingCount,
        syncError: mockTree.syncError,
        isLoading: false,
        isError: false,
        setRootPersonId,
        setCollapse,
        addRelative: jest.fn(),
        patchPerson: jest.fn(),
        removeFromTree: jest.fn(),
        deleteFromTree: jest.fn(),
        moveRelative: jest.fn(),
      };
    },
  };
});

describe("family tree", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockTree.pendingCount = 0;
    mockTree.syncError = null;
  });

  it("shows minimal cards, zoom controls, and the add modal", () => {
    render(<FamilyTree familyId="lovelace" />);
    expect(screen.getByRole("heading", { name: "Family tree" })).toBeInTheDocument();
    expect(screen.getByText("Jason")).toBeInTheDocument();
    expect(screen.getByText("Naomi")).toBeInTheDocument();
    expect(screen.getByLabelText("Zoom in")).toBeInTheDocument();
    expect(screen.getByLabelText("Zoom out")).toBeInTheDocument();
    expect(screen.getByLabelText("Fit tree")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Jason, son" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add child" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Profile" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Jason Baddley" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Add relationship" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Child" }));
    expect(screen.getByText("Add a relative for Jason")).toBeInTheDocument();
    expect(screen.getByLabelText("Middle name")).toBeInTheDocument();
    expect(screen.getByLabelText("Maiden name")).toBeInTheDocument();
    expect(screen.getByLabelText("Year of birth")).toBeInTheDocument();
    expect(screen.getByLabelText("Month of birth")).toBeInTheDocument();
    expect(screen.getByLabelText("Day of birth")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "existing" } });
    expect(screen.getByRole("option", { name: "Stephen Baddley Sr." })).toBeInTheDocument();
  });

  it("opens a member panel instead of re-rooting the tree", () => {
    render(<FamilyTree familyId="lovelace" />);
    fireEvent.click(screen.getByRole("button", { name: "Stephen Baddley" }));
    expect(screen.getByRole("heading", { name: "Family tree" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Stephen Ray Baddley Sr." })).toBeInTheDocument();
    expect(screen.getByText("Middle name:")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit member" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View tree" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit member" }));
    expect(screen.getByText("Edit Stephen Baddley Sr.")).toBeInTheDocument();
    expect(screen.getByLabelText("Maiden name")).toBeInTheDocument();
  });

  it("opens the add-relative modal from the member panel", () => {
    render(<FamilyTree familyId="lovelace" />);
    fireEvent.click(screen.getByRole("button", { name: "Stephen Baddley" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Add relationship" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Child" }));
    expect(screen.getByText("Add a relative for Stephen")).toBeInTheDocument();
    expect(screen.getByLabelText("Relationship")).toHaveValue("child");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Add relationship" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Sibling" }));
    expect(screen.getByLabelText("Relationship")).toHaveValue("sibling");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Add relationship" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Parent" }));
    expect(screen.getByLabelText("Relationship")).toHaveValue("parent");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Add relationship" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Spouse" }));
    expect(screen.getByLabelText("Relationship")).toHaveValue("spouse");
  });

  it("re-roots the tree from the member panel", () => {
    render(<FamilyTree familyId="lovelace" />);
    fireEvent.click(screen.getByRole("button", { name: "Stephen Baddley" }));
    expect(screen.getByRole("button", { name: "View tree" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View tree" }));
    expect(screen.getByRole("heading", { name: "Stephen Ray Baddley Sr." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View tree" })).not.toBeInTheDocument();
  });

  it("collapses an ancestor branch", () => {
    render(<FamilyTree familyId="lovelace" />);
    expect(screen.getByText("Stephen")).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("Collapse ancestors")[0]!);
    expect(screen.queryByText("Stephen")).not.toBeInTheDocument();
  });

  it("warns when a tree change was not saved", () => {
    mockTree.pendingCount = 1;
    mockTree.syncError = "Request failed";
    render(<FamilyTree familyId="lovelace" />);
    expect(screen.getByRole("alert")).toHaveTextContent("This tree change was not saved.");
    expect(screen.queryByText("Request failed")).not.toBeInTheDocument();
  });

  it("does not show a save warning when nothing is pending", () => {
    mockTree.pendingCount = 0;
    mockTree.syncError = "Request failed";
    render(<FamilyTree familyId="lovelace" />);
    expect(screen.getByRole("alert")).toHaveTextContent("This tree change was not saved.");
    expect(screen.queryByText("Request failed")).not.toBeInTheDocument();
  });

  it("opens move, remove, and delete actions from the member panel", () => {
    render(<FamilyTree familyId="lovelace" />);
    fireEvent.click(screen.getByRole("button", { name: "Stephen Baddley" }));
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    expect(screen.getByText("Move Stephen")).toBeInTheDocument();
    expect(screen.getByLabelText("New relationship")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByText("Remove Stephen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Delete Stephen")).toBeInTheDocument();
  });
});
