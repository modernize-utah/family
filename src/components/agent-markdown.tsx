import { Fragment, type ReactNode } from "react";

type Options = { renderToken: (token: string) => ReactNode; allowExternalLinks: boolean };

const INLINE =
  /(`[^`\n]+`)|(\{\{field:[^:}\s]+:[^:}\s]+:[^:}\s]+\}\})|(\*\*[^*\n]+\*\*)|(!?\[[^\]\n]+\]\([^)\s]+\))|(https:\/\/[^\s<>()]+[^\s<>().,;:!?])|(\*[^*\s][^*\n]*\*)/g;
const TOKEN = /^\{\{field:[^:}\s]+:[^:}\s]+:[^:}\s]+\}\}$/;

function link(href: string, label: ReactNode, key: number, options: Options): ReactNode {
  if (/^\/(?![/\\])[\w\-/.%?=&#]*$/.test(href)) {
    return (
      <a key={key} href={href} className="text-primary underline underline-offset-2">
        {label}
      </a>
    );
  }
  let url: URL | null = null;
  try {
    url = new URL(href);
  } catch {
    return label;
  }
  if (url.protocol !== "https:" || (!options.allowExternalLinks && url.hostname !== "findahelpline.com")) {
    return <Fragment key={key}>{label}</Fragment>;
  }
  return (
    <a key={key} href={url.href} target="_blank" rel="noopener noreferrer nofollow" title={url.href} className="text-primary underline underline-offset-2">
      {label}
    </a>
  );
}

function inline(text: string, options: Options): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, code, token, bold, md, bare, italic] = match;
    const key = match.index;
    if (key > last) nodes.push(text.slice(last, key));
    last = key + whole.length;
    if (code) {
      const inner = code.slice(1, -1);
      nodes.push(
        TOKEN.test(inner) ? (
          <Fragment key={key}>{options.renderToken(inner)}</Fragment>
        ) : (
          <code key={key} className="rounded bg-muted px-1 text-[0.85em]">{inner}</code>
        ),
      );
    } else if (token) {
      nodes.push(<Fragment key={key}>{options.renderToken(token)}</Fragment>);
    } else if (bold) {
      nodes.push(<strong key={key}>{inline(bold.slice(2, -2), options)}</strong>);
    } else if (md) {
      const split = md.indexOf("](");
      // Images are shown as their description and never loaded.
      nodes.push(md.startsWith("!") ? <Fragment key={key}>{md.slice(2, split)}</Fragment> : link(md.slice(split + 2, -1), md.slice(1, split), key, options));
    } else if (bare) {
      nodes.push(link(bare, bare, key, options));
    } else if (italic) {
      nodes.push(<em key={key}>{inline(italic.slice(1, -1), options)}</em>);
    }
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;

/** Renders a small Markdown subset as React elements. HTML stays plain text. */
export function AgentMarkdown({ text, ...options }: Options & { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = i;
    if (!line.trim()) {
      i += 1;
    } else if (line.trimStart().startsWith("```")) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) body.push(lines[i++]);
      i += 1;
      blocks.push(<pre key={key} className="overflow-x-auto rounded-md bg-muted p-2 text-xs">{body.join("\n")}</pre>);
    } else if (/^#{1,6}\s/.test(line)) {
      blocks.push(<p key={key} className="font-semibold">{inline(line.replace(/^#+\s+/, ""), options)}</p>);
      i += 1;
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key} />);
      i += 1;
    } else if (BULLET.test(line) || NUMBERED.test(line)) {
      const numbered = NUMBERED.test(line);
      const start = numbered ? Number(NUMBERED.exec(line)![1]) : undefined;
      const items: ReactNode[] = [];
      while (i < lines.length) {
        const match = (numbered ? NUMBERED : BULLET).exec(lines[i]);
        if (!match) break;
        items.push(<li key={i}>{inline(match[numbered ? 2 : 1], options)}</li>);
        i += 1;
      }
      blocks.push(
        numbered ? (
          <ol key={key} start={start} className="list-decimal space-y-1 pl-5">{items}</ol>
        ) : (
          <ul key={key} className="list-disc space-y-1 pl-5">{items}</ul>
        ),
      );
    } else {
      const body = [line];
      i += 1;
      while (i < lines.length && lines[i].trim() && !BULLET.test(lines[i]) && !NUMBERED.test(lines[i]) && !/^(#{1,6}\s|\s*```)/.test(lines[i])) {
        body.push(lines[i++]);
      }
      blocks.push(<p key={key} className="whitespace-pre-wrap">{inline(body.join("\n"), options)}</p>);
    }
  }
  return <div className="flex flex-col gap-2 text-sm leading-relaxed wrap-anywhere">{blocks}</div>;
}
