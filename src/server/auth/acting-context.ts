import { AsyncLocalStorage } from "node:async_hooks";
import type { Actor } from "@/server/auth/actor";

export type ActingContext = {
  signedInUserId: string;
  actingPersonId: string | null;
  actingUserId: string | null;
};

const store = new AsyncLocalStorage<ActingContext>();

export function actingContextFromActor(actor: Actor): ActingContext | null {
  const signedIn = actor.signedInUserId ?? actor.userId;
  if (!signedIn) {
    return null;
  }
  return {
    signedInUserId: signedIn,
    actingPersonId: actor.actingPersonId ?? null,
    actingUserId: actor.actingPersonId ? (actor.actingUserId ?? null) : null,
  };
}

export function runWithActingContext<T>(actor: Actor, run: () => T): T {
  const context = actingContextFromActor(actor);
  if (!context) {
    return run();
  }
  return store.run(context, run);
}

export function currentActingContext(): ActingContext | null {
  return store.getStore() ?? null;
}

export function actingPersonId(): string | null {
  return store.getStore()?.actingPersonId ?? null;
}

/** Runs background work detached from the request's acting context. */
export function runOutsideActingContext<T>(run: () => T): T {
  return store.exit(run);
}

export function runWithoutActingPerson<T>(run: () => T): T {
  const current = store.getStore();
  if (!current) {
    return run();
  }
  return store.run({ ...current, actingPersonId: null, actingUserId: null }, run);
}
