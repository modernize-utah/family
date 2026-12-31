"use client";

import { SignInError } from "@family/mobile-auth";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  completeShellSignIn,
  inNativeShell,
  onShellCallback,
  openShellExternal,
  shareShellFile,
  shellPush,
  shellSignInAvailable,
  startShellSignIn,
} from "@/lib/native-shell";

const ERROR_EVENT = "family:shell-sign-in-error";
const noop = () => () => undefined;

export const useNativeShell = () => useSyncExternalStore(noop, inNativeShell, () => false);

const messageOf = (error: unknown) =>
  error instanceof SignInError ? (error.cancelled ? null : error.message) : "Sign-in could not start. Try again.";

/** Connects the website to the wrapper app. Does nothing in a browser. */
export function NativeShell() {
  useEffect(() => {
    if (!inNativeShell()) {
      return;
    }
    const stopAuth = onShellCallback((url) => {
      completeShellSignIn(url).catch((error) => window.dispatchEvent(new CustomEvent(ERROR_EVENT, { detail: messageOf(error) })));
    });
    const stopPush = shellPush.onOpen((url) => window.location.assign(url));
    // Web views cannot download private files, so hand them to the share sheet.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || event.defaultPrevented) {
        return;
      }
      const url = new URL(link.href, window.location.href);
      const file = link.hasAttribute("download") || (link.target === "_blank" && url.pathname.startsWith("/api/"));
      if (!file || url.origin !== window.location.origin) {
        return;
      }
      event.preventDefault();
      const name = link.download || link.querySelector("img")?.alt || link.textContent?.trim() || "download";
      shareShellFile(url.href, name).catch(() => window.alert("The file could not be opened. Try again."));
    };
    document.addEventListener("click", onClick);
    return () => {
      stopAuth();
      stopPush();
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}

export function NativeSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const available = useSyncExternalStore(noop, shellSignInAvailable, () => true);

  useEffect(() => {
    const onError = (event: Event) => setError((event as CustomEvent<string | null>).detail);
    window.addEventListener(ERROR_EVENT, onError);
    return () => window.removeEventListener(ERROR_EVENT, onError);
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await startShellSignIn();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button className="w-full" disabled={busy || !available} onClick={() => void start()}>
        Sign in
      </Button>
      {error || !available ? (
        <p role="alert" className="text-sm text-destructive">
          {error ?? "Sign-in is unavailable. Close and reopen the app."}
        </p>
      ) : null}
    </>
  );
}

export function ConnectOnWebsite() {
  return (
    <p className="text-sm text-muted-foreground">
      To connect this, sign in at{" "}
      <button type="button" className="underline" onClick={() => void openShellExternal("/settings/integrations")}>
        {window.location.host}
      </button>{" "}
      in your web browser.
    </p>
  );
}
