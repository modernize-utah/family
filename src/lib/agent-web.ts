export const SEARCH_WEB = "search_web";
export const READ_WEB_PAGE = "read_web_page";

export const isWebTool = (name: string | null) => name === SEARCH_WEB || name === READ_WEB_PAGE;

export type WebSource = { title: string; url: string };

export const siteName = (url: URL) => url.hostname.replace(/^www\./, "");

/** The pages behind a finished web lookup, for display in the chat. */
export function webSources(output: unknown): Array<WebSource & { site: string }> {
  if (!output || typeof output !== "object") return [];
  const record = output as { sources?: unknown; url?: unknown; title?: unknown };
  const list: unknown[] = Array.isArray(record.sources) ? record.sources : record.url ? [record] : [];
  return list.flatMap((item) => {
    const { url, title } = (item ?? {}) as { url?: unknown; title?: unknown };
    if (typeof url !== "string") return [];
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return [];
      const site = siteName(parsed);
      return [{ url: parsed.href, site, title: typeof title === "string" && title.trim() ? title : site }];
    } catch {
      return [];
    }
  });
}
