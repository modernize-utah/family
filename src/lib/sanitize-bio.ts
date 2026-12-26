const ALLOWED_TAGS = new Set(["p", "br", "strong", "b", "em", "i", "s", "strike", "ul", "ol", "li", "h2", "h3", "blockquote"]);

export const BIO_HTML_MAX = 20000;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function plaintextBioToHtml(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  return trimmed
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replaceAll("\n", "<br>")}</p>`)
    .join("");
}

export function bioPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h2|h3|li|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .trim();
}

export function isEmptyBio(html: string): boolean {
  return bioPlainText(html).length === 0;
}

export function sanitizeBioHtml(raw: string): string {
  const input = raw.trim();
  if (!input) {
    return "";
  }
  if (!/<[a-z!/]/i.test(input)) {
    return plaintextBioToHtml(input);
  }
  const stripped = input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const sanitized = stripped.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (full, tag: string) => {
    const name = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) {
      return "";
    }
    if (name === "br") {
      return "<br>";
    }
    return full.startsWith("</") ? `</${name}>` : `<${name}>`;
  });
  return isEmptyBio(sanitized) ? "" : sanitized;
}

export function bioToEditorHtml(raw: string): string {
  return sanitizeBioHtml(raw) || "<p></p>";
}
