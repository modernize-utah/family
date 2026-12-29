import { approvalFields } from "@/lib/agent-view";

export function AgentApprovalFields({ tool, input, names }: { tool: string; input: unknown; names: Map<string, string> }) {
  const fields = approvalFields(tool, input, names);
  if (!fields.length) return null;
  return (
    // A zero minimum lets long unbroken values, such as URLs, wrap inside the card.
    <dl className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {fields.map((field) => {
        if ("text" in field) {
          return (
            <div key={field.key} className="contents">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="min-w-0 whitespace-pre-wrap">{field.text}</dd>
            </div>
          );
        }
        const List = field.ordered ? "ol" : "ul";
        return (
          // Lists take the full width so long items stay readable in the narrow panel.
          <div key={field.key} className="col-span-2 my-1 flex min-w-0 flex-col gap-1">
            <dt className="text-muted-foreground">{field.label}</dt>
            <dd>
              <List className={field.ordered ? "list-decimal space-y-1.5 pl-6" : "list-disc space-y-1 pl-5"}>
                {field.items.map((item, index) => (
                  <li key={index} className="whitespace-pre-wrap">
                    {item.text}
                    {item.details.map((detail, at) => (
                      <span key={at} className="block text-muted-foreground">
                        {detail}
                      </span>
                    ))}
                  </li>
                ))}
              </List>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
