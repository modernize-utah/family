/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Favorite } from "@/lib/favorites";
import { FavoritesList } from "./favorites-list";
import { FavoritesPanel } from "./favorites-panel";

const active: Favorite = {
  id: "f1",
  personId: "p1",
  title: "Ice Cream",
  kind: "ranked",
  visibility: "immediate",
  preference: "Anything with caramel",
  retiredAt: null,
  likes: [
    { id: "a", name: "Rocky Road", link: "https://www.example.com/rr", imageUrl: "https://img.example.com/a.webp" },
    { id: "b", name: "Tin Roof", link: null, imageUrl: null },
  ],
  dislikes: [{ id: "c", name: "Cherry", link: null, imageUrl: null }],
  createdAt: "",
  updatedAt: "",
};
const retired: Favorite = { ...active, id: "f2", title: "Dinosaurs", retiredAt: "2026-06-01T12:00:00Z" };

const mockSave = jest.fn();
const mockRetire = jest.fn(async () => ({}));
const mockDelete = jest.fn(async () => undefined);

jest.mock("../hooks/use-favorites", () => {
  const mutation = (mutateAsync: unknown) => ({ mutateAsync, reset: jest.fn(), isPending: false, error: null });
  return {
    useOwnFavorites: () => ({ data: [active, retired], isLoading: false, isError: false }),
    useSaveFavorite: () => mutation(mockSave),
    useRetireFavorite: () => mutation(mockRetire),
    useDeleteFavorite: () => mutation(mockDelete),
  };
});

jest.mock("../lib/favorite-image", () => ({
  FAVORITE_IMAGE_ACCEPT: "image/png",
  shrinkFavoriteImage: async (file: File) => file,
}));

beforeAll(() => {
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => undefined;
});
beforeEach(() => jest.clearAllMocks());

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("shows minimal cards and opens a read-only dialog", () => {
  render(<FavoritesList favorites={[active, retired]} />);
  expect(screen.queryByText("Rocky Road")).not.toBeInTheDocument();
  expect(screen.getByText("Retired (1)").closest("details")).not.toHaveAttribute("open");
  click(/Ice Cream\s*2 items/);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Anything with caramel")).toBeInTheDocument();
  expect(dialog.getByText("Cherry")).toBeInTheDocument();
  expect(dialog.getByAltText("Rocky Road")).toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "example.com" })).toHaveAttribute("rel", "noopener noreferrer");
  expect(dialog.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
});

it("creates a favorite and retries only the failed image", async () => {
  const image = new File(["x"], "a.png", { type: "image/png" });
  const saved: Favorite = {
    ...active,
    id: "f3",
    title: "Lego",
    preference: "",
    likes: [{ id: "n1", name: "Castle", link: null, imageUrl: null }],
    dislikes: [],
  };
  mockSave
    .mockResolvedValueOnce({ favorite: saved, failedLikes: [image], failedDislikes: [], imageError: "Castle: offline" })
    .mockResolvedValueOnce({ favorite: saved, failedLikes: [null], failedDislikes: [], imageError: null });

  render(<FavoritesPanel />);
  click("Add");
  type("Title", "Lego");
  click("Save");
  expect(screen.getByRole("alert")).toHaveTextContent("at least one");

  type("New item", "Castle");
  fireEvent.keyDown(screen.getByLabelText("New item"), { key: "Enter" });
  click("Link and image for Castle");
  fireEvent.change(screen.getByLabelText("Image for Castle"), { target: { files: [image] } });
  await screen.findByRole("button", { name: "Change image" });
  click("Save");
  expect(await screen.findByRole("alert")).toHaveTextContent("Castle: offline");
  expect(mockSave.mock.calls[0][0]).toMatchObject({ id: null, likeImages: [image] });

  click("Save");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mockSave.mock.calls[1][0]).toMatchObject({ id: "f3", draft: { likes: [{ id: "n1" }] }, likeImages: [image] });
});

it("reorders items while editing", async () => {
  mockSave.mockResolvedValue({ favorite: active, failedLikes: [], failedDislikes: [], imageError: null });
  render(<FavoritesPanel />);
  click(/Ice Cream/);
  click("Edit");
  click("Move Tin Roof up");
  click("Save");
  await screen.findByRole("button", { name: "Retire" });
  expect(mockSave.mock.calls[0][0].draft.likes.map((item: { id: string }) => item.id)).toEqual(["b", "a"]);
});

it("retires and confirms before deleting", async () => {
  render(<FavoritesPanel />);
  click(/Ice Cream/);
  click("Retire");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mockRetire).toHaveBeenCalledWith({ id: "f1", retired: true });

  click(/Ice Cream/);
  click("Delete");
  expect(mockDelete).not.toHaveBeenCalled();
  click("Delete forever");
  await waitFor(() => expect(mockDelete).toHaveBeenCalledWith("f1"));
});
