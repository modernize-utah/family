/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { ExtendedFamilyDirectory } from "./extended-family-directory";
import type { ExtendedFamilyContact } from "@/server/extended-family/types";

const contact: ExtendedFamilyContact = {
  id: "efc_1",
  familyId: "family_1",
  personId: "person_aunt",
  relationship: "parents",
  emergencyPriority: "primary",
  notes: "Call after 6pm",
  person: {
    id: "person_aunt",
    userId: null,
    email: "aunt@example.com",
    username: null,
    slug: "aunt-ada",
    altEmail: "",
    givenName: "Aunt",
    middleName: "",
    familyName: "Ada",
    maidenName: "Byron",
    displayName: "Aunt Ada",
    birthDate: null,
    sex: null,
    phone: "555-0100",
    living: true,
  },
  member: false,
  otherFamilyId: null,
  connected: false,
  pendingInvite: false,
  relationships: [
    {
      id: "rel_1",
      memberPersonId: "person_jason",
      memberName: "Jason",
      relationship: "Aunt",
      relatedThrough: "",
      label: "Jason's Aunt",
    },
  ],
  addresses: [
    {
      id: "addr_1",
      label: "Home",
      line1: "12 Oak St",
      line2: "",
      city: "Provo",
      region: "UT",
      postalCode: "84601",
      country: "United States",
      isPrimary: true,
      people: [],
      personId: "person_aunt",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

jest.mock("../hooks/use-extended-family", () => ({
  useExtendedFamilyContacts: () => ({ isLoading: false, isError: false, data: [contact] }),
  useInviteExtendedFamilyContact: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
  useDeleteExtendedFamilyContact: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
  useSaveExtendedFamilyContact: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilyMembers: () => ({
    isLoading: false,
    data: [{ personId: "person_jason", kinship: "self", accessRole: "owner", person: { username: null } }],
  }),
}));

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ isLoading: false, data: { person: { id: "person_jason" } } }),
}));

jest.mock("./addresses-panel", () => ({
  AddressesPanel: () => <div>Addresses panel</div>,
}));

jest.mock("./contacts/transfer-actions", () => ({
  ContactCardLink: () => <a href="#card">Download contact card</a>,
  TransferActions: () => null,
}));

describe("extended family directory cards", () => {
  it("keeps cards compact until expanded", () => {
    render(<ExtendedFamilyDirectory familyId="family_1" />);

    expect(screen.getByText("Aunt Ada")).toBeInTheDocument();
    expect(screen.getByText("parents · Jason's Aunt")).toBeInTheDocument();
    expect(screen.getByText("Primary")).toBeInTheDocument();
    expect(screen.queryByText("555-0100 · aunt@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("Call after 6pm")).not.toBeInTheDocument();
    expect(screen.queryByText("Maiden name: Byron")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByText("Addresses panel")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show details for Aunt Ada" }));

    expect(screen.getByText("555-0100 · aunt@example.com")).toBeInTheDocument();
    expect(screen.getByText("Call after 6pm")).toBeInTheDocument();
    expect(screen.getByText("Maiden name: Byron")).toBeInTheDocument();
    expect(screen.getByText("Jason's Aunt")).toBeInTheDocument();
    expect(screen.getByText("Home · Primary: 12 Oak St, Provo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByText("Addresses panel")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide details for Aunt Ada" }));

    expect(screen.queryByText("Call after 6pm")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});
