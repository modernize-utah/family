"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDefaultFamily } from "@/hooks/use-families";
import {
  useCreateTask,
  useCreateTaskList,
  useDeleteTask,
  useDeleteTaskList,
  useSyncTasks,
  useTaskLists,
  useTasksIntegration,
  useUpdateTask,
  useUpdateTaskList,
} from "@/hooks/use-tasks";
import type { VisibleGoogleTask, VisibleGoogleTaskList } from "@/server/tasks/types";

export function TasksPanel() {
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const lists = useTaskLists(familyId);
  const integration = useTasksIntegration();
  const createList = useCreateTaskList(familyId);
  const updateList = useUpdateTaskList(familyId);
  const deleteList = useDeleteTaskList(familyId);
  const createTask = useCreateTask(familyId);
  const updateTask = useUpdateTask(familyId);
  const deleteTask = useDeleteTask(familyId);
  const sync = useSyncTasks(familyId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listTitle, setListTitle] = useState("");
  const [renameTitle, setRenameTitle] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskNotes, setTaskNotes] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [editing, setEditing] = useState<VisibleGoogleTask | null>(null);

  const selected = useMemo(() => {
    const items = lists.data ?? [];
    return items.find((list) => list.id === selectedId) ?? items[0] ?? null;
  }, [lists.data, selectedId]);

  async function onCreateList(event: FormEvent) {
    event.preventDefault();
    const created = await createList.mutateAsync(listTitle);
    setListTitle("");
    if (created.list?.id) {
      setSelectedId(created.list.id);
    }
  }

  async function onCreateTask(event: FormEvent) {
    event.preventDefault();
    if (!selected) {
      return;
    }
    if (editing) {
      await updateTask.mutateAsync({
        id: editing.id,
        title: taskTitle,
        notes: taskNotes,
        due: taskDue || null,
        completed: editing.completed,
      });
    } else {
      await createTask.mutateAsync({
        listId: selected.id,
        title: taskTitle,
        notes: taskNotes,
        due: taskDue || null,
      });
    }
    setEditing(null);
    setTaskTitle("");
    setTaskNotes("");
    setTaskDue("");
  }

  function startEdit(task: VisibleGoogleTask) {
    setEditing(task);
    setTaskTitle(task.title);
    setTaskNotes(task.notes);
    setTaskDue(task.due ?? "");
  }

  if (family.isLoading || lists.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading tasks…</p>;
  }
  if (!family.data) {
    return <p className="text-sm text-muted-foreground">Join a family to use Tasks.</p>;
  }
  if (lists.isError) {
    return <p className="text-sm text-destructive">Tasks could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Tasks</h2>
          <p className="text-sm text-muted-foreground">
            Each member keeps their own Google Tasks lists, including grocery lists. Everyone in the family can see them.
          </p>
        </div>
        <Button type="button" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}>
          Sync now
        </Button>
      </div>

      {!integration.data?.connected ? (
        <p className="text-sm text-muted-foreground">
          Connect Google Tasks in{" "}
          <Link href="/settings/integrations" className="text-primary underline-offset-4 hover:underline">
            Settings
          </Link>{" "}
          to create and sync your own lists. You can still view lists other members have shared.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Lists</CardTitle>
            <CardDescription>Family-visible lists from every connected member.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {(lists.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No synced lists yet.</p>
            ) : (
              (lists.data ?? []).map((list) => (
                <button
                  key={list.id}
                  type="button"
                  className={`rounded-md border px-3 py-2 text-left text-sm ${
                    selected?.id === list.id ? "border-primary bg-muted" : ""
                  }`}
                  onClick={() => {
                    setSelectedId(list.id);
                    setRenameTitle(list.title);
                    setEditing(null);
                  }}
                >
                  <span className="block font-medium">{list.title}</span>
                  <span className="text-xs text-muted-foreground">{list.ownerName}</span>
                </button>
              ))
            )}
            {integration.data?.connected ? (
              <form className="flex flex-col gap-2" onSubmit={onCreateList}>
                <Label htmlFor="new-list-title">New list</Label>
                <Input
                  id="new-list-title"
                  value={listTitle}
                  onChange={(event) => setListTitle(event.target.value)}
                  placeholder="Groceries"
                  required
                />
                <Button type="submit" disabled={createList.isPending}>
                  Create list
                </Button>
                {createList.isError ? <p className="text-sm text-destructive">{createList.error.message}</p> : null}
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{selected ? selected.title : "Tasks"}</CardTitle>
            <CardDescription>
              {selected
                ? `${selected.ownerName}'s list${selected.canEdit ? "" : " · view only"}`
                : "Choose a list to see its tasks."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {selected?.canEdit ? (
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                  <Label htmlFor="rename-list">List name</Label>
                  <Input
                    id="rename-list"
                    value={renameTitle || selected.title}
                    onChange={(event) => setRenameTitle(event.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={updateList.isPending}
                  onClick={() => updateList.mutate({ id: selected.id, title: renameTitle || selected.title })}
                >
                  Rename
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleteList.isPending}
                  onClick={async () => {
                    await deleteList.mutateAsync(selected.id);
                    setSelectedId(null);
                  }}
                >
                  Delete list
                </Button>
              </div>
            ) : null}
            {updateList.isError ? <p className="text-sm text-destructive">{updateList.error.message}</p> : null}
            {deleteList.isError ? <p className="text-sm text-destructive">{deleteList.error.message}</p> : null}

            {selected ? <TaskItems list={selected} onEdit={startEdit} onToggle={updateTask} onDelete={deleteTask} /> : null}

            {selected?.canEdit ? (
              <form className="flex flex-col gap-3" onSubmit={onCreateTask}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-title">{editing ? "Edit task" : "Add task"}</Label>
                  <Input
                    id="task-title"
                    value={taskTitle}
                    onChange={(event) => setTaskTitle(event.target.value)}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-notes">Notes</Label>
                  <Textarea id="task-notes" value={taskNotes} onChange={(event) => setTaskNotes(event.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-due">Due</Label>
                  <Input id="task-due" type="date" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} />
                </div>
                {createTask.isError ? <p className="text-sm text-destructive">{createTask.error.message}</p> : null}
                {updateTask.isError ? <p className="text-sm text-destructive">{updateTask.error.message}</p> : null}
                <div className="flex gap-2">
                  <Button type="submit" disabled={createTask.isPending || updateTask.isPending}>
                    {editing ? "Save task" : "Add task"}
                  </Button>
                  {editing ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditing(null);
                        setTaskTitle("");
                        setTaskNotes("");
                        setTaskDue("");
                      }}
                    >
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function TaskItems({
  list,
  onEdit,
  onToggle,
  onDelete,
}: {
  list: VisibleGoogleTaskList;
  onEdit: (task: VisibleGoogleTask) => void;
  onToggle: ReturnType<typeof useUpdateTask>;
  onDelete: ReturnType<typeof useDeleteTask>;
}) {
  if (list.tasks.length === 0) {
    return <p className="text-sm text-muted-foreground">No tasks on this list yet.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {list.tasks.map((task) => (
        <div key={task.id} className={`rounded-md border p-3 ${task.parentGoogleTaskId ? "ml-6" : ""}`}>
          <div className="flex items-start justify-between gap-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={task.completed}
                disabled={!task.canEdit || onToggle.isPending}
                onChange={() =>
                  onToggle.mutate({
                    id: task.id,
                    title: task.title,
                    notes: task.notes,
                    due: task.due,
                    completed: !task.completed,
                  })
                }
              />
              <span>
                <span className={`block font-medium ${task.completed ? "text-muted-foreground line-through" : ""}`}>
                  {task.title}
                </span>
                {task.due ? <span className="block text-xs text-muted-foreground">Due {task.due}</span> : null}
                {task.notes ? <span className="block text-muted-foreground">{task.notes}</span> : null}
              </span>
            </label>
            {task.canEdit ? (
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => onEdit(task)}>
                  Edit
                </Button>
                <Button type="button" variant="outline" disabled={onDelete.isPending} onClick={() => onDelete.mutate(task.id)}>
                  Delete
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
