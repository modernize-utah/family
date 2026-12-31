/** Sign-in callbacks belong to the auth session, so the router ignores them. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  return path.includes("auth/callback") ? (initial ? "/" : null) : path;
}
