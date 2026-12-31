"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { AddressFields, BLANK_ADDRESS, ErrorText, errorText, Field } from "@/components/contacts/fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { CONTACT_NAME_MAX, CONTACT_PHONE_MAX } from "@/lib/contacts/types";
import { CONTACT_NOTES_MAX, CONTACT_RELATIONSHIP_MAX } from "@/lib/emergency-contacts";

const EMPTY = { givenName: "", familyName: "", preferredName: "", email: "", phone: "", birthDate: "", relationship: "", notes: "", website: "" };

export function ContactForm({ token }: { token: string }) {
  const path = `/api/contact-form/${encodeURIComponent(token)}`;
  const form = useQuery({
    queryKey: ["contact-form", token],
    queryFn: async () => {
      const response = await fetch(path, { credentials: "omit", cache: "no-store" });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Could not load");
      return (await response.json()) as { familyName: string };
    },
    retry: 1,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const [values, setValues] = useState(EMPTY);
  const [address, setAddress] = useState(BLANK_ADDRESS);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const bind = (key: keyof typeof EMPTY) => ({ value: values[key], onValue: (v: string) => setValues((old) => ({ ...old, [key]: v })) });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(path, { method: "POST", credentials: "omit", body: JSON.stringify({ ...values, addresses: [address] }) });
      setDone(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  if (form.isLoading) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  return (
    <main id="main" className="mx-auto flex w-full max-w-xl flex-col gap-5 p-6">
      {form.isError ? (
        <>
          <h1 className="text-xl font-semibold">This form could not be loaded</h1>
          <Button type="button" className="w-fit" onClick={() => void form.refetch()}>
            Try again
          </Button>
        </>
      ) : !form.data ? (
        <>
          <h1 className="text-xl font-semibold">This form is closed</h1>
          <p className="text-sm text-muted-foreground">The link may have expired. Ask the person who sent it for a new one.</p>
        </>
      ) : done ? (
        <div role="status" className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">Thanks, your details were sent</h1>
          <p className="text-sm text-muted-foreground">{form.data.familyName} will review them before adding you.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold">Share your details with {form.data.familyName}</h1>
            <p className="text-sm text-muted-foreground">
              Only your first name and one way to reach you are required. The people who manage this family will review what you send. See the{" "}
              <Link href="/privacy" className="underline">
                privacy policy
              </Link>
              .
            </p>
          </div>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First name" required autoComplete="given-name" maxLength={CONTACT_NAME_MAX} {...bind("givenName")} />
              <Field label="Last name" autoComplete="family-name" maxLength={CONTACT_NAME_MAX} {...bind("familyName")} />
              <Field label="Preferred name" autoComplete="nickname" maxLength={CONTACT_NAME_MAX} {...bind("preferredName")} />
              <Field label="How you're related" placeholder="Cousin" maxLength={CONTACT_RELATIONSHIP_MAX} {...bind("relationship")} />
              <Field label="Email" type="email" autoComplete="email" maxLength={254} {...bind("email")} />
              <Field label="Phone" type="tel" autoComplete="tel" maxLength={CONTACT_PHONE_MAX} {...bind("phone")} />
              <Field label="Birth date" type="date" autoComplete="bday" {...bind("birthDate")} />
            </div>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-sm font-semibold">Address (optional)</legend>
              <AddressFields value={address} onChange={setAddress} withLabel={false} />
            </fieldset>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="contact-notes">Note</Label>
              <Textarea id="contact-notes" maxLength={CONTACT_NOTES_MAX} value={values.notes} onChange={(e) => bind("notes").onValue(e.target.value)} />
            </div>
            <div aria-hidden className="absolute -left-[9999px]">
              <label>
                Website
                <input name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => bind("website").onValue(e.target.value)} />
              </label>
            </div>
            <ErrorText>{error}</ErrorText>
            <Button type="submit" size="lg" className="w-fit" disabled={busy}>
              {busy ? "Sending…" : "Send details"}
            </Button>
          </form>
        </>
      )}
    </main>
  );
}
