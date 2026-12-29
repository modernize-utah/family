/**
 * @jest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { EMPTY_PALETTE } from "@/lib/palette";
import { PalettePanel } from "./palette-panel";

const mockApi = jest.fn();
jest.mock("../lib/api", () => ({ api: (...args: unknown[]) => mockApi(...args) }));

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const sent = (index: number) => JSON.parse(mockApi.mock.calls[index][1].body);

it("builds a palette, adds a suggestion, and saves", async () => {
  mockApi.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/suggestions")) {
      return { source: "ai", notice: null, suggestions: [{ hex: "#d4a017", name: "Mustard", reason: "Pops against navy." }] };
    }
    if (init?.method === "PATCH") {
      const { personId, ...palette } = JSON.parse(String(init.body));
      return { personId, palette };
    }
    return { personId: "p1", palette: EMPTY_PALETTE };
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PalettePanel />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("button", { name: "Suggest complementary colors" })).toBeDisabled();
  click("Add colors that fit me");
  click("Navy");
  click("Done");
  click("Add colors I don’t care for");
  fireEvent.change(screen.getByLabelText("Custom color"), { target: { value: "#E83E8C" } });
  click("Add");
  click("Done");
  fireEvent.change(screen.getByLabelText("Describe your color likes and dislikes"), { target: { value: "Warm tones" } });

  click("Suggest complementary colors");
  expect(await screen.findByText("Pops against navy.")).toBeInTheDocument();
  click("Add Mustard to my palette");
  const likes = within(screen.getByRole("region", { name: "Colors that fit me" }));
  expect(likes.getByText("Mustard")).toBeInTheDocument();

  click("Save palette");
  expect(await screen.findByText("Palette saved.")).toBeInTheDocument();
  expect(sent(2)).toEqual({
    personId: "p1",
    likes: [{ hex: "#1f2f54", name: "Navy" }, { hex: "#d4a017", name: "Mustard" }],
    dislikes: [{ hex: "#e83e8c", name: "Hot pink" }],
    notes: "Warm tones",
  });
});
