"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { APP_PAGES, appPage, PageIcon } from "@/components/app-pages";
import { SelectField, WidgetBody, WidgetSetup, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import type { AppPageId } from "@/lib/app-pages";

const CHOICES = APP_PAGES.filter((page) => page.id !== "dashboard");

export default function FavoritePagesWidget({ familyPath, settings, openSettings }: WidgetProps<"favorite-pages">) {
  if (settings.pages.length === 0) {
    return <WidgetSetup message="Pick pages to keep close." action="Choose pages" onSetup={openSettings} />;
  }
  const grid = settings.layout === "grid";
  return (
    <WidgetBody>
      <nav aria-label="Favorite pages" className={grid ? "grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2" : "flex flex-col"}>
        {settings.pages.map((id) => {
          const page = appPage(id);
          return (
            <Link
              key={id}
              href={page.href(familyPath)}
              className={grid ? "flex flex-col items-center gap-1.5 rounded-lg bg-muted/60 px-1 py-3 text-center text-xs hover:bg-muted" : "-mx-2 flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"}
            >
              <PageIcon icon={page.icon} className={grid ? "size-6" : "size-4 text-muted-foreground"} />
              <span className="max-w-full truncate">{page.label}</span>
            </Link>
          );
        })}
      </nav>
    </WidgetBody>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"favorite-pages">) {
  const { pages } = settings;
  const remaining = CHOICES.filter((page) => !pages.includes(page.id));
  function move(index: number, by: number) {
    const next = [...pages];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange({ pages: next });
  }
  return (
    <>
      <SelectField label="Layout" value={settings.layout} options={[["grid", "Grid"], ["list", "List"]]} onChange={(layout) => onChange({ layout })} />
      {pages.length > 0 ? (
        <ol aria-label="Chosen pages" className="flex flex-col">
          {pages.map((id, index) => {
            const page = appPage(id);
            return (
              <li key={id} className="flex items-center gap-2 py-0.5 text-sm">
                <PageIcon icon={page.icon} className="size-4 text-muted-foreground" />
                <span className="flex-1 truncate">{page.label}</span>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${page.label} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp aria-hidden /></Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${page.label} down`} disabled={index === pages.length - 1} onClick={() => move(index, 1)}><ArrowDown aria-hidden /></Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${page.label}`} onClick={() => onChange({ pages: pages.filter((item) => item !== id) })}><X aria-hidden /></Button>
              </li>
            );
          })}
        </ol>
      ) : null}
      {remaining.length > 0 ? (
        <SelectField
          label="Add a page"
          value=""
          options={[["", "Choose a page"], ...remaining.map((page) => [page.id, page.label] as const)]}
          onChange={(value) => value && onChange({ pages: [...pages, value as AppPageId] })}
        />
      ) : null}
    </>
  );
}
