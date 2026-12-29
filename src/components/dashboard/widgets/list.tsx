"use client";

import { CheckField, SelectField, useWidgetTitle, WidgetBody, WidgetMessage, WidgetQuery, WidgetSetup, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { useTaskLists, useUpdateTask } from "@/hooks/use-tasks";

export default function ListWidget({ familyId, settings, openSettings }: WidgetProps<"list">) {
  const query = useTaskLists(settings.listId ? familyId : "");
  const update = useUpdateTask(familyId);
  const list = query.data?.find((item) => item.id === settings.listId);
  useWidgetTitle(list?.title);
  if (!settings.listId) {
    return <WidgetSetup message="Pick a list to show here." action="Choose a list" onSetup={openSettings} />;
  }
  return (
    <WidgetQuery query={query} label="This list">
      {() => {
        if (!list) {
          return <WidgetSetup message="This list is no longer available." action="Choose another" onSetup={openSettings} />;
        }
        const tasks = list.tasks.filter((task) => settings.showCompleted || !task.completed);
        if (tasks.length === 0) {
          return <WidgetMessage>{list.tasks.length > 0 ? "Everything is checked off." : "This list is empty."}</WidgetMessage>;
        }
        return (
          <WidgetBody>
            {update.error ? <p role="alert" className="text-xs text-destructive">{update.error.message}</p> : null}
            <ul className="flex flex-col gap-1.5">
              {tasks.map((task) => (
                <li key={task.id}>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      checked={task.completed}
                      disabled={!task.canEdit || update.isPending}
                      onChange={() => update.mutate({ id: task.id, title: task.title, notes: task.notes, due: task.due, completed: !task.completed })}
                    />
                    <span className="min-w-0">
                      <span className={`block break-words ${task.completed ? "text-muted-foreground line-through" : ""}`}>{task.title}</span>
                      {task.due ? <span className="block text-xs text-muted-foreground">Due {task.due}</span> : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </WidgetBody>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ familyId, settings, onChange }: SettingsProps<"list">) {
  const query = useTaskLists(familyId);
  const lists = query.data ?? [];
  return (
    <>
      <SelectField
        label="List"
        hint={query.isError ? "Lists could not be loaded." : query.data && lists.length === 0 ? "No lists yet. Add one on the Lists page." : undefined}
        value={settings.listId ?? ""}
        options={[["", query.isLoading ? "Loading…" : "Choose a list"], ...lists.map((list) => [list.id, list.title] as const)]}
        onChange={(value) => onChange({ listId: value || null })}
      />
      <CheckField label="Show completed items" checked={settings.showCompleted} onChange={(showCompleted) => onChange({ showCompleted })} />
    </>
  );
}
