"use client";

import { FormEvent, useState } from "react";
import { mealErrorMessage, mealSelectClass } from "@/components/meal-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { useCloseMealRequest, useCreateMealRequest } from "@/hooks/use-meals";
import { formatMealDate, MEAL_REQUEST_NOTE_MAX_LENGTH, mealRequestSummary } from "@/lib/meal-rules";
import { memberDropdownLabel } from "@/lib/person-name";
import type { FamilyMember } from "@/server/family/types";
import type { MealSuggestionRequest } from "@/server/meals/types";

export { mealRequestSummary };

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
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      onSubmit={onSubmit}
      header={<ModalHeader title="Request a suggestion" description="Ask a family member to suggest a dinner." />}
      content={
        <ModalContent>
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
                  {memberDropdownLabel(member.person)}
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
        </ModalContent>
      }
      footer={
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!personId || createRequest.isPending}>
            Send request
          </Button>
        </ModalFooter>
      }
    />
  );
}

export function MealRequestCard({
  request,
  viewerPersonId,
  canManage,
  onRespond,
  compact = false,
}: {
  request: MealSuggestionRequest;
  viewerPersonId: string;
  canManage: boolean;
  onRespond: (request: MealSuggestionRequest) => void;
  compact?: boolean;
}) {
  const closeRequest = useCloseMealRequest();
  const mine = request.requestedOfPersonId === viewerPersonId;
  const close = (action: "decline" | "cancel") =>
    closeRequest.mutate({ familyId: request.familyId, requestId: request.id, action });

  return (
    <Card size="sm" className={compact ? "shrink-0 rounded-md bg-muted/50 py-2 ring-0" : "shrink-0"}>
      <CardContent className={`flex flex-col gap-2 ${compact ? "px-2.5" : ""}`}>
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
