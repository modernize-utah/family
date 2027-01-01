/**
 * @jest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useFamilyTreeState } from "./use-pedigree";
import { api } from "../lib/api";
import type { PedigreeView } from "../lib/pedigree/types";

jest.mock("../lib/api", () => ({
  api: jest.fn(),
}));

const apiMock = api as jest.MockedFunction<typeof api>;

const pedigree: PedigreeView = {
  familyId: "family_1",
  rootPersonId: "jason",
  canEdit: true,
  unplacedPersonIds: [],
  links: [{ from: "jason", to: "naomi", type: "couple", subtype: "married" }],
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
  ],
};

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

describe("family tree state", () => {
  beforeEach(() => {
    window.localStorage.clear();
    apiMock.mockReset();
  });

  it("shows a cached tree immediately and adds a relative before the save finishes", async () => {
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({ rootPersonId: "jason", collapse: { ancestors: [], descendants: [] }, view: pedigree, pending: [], idMap: {} }),
    );
    let finishSave: ((value: { personId: string; pedigree: PedigreeView }) => void) | undefined;
    apiMock.mockImplementation(async (path) => {
      if (String(path).includes("/pedigree/relatives")) {
        return await new Promise((resolve) => {
          finishSave = resolve;
        });
      }
      return { pedigree };
    });

    const { result } = renderHook(() => useFamilyTreeState("lovelace"), { wrapper });
    await waitFor(() => expect(result.current.view?.people).toHaveLength(2));

    act(() => {
      result.current.addRelative({
        targetPersonId: "jason",
        relation: "child",
        givenName: "Maya",
        familyName: "Baddley",
      });
    });

    expect(result.current.view?.people.some((person) => person.givenName === "Maya")).toBe(true);
    expect(result.current.pendingCount).toBe(1);
    expect(window.localStorage.getItem("family-tree:lovelace")).toContain("Maya");

    await waitFor(() => expect(finishSave).toBeDefined());
    await act(async () => {
      finishSave?.({
        personId: "person_maya",
        pedigree: {
          ...pedigree,
          people: [
            ...pedigree.people,
            {
              personId: "person_maya",
              givenName: "Maya",
              familyName: "Baddley",
              displayName: "Maya",
              sex: null,
              birthDate: null,
              living: true,
              image: null,
              profileColor: null,
              household: false,
              relation: "Child",
              relationGroup: "children",
            },
          ],
          links: [
            ...pedigree.links,
            { from: "jason", to: "person_maya", type: "parent_child", subtype: "biological" },
            { from: "naomi", to: "person_maya", type: "parent_child", subtype: "biological" },
          ],
        },
      });
    });
    await waitFor(() => expect(result.current.pendingCount).toBe(0));
    expect(result.current.view?.people.some((person) => person.personId === "person_maya")).toBe(true);
  });
});
