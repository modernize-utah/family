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
  useMe: () => ({ data: { person: { id: "jason" } } }),
}));

jest.mock("../hooks/use-pedigree", () => {
  const React = require("react") as typeof import("react");
  return {
    useFamilyTreeState: () => {
      const [collapse, setCollapse] = React.useState({ ancestors: [] as string[], descendants: [] as string[] });
      return {
        view: pedigree,
        collapse,
        pendingCount: 0,
        syncError: null,
        isLoading: false,
        isError: false,
        setRootPersonId: jest.fn(),
        setCollapse,
        addRelative: jest.fn(),
      };
    },
  };
});

describe("family tree", () => {
  it("shows minimal cards, zoom controls, and the add modal", () => {
    render(<FamilyTree familyId="lovelace" />);
    expect(screen.getByRole("heading", { name: "Family tree" })).toBeInTheDocument();
    expect(screen.getByText("Jason")).toBeInTheDocument();
    expect(screen.getByText("Naomi")).toBeInTheDocument();
    expect(screen.getByLabelText("Zoom in")).toBeInTheDocument();
    expect(screen.getByLabelText("Zoom out")).toBeInTheDocument();
    expect(screen.getByLabelText("Fit tree")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add child" }));
    expect(screen.getByText("Add a relative for Jason")).toBeInTheDocument();
  });

  it("collapses an ancestor branch", () => {
    render(<FamilyTree familyId="lovelace" />);
    expect(screen.getByText("Stephen")).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("Collapse ancestors")[0]!);
    expect(screen.queryByText("Stephen")).not.toBeInTheDocument();
  });
});
