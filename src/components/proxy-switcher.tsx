"use client";

import { FormEvent, useState } from "react";
import { householdName } from "@/lib/person-name";
import { useRouter } from "next/navigation";
import { HiOutlineChevronDown } from "react-icons/hi2";
import { PersonAvatar } from "@/components/person-avatar";
import { Button } from "@/components/ui/button";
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
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useMe } from "@/hooks/use-me";
import { useStartProxy, useStopProxy } from "@/hooks/use-proxy";
import type { ProxyTarget } from "@/server/family/proxy";

function MemberAvatar({ name, image, color }: { name: string; image?: string | null; color?: string | null }) {
  return <PersonAvatar name={name} image={image} color={color} className="size-7 text-xs" aria-hidden />;
}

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

  if (!acting && targets.length === 0) {
    return null;
  }

  function resetChallenge() {
    setPendingTarget(null);
    setPincode("");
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
      await start.mutateAsync({ personId: pendingTarget.personId, pincode });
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
            className="inline-flex h-9 max-w-44 items-center gap-1 rounded-md border border-border px-2 text-sm hover:bg-muted dark:border-input dark:bg-card dark:hover:bg-muted"
            aria-label="Switch Member"
          >
            <span className="truncate">{acting ? householdName(acting) : "Switch Member"}</span>
            <HiOutlineChevronDown className="size-4 shrink-0" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Switch to a family member</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={() => void switchBack()}
            disabled={!acting || stop.isPending}
            textValue="Yourself"
          >
            <MemberAvatar name={proxy?.self?.displayName ?? "Yourself"} image={proxy?.self?.image} color={proxy?.self?.profileColor} />
            Yourself
          </DropdownMenuItem>
          {targets.length > 0 ? <DropdownMenuSeparator /> : null}
          {targets.map((target) => (
            <DropdownMenuItem
              key={target.personId}
              onSelect={() => setPendingTarget(target)}
              disabled={start.isPending || acting?.id === target.personId}
              textValue={target.displayName}
            >
              <MemberAvatar name={target.displayName} image={target.image} color={target.profileColor} />
              <span className="flex-1 truncate">{target.displayName}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal
        open={Boolean(pendingTarget)}
        onOpenChange={(open) => {
          if (!open) {
            resetChallenge();
          }
        }}
        size="Small"
        onSubmit={confirmSwitch}
        header={
          <ModalHeader
            title="Switch Member"
            description={`Enter ${pendingTarget?.displayName ?? "this member"}'s pincode. After switching, you can do everything they can do when signed in.`}
          />
        }
        content={
          <ModalContent>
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
                required
              />
            </div>
            {start.isError ? <p className="text-sm text-destructive">{start.error.message}</p> : null}
          </ModalContent>
        }
        footer={
          <ModalFooter>
            <Button type="submit" disabled={start.isPending || pincode.length !== 6}>
              Switch
            </Button>
          </ModalFooter>
        }
      />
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
  const name = householdName(acting, "this member");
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
