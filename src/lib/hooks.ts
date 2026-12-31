import { createHooks } from "@family/core/hooks";
import { api } from "@/lib/api";

/** Shared hooks bound to the web client. The wrapper keeps test mocks of `api` working. */
export const hooks = createHooks((path, init) => api(path, init));
