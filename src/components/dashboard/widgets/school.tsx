"use client";

import { CheckField, CheckGroup, GroupHeading, SelectField, WidgetBody, WidgetLink, WidgetMessage, WidgetQuery, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { useCanvasIntegration, useSchoolItems } from "@/hooks/use-canvas";
import { useNow } from "@/hooks/use-now";
import { schoolBucket } from "@/server/canvas/planner-map";

const GROUPS = [
  { id: "missing", label: "Missing or overdue", setting: "showMissing" },
  { id: "today", label: "Due today", setting: "showToday" },
  { id: "upcoming", label: "Upcoming", setting: "showUpcoming" },
] as const;

export default function SchoolWidget({ familyId, settings }: WidgetProps<"school">) {
  const query = useSchoolItems(familyId);
  const canvas = useCanvasIntegration();
  const now = useNow(60_000);
  return (
    <WidgetQuery query={query} label="School work">
      {({ people, items }) => {
        if (!canvas.data?.connected && !canvas.data?.calendarConnected && !people.some((person) => person.connected)) {
          return canvas.isLoading ? (
            <WidgetMessage>Loading…</WidgetMessage>
          ) : (
            <WidgetMessage>
              <p>
                Connect Canvas in <WidgetLink href="/settings/integrations">Settings</WidgetLink> to see due work.
              </p>
            </WidgetMessage>
          );
        }
        const visible = items
          .filter((item) => !item.complete && (!settings.personId || item.personId === settings.personId))
          .sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
        const groups = GROUPS.filter((group) => settings[group.setting])
          .map((group) => ({ ...group, items: visible.filter((item) => schoolBucket(item, now) === group.id) }))
          .filter((group) => group.items.length > 0);
        if (groups.length === 0) {
          return <WidgetMessage>No school work to show.</WidgetMessage>;
        }
        return (
          <WidgetBody>
            {groups.map((group) => (
              <section key={group.id}>
                <GroupHeading>{group.label}</GroupHeading>
                <ul className="flex flex-col">
                  {group.items.map((item) => {
                    const due = item.dueAt ? new Date(item.dueAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
                    const body = (
                      <>
                        <span className="block truncate font-medium">{item.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[people.length > 1 && !settings.personId ? item.ownerName : "", item.courseName, due].filter(Boolean).join(" · ")}
                        </span>
                      </>
                    );
                    return (
                      <li key={item.id}>
                        {item.htmlUrl ? (
                          <a href={item.htmlUrl} target="_blank" rel="noreferrer" className="-mx-2 block rounded-md px-2 py-1.5 hover:bg-muted">{body}</a>
                        ) : (
                          <div className="py-1.5">{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </WidgetBody>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ familyId, settings, onChange }: SettingsProps<"school">) {
  const people = useSchoolItems(familyId).data?.people ?? [];
  return (
    <>
      {people.length > 1 || settings.personId ? (
        <SelectField
          label="Student"
          value={settings.personId ?? ""}
          options={[["", "Everyone"], ...people.map((person) => [person.personId, person.name] as const)]}
          onChange={(value) => onChange({ personId: value || null })}
        />
      ) : null}
      <CheckGroup label="Include">
        {GROUPS.map((group) => (
          <CheckField key={group.id} label={group.label} checked={settings[group.setting]} onChange={(on) => onChange({ [group.setting]: on })} />
        ))}
      </CheckGroup>
    </>
  );
}
