"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useChildSignIn, useUpdateChildSignIn } from "@/hooks/use-fields";

function ChildSignInForm({ username }: { username: string }) {
  const update = useUpdateChildSignIn();
  const [nextUsername, setNextUsername] = useState(username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await update.mutateAsync({
      username: nextUsername,
      currentPassword,
      newPassword: newPassword || undefined,
    });
    setCurrentPassword("");
    setNewPassword("");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Child sign-in</CardTitle>
        <CardDescription>
          Change the username and password you use with a parent email to sign in.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="childUsername">Username</Label>
            <Input
              id="childUsername"
              autoComplete="username"
              minLength={3}
              maxLength={30}
              value={nextUsername}
              onChange={(event) => setNextUsername(event.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="currentChildPassword">Current password</Label>
            <Input
              id="currentChildPassword"
              type="password"
              autoComplete="current-password"
              minLength={12}
              maxLength={128}
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newChildPassword">New password</Label>
            <Input
              id="newChildPassword"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </div>
          {update.isError ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
          {update.isSuccess ? <p className="text-sm text-muted-foreground">Child sign-in saved.</p> : null}
          <Button type="submit" disabled={update.isPending || currentPassword.length < 12}>
            Save child sign-in
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function ChildSignInSettings() {
  const status = useChildSignIn();

  if (status.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading child sign-in.</p>;
  }
  if (status.isError) {
    return <p className="text-sm text-destructive">{status.error.message}</p>;
  }
  if (!status.data?.username) {
    return <p className="text-sm text-muted-foreground">This account does not use child sign-in.</p>;
  }
  return <ChildSignInForm key={status.data.username} username={status.data.username} />;
}
