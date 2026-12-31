/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { findRepeats } from "@/lib/contacts/duplicates";
import { emptyContact, normalizeContact } from "@/lib/contacts/normalize";
import type { DraftView, ImportRow } from "@/lib/contacts/types";
import { Review } from "./review";

const mockPost = jest.fn();
jest.mock("../../hooks/use-contact-transfer", () => ({
  transferPost: (...args: unknown[]) => mockPost(...args),
  useRefreshAfterImport: () => async () => undefined,
}));

function draft(): DraftView {
  const list = [
    normalizeContact({ fullName: "Eve Ray", phones: ["555-000-0000"], birthDate: "1970-01-01" }, "c1"),
    normalizeContact({ fullName: "Zed Ray" }, "c2"),
    normalizeContact({ fullName: "Zed Ray", emails: ["zed@x.com"] }, "c3"),
  ];
  const repeats = findRepeats(list, false);
  const match = { personId: "p5", name: "Eve Ray", reason: "name" as const, household: false, canFill: true };
  return {
    id: "d1",
    source: "vcard",
    expiresAt: "",
    contacts: list.map((c, i) => ({ ...c, match: i ? null : match, matches: i ? [] : [match], repeatOf: repeats.get(c.key) ?? null, result: null })),
    matchedPeople: {
      p5: { personId: "p5", name: "Eve Ray", household: false, directory: true, canMerge: true, self: false, relationships: {}, details: { ...emptyContact(), givenName: "Eve", familyName: "Ray", phone: "555-555-5555" } },
    },
    links: [],
    sheet: null,
    pendingText: "",
    warnings: [],
    reviewPath: "",
  };
}

beforeEach(() => {
  mockPost.mockReset().mockImplementation(async (_f: string, _p: string, body: { rows: ImportRow[] }) => ({
    results: body.rows.map((r) => ({ key: r.key, status: r.action === "add" ? "added" : "updated", personId: "x" })),
  }));
});

const show = () => render(<Review familyId="f1" draft={draft()} members={[]} selfId="p1" backHref="/" onDiscard={() => undefined} />);

it("warns about duplicates and saves the chosen fields", async () => {
  show();
  expect(screen.getByText("2 possible duplicates found")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Merge Eve Ray" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("radio", { name: /555-555-5555/ })).toBeChecked();
  fireEvent.click(dialog.getByRole("radio", { name: /555-000-0000/ }));
  fireEvent.click(dialog.getByRole("button", { name: "Use this merge" }));
  expect(screen.getByText(/Ready to merge 2 changes/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Merge Zed Ray" }));
  fireEvent.click(screen.getByRole("button", { name: "Use this merge" }));
  fireEvent.click(screen.getByRole("button", { name: "Import 2 people" }));
  await waitFor(() => expect(mockPost).toHaveBeenCalled());
  const rows = mockPost.mock.calls[0][2].rows as ImportRow[];
  expect(rows[0]).toMatchObject({ action: "merge", matchPersonId: "p5", details: { phone: "555-000-0000", birthDate: "1970-01-01" } });
  expect(rows[1].details?.email).toBe("zed@x.com");
  expect(rows[2]).toMatchObject({ action: "skip", mergedIntoKey: "c2" });
});

it("warns before adding a duplicate anyway", () => {
  show();
  fireEvent.change(screen.getByLabelText("Duplicate action for Eve Ray"), { target: { value: "add" } });
  expect(screen.getByText(/will be added as a separate person/)).toBeInTheDocument();
});
