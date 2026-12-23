"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { signInWithMuAuth } from "@/server/auth/actions";

export function AutoStartMuAuth({ redirectTo }: { redirectTo: string }) {
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    formRef.current?.requestSubmit();
  }, []);

  return (
    <form ref={formRef} action={signInWithMuAuth}>
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <Button type="submit" className="w-full">
        Continue with Modernize Utah
      </Button>
    </form>
  );
}
