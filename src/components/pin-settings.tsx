"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePincodeStatus, useSetPincode } from "@/hooks/use-fields";

export function PinSettings() {
  const status = usePincodeStatus();
  const setPincode = useSetPincode();
  const [pincode, setPincodeValue] = useState("");
  const [currentPincode, setCurrentPincode] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await setPincode.mutateAsync({ pincode, currentPincode: currentPincode || undefined });
    setPincodeValue("");
    setCurrentPincode("");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pincode</CardTitle>
        <CardDescription>
          Set a 6-digit pincode for secret fields and switching members. You can also use the Modernize Utah password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          {status.data?.hasPincode ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="currentPincode">Current pincode</Label>
              <Input
                id="currentPincode"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={currentPincode}
                onChange={(event) => setCurrentPincode(event.target.value)}
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newPincode">{status.data?.hasPincode ? "New pincode" : "Pincode"}</Label>
            <Input
              id="newPincode"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pincode}
              onChange={(event) => setPincodeValue(event.target.value)}
              required
            />
          </div>
          {setPincode.isError ? <p className="text-sm text-destructive">{setPincode.error.message}</p> : null}
          {setPincode.isSuccess ? <p className="text-sm text-muted-foreground">Pincode saved.</p> : null}
          <Button type="submit" disabled={setPincode.isPending}>
            Save pincode
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
