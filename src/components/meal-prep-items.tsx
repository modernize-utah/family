"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Pencil, Plus, Trash2 } from "lucide-react";
import { mealErrorMessage, mealSelectClass } from "@/components/meal-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCalendarIntegration } from "@/hooks/use-calendar";
import { useCreateMealPrepItem, useDeleteMealPrepItem, useUpdateMealPrepItem } from "@/hooks/use-meals";
import {
  formatMealDate,
  formatMealTime,
  MEAL_PREP_KIND_LABELS,
  MEAL_PREP_KINDS,
  MEAL_PREP_TITLE_MAX_LENGTH,
  type MealPrepKind,
} from "@/lib/meal-rules";
import type { MealPrepItem, MealPrepItemInput } from "@/server/meals/types";

type Destination = "personal" | "family";

function ConnectCalendarLink() {
  return (
    <p className="text-sm text-muted-foreground">
      <Link href="/settings/integrations" className="underline underline-offset-2">
        Connect Google Calendar
      </Link>{" "}
      to add timed items to the calendar.
    </p>
  );
}

function PrepForm({
  date,
  item,
  destinations,
  calendarKnown,
  saving,
  onSave,
  onCancel,
}: {
  date: string;
  item: MealPrepItem | null;
  destinations: Destination[];
  calendarKnown: boolean;
  saving: boolean;
  onSave: (input: MealPrepItemInput) => Promise<void>;
  onCancel: () => void;
}) {
  const linked = Boolean(item?.calendarEventId);
  const [kind, setKind] = useState<MealPrepKind>(item?.kind ?? "prep");
  const [title, setTitle] = useState(item?.title ?? "");
  const [dueDate, setDueDate] = useState(item?.dueDate ?? date);
  const [time, setTime] = useState(item?.time ?? "");
  const [addToCalendar, setAddToCalendar] = useState(linked);
  const [chosen, setChosen] = useState<Destination | null>(null);
  const [error, setError] = useState("");
  const destination = chosen && destinations.includes(chosen) ? chosen : destinations[0];
  const canLink = linked || Boolean(destination);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await onSave({
        date,
        kind,
        title,
        dueDate: dueDate || date,
        time: time || null,
        timeZone: item?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        addToCalendar: Boolean(time) && canLink && addToCalendar,
        destination,
      });
    } catch (caught) {
      setError(mealErrorMessage(caught, "Could not save this item"));
    }
  }

  return (
    <form className="flex flex-col gap-3 rounded-lg border p-3" onSubmit={onSubmit}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Item type">
        {MEAL_PREP_KINDS.map((value) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={kind === value ? "secondary" : "outline"}
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
          >
            {MEAL_PREP_KIND_LABELS[value]}
          </Button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="prep-title">Description</Label>
        <Input
          id="prep-title"
          value={title}
          maxLength={MEAL_PREP_TITLE_MAX_LENGTH}
          placeholder={kind === "prep" ? "Start the rice" : "Buy tortillas"}
          onChange={(event) => setTitle(event.target.value)}
          autoFocus
          required
        />
      </div>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="prep-date">Date</Label>
          <Input id="prep-date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="prep-time">Time (optional)</Label>
          <Input id="prep-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </div>
      </div>
      {canLink ? (
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(time) && addToCalendar}
              disabled={!time}
              onChange={(event) => setAddToCalendar(event.target.checked)}
            />
            {linked ? "Keep on calendar" : "Add to calendar"}
            {time ? null : <span className="text-muted-foreground">(needs a time)</span>}
          </label>
          {!linked && time && addToCalendar ? (
            <select
              aria-label="Calendar"
              className={mealSelectClass}
              value={destination}
              onChange={(event) => setChosen(event.target.value as Destination)}
            >
              {destinations.map((value) => (
                <option key={value} value={value}>
                  {value === "family" ? "Family calendar" : "My calendar"}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : calendarKnown ? (
        <ConnectCalendarLink />
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || !title.trim()}>
          Save
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function MealPrepItems({
  familyId,
  date,
  items,
  canManage,
}: {
  familyId: string;
  date: string;
  items: MealPrepItem[];
  canManage: boolean;
}) {
  const integration = useCalendarIntegration();
  const createItem = useCreateMealPrepItem(familyId);
  const updateItem = useUpdateMealPrepItem(familyId);
  const deleteItem = useDeleteMealPrepItem(familyId);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");

  const destinations: Destination[] = [];
  if (integration.data?.familyCalendar) {
    destinations.push("family");
  }
  if (integration.data?.connected && integration.data.calendars.some((calendar) => calendar.selected && calendar.writable)) {
    destinations.push("personal");
  }
  const busy = createItem.isPending || updateItem.isPending || deleteItem.isPending;

  async function run(action: () => Promise<unknown>, fallback: string) {
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(mealErrorMessage(caught, fallback));
    }
  }

  function form(item: MealPrepItem | null) {
    return (
      <PrepForm
        key={item?.id ?? "new"}
        date={date}
        item={item}
        destinations={destinations}
        calendarKnown={!integration.isLoading}
        saving={busy}
        onCancel={() => setEditing(null)}
        onSave={async (input) => {
          if (item) {
            await updateItem.mutateAsync({ itemId: item.id, input });
          } else {
            await createItem.mutateAsync(input);
          }
          setEditing(null);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Prep and needs</h3>
        {canManage && editing !== "new" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Add item
          </Button>
        ) : null}
      </div>
      {items.length === 0 && editing !== "new" ? (
        <p className="text-sm text-muted-foreground">No prep steps or needs yet.</p>
      ) : null}
      <ul className="flex flex-col gap-2 empty:hidden">
        {items.map((item) => (
          <li key={item.id}>
            {editing === item.id ? (
              form(item)
            ) : (
              <div className="flex flex-col gap-2 rounded-lg border p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-sm font-medium break-words">{item.title}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <Badge variant="secondary">{MEAL_PREP_KIND_LABELS[item.kind]}</Badge>
                      {item.dueDate !== date || item.time ? (
                        <span>
                          {[item.dueDate !== date ? formatMealDate(item.dueDate) : "", item.time ? formatMealTime(item.time) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      ) : null}
                      {item.calendarEventId ? (
                        <span className="inline-flex items-center gap-1">
                          <CalendarCheck className="size-3.5" aria-hidden />
                          On calendar
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0">
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${item.title}`} onClick={() => setEditing(item.id)}>
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remove ${item.title}`}
                        disabled={busy}
                        onClick={() => void run(() => deleteItem.mutateAsync(item.id), "Could not remove this item")}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </div>
                {canManage && item.time && !item.calendarEventId && destinations[0] ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="self-start"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          updateItem.mutateAsync({
                            itemId: item.id,
                            input: {
                              date: item.date,
                              kind: item.kind,
                              title: item.title,
                              dueDate: item.dueDate,
                              time: item.time,
                              timeZone: item.timeZone,
                              addToCalendar: true,
                              destination: destinations[0],
                            },
                          }),
                        "Could not add this to the calendar",
                      )
                    }
                  >
                    Add to calendar
                  </Button>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing === "new" ? form(null) : null}
      {canManage && !editing && !integration.isLoading && destinations.length === 0 && items.some((item) => item.time && !item.calendarEventId) ? (
        <ConnectCalendarLink />
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
