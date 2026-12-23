export function normalizeEmail(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const email = value.trim().toLowerCase();
  return email.length > 0 ? email : null;
}
