import { MockLanguageModelV4 } from "ai/test";
import { webSources } from "@/lib/agent-web";
import { webSearchEnabled } from "@/server/ai/config";
import { textMessage, type ChatMessage } from "@/server/ai/conversation";
import { screen, type SafetyCategory } from "@/server/ai/safety";
import { testModel } from "@/server/ai/test-fixtures";
import { searchModels } from "@/server/ai/turn";
import { cleanWebText, createPrivateDetails, createWebSession, linksIn, trimWebHistory, unsafeQuery, type WebAccess } from "@/server/ai/web";
import { createWebAccess, pickSources, readWebPage, searchCost } from "@/server/ai/web-search";
import { ValidationError } from "@/server/tenancy/errors";

const PAGE = "https://example.com/hours";

function session(options: Partial<Parameters<typeof createWebSession>[0]> = {}) {
  const access = {
    search: jest.fn(async () => ({ summary: "Open 9 to 5.", sources: [{ title: "Hours", url: PAGE }] })),
    read: jest.fn(async (url: string) => ({ url, title: "Hours", text: "The museum is open from nine to five every day." })),
  };
  const web = createWebSession({
    access,
    history: [textMessage("1", "user", "Hi")],
    child: false,
    guard: null,
    overBudget: () => false,
    ownHosts: ["familyis.life"],
    ...options,
  });
  return { web, access };
}

const guardWith = (verdict: (content: string) => SafetyCategory) => (content: string) => screen(async () => verdict(content), "web", content, async () => undefined);

it("reads the web search setting", () => {
  expect(webSearchEnabled(true, {})).toBe(true);
  expect(webSearchEnabled(true, { AI_WEB_SEARCH: "adults" })).toBe(false);
  expect(webSearchEnabled(false, { AI_WEB_SEARCH: "Adults" })).toBe(true);
  expect(webSearchEnabled(false, { AI_WEB_SEARCH: "off" })).toBe(false);
});

it("searches with the cheapest model of the same provider and skips Gemini", () => {
  const big = testModel({ id: "big", inputRate: 5 });
  const small = testModel({ id: "small" });
  const claude = testModel({ id: "claude", provider: "anthropic", inputRate: 0.1 });
  const gemini = testModel({ id: "gemini", provider: "google", inputRate: 0 });
  const all = [big, small, claude, gemini];
  expect(searchModels(all, big).map((m) => m.id)).toEqual(["small", "claude"]);
  expect(searchModels(all, gemini).map((m) => m.id)).toEqual(["claude", "small"]);
  expect(searchModels([gemini], gemini)).toEqual([]);
});

it("keeps private details out of queries", () => {
  const details = createPrivateDetails(["per_abcdefgh1234"]);
  details.collect({ person: { email: "ada@example.com", phone: "(801) 555-0142", addresses: [{ line1: "42 Elm Street" }] } }, true);
  for (const query of [
    "who is ADA@example.com",
    "801.555.0142 owner",
    "house at 42 elm street",
    "per_abcdefgh1234",
    "{{field:a:b:c}}",
    "card 4111 1111 1111 1111",
    "123-45-6789",
  ]) {
    expect(unsafeQuery(query, details, false)).not.toBeNull();
  }
  for (const query of ["weather in Provo on 2026-12-31", "Olympics 2014 2018 2022 2026", "gifts under $50 for a 10 year old", "re-release of the movie"]) {
    expect(unsafeQuery(query, details, false)).toBeNull();
  }
  expect(unsafeQuery("call 801-555-9999", details, true)).not.toBeNull();
});

it("limits searches per reply and respects the budget", async () => {
  const { web, access } = session({ child: true });
  await Promise.all([web.search("one"), web.search("two"), web.search("three")]);
  expect(access.search).toHaveBeenCalledTimes(2);
  const broke = session({ overBudget: () => true });
  expect(await broke.web.search("news")).toHaveProperty("error");
  expect(broke.access.search).not.toHaveBeenCalled();
});

it("opens only links from the user or from search results", async () => {
  const { web, access } = session({ history: [textMessage("1", "user", "See www.nasa.gov/moon. Also https://familyis.life/care/secret")] });
  expect(await web.read("https://nasa.gov/moon/")).toHaveProperty("text");
  expect(await web.read("https://nasa.gov/moon?leak=1")).toHaveProperty("error");
  expect(await web.read("https://familyis.life/care/secret")).toHaveProperty("error");
  expect(await web.read(PAGE)).toHaveProperty("error");
  await web.search("museum hours");
  expect(await web.read(PAGE)).toHaveProperty("text");
  expect(access.read).toHaveBeenCalledTimes(2);
});

it("finds links in messages", () => {
  expect(linksIn("(see https://en.wikipedia.org/wiki/Mercury_(planet)) and mail me@example.com").map((u) => u.href)).toEqual([
    "https://en.wikipedia.org/wiki/Mercury_%28planet%29",
  ]);
  expect(linksIn("https://127.0.0.1/x https://localhost/")).toEqual([]);
});

it("suggests searching when a page fails", async () => {
  const access: WebAccess = {
    search: async () => ({ summary: "", sources: [] }),
    read: async () => {
      throw new ValidationError("That site blocked access or requires a login.");
    },
  };
  const { web } = session({ access, history: [textMessage("1", "user", PAGE)] });
  expect(await web.read(PAGE)).toEqual({ error: expect.stringContaining("search_web") });
  expect(web.exposed()).toBe(false);
});

it("withholds unsuitable web content from children", async () => {
  const blocked = session({ child: true, guard: guardWith(() => "violence") });
  expect(await blocked.web.search("something")).toHaveProperty("error");
  expect(blocked.access.search).not.toHaveBeenCalled();

  const result = session({ child: true, guard: guardWith((c) => (c.includes("Open") ? "other" : "safe")) });
  expect(JSON.stringify(await result.web.search("museum"))).not.toContain("Open");
  expect(result.web.known(PAGE)).toBeNull();

  const care = session({ child: true, guard: guardWith(() => "self_harm") });
  expect(await care.web.search("museum")).toEqual({ error: expect.stringContaining("988") });
});

it("cleans and trims web text", () => {
  expect(cleanWebText("a\u0000b {{field:x:y:z}}", 100)).toBe("ab {field:x:y:z}}");
  const old = (id: string): ChatMessage => ({
    id,
    role: "assistant",
    parts: [{ type: "tool-read_web_page", state: "output-available", output: { url: PAGE, title: "t", text: "x".repeat(13_000) } }],
  });
  const trimmed = trimWebHistory([old("a"), old("b"), textMessage("c", "user", "hi")]);
  expect(JSON.stringify(trimmed[0])).toContain("removed");
  expect(JSON.stringify(trimmed[1])).not.toContain("removed");
});

it("extracts readable pages", async () => {
  const html = `<html><head><title>Zoo &amp; Park</title></head><body><nav>Menu</nav><main><p>${"Lions sleep a lot. ".repeat(30)}</p></main></body></html>`;
  const page = await readWebPage(PAGE, async () => ({ data: Buffer.from(html), contentType: "text/html", url: new URL(PAGE) }));
  expect(page.title).toBe("Zoo & Park");
  expect(page.text).toMatch(/^Lions sleep/);
  await expect(readWebPage(PAGE, async () => ({ data: Buffer.from(""), contentType: "text/html", url: new URL("https://example.com/login") }))).rejects.toThrow("login");
});

const source = (url: string, title?: string) => ({ type: "source" as const, sourceType: "url" as const, id: url, url, title });

it("prefers cited sources and shows only https links", () => {
  expect(pickSources([source("https://www.a.com/x?utm_source=openai")], [source("https://b.com/")], "")).toEqual([{ title: "a.com", url: "https://www.a.com/x" }]);
  expect(pickSources([], [source("https://b.com/", "B")], "")).toEqual([{ title: "B", url: "https://b.com/" }]);
  expect(webSources({ sources: [{ url: "javascript:alert(1)" }, { url: PAGE }] })).toEqual([{ url: PAGE, title: "example.com", site: "example.com" }]);
});

it("charges search fees", () => {
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  expect(searchCost(testModel(), usage, {}, 2)).toBeCloseTo(0.02);
  expect(searchCost(testModel({ provider: "openrouter" }), usage, { cost: 0.008 }, 1)).toBe(0.008);
  expect(searchCost(testModel({ provider: "xai" }), usage, { cost_in_usd_ticks: 1e8 }, 1)).toBeCloseTo(0.01);
});

it("falls back to another provider when a model doesn't search", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const recordUsage = jest.fn(async () => undefined);
  const models = [testModel({ id: "a" }), testModel({ id: "b", provider: "anthropic" })];
  const access = createWebAccess({ models, recordUsage }, { personId: "p1", child: false, timeZone: "UTC" }, (model) =>
    new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "text", text: `from ${model.id}` }, ...(model.id === "b" ? [source(PAGE, "Hours")] : [])],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } },
        warnings: [],
      }),
    }),
  );
  expect(await access.search!("hours")).toEqual({ summary: "from b", sources: [{ title: "Hours", url: PAGE }] });
  expect(recordUsage).toHaveBeenCalledTimes(2);
  jest.restoreAllMocks();
});
