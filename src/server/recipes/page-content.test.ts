import { toPreviewDraft, type Extraction } from "@/server/recipes/extraction";
import { extractPageContent, extractPageImages, htmlToText, looksLikeLogin } from "@/server/recipes/page-content";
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

describe("extractPageImages", () => {
  const base = new URL("https://example.com/recipes/soup");
  const urls = (html: string) => extractPageImages(html, base).map((image) => image.url);
  const recipe = (image: unknown) => ({ "@type": "Recipe", recipeIngredient: ["1 onion"], image });

  it("prefers the recipe's own photo over the social preview", () => {
    const html = `<meta content='https://cdn.example.com/social.jpg?a=1&amp;b=2' property="og:image">${ld(recipe({ "@type": "ImageObject", url: "/soup.jpg" }))}`;
    expect(urls(html)).toEqual(["https://example.com/soup.jpg", "https://cdn.example.com/social.jpg?a=1&b=2"]);
  });

  it("skips small crops listed before the full-size photo", () => {
    expect(urls(ld(recipe(["/soup-225x225.jpg", "/soup-500x500.jpg", "/soup.jpg"])))[0]).toBe("https://example.com/soup.jpg");
    expect(urls(ld(recipe(["/soup-225x225.jpg", "/soup-500x500.jpg"])))[0]).toBe("https://example.com/soup-500x500.jpg");
    expect(urls(ld(recipe([{ url: "/s.jpg", width: 150 }, { url: "/l.jpg", width: "1200" }])))[0]).toBe("https://example.com/l.jpg");
  });

  it("follows references inside a graph", () => {
    const html = ld({
      "@graph": [
        recipe({ "@id": "#photo" }),
        { "@type": "ImageObject", "@id": "#photo", contentUrl: "http://example.com/soup.webp" },
      ],
    });
    expect(urls(html)).toEqual(["https://example.com/soup.webp"]);
  });

  it("uses page metadata and ignores unusable addresses", () => {
    const html = `${ld(recipe(["data:image/png;base64,AAAA", "/art.svg", { "@id": "#missing" }]))}
      <!-- <meta property="og:image" content="/old.jpg"> -->
      <script>"<meta property='og:image' content='/script.jpg'>"</script>
      <meta property="og:image:width" content="800"><meta name=twitter:image content=//cdn.example.com/t.jpg>`;
    expect(extractPageImages(html, base)).toEqual([{ url: "https://cdn.example.com/t.jpg", declared: true }]);
  });

  it("guesses from the page body as a last resort", () => {
    const html = `<img src="/outside.jpg"><main><img src="/site-logo.png"><img src="/tiny.jpg" width="40">
      <img src="data:image/gif;base64,R0lG" data-srcset="/soup-400.jpg 400w, /soup-1200.jpg 1200w, /soup-3000.jpg 3000w"></main>`;
    expect(extractPageImages(html, base)).toEqual([{ url: "https://example.com/soup-1200.jpg", declared: false }]);
    expect(urls("<p>No photos</p>")).toEqual([]);
  });

  it("handles broken markup quickly", () => {
    expect(urls("<img ".repeat(50_000))).toEqual([]);
    expect(urls(`<meta ${"a= ".repeat(50_000)}>`)).toEqual([]);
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
