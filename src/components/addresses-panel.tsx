"use client";

import { FormEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeleteAddress, useOwnAddresses, usePersonAddresses, useSaveAddress } from "@/hooks/use-contacts";
import { ADDRESS_LABELS, formatAddress, type Address, type AddressInput } from "@/lib/addresses";

function emptyDraft(): AddressInput {
  return {
    label: "Home",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postalCode: "",
    country: "United States",
    isPrimary: false,
  };
}

function draftFrom(address: Address): AddressInput {
  return {
    label: address.label,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    region: address.region,
    postalCode: address.postalCode,
    country: address.country,
    isPrimary: address.isPrimary,
  };
}

export function AddressesPanel({
  familyId,
  personId,
  canEdit,
  title = "Addresses",
}: {
  familyId?: string;
  personId?: string;
  canEdit: boolean;
  title?: string;
}) {
  const own = useOwnAddresses();
  const member = usePersonAddresses(familyId ?? "", personId ?? "");
  const query = familyId && personId ? member : own;
  const save = useSaveAddress({ familyId, personId });
  const remove = useDeleteAddress({ familyId, personId });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<AddressInput>(emptyDraft);
  const [error, setError] = useState("");

  if (query.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading addresses…</p>;
  }
  if (query.isError || !query.data) {
    return <p className="text-sm text-destructive">Addresses could not be loaded.</p>;
  }

  function startAdd() {
    setAdding(true);
    setEditingId(null);
    setDraft({ ...emptyDraft(), isPrimary: query.data?.length === 0 });
    setError("");
  }

  function startEdit(address: Address) {
    setAdding(false);
    setEditingId(address.id);
    setDraft(draftFrom(address));
    setError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await save.mutateAsync({ id: editingId, draft });
      setAdding(false);
      setEditingId(null);
      setDraft(emptyDraft());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The address could not be saved");
    }
  }

  const showForm = canEdit && (adding || editingId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          Each address has a label. One address is the primary address.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {query.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No addresses yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {query.data.map((address) => (
              <li key={address.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{address.label}</p>
                  {address.isPrimary ? <Badge variant="secondary">Primary</Badge> : null}
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{formatAddress(address)}</p>
                {canEdit ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button type="button" variant="secondary" onClick={() => startEdit(address)}>
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(address.id)}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit && !showForm ? (
          <Button type="button" onClick={startAdd}>
            Add address
          </Button>
        ) : null}
        {showForm ? (
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="addressLabel">Label</Label>
                <Input
                  id="addressLabel"
                  list="address-labels"
                  value={draft.label ?? ""}
                  onChange={(event) => setDraft((current) => ({ ...current, label: event.target.value }))}
                  required
                />
                <datalist id="address-labels">
                  {ADDRESS_LABELS.map((label) => (
                    <option key={label} value={label} />
                  ))}
                </datalist>
              </div>
              <label className="flex items-center gap-2 self-end text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(draft.isPrimary)}
                  onChange={(event) => setDraft((current) => ({ ...current, isPrimary: event.target.checked }))}
                />
                Primary address
              </label>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="addressLine1">Street address</Label>
              <Input
                id="addressLine1"
                value={draft.line1 ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, line1: event.target.value }))}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="addressLine2">Address line 2</Label>
              <Input
                id="addressLine2"
                value={draft.line2 ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, line2: event.target.value }))}
              />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="addressCity">City</Label>
                <Input
                  id="addressCity"
                  value={draft.city ?? ""}
                  onChange={(event) => setDraft((current) => ({ ...current, city: event.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="addressRegion">State or province</Label>
                <Input
                  id="addressRegion"
                  value={draft.region ?? ""}
                  onChange={(event) => setDraft((current) => ({ ...current, region: event.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="addressPostal">Postal code</Label>
                <Input
                  id="addressPostal"
                  value={draft.postalCode ?? ""}
                  onChange={(event) => setDraft((current) => ({ ...current, postalCode: event.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="addressCountry">Country</Label>
                <Input
                  id="addressCountry"
                  value={draft.country ?? ""}
                  onChange={(event) => setDraft((current) => ({ ...current, country: event.target.value }))}
                  required
                />
              </div>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={save.isPending}>
                Save address
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setAdding(false);
                  setEditingId(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
