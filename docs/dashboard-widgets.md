# Dashboard widgets

Each member has one dashboard per family, stored in the `dashboards` table. A widget is registered in two places so the server can validate its settings without loading UI.

## Add a widget

1. Define it in `src/lib/dashboard/widgets/<type>.ts`.

```ts
import { z } from "zod";
import { defineWidget, flag, size } from "@/lib/dashboard/define";

export const notesWidget = defineWidget({
  type: "notes",
  name: "Notes",
  description: "Your latest notes.",
  category: "Family", // or "Tools"
  size: { min: size(3, 3), default: size(4, 5), max: size(12, 12) },
  settings: z.object({ pinnedOnly: flag(false) }),
});
```

2. Add the definition to `WIDGETS` in `src/lib/dashboard/registry.ts`. Its position sets the order in the catalog.

3. Build the UI in `src/components/dashboard/widgets/<type>.tsx`.

```tsx
"use client";
import { CheckField, WidgetBody, WidgetQuery, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";

export default function NotesWidget({ settings }: WidgetProps<"notes">) {
  return (
    <WidgetQuery query={useNotes(settings.pinnedOnly)} label="Notes">
      {(notes) => <WidgetBody>{/* ... */}</WidgetBody>}
    </WidgetQuery>
  );
}

// Optional. The modal always offers a title and size controls.
export function Settings({ settings, onChange }: SettingsProps<"notes">) {
  return <CheckField label="Pinned only" checked={settings.pinnedOnly} onChange={(pinnedOnly) => onChange({ pinnedOnly })} />;
}
```

4. Add one line to `ENTRIES` in `src/components/dashboard/registry.tsx`. Use `feature(pageId, load)` to reuse a page's icon and link, or `{ icon, load }` for a standalone widget. TypeScript reports a definition that has no UI.

## Rules

- `type` is saved in the database. Never rename it. Removing a type hides it from saved dashboards.
- Every setting needs a default, so `settings.parse({})` must work. When a saved value stops being valid, that one setting falls back to its default.
- Sizes are grid units. The grid has 12 columns and rows are about 60px tall including the gap. The header uses 44px.
- Props include `familyId`, `familyPath`, `personId` (the person being acted as), and `openSettings`.
- Load data through the existing hooks so widgets share a cache and follow the same permissions. Store record ids in settings and handle records that were deleted.
- The frame is a CSS container. Use variants such as `@sm:` to adapt content to the widget's width.
- `useWidgetTitle` sets a header title from loaded data. `WidgetSetup` prompts the member to finish setup.
- Settings forms render inside the modal's `<form>`, so give buttons `type="button"`.
