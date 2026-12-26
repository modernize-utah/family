import { sanitizeBioHtml } from "@/lib/sanitize-bio";

export function BiographyHtml({ html, className }: { html: string; className?: string }) {
  const sanitized = sanitizeBioHtml(html);
  if (!sanitized) {
    return null;
  }
  return <div className={className ?? "biography-content text-sm"} dangerouslySetInnerHTML={{ __html: sanitized }} />;
}
