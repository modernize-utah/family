import { favoriteMatches, favoriteSummary, normalizeFavorite, normalizeFavoriteLink, type Favorite } from "./favorites";

const item = (name: string) => ({ id: name, name, link: null, imageUrl: null });

describe("normalizeFavoriteLink", () => {
  it("accepts web links and fills in https", () => {
    expect(normalizeFavoriteLink("  ")).toBeNull();
    expect(normalizeFavoriteLink("lego.com/sets")).toBe("https://lego.com/sets");
    expect(normalizeFavoriteLink("http://example.com")).toBe("http://example.com/");
    expect(normalizeFavoriteLink("example.com:8080/a")).toBe("https://example.com:8080/a");
  });

  it.each(["javascript:alert(1)", "data:text/html,hi", "ftp://example.com", "not a link", "word", "https://user:pw@example.com"])(
    "rejects %s",
    (link) => {
      expect(() => normalizeFavoriteLink(link)).toThrow();
    },
  );
});

describe("normalizeFavorite", () => {
  it("trims and applies defaults", () => {
    expect(normalizeFavorite({ title: " Candy ", likes: [{ name: " Sprees " }] })).toEqual({
      title: "Candy",
      kind: "unranked",
      visibility: "immediate",
      preference: "",
      likes: [{ name: "Sprees", link: null }],
      dislikes: [],
    });
  });

  it("allows a preference alone and several dislikes on a single favorite", () => {
    expect(normalizeFavorite({ title: "Candy", preference: "Sour" }).preference).toBe("Sour");
    expect(
      normalizeFavorite({ title: "Candy", kind: "single", likes: [{ name: "A" }], dislikes: [{ name: "B" }, { name: "C" }] })
        .dislikes,
    ).toHaveLength(2);
  });

  it("rejects invalid favorites", () => {
    expect(() => normalizeFavorite({ title: " ", preference: "x" })).toThrow("Title is required");
    expect(() => normalizeFavorite({ title: "Candy" })).toThrow("at least one");
    expect(() => normalizeFavorite({ title: "Candy", kind: "single", likes: [{ name: "A" }, { name: "B" }] })).toThrow("only one");
    expect(() => normalizeFavorite({ title: "Candy", visibility: "secret", preference: "x" })).toThrow("Visibility");
    expect(() => normalizeFavorite({ title: "Candy", likes: [{ name: "" }] })).toThrow("needs a name");
    expect(() =>
      normalizeFavorite({ title: "Candy", likes: [{ id: "1", name: "A" }], dislikes: [{ id: "1", name: "B" }] }),
    ).toThrow("twice");
    expect(() =>
      normalizeFavorite({ title: "Candy", likes: Array.from({ length: 51 }, (_, i) => ({ name: `${i}` })) }),
    ).toThrow("at most 50");
  });
});

it("summarizes and searches favorites", () => {
  expect(favoriteSummary({ likes: [item("a")], dislikes: [] })).toBe("1 item");
  expect(favoriteSummary({ likes: [item("a"), item("b")], dislikes: [] })).toBe("2 items");
  expect(favoriteSummary({ likes: [], dislikes: [item("a")] })).toBe("1 dislike");
  expect(favoriteSummary({ likes: [], dislikes: [] })).toBe("Preference");
  const favorite = { title: "Candy", preference: "Sour", likes: [], dislikes: [item("KitKat")] } as unknown as Favorite;
  expect(favoriteMatches(favorite, "kitkat")).toBe(true);
  expect(favoriteMatches(favorite, "lego")).toBe(false);
});
