/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditTreeMemberModal } from "./edit-tree-member-modal";
import type { ExtendedFamilyContact } from "@/server/extended-family/types";
import type { Person } from "@/server/profile/types";

const saveContact = jest.fn();
const updateMember = jest.fn();

jest.mock("../hooks/use-extended-family", () => ({
  useSaveExtendedFamilyContact: () => ({ mutateAsync: saveContact, isPending: false }),
}));

jest.mock("../hooks/use-families", () => ({
  useUpdateMember: () => ({ mutateAsync: updateMember, isPending: false }),
}));

const person: Person = {
  id: "jana",
  userId: null,
  email: null,
  username: null,
  slug: "jana",
  altEmail: "",
  givenName: "Jana",
  middleName: "",
  familyName: "Baddley",
  displayName: "Jana Baddley",
  birthDate: null,
  sex: "Female",
  phone: "",
  living: true,
};

const contact: ExtendedFamilyContact = {
  id: "efc_jana",
  familyId: "family_1",
  personId: "jana",
  relationship: "other",
  emergencyPriority: "none",
  notes: "",
  contactEmail: "",
  deceased: false,
  person,
  member: false,
  otherFamilyId: null,
  connected: false,
  pendingInvite: false,
  relationships: [],
  addresses: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("edit tree member", () => {
  beforeEach(() => {
    saveContact.mockReset().mockResolvedValue({ contact });
    updateMember.mockReset();
  });

  it("saves a birth year for an extended family contact", async () => {
    const onOpenChange = jest.fn();
    const onSaved = jest.fn();
    render(
      <EditTreeMemberModal
        familyId="family_1"
        person={person}
        member={null}
        contact={contact}
        open
        onOpenChange={onOpenChange}
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByLabelText("Year of birth"), { target: { value: "1984" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(saveContact).toHaveBeenCalled());
    expect(saveContact).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "efc_jana",
        draft: expect.objectContaining({ birthDate: "1984" }),
      }),
    );
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ personId: "jana", birthDate: "1984" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not close as saved when the member record is missing", async () => {
    const onOpenChange = jest.fn();
    render(
      <EditTreeMemberModal familyId="family_1" person={person} member={null} contact={null} open onOpenChange={onOpenChange} />,
    );

    fireEvent.change(screen.getByLabelText("Year of birth"), { target: { value: "1984" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("This person's details are still loading")).toBeInTheDocument();
    expect(saveContact).not.toHaveBeenCalled();
    expect(updateMember).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
