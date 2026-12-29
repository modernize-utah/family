import { toPreviewDraft, type Extraction } from "@/server/recipes/extraction";
import { extractPageContent, htmlToText, looksLikeLogin } from "@/server/recipes/page-content";
import { downloadPage } from "@/server/favorites/image-download";

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe("extractPageContent", () => {
  it("prefers schema.org recipe data inside a graph", () => {
    const html = `<html><script>var x=1</script>${ld({
      "@graph": [
        { "@type": "WebPage" },
        {
          "@type": ["Recipe", "NewsArticle"],
          name: "Mac &amp; Cheese",
          recipeYield: ["4", "4 servings"],
          recipeIngredient: ["&frac12; cup milk", "2 cups <b>pasta</b>"],
          recipeInstructions: [
            { "@type": "HowToSection", name: "Cook", itemListElement: [{ "@type": "HowToStep", text: "Boil." }] },
          ],
          review: [{ reviewBody: "ignored" }],
        },
      ],
    })}</html>`;
    const result = extractPageContent(html);
    expect(result.kind).toBe("structured");
    expect(JSON.parse(result.content)).toEqual({
      name: "Mac & Cheese",
      recipeYield: ["4", "4 servings"],
      ingredients: ["½ cup milk", "2 cups pasta"],
      instructions: ["[Section: Cook]", "Boil."],
    });
  });

  it("falls back to page text", () => {
    const html = `<script type="application/ld+json">{bad</script><style>p{}</style><nav>Menu</nav><!-- x --><h1>Soup</h1><ul><li>1 onion</li></ul>`;
    expect(extractPageContent(html)).toEqual({ kind: "text", content: "Soup\n1 onion" });
  });

  it("handles broken markup quickly", () => {
    expect(htmlToText("<p>ok</p><script>never closed")).toBe("ok");
    expect(htmlToText("<a".repeat(50_000)).length).toBeGreaterThan(0);
  });

  it("spots login redirects", () => {
    expect(looksLikeLogin(new URL("https://example.com/account/login"))).toBe(true);
    expect(looksLikeLogin(new URL("https://example.com/recipes/authors-pie"))).toBe(false);
  });

  it("keeps the private network checks for pages", async () => {
    const fetchHop = jest.fn();
    await expect(
      downloadPage("https://example.com/r", { resolve: async () => ({ address: "10.0.0.1", family: 4 }), fetchHop }),
    ).rejects.toThrow("not allowed");
    expect(fetchHop).not.toHaveBeenCalled();
  });
});

describe("toPreviewDraft", () => {
  const base: Extraction = {
    isRecipe: true,
    title: "Bread",
    servings: null,
    ingredients: [
      { name: "flour", amount: "1½", unit: "cups", note: "" },
      { name: "parsley", amount: "a few", unit: "", note: "" },
    ],
    instructions: ["Mix."],
  };

  it("leaves missing servings empty and keeps unreadable amounts as notes", () => {
    const result = toPreviewDraft(base);
    expect(result.draft.baseServings).toBeNull();
    expect(result.missing).toEqual(["baseServings"]);
    expect(result.draft.ingredients[0].amount).toBe("1 1/2");
    expect(result.draft.ingredients[1]).toMatchObject({ amount: "", note: "a few" });
    expect(result.warnings).toHaveLength(1);
  });

  it("rejects sources without a recipe", () => {
    expect(() => toPreviewDraft({ ...base, isRecipe: false })).toThrow("No recipe");
  });
});
