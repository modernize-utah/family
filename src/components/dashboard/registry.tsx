"use client";

import { lazy, useState, type ComponentType } from "react";
import { Calculator, Clock, CloudSun, ListTodo, Star } from "lucide-react";
import { appPage, type AppIcon } from "@/components/app-pages";
import type { SettingsProps, WidgetModule, WidgetProps } from "@/components/dashboard/widget-kit";
import type { AppPageId } from "@/lib/app-pages";
import type { WidgetType } from "@/lib/dashboard/registry";

type Entry<T extends WidgetType> = {
  icon: AppIcon;
  /** Page the widget title links to. */
  page?: AppPageId;
  load: () => Promise<WidgetModule<T>>;
};

function feature<T extends WidgetType>(page: AppPageId, load: () => Promise<WidgetModule<T>>): Entry<T> {
  return { icon: appPage(page).icon, page, load };
}

/** The UI for every widget in src/lib/dashboard/registry.ts. */
const ENTRIES: { [T in WidgetType]: Entry<T> } = {
  calendar: feature("calendar", () => import("./widgets/calendar")),
  todo: { icon: ListTodo, load: () => import("./widgets/todo") },
  turn: feature("turns", () => import("./widgets/turn")),
  responsibilities: feature("responsibilities", () => import("./widgets/responsibilities")),
  messages: feature("messages", () => import("./widgets/messages")),
  school: feature("school", () => import("./widgets/school")),
  list: feature("lists", () => import("./widgets/list")),
  meals: feature("meals", () => import("./widgets/meals")),
  recipes: feature("recipes", () => import("./widgets/recipes")),
  notes: feature("notes", () => import("./widgets/notes")),
  weather: { icon: CloudSun, load: () => import("./widgets/weather") },
  clock: { icon: Clock, load: () => import("./widgets/clock") },
  calculator: { icon: Calculator, load: () => import("./widgets/calculator") },
  "favorite-pages": { icon: Star, load: () => import("./widgets/favorite-pages") },
};

type AnyProps = Omit<WidgetProps<WidgetType>, "settings"> & { settings: Record<string, unknown> };
type AnySettingsProps = Omit<SettingsProps<WidgetType>, "settings" | "onChange"> & {
  settings: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
};

type LoadedModule = { default: ComponentType<AnyProps>; Settings?: ComponentType<AnySettingsProps> };

type WidgetUi = {
  icon: AppIcon;
  page?: AppPageId;
  Component: ComponentType<AnyProps>;
  Settings: ComponentType<AnySettingsProps>;
};

const NoSettings = () => null;

// Settings were validated against the same type's schema before they reach these components.
const UI = Object.fromEntries(
  Object.entries(ENTRIES).map(([type, entry]) => {
    let loaded: LoadedModule | undefined;
    const load = async () => (loaded = (await entry.load()) as unknown as LoadedModule);
    const LazyContent = lazy(async () => ({ default: (await load()).default }));
    const LazySettings = lazy(async () => ({ default: (await load()).Settings ?? NoSettings }));
    const ui: WidgetUi = {
      icon: entry.icon,
      page: entry.page,
      Component: LazyContent,
      // Opening settings reuses the module the widget already loaded.
      Settings: function WidgetSettingsForm(props) {
        const [Form] = useState<ComponentType<AnySettingsProps>>(() => (loaded ? (loaded.Settings ?? NoSettings) : LazySettings));
        return <Form {...props} />;
      },
    };
    return [type, ui];
  }),
) as Record<WidgetType, WidgetUi>;

export function widgetUi(type: WidgetType): WidgetUi {
  return UI[type];
}

export const REGISTERED_UI_TYPES = Object.keys(ENTRIES);
