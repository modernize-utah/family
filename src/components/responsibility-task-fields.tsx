"use client";

import { HiOutlineEllipsisVertical, HiOutlinePlus, HiOutlineTrash } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TurnTaskInput } from "@/server/turns/types";

export type TaskEditor = "instructions" | "checklist";

export type DraftTask = TurnTaskInput & {
  editing: TaskEditor | null;
  draftInstructions?: string;
  draftChecklist?: string[];
};

export function emptyTask(): DraftTask {
  return { title: "", instructions: "", checklist: [], editing: null };
}

export function draftsFromTasks(
  tasks: Array<{ title: string; instructions?: string; checklist?: Array<{ title: string } | string> }>,
): DraftTask[] {
  return tasks.map((task) => {
    const checklist = (task.checklist ?? []).map((item) => (typeof item === "string" ? item : item.title));
    return {
      title: task.title,
      instructions: task.instructions ?? "",
      checklist,
      editing: null,
    };
  });
}

function savedInstructions(task: DraftTask): string {
  return (task.editing === "instructions" ? (task.draftInstructions ?? "") : (task.instructions ?? "")).trim();
}

function savedChecklist(task: DraftTask): string[] {
  const source = task.editing === "checklist" ? (task.draftChecklist ?? []) : (task.checklist ?? []);
  return source.map((item) => item.trim()).filter(Boolean);
}

export function tasksFromDrafts(tasks: DraftTask[]): TurnTaskInput[] {
  return tasks
    .map((task) => ({
      title: task.title.trim(),
      instructions: savedInstructions(task),
      checklist: savedChecklist(task),
    }))
    .filter((task) => task.title);
}

export function ResponsibilityTaskFields({
  tasks,
  onChange,
}: {
  tasks: DraftTask[];
  onChange: (tasks: DraftTask[]) => void;
}) {
  function replace(index: number, next: DraftTask) {
    onChange(tasks.map((task, current) => (current === index ? next : task)));
  }

  function openEditor(index: number, mode: TaskEditor) {
    const task = tasks[index];
    if (!task) {
      return;
    }
    if (mode === "instructions") {
      replace(index, { ...task, editing: "instructions", draftInstructions: task.instructions ?? "" });
      return;
    }
    replace(index, {
      ...task,
      editing: "checklist",
      draftChecklist: (task.checklist ?? []).length > 0 ? [...(task.checklist ?? [])] : [""],
    });
  }

  function finish(index: number) {
    const task = tasks[index];
    if (!task) {
      return;
    }
    if (task.editing === "instructions") {
      replace(index, {
        ...task,
        editing: null,
        instructions: (task.draftInstructions ?? "").trim(),
        draftInstructions: undefined,
      });
      return;
    }
    replace(index, {
      ...task,
      editing: null,
      checklist: (task.draftChecklist ?? []).map((item) => item.trim()).filter(Boolean),
      draftChecklist: undefined,
    });
  }

  function cancel(index: number) {
    const task = tasks[index];
    if (!task) {
      return;
    }
    replace(index, { ...task, editing: null, draftInstructions: undefined, draftChecklist: undefined });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <Label>Tasks</Label>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([...tasks, emptyTask()])}>
          <HiOutlinePlus aria-hidden />
          Add task
        </Button>
      </div>
      {tasks.length === 0 ? <p className="text-sm text-muted-foreground">Add a task, then choose instructions or a checklist.</p> : null}
      {tasks.map((task, index) => {
        const instructions = (task.instructions ?? "").trim();
        const checklist = (task.checklist ?? []).filter((item) => item.trim());
        return (
          <div key={index} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-start gap-2">
              <Input
                aria-label={`Task ${index + 1} title`}
                value={task.title}
                placeholder="Task title"
                onChange={(event) => replace(index, { ...task, title: event.target.value })}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Task ${index + 1} actions`}>
                    <HiOutlineEllipsisVertical aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => openEditor(index, "instructions")}>Instructions</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openEditor(index, "checklist")}>Checklist</DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive"
                    onSelect={() => onChange(tasks.filter((_, current) => current !== index))}
                  >
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {task.editing === null && instructions ? (
              <p className="text-xs text-muted-foreground">Instructions saved</p>
            ) : null}
            {task.editing === null && checklist.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                {checklist.length} checklist item{checklist.length === 1 ? "" : "s"}
              </p>
            ) : null}
            {task.editing === "instructions" ? (
              <>
                <Textarea
                  aria-label={`Task ${index + 1} instructions`}
                  value={task.draftInstructions ?? ""}
                  placeholder="How to accomplish this task"
                  onChange={(event) => replace(index, { ...task, draftInstructions: event.target.value })}
                />
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => finish(index)}>
                    Done
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => cancel(index)}>
                    Cancel
                  </Button>
                </div>
              </>
            ) : null}
            {task.editing === "checklist" ? (
              <div className="flex flex-col gap-2">
                {(task.draftChecklist ?? [""]).map((item, itemIndex) => (
                  <div key={itemIndex} className="flex items-center gap-2">
                    <Input
                      aria-label={`Task ${index + 1} checklist item ${itemIndex + 1}`}
                      value={item}
                      placeholder="Checklist item"
                      onChange={(event) =>
                        replace(index, {
                          ...task,
                          draftChecklist: (task.draftChecklist ?? []).map((current, currentIndex) =>
                            currentIndex === itemIndex ? event.target.value : current,
                          ),
                        })
                      }
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Remove checklist item ${itemIndex + 1}`}
                      onClick={() =>
                        replace(index, {
                          ...task,
                          draftChecklist: (task.draftChecklist ?? []).filter((_, currentIndex) => currentIndex !== itemIndex),
                        })
                      }
                    >
                      <HiOutlineTrash aria-hidden />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => replace(index, { ...task, draftChecklist: [...(task.draftChecklist ?? []), ""] })}
                >
                  Add checklist item
                </Button>
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => finish(index)}>
                    Done
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => cancel(index)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
