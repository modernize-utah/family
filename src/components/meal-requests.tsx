"use client";

import { FormEvent, useState } from "react";
import { mealErrorMessage, mealSelectClass } from "@/components/meal-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCloseMealRequest, useCreateMealRequest } from "@/hooks/use-meals";
import { formatMealDate, MEAL_REQUEST_NOTE_MAX_LENGTH } from "@/lib/meal-rules";
import { householdName } from "@/lib/person-name";
import type { FamilyMember } from "@/server/family/types";
import type { MealSuggestionRequest } from "@/server/meals/types";

export function mealRequestSummary(request: MealSuggestionRequest) {
  const from = request.requestedByName || "A family member";
  return request.date
    ? `${from} asked you for a dinner suggestion for ${formatMealDate(request.date)}`
    : `${from} asked you for a dinner suggestion`;
}

export function MealRequestDialog({
  familyId,
  members,
  viewerPersonId,
  initialDate,
  onClose,
}: {
  familyId: string;
  members: FamilyMember[];
  viewerPersonId: string;
  initialDate: string;
  onClose: () => void;
}) {
  const createRequest = useCreateMealRequest(familyId);
  const [personId, setPersonId] = useState("");
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const choices = members.filter((member) => member.personId !== viewerPersonId && member.person.living !== false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await createRequest.mutateAsync({ personId, date: date || null, note });
      onClose();
    } catch (caught) {
      setError(mealErrorMessage(caught, "Could not send this request"));
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request a suggestion</DialogTitle>
          <DialogDescription>Ask a family member to suggest a dinner.</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="meal-request-member">Family member</Label>
            <select
              id="meal-request-member"
              className={mealSelectClass}
              value={personId}
              onChange={(event) => setPersonId(event.target.value)}
              required
            >
              <option value="">Choose a member</option>
              {choices.map((member) => (
                <option key={member.personId} value={member.personId}>
                  {householdName(member.person)}
                </option>
              ))}
            </select>
            {choices.length === 0 ? (
              <p className="text-sm text-muted-foreground">Add another family member to request a suggestion.</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="meal-request-date">Day (optional)</Label>
            <Input id="meal-request-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="meal-request-note">Note (optional)</Label>
            <Textarea
              id="meal-request-note"
              value={note}
              maxLength={MEAL_REQUEST_NOTE_MAX_LENGTH}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={!personId || createRequest.isPending}>
              Send request
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MealRequestCard({
  request,
  viewerPersonId,
  canManage,
  onRespond,
}: {
  request: MealSuggestionRequest;
  viewerPersonId: string;
  canManage: boolean;
  onRespond: (request: MealSuggestionRequest) => void;
}) {
  const closeRequest = useCloseMealRequest();
  const mine = request.requestedOfPersonId === viewerPersonId;
  const close = (action: "decline" | "cancel") =>
    closeRequest.mutate({ familyId: request.familyId, requestId: request.id, action });

  return (
    <Card size="sm" className="shrink-0">
      <CardContent className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium">
              {mine
                ? mealRequestSummary(request)
                : `Asked ${request.requestedOfName || "a family member"} for a suggestion${
                    request.date ? ` for ${formatMealDate(request.date)}` : ""
                  }`}
            </p>
            {request.note ? <p className="break-words whitespace-pre-wrap text-muted-foreground">{request.note}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {mine ? (
              <>
                <Button type="button" size="sm" onClick={() => onRespond(request)}>
                  Suggest a meal
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={closeRequest.isPending} onClick={() => close("decline")}>
                  Decline
                </Button>
              </>
            ) : canManage ? (
              <Button type="button" size="sm" variant="outline" disabled={closeRequest.isPending} onClick={() => close("cancel")}>
                Cancel request
              </Button>
            ) : null}
          </div>
        </div>
        {closeRequest.isError ? (
          <p className="text-destructive" role="alert">
            {closeRequest.error.message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
