export const ACTING_PERSON_COOKIE = "family.acting_person";

const PERSON_ID = /^[A-Za-z0-9_-]{8,128}$/;

export function isPersonId(value: string): boolean {
  return PERSON_ID.test(value);
}

export function readActingPersonIdFromCookieHeader(header: string | null | undefined): string | null {
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName !== ACTING_PERSON_COOKIE) {
      continue;
    }
    const value = decodeURIComponent(rest.join("=").trim());
    return isPersonId(value) ? value : null;
  }
  return null;
}

export function actingPersonCookie(personId: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  if (!personId) {
    return `${ACTING_PERSON_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `${ACTING_PERSON_COOKIE}=${encodeURIComponent(personId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`;
}
