import {
  BookOpen,
  Briefcase,
  Car,
  Church,
  Drama,
  HeartPulse,
  Info,
  Landmark,
  Lock,
  Music,
  Palette,
  PawPrint,
  Pill,
  School,
  Shield,
  Star,
  Stethoscope,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { activeFields, INFO_CATEGORIES, INFO_CATEGORY_LABELS, type InfoDefinition, type InfoField, type InfoIcon } from "@/lib/member-info/dsl";
import type { InfoEntry, RevealedInfo } from "@/lib/member-info/types";
import { formatInfoValue, type InfoContact, type InfoValue } from "@/lib/member-info/values";
import { cn } from "@/lib/utils";

const ICONS: Record<InfoIcon, LucideIcon> = {
  info: Info,
  briefcase: Briefcase,
  school: School,
  trophy: Trophy,
  music: Music,
  shield: Shield,
  drama: Drama,
  stethoscope: Stethoscope,
  pill: Pill,
  landmark: Landmark,
  "book-open": BookOpen,
  "heart-pulse": HeartPulse,
  star: Star,
  users: Users,
  church: Church,
  car: Car,
  "paw-print": PawPrint,
  palette: Palette,
};

export function InfoTypeIcon({ icon, className }: { icon?: InfoIcon; className?: string }) {
  const Icon = ICONS[icon ?? "info"] ?? Info;
  return <Icon className={cn("size-5 shrink-0", className)} aria-hidden />;
}

export function groupByCategory<T>(items: T[], definitionOf: (item: T) => InfoDefinition) {
  return INFO_CATEGORIES.map((category) => ({
    category,
    label: INFO_CATEGORY_LABELS[category],
    items: items.filter((item) => definitionOf(item).category === category),
  })).filter((group) => group.items.length);
}

export function groupBySection(definition: InfoDefinition) {
  const fields = activeFields(definition);
  return [
    { key: "", label: "", fields: fields.filter((f) => !f.section) },
    ...(definition.sections ?? []).map((s) => ({ ...s, fields: fields.filter((f) => f.section === s.key) })),
  ].filter((group) => group.fields.length);
}

export function entrySummary(entry: InfoEntry): string {
  return activeFields(entry.definition)
    .filter((f) => f.summary)
    .map((f) => formatInfoValue(f, entry.values[f.key], entry.references))
    .filter(Boolean)
    .join(" · ");
}

const linkClass = "text-primary underline-offset-2 hover:underline break-words";
const tel = (phone: string) => `tel:${phone.replace(/[^0-9+]/g, "")}`;

function ContactView({ contact }: { contact: InfoContact }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5">
      {contact.name ? <span>{contact.name}</span> : null}
      {contact.phone ? <a className={linkClass} href={tel(contact.phone)}>{contact.phone}</a> : null}
      {contact.email ? <a className={linkClass} href={`mailto:${contact.email}`}>{contact.email}</a> : null}
    </span>
  );
}

function ValueView({ field, value, names }: { field: InfoField; value: InfoValue; names: Record<string, string> }) {
  const text = formatInfoValue(field, value, names);
  switch (field.type) {
    case "url":
      return <a className={linkClass} href={String(value)} target="_blank" rel="noopener noreferrer">{text}</a>;
    case "phone":
      return <a className={linkClass} href={tel(text)}>{text}</a>;
    case "email":
      return <a className={linkClass} href={`mailto:${text}`}>{text}</a>;
    case "address":
      return (
        <a className={linkClass} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          {text}
        </a>
      );
    case "contact":
      return <ContactView contact={value as InfoContact} />;
    default:
      return <span className="break-words whitespace-pre-wrap">{text}</span>;
  }
}

function Row({ label, secure, children }: { label: string; secure?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 text-sm sm:grid-cols-[11rem_1fr] sm:gap-3">
      <dt className="flex items-start gap-1 text-muted-foreground">
        {label}
        {secure ? <Lock className="mt-0.5 size-3.5 shrink-0" aria-label="Secure" /> : null}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

export function InfoDetails({ entry, revealed }: { entry: InfoEntry; revealed?: RevealedInfo | null }) {
  const common = entry.definition.commonFields ?? {};
  const image = revealed?.image ?? entry.imageUrl;
  const { contact } = entry;
  const hidden = <span className="text-muted-foreground" aria-label="Hidden">••••••••</span>;
  return (
    <div className="flex flex-col gap-4">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={common.image?.label ?? entry.name} className="max-h-72 w-fit max-w-full rounded-lg border object-contain" />
      ) : null}
      {entry.description ? <p className="text-sm whitespace-pre-wrap">{entry.description}</p> : null}
      {entry.website || contact.name || contact.phone || contact.email || (entry.imageSecure && !revealed) ? (
        <dl className="flex flex-col gap-2">
          {contact.name || contact.phone || contact.email ? (
            <Row label={common.contact?.label ?? "Main contact"}><ContactView contact={contact} /></Row>
          ) : null}
          {entry.website ? (
            <Row label={common.website?.label ?? "Website"}>
              <a className={linkClass} href={entry.website} target="_blank" rel="noopener noreferrer">{entry.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>
            </Row>
          ) : null}
          {entry.imageSecure && !revealed ? <Row label={common.image?.label ?? "Image"} secure>{hidden}</Row> : null}
        </dl>
      ) : null}
      {groupBySection(entry.definition).map((group) => {
        const fields = group.fields.filter((f) =>
          f.secure ? entry.secureFields.includes(f.key) : Boolean(formatInfoValue(f, entry.values[f.key], entry.references)),
        );
        if (!fields.length) return null;
        return (
          <div key={group.key} className="flex flex-col gap-2">
            {group.label ? <h4 className="text-sm font-semibold">{group.label}</h4> : null}
            <dl className="flex flex-col gap-2">
              {fields.map((f) => {
                const value = f.secure ? revealed?.values[f.key] : entry.values[f.key];
                return (
                  <Row key={f.key} label={f.label} secure={f.secure}>
                    {value === undefined ? hidden : <ValueView field={f} value={value} names={entry.references} />}
                  </Row>
                );
              })}
            </dl>
          </div>
        );
      })}
    </div>
  );
}

/** Fully expanded entries for caregivers and public profiles. */
export function InfoSheet({ entries, revealed }: { entries: InfoEntry[]; revealed?: Record<string, RevealedInfo> }) {
  return (
    <div className="flex flex-col gap-5">
      {groupByCategory(entries, (e) => e.definition).map((group) => (
        <section key={group.category} className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.label}</h3>
          {group.items.map((entry) => (
            <article key={entry.id} className="flex break-inside-avoid flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
              <header className="flex items-center gap-3">
                <InfoTypeIcon icon={entry.definition.icon} className="text-muted-foreground" />
                <div>
                  <p className="font-medium">{entry.name}</p>
                  <p className="text-xs text-muted-foreground">{entry.definition.label}</p>
                </div>
              </header>
              <InfoDetails entry={entry} revealed={revealed?.[entry.id]} />
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}
