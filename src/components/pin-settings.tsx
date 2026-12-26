"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePinStatus, useSetPin } from "@/hooks/use-fields";

export function PinSettings() {
  const status = usePinStatus();
  const setPin = useSetPin();
  const [pin, setPinValue] = useState("");
  const [currentPin, setCurrentPin] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await setPin.mutateAsync({ pin, currentPin: currentPin || undefined });
    setPinValue("");
    setCurrentPin("");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Secret unlock PIN</CardTitle>
        <CardDescription>
          Set a 6-digit PIN to reveal secret profile fields. You can also unlock with your Modernize Utah password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          {status.data?.hasPin ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="currentPin">Current PIN</Label>
              <Input
                id="currentPin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={currentPin}
                onChange={(event) => setCurrentPin(event.target.value)}
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newPin">{status.data?.hasPin ? "New PIN" : "PIN"}</Label>
            <Input
              id="newPin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(event) => setPinValue(event.target.value)}
              required
            />
          </div>
          {setPin.isError ? <p className="text-sm text-destructive">{setPin.error.message}</p> : null}
          {setPin.isSuccess ? <p className="text-sm text-muted-foreground">PIN saved.</p> : null}
          <Button type="submit" disabled={setPin.isPending}>
            Save PIN
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
