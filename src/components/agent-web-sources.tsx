import { Globe } from "lucide-react";
import { webSources } from "@/lib/agent-web";

const SHOWN = 3;

/** The sites behind a web lookup. */
export function AgentWebSources({ output, linkable }: { output: unknown; linkable: boolean }) {
  const seen = new Set<string>();
  const sources = webSources(output)
    .filter((source) => !seen.has(source.site) && seen.add(source.site))
    .slice(0, SHOWN);
  if (!sources.length) return null;
  const chip = "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground";
  return (
    <ul aria-label="Web sources" className="flex flex-wrap gap-1.5">
      {sources.map((source) => {
        const label = (
          <>
            <Globe className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{source.site}</span>
          </>
        );
        return (
          <li key={source.url} className="max-w-full">
            {linkable ? (
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                title={source.title}
                className={`${chip} hover:bg-muted hover:text-foreground`}
              >
                {label}
              </a>
            ) : (
              <span className={chip}>{label}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
