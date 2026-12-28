"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { HiOutlinePlus } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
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

const NEW_LIST = "__new__";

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
  const [renameTitle, setRenameTitle] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VisibleGoogleTask | null>(null);
  const [listChoice, setListChoice] = useState(NEW_LIST);
  const [listTitle, setListTitle] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskNotes, setTaskNotes] = useState("");
  const [taskDue, setTaskDue] = useState("");

  const selected = useMemo(() => {
    const items = lists.data ?? [];
    return items.find((list) => list.id === selectedId) ?? items[0] ?? null;
  }, [lists.data, selectedId]);
  const ownLists = useMemo(() => (lists.data ?? []).filter((list) => list.canEdit), [lists.data]);
  const canSync = Boolean(integration.data?.connected || (lists.data ?? []).length > 0);
  const creatingList = !editing && listChoice === NEW_LIST;

  function resetForm() {
    setEditing(null);
    setListChoice(selected?.canEdit ? selected.id : ownLists[0]?.id ?? NEW_LIST);
    setListTitle("");
    setTaskTitle("");
    setTaskNotes("");
    setTaskDue("");
    setFormOpen(false);
    createList.reset();
    createTask.reset();
    updateTask.reset();
  }

  function startCreate() {
    setEditing(null);
    setListChoice(selected?.canEdit ? selected.id : ownLists[0]?.id ?? NEW_LIST);
    setListTitle("");
    setTaskTitle("");
    setTaskNotes("");
    setTaskDue("");
    setFormOpen(true);
  }

  function startEdit(task: VisibleGoogleTask) {
    setEditing(task);
    setListChoice(task.listId);
    setListTitle("");
    setTaskTitle(task.title);
    setTaskNotes(task.notes);
    setTaskDue(task.due ?? "");
    setFormOpen(true);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (editing) {
      await updateTask.mutateAsync({
        id: editing.id,
        title: taskTitle,
        notes: taskNotes,
        due: taskDue || null,
        completed: editing.completed,
      });
      resetForm();
      return;
    }

    let listId = listChoice;
    if (creatingList) {
      const created = await createList.mutateAsync(listTitle);
      if (!created.list?.id) {
        return;
      }
      listId = created.list.id;
      setSelectedId(listId);
    }
    if (taskTitle.trim()) {
      await createTask.mutateAsync({
        listId,
        title: taskTitle,
        notes: taskNotes,
        due: taskDue || null,
      });
      setSelectedId(listId);
    } else if (!creatingList) {
      return;
    }
    resetForm();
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Lists and tasks for {family.data.name}. Each member keeps their own Google Tasks lists, and the family can see
          them.
        </p>
        <div className="flex flex-wrap gap-2">
          {integration.data?.connected ? (
            <Button type="button" size="sm" onClick={startCreate}>
              <HiOutlinePlus aria-hidden />
              Add task
            </Button>
          ) : null}
          {canSync ? (
            <Button type="button" size="sm" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}>
              Sync now
            </Button>
          ) : null}
        </div>
      </div>

      {!integration.data?.connected ? (
        <p className="text-sm text-muted-foreground">
          Connect Google Tasks in{" "}
          <Link href="/settings/integrations" className="text-primary underline-offset-4 hover:underline">
            Settings
          </Link>{" "}
          to add your own lists and tasks. You can still view lists other members have shared.
        </p>
      ) : null}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) {
            resetForm();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit task" : "Add task"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Update this task on your Google Tasks list."
                : "Add a task to one of your lists, or create a new list such as Groceries."}
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            {editing ? null : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="task-list">List</Label>
                <select
                  id="task-list"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={listChoice}
                  onChange={(event) => setListChoice(event.target.value)}
                >
                  {ownLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                  <option value={NEW_LIST}>New list</option>
                </select>
              </div>
            )}
            {creatingList ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-list-title">List name</Label>
                <Input
                  id="new-list-title"
                  value={listTitle}
                  onChange={(event) => setListTitle(event.target.value)}
                  placeholder="Groceries"
                  required
                />
              </div>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-title">{creatingList ? "First task" : "Task"}</Label>
              <Input
                id="task-title"
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder={creatingList ? "Optional" : undefined}
                required={!creatingList}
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
            {createList.isError ? <p className="text-sm text-destructive">{createList.error.message}</p> : null}
            {createTask.isError ? <p className="text-sm text-destructive">{createTask.error.message}</p> : null}
            {updateTask.isError ? <p className="text-sm text-destructive">{updateTask.error.message}</p> : null}
            <div className="flex gap-2">
              <Button type="submit" disabled={createList.isPending || createTask.isPending || updateTask.isPending}>
                {editing ? "Save task" : creatingList ? "Create list" : "Add task"}
              </Button>
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Lists</CardTitle>
            <CardDescription>Select a list to see its tasks.</CardDescription>
          </CardHeader>
          <CardContent>
            <ItemGroup>
              {(lists.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No synced lists yet.</p>
              ) : null}
              {(lists.data ?? []).map((list) => {
                const active = selected?.id === list.id;
                return (
                  <Item key={list.id} asChild variant={active ? "muted" : "outline"} size="sm">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(list.id);
                        setRenameTitle(list.title);
                      }}
                    >
                      <ItemContent>
                        <ItemTitle>{list.title}</ItemTitle>
                        <ItemDescription>{list.ownerName}</ItemDescription>
                      </ItemContent>
                    </button>
                  </Item>
                );
              })}
            </ItemGroup>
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
                <Button
                  type="button"
                  variant="outline"
                  disabled={onDelete.isPending}
                  onClick={() => onDelete.mutate(task.id)}
                >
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
