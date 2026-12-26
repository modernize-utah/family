"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UnlockDialog } from "@/components/unlock-dialog";
import { BUILTIN_FIELD_KEYS, VISIBILITIES, type BuiltinFieldKey, type Visibility } from "@/server/privacy/constants";
import {
  useCreateField,
  useDeleteField,
  useOwnFields,
  useSaveVisibility,
  useUpdateField,
} from "@/hooks/use-fields";

const BUILTIN_LABELS: Record<BuiltinFieldKey, string> = {
  givenName: "Given name",
  middleName: "Middle name",
  familyName: "Family name",
  preferredName: "Preferred name",
  displayName: "Display name",
  bio: "Bio",
  birthDate: "Birth date",
  sex: "Gender",
  phone: "Phone",
  altEmail: "Alternate email",
  email: "Email",
  image: "Photo",
  username: "Username",
  families: "Families",
  relationships: "Relationships",
};

function VisibilitySelect({
  id,
  value,
  onChange,
  secret,
}: {
  id: string;
  value: string;
  onChange: (value: Visibility) => void;
  secret?: boolean;
}) {
  return (
    <select
      id={id}
      className="h-9 rounded-md border bg-background px-2 text-sm"
      value={value}
      onChange={(event) => onChange(event.target.value as Visibility)}
    >
      {VISIBILITIES.filter((visibility) => !(secret && visibility === "public")).map((visibility) => (
        <option key={visibility} value={visibility}>
          {visibility}
        </option>
      ))}
    </select>
  );
}

export function CustomFieldsPanel() {
  const fields = useOwnFields();
  const saveVisibility = useSaveVisibility();
  const createField = useCreateField();
  const updateField = useUpdateField();
  const deleteField = useDeleteField();
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [valueKind, setValueKind] = useState("short");
  const [visibility, setVisibility] = useState<Visibility>("immediate");
  const [secret, setSecret] = useState(false);
  const [showUnlock, setShowUnlock] = useState(false);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    await createField.mutateAsync({ label, value, valueKind, visibility, secret });
    setLabel("");
    setValue("");
    setSecret(false);
  }

  if (fields.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading custom fields…</p>;
  }
  if (fields.isError || !fields.data) {
    return <p className="text-sm text-destructive">Custom fields could not be loaded.</p>;
  }

  const visibilities = fields.data.visibilities;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Field visibility</CardTitle>
          <CardDescription>Choose who can see each built-in profile field. Display name stays public by default.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {visibilities
            ? BUILTIN_FIELD_KEYS.map((key) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <Label htmlFor={`vis-${key}`}>{BUILTIN_LABELS[key]}</Label>
                  <VisibilitySelect
                    id={`vis-${key}`}
                    value={visibilities[key]}
                    onChange={(next) => saveVisibility.mutate({ [key]: next })}
                  />
                </div>
              ))
            : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Custom fields</CardTitle>
          <CardDescription>
            Public fields appear on your public profile at <code>/p/{fields.data.person.slug}</code>. Secret fields stay
            hidden until you unlock them.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {fields.data.customFields.map((field) => (
            <div key={field.id} className="flex flex-col gap-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{field.label}</p>
                <p className="text-xs text-muted-foreground">
                  {field.visibility}
                  {field.secret ? " · secret" : ""}
                  {field.inherited ? " · inherited" : ""}
                </p>
              </div>
              {field.secret && field.locked ? (
                <div className="flex items-center gap-2">
                  <Input value="••••••••" readOnly />
                  <Button type="button" variant="outline" onClick={() => setShowUnlock(true)}>
                    Show
                  </Button>
                </div>
              ) : field.valueKind === "long" ? (
                <Textarea
                  defaultValue={field.value ?? ""}
                  onBlur={(event) => updateField.mutate({ id: field.id, value: event.target.value })}
                />
              ) : (
                <Input
                  defaultValue={field.value ?? ""}
                  onBlur={(event) => updateField.mutate({ id: field.id, value: event.target.value })}
                />
              )}
              {!field.inherited ? (
                <div className="flex flex-wrap items-center gap-2">
                  <VisibilitySelect
                    id={`field-vis-${field.id}`}
                    value={field.visibility}
                    secret={field.secret}
                    onChange={(next) => updateField.mutate({ id: field.id, visibility: next })}
                  />
                  <Button type="button" variant="outline" onClick={() => deleteField.mutate(field.id)}>
                    Delete
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
          {showUnlock ? <UnlockDialog onUnlocked={() => setShowUnlock(false)} /> : null}
          <form className="flex flex-col gap-3" onSubmit={onCreate}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="newFieldLabel">Label</Label>
              <Input id="newFieldLabel" value={label} onChange={(event) => setLabel(event.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="newFieldValue">Value</Label>
              {valueKind === "long" ? (
                <Textarea id="newFieldValue" value={value} onChange={(event) => setValue(event.target.value)} />
              ) : (
                <Input id="newFieldValue" value={value} onChange={(event) => setValue(event.target.value)} />
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={valueKind}
                onChange={(event) => setValueKind(event.target.value)}
              >
                <option value="short">Short text</option>
                <option value="long">Long text</option>
              </select>
              <VisibilitySelect id="newFieldVisibility" value={visibility} secret={secret} onChange={setVisibility} />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={secret}
                  onChange={(event) => {
                    setSecret(event.target.checked);
                    if (event.target.checked && visibility === "public") {
                      setVisibility("private");
                    }
                  }}
                />
                Secret
              </label>
            </div>
            {createField.isError ? <p className="text-sm text-destructive">{createField.error.message}</p> : null}
            <Button type="submit" disabled={createField.isPending}>
              Add field
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
