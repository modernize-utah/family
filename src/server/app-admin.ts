export function appAdminEmails(): string[] {
  return (process.env.APP_ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function isAppAdminEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }
  return appAdminEmails().includes(email.trim().toLowerCase());
}
