import { parseNoteImageSrc } from "@/lib/notes";

function inline(text: string, keyPrefix: string) {
  const nodes: React.ReactNode[] = [];
  const pattern = /(!\[([^\]]*)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)/g;
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) {
      nodes.push(text.slice(last, start));
    }
    if (match[1]) {
      const src = match[3];
      if (parseNoteImageSrc(src)) {
        nodes.push(
          // Note images are private authenticated URLs, so a plain img is the right fit.
          // eslint-disable-next-line @next/next/no-img-element
          <img key={`${keyPrefix}-img-${index}`} src={src} alt={match[2]} className="my-2 max-h-48 max-w-full rounded-md" />,
        );
      }
    } else if (match[4]) {
      nodes.push(<strong key={`${keyPrefix}-b-${index}`}>{match[5]}</strong>);
    } else if (match[6]) {
      nodes.push(<em key={`${keyPrefix}-i-${index}`}>{match[7]}</em>);
    }
    last = start + match[0].length;
    index += 1;
  }
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

export function NoteMarkdown({ markdown }: { markdown: string }) {
  const blocks = markdown.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className="note-content text-sm">
      {blocks.map((block, blockIndex) => {
        const lines = block.split("\n");
        if (lines.every((line) => /^[-*]\s+/.test(line))) {
          return (
            <ul key={blockIndex}>
              {lines.map((line, lineIndex) => (
                <li key={lineIndex}>{inline(line.replace(/^[-*]\s+/, ""), `${blockIndex}-${lineIndex}`)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every((line) => /^\d+\.\s+/.test(line))) {
          return (
            <ol key={blockIndex}>
              {lines.map((line, lineIndex) => (
                <li key={lineIndex}>{inline(line.replace(/^\d+\.\s+/, ""), `${blockIndex}-${lineIndex}`)}</li>
              ))}
            </ol>
          );
        }
        if (block.startsWith("### ")) {
          return <h3 key={blockIndex}>{inline(block.slice(4), String(blockIndex))}</h3>;
        }
        if (block.startsWith("## ")) {
          return <h2 key={blockIndex}>{inline(block.slice(3), String(blockIndex))}</h2>;
        }
        if (block.startsWith("> ")) {
          return <blockquote key={blockIndex}>{inline(block.replace(/^>\s?/gm, ""), String(blockIndex))}</blockquote>;
        }
        return <p key={blockIndex}>{inline(block.replace(/\n/g, " "), String(blockIndex))}</p>;
      })}
    </div>
  );
}
