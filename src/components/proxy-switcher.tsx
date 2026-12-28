"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { HiOutlineChevronDown } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMe } from "@/hooks/use-me";
import { useStartProxy, useStopProxy } from "@/hooks/use-proxy";
import type { ProxyTarget } from "@/server/family/proxy";

export function ProxySwitcher() {
  const me = useMe();
  const router = useRouter();
  const start = useStartProxy();
  const stop = useStopProxy();
  const proxy = me.data?.proxy;
  const targets = proxy?.targets ?? [];
  const acting = proxy?.active ? proxy.actingPerson : null;
  const [pendingTarget, setPendingTarget] = useState<ProxyTarget | null>(null);
  const [pincode, setPincode] = useState("");
  const [password, setPassword] = useState("");

  if (!acting && targets.length === 0) {
    return null;
  }

  function resetChallenge() {
    setPendingTarget(null);
    setPincode("");
    setPassword("");
    start.reset();
  }

  async function switchBack() {
    await stop.mutateAsync();
    router.push("/home");
    router.refresh();
  }

  async function confirmSwitch(event: FormEvent) {
    event.preventDefault();
    if (!pendingTarget) {
      return;
    }
    try {
      await start.mutateAsync(pincode ? { personId: pendingTarget.personId, pincode } : { personId: pendingTarget.personId, password });
    } catch {
      return;
    }
    resetChallenge();
    router.push("/home");
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="inline-flex h-9 max-w-44 items-center gap-1 rounded-md border border-border px-2 text-sm hover:bg-muted"
            aria-label="Switch Member"
          >
            <span className="truncate">{acting ? acting.displayName || acting.givenName : "Switch Member"}</span>
            <HiOutlineChevronDown className="size-4 shrink-0" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Switch to a family member</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => void switchBack()} disabled={!acting || stop.isPending}>
            Yourself
          </DropdownMenuItem>
          {targets.length > 0 ? <DropdownMenuSeparator /> : null}
          {targets.map((target) => (
            <DropdownMenuItem
              key={target.personId}
              onSelect={() => setPendingTarget(target)}
              disabled={start.isPending || acting?.id === target.personId}
            >
              <span className="flex-1 truncate">{target.displayName}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={Boolean(pendingTarget)}
        onOpenChange={(open) => {
          if (!open) {
            resetChallenge();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Switch Member</DialogTitle>
            <DialogDescription>
              Enter {pendingTarget?.displayName ?? "this member"}&apos;s pincode or password. After switching, you can do
              everything they can do when signed in.
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-3" onSubmit={confirmSwitch}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="switchPincode">Pincode</Label>
              <Input
                id="switchPincode"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={pincode}
                onChange={(event) => setPincode(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="switchPassword">Password</Label>
              <Input
                id="switchPassword"
                type="password"
                autoComplete="current-password"
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {start.isError ? <p className="text-sm text-destructive">{start.error.message}</p> : null}
            <Button
              type="submit"
              disabled={start.isPending || (!pincode && (password.length < 12 || password.length > 128))}
            >
              Switch
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ProxyBanner() {
  const me = useMe();
  const router = useRouter();
  const stop = useStopProxy();
  const acting = me.data?.proxy?.active ? me.data.proxy.actingPerson : null;
  if (!acting) {
    return null;
  }
  const name = acting.displayName || acting.givenName || "this member";
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm">
      <p>Switched to {name}. You can use the app as they would when signed in.</p>
      <button
        type="button"
        className="shrink-0 font-medium underline-offset-2 hover:underline"
        onClick={() => {
          void stop.mutateAsync().then(() => {
            router.push("/home");
            router.refresh();
          });
        }}
      >
        Switch back
      </button>
    </div>
  );
}
