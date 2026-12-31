import { createHmac, timingSafeEqual } from "node:crypto";
import { DRAFT_MAX_PEOPLE, type RawContact } from "@/lib/contacts/types";
import { appOrigin } from "@/server/auth/origin";
import { createPkcePair } from "@/server/tasks/google-oauth";
import { ValidationError } from "@/server/tenancy/errors";

export const CONTACT_PROVIDERS = ["google", "microsoft"] as const;
export type ContactProvider = (typeof CONTACT_PROVIDERS)[number];
export type ImportSection = "members" | "extensions";
export const isContactProvider = (value: string): value is ContactProvider => (CONTACT_PROVIDERS as readonly string[]).includes(value);

export const CONTACTS_OAUTH_COOKIE = "family.contacts_oauth";

const CONFIG = {
  google: {
    env: "GOOGLE",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/contacts.readonly",
    extra: { access_type: "online", prompt: "select_account" } as Record<string, string>,
  },
  microsoft: {
    env: "MICROSOFT",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "https://graph.microsoft.com/Contacts.Read",
    extra: { prompt: "select_account", response_mode: "query" } as Record<string, string>,
  },
};

const credentials = (provider: ContactProvider) => ({
  id: process.env[`${CONFIG[provider].env}_CLIENT_ID`]?.trim() ?? "",
  secret: process.env[`${CONFIG[provider].env}_CLIENT_SECRET`]?.trim() ?? "",
});

export function providerConfigured(provider: ContactProvider) {
  const { id, secret } = credentials(provider);
  return Boolean(id && secret);
}

export const providerCallbackUrl = (provider: ContactProvider) =>
  new URL(`/api/integrations/${provider}-contacts/callback`, appOrigin()).toString();

export type ContactsOAuthState = {
  provider: ContactProvider;
  state: string;
  verifier: string;
  userId: string;
  familyId: string;
  familySlug: string;
  section: ImportSection;
  exp: number;
};

function mac(body: string) {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET is required for contacts OAuth");
  return createHmac("sha256", secret).update(`contacts-oauth:${body}`).digest("base64url");
}

export function contactsOAuthCookie(value: string | null) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${CONTACTS_OAUTH_COOKIE}=${value ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? 600 : 0}${secure}`;
}

export function readContactsOAuthState(value: string | undefined): ContactsOAuthState | null {
  const [body, signature] = (value ?? "").split(".");
  if (!body || !signature) return null;
  const left = Buffer.from(signature);
  const right = Buffer.from(mac(body));
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ContactsOAuthState;
    return payload.exp * 1000 > Date.now() && isContactProvider(payload.provider) ? payload : null;
  } catch {
    return null;
  }
}

export function startContactsOAuth(input: Omit<ContactsOAuthState, "state" | "verifier" | "exp">) {
  if (!providerConfigured(input.provider)) throw new ValidationError("This contact source is not set up");
  const { state, verifier, challenge } = createPkcePair();
  const config = CONFIG[input.provider];
  const url = new URL(config.authorize);
  url.search = new URLSearchParams({
    client_id: credentials(input.provider).id,
    redirect_uri: providerCallbackUrl(input.provider),
    response_type: "code",
    scope: config.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...config.extra,
  }).toString();
  const body = Buffer.from(JSON.stringify({ ...input, state, verifier, exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
  return { url: url.toString(), cookie: contactsOAuthCookie(`${body}.${mac(body)}`) };
}

type Fetcher = typeof fetch;

async function getJson<T>(fetcher: Fetcher, url: string, init: RequestInit): Promise<T> {
  const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Contacts provider returned ${response.status}`);
  return (await response.json()) as T;
}

const pad = (n: number) => String(n).padStart(2, "0");

type GMeta = { metadata?: { primary?: boolean } };
type GValue = GMeta & { value?: string };
type GooglePerson = {
  names?: Array<GMeta & { displayName?: string; givenName?: string; middleName?: string; familyName?: string }>;
  nicknames?: GValue[];
  emailAddresses?: GValue[];
  phoneNumbers?: Array<GValue & { type?: string }>;
  addresses?: Array<{ type?: string; formattedType?: string; streetAddress?: string; extendedAddress?: string; city?: string; region?: string; postalCode?: string; country?: string }>;
  birthdays?: Array<{ date?: { year?: number; month?: number; day?: number } }>;
  genders?: GValue[];
  biographies?: GValue[];
  memberships?: Array<{ contactGroupMembership?: { contactGroupResourceName?: string } }>;
};

const primaryFirst = <T extends GMeta>(items: T[] = []) => [...items].sort((a, b) => Number(Boolean(b.metadata?.primary)) - Number(Boolean(a.metadata?.primary)));
const values = (items: GValue[] = []) => primaryFirst(items).map((i) => i.value ?? "");

export function fromGoogle(p: GooglePerson, groups: Map<string, string>): RawContact {
  const name = primaryFirst(p.names)[0];
  const date = p.birthdays?.find((b) => b.date?.year)?.date ?? p.birthdays?.find((b) => b.date)?.date;
  const phones = primaryFirst(p.phoneNumbers).filter((t) => !/fax|pager/i.test(t.type ?? ""));
  phones.sort((a, b) => Number(b.type === "mobile") - Number(a.type === "mobile"));
  return {
    fullName: name?.displayName,
    givenName: name?.givenName,
    middleName: name?.middleName,
    familyName: name?.familyName,
    preferredName: values(p.nicknames)[0],
    emails: values(p.emailAddresses),
    phones: phones.map((t) => t.value ?? ""),
    birthDate: date?.month && date.day ? `${date.year || "-"}-${pad(date.month)}-${pad(date.day)}` : "",
    sex: values(p.genders)[0],
    notes: values(p.biographies).join("\n"),
    groups: (p.memberships ?? []).flatMap((m) => groups.get(m.contactGroupMembership?.contactGroupResourceName ?? "") ?? []),
    addresses: (p.addresses ?? []).map((a) => ({
      label: a.formattedType || a.type,
      line1: a.streetAddress,
      line2: a.extendedAddress,
      city: a.city,
      region: a.region,
      postalCode: a.postalCode,
      country: a.country,
    })),
  };
}

async function googleContacts(fetcher: Fetcher, headers: HeadersInit): Promise<RawContact[]> {
  const base = "https://people.googleapis.com/v1";
  const groups = new Map<string, string>();
  const listed = await getJson<{ contactGroups?: Array<{ resourceName: string; name?: string; formattedName?: string; groupType?: string }> }>(
    fetcher,
    `${base}/contactGroups?pageSize=1000`,
    { headers },
  );
  for (const g of listed.contactGroups ?? []) {
    if (g.groupType === "USER_CONTACT_GROUP" || g.resourceName === "contactGroups/family" || g.resourceName === "contactGroups/starred") {
      groups.set(g.resourceName, g.formattedName || g.name || "");
    }
  }
  const contacts: RawContact[] = [];
  let pageToken = "";
  for (let page = 0; page < 10 && contacts.length < DRAFT_MAX_PEOPLE; page++) {
    const query = new URLSearchParams({
      pageSize: "1000",
      personFields: "names,nicknames,emailAddresses,phoneNumbers,addresses,birthdays,genders,biographies,memberships",
      sortOrder: "FIRST_NAME_ASCENDING",
      ...(pageToken ? { pageToken } : {}),
    });
    const result = await getJson<{ connections?: GooglePerson[]; nextPageToken?: string }>(fetcher, `${base}/people/me/connections?${query}`, { headers });
    contacts.push(...(result.connections ?? []).map((p) => fromGoogle(p, groups)));
    pageToken = result.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return contacts;
}

type MsAddress = { street?: string; city?: string; state?: string; postalCode?: string; countryOrRegion?: string } | null;
type MicrosoftContact = {
  displayName?: string;
  givenName?: string;
  middleName?: string;
  surname?: string;
  nickName?: string;
  emailAddresses?: Array<{ address?: string }>;
  mobilePhone?: string;
  homePhones?: string[];
  businessPhones?: string[];
  birthday?: string;
  categories?: string[];
  personalNotes?: string;
  homeAddress?: MsAddress;
  businessAddress?: MsAddress;
  otherAddress?: MsAddress;
};

const MS_FIELDS = "displayName,givenName,middleName,surname,nickName,emailAddresses,mobilePhone,homePhones,businessPhones,birthday,categories,personalNotes,homeAddress,businessAddress,otherAddress";

export function fromMicrosoft(c: MicrosoftContact): RawContact {
  const address = (label: string, a: MsAddress | undefined) =>
    a ? [{ label, line1: a.street, city: a.city, region: a.state, postalCode: a.postalCode, country: a.countryOrRegion }] : [];
  // Outlook stores birthdays without a year as 1604.
  const birthday = (c.birthday ?? "").slice(0, 10).replace(/^1604/, "-");
  return {
    fullName: c.displayName ?? "",
    givenName: c.givenName ?? "",
    middleName: c.middleName ?? "",
    familyName: c.surname ?? "",
    preferredName: c.nickName ?? "",
    emails: (c.emailAddresses ?? []).map((e) => e.address ?? ""),
    phones: [c.mobilePhone ?? "", ...(c.homePhones ?? []), ...(c.businessPhones ?? [])],
    birthDate: birthday,
    notes: c.personalNotes ?? "",
    groups: c.categories ?? [],
    addresses: [...address("Home", c.homeAddress), ...address("Work", c.businessAddress), ...address("Other", c.otherAddress)],
  };
}

async function microsoftContacts(fetcher: Fetcher, headers: HeadersInit): Promise<RawContact[]> {
  const contacts: RawContact[] = [];
  let url = `https://graph.microsoft.com/v1.0/me/contacts?$top=500&$select=${MS_FIELDS}`;
  for (let page = 0; url && page < 20 && contacts.length < DRAFT_MAX_PEOPLE; page++) {
    // The token must only ever go to Graph.
    if (new URL(url).origin !== "https://graph.microsoft.com") throw new Error("Unexpected contacts page");
    const result = await getJson<{ value?: MicrosoftContact[]; "@odata.nextLink"?: string }>(fetcher, url, { headers });
    contacts.push(...(result.value ?? []).map(fromMicrosoft));
    url = result["@odata.nextLink"] ?? "";
  }
  return contacts;
}

/** Exchanges the code and reads contacts once. The access token is never stored. */
export async function fetchProviderContacts(state: ContactsOAuthState, code: string, fetcher: Fetcher = fetch): Promise<RawContact[]> {
  const { id, secret } = credentials(state.provider);
  const config = CONFIG[state.provider];
  const token = await getJson<{ access_token?: string }>(fetcher, config.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: id,
      client_secret: secret,
      code,
      code_verifier: state.verifier,
      grant_type: "authorization_code",
      redirect_uri: providerCallbackUrl(state.provider),
      ...(state.provider === "microsoft" ? { scope: config.scope } : {}),
    }).toString(),
  });
  if (!token.access_token) throw new Error("Contacts provider returned no token");
  const headers = { Authorization: `Bearer ${token.access_token}`, Accept: "application/json" };
  return state.provider === "google" ? googleContacts(fetcher, headers) : microsoftContacts(fetcher, headers);
}
