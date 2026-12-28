"use client";

import { HiOutlinePlus, HiOutlineTrash } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TurnTaskInput } from "@/server/turns/types";

export type DraftTask = TurnTaskInput & { detail: "instructions" | "checklist" };

export function emptyTask(): DraftTask {
  return { title: "", instructions: "", checklist: [""], detail: "instructions" };
}

export function draftsFromTasks(
  tasks: Array<{ title: string; instructions?: string; checklist?: Array<{ title: string } | string> }>,
): DraftTask[] {
  return tasks.map((task) => {
    const checklist = (task.checklist ?? []).map((item) => (typeof item === "string" ? item : item.title));
    return {
      title: task.title,
      instructions: task.instructions ?? "",
      checklist: checklist.length > 0 ? checklist : [""],
      detail: checklist.length > 0 ? "checklist" : "instructions",
    };
  });
}

export function tasksFromDrafts(tasks: DraftTask[]): TurnTaskInput[] {
  return tasks
    .map((task) => ({
      title: task.title.trim(),
      instructions: task.detail === "instructions" ? (task.instructions ?? "").trim() : "",
      checklist: task.detail === "checklist" ? (task.checklist ?? []).map((item) => item.trim()).filter(Boolean) : [],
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
  function update(index: number, patch: Partial<DraftTask>) {
    onChange(tasks.map((task, current) => (current === index ? { ...task, ...patch } : task)));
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
      {tasks.length === 0 ? <p className="text-sm text-muted-foreground">Add a task with instructions or a checklist.</p> : null}
      {tasks.map((task, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex items-start gap-2">
            <Input
              aria-label={`Task ${index + 1} title`}
              value={task.title}
              placeholder="Task title"
              onChange={(event) => update(index, { title: event.target.value })}
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-destructive"
              aria-label={`Remove task ${index + 1}`}
              onClick={() => onChange(tasks.filter((_, current) => current !== index))}
            >
              <HiOutlineTrash aria-hidden />
            </Button>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name={`task-detail-${index}`}
                checked={task.detail === "instructions"}
                onChange={() => update(index, { detail: "instructions" })}
              />
              Instructions
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name={`task-detail-${index}`}
                checked={task.detail === "checklist"}
                onChange={() => update(index, { detail: "checklist" })}
              />
              Checklist
            </label>
          </div>
          {task.detail === "instructions" ? (
            <Textarea
              aria-label={`Task ${index + 1} instructions`}
              value={task.instructions ?? ""}
              placeholder="How to accomplish this task"
              onChange={(event) => update(index, { instructions: event.target.value })}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {(task.checklist ?? [""]).map((item, itemIndex) => (
                <div key={itemIndex} className="flex items-center gap-2">
                  <Input
                    aria-label={`Task ${index + 1} checklist item ${itemIndex + 1}`}
                    value={item}
                    placeholder="Checklist item"
                    onChange={(event) =>
                      update(index, {
                        checklist: (task.checklist ?? []).map((current, currentIndex) =>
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
                      update(index, {
                        checklist: (task.checklist ?? []).filter((_, currentIndex) => currentIndex !== itemIndex),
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
                onClick={() => update(index, { checklist: [...(task.checklist ?? []), ""] })}
              >
                Add checklist item
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
