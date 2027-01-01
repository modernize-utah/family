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

  it("replaces cached birth dates when the server pedigree refreshes", async () => {
    const cached: PedigreeView = {
      ...pedigree,
      people: pedigree.people.map((person) => (person.personId === "jason" ? { ...person, birthDate: null } : person)),
    };
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({ rootPersonId: "jason", collapse: { ancestors: [], descendants: [] }, view: cached, pending: [], idMap: {} }),
    );
    apiMock.mockResolvedValue({
      pedigree: {
        ...pedigree,
        people: pedigree.people.map((person) => (person.personId === "jason" ? { ...person, birthDate: "1978" } : person)),
      },
    });

    const { result } = renderHook(() => useFamilyTreeState("lovelace"), { wrapper });
    await waitFor(() => expect(result.current.view?.people.find((person) => person.personId === "jason")?.birthDate).toBe("1978"));
  });

  it("applies a saved birth year to the cached tree immediately", async () => {
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({ rootPersonId: "jason", collapse: { ancestors: [], descendants: [] }, view: pedigree, pending: [], idMap: {} }),
    );
    apiMock.mockResolvedValue({ pedigree });

    const { result } = renderHook(() => useFamilyTreeState("lovelace"), { wrapper });
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    await waitFor(() => expect(result.current.view?.people).toHaveLength(2));

    act(() => {
      result.current.patchPerson("jason", { birthDate: "1978" });
    });

    expect(result.current.view?.people.find((person) => person.personId === "jason")?.birthDate).toBe("1978");
    expect(window.localStorage.getItem("family-tree:lovelace")).toContain("1978");
  });

  it("keeps a saved birth year when an older pedigree snapshot arrives", async () => {
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({ rootPersonId: "jason", collapse: { ancestors: [], descendants: [] }, view: pedigree, pending: [], idMap: {} }),
    );
    let resolvePedigree: ((value: { pedigree: PedigreeView }) => void) | undefined;
    apiMock.mockImplementation(
      async () =>
        await new Promise((resolve) => {
          resolvePedigree = resolve;
        }),
    );

    const { result } = renderHook(() => useFamilyTreeState("lovelace"), { wrapper });
    await waitFor(() => expect(result.current.view?.people).toHaveLength(2));

    act(() => {
      result.current.patchPerson("jason", { birthDate: "1978" });
    });
    expect(result.current.view?.people.find((person) => person.personId === "jason")?.birthDate).toBe("1978");

    await act(async () => {
      resolvePedigree?.({ pedigree });
    });
    expect(result.current.view?.people.find((person) => person.personId === "jason")?.birthDate).toBe("1978");
  });

  it("keeps a failed relative save pending and reports the error", async () => {
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({ rootPersonId: "jason", collapse: { ancestors: [], descendants: [] }, view: pedigree, pending: [], idMap: {} }),
    );
    apiMock.mockImplementation(async (path) => {
      if (String(path).includes("/pedigree/relatives")) {
        throw new Error("The server could not finish that request");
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

    await waitFor(() => expect(result.current.syncError).toBe("The server could not finish that request"));
    expect(result.current.pendingCount).toBe(1);
  });

  it("keeps a saved child when an older pedigree snapshot arrives", async () => {
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({ rootPersonId: "jason", collapse: { ancestors: [], descendants: [] }, view: pedigree, pending: [], idMap: {} }),
    );
    let resolvePedigree: ((value: { pedigree: PedigreeView }) => void) | undefined;
    apiMock.mockImplementation(async (path) => {
      if (String(path).includes("/pedigree/relatives")) {
        return {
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
            links: [...pedigree.links, { from: "jason", to: "person_maya", type: "parent_child", subtype: "biological" }],
          },
        };
      }
      return await new Promise((resolve) => {
        resolvePedigree = resolve;
      });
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
    await waitFor(() => expect(result.current.pendingCount).toBe(0));
    expect(result.current.view?.people.some((person) => person.personId === "person_maya")).toBe(true);

    await act(async () => {
      resolvePedigree?.({ pedigree });
    });
    expect(result.current.view?.people.some((person) => person.personId === "person_maya")).toBe(true);
  });

  it("keeps a deleted person off the tree when an older snapshot arrives", async () => {
    window.localStorage.setItem(
      "family-tree:lovelace",
      JSON.stringify({
        rootPersonId: "jason",
        collapse: { ancestors: [], descendants: [] },
        view: {
          ...pedigree,
          people: [
            ...pedigree.people,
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
          links: [...pedigree.links, { from: "stephen", to: "jason", type: "parent_child", subtype: "biological" }],
        },
        pending: [],
        idMap: {},
      }),
    );
    let resolvePedigree: ((value: { pedigree: PedigreeView }) => void) | undefined;
    apiMock.mockImplementation(async (path, init) => {
      if (String(path).includes("/people/stephen") && init?.method === "DELETE") {
        return { pedigree };
      }
      return await new Promise((resolve) => {
        resolvePedigree = resolve;
      });
    });

    const { result } = renderHook(() => useFamilyTreeState("lovelace"), { wrapper });
    await waitFor(() => expect(result.current.view?.people.some((person) => person.personId === "stephen")).toBe(true));

    await act(async () => {
      await result.current.deleteFromTree("stephen");
    });
    expect(result.current.view?.people.some((person) => person.personId === "stephen")).toBe(false);

    await act(async () => {
      resolvePedigree?.({
        pedigree: {
          ...pedigree,
          people: [
            ...pedigree.people,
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
          links: [...pedigree.links, { from: "stephen", to: "jason", type: "parent_child", subtype: "biological" }],
        },
      });
    });
    expect(result.current.view?.people.some((person) => person.personId === "stephen")).toBe(false);
  });
});
