"use client";

import { useRouter } from "next/navigation";
import { HiOutlineChevronDown } from "react-icons/hi2";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMe } from "@/hooks/use-me";
import { useStartProxy, useStopProxy } from "@/hooks/use-proxy";

export function ProxySwitcher() {
  const me = useMe();
  const router = useRouter();
  const start = useStartProxy();
  const stop = useStopProxy();
  const proxy = me.data?.proxy;
  const targets = proxy?.targets ?? [];
  const acting = proxy?.active ? proxy.actingPerson : null;

  if (!acting && targets.length === 0) {
    return null;
  }

  async function actAs(personId: string | null) {
    if (personId) {
      await start.mutateAsync(personId);
    } else {
      await stop.mutateAsync();
    }
    router.push("/home");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-9 max-w-44 items-center gap-1 rounded-md border border-border px-2 text-sm hover:bg-muted"
          aria-label="Act as a child"
        >
          <span className="truncate">{acting ? acting.displayName || acting.givenName : "Act as"}</span>
          <HiOutlineChevronDown className="size-4 shrink-0" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>See what they see</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void actAs(null)} disabled={!acting || stop.isPending}>
          Yourself
        </DropdownMenuItem>
        {targets.length > 0 ? <DropdownMenuSeparator /> : null}
        {targets.map((target) => (
          <DropdownMenuItem
            key={target.personId}
            onSelect={() => void actAs(target.personId)}
            disabled={start.isPending || acting?.id === target.personId}
          >
            <span className="flex-1 truncate">{target.displayName}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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
  const name = acting.displayName || acting.givenName || "this child";
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm">
      <p>
        Acting as {name}. You are seeing what they see.
      </p>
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
        Stop
      </button>
    </div>
  );
}
