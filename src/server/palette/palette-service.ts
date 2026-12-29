import {
  colorName,
  computeSuggestions,
  hasPaletteInput,
  PaletteInputError,
  parsePalette,
  parsePreviousSuggestions,
  type Palette,
  type PaletteColor,
  type PaletteSuggestions,
} from "@/lib/palette";
import type { Actor } from "@/server/auth/actor";
import { findPalette, savePalette } from "@/server/db/palette-records";
import type { AiSuggester } from "@/server/palette/ai-suggester";
import { loadViewerPersonId } from "@/server/privacy/graph";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type PaletteService = ReturnType<typeof createPaletteService>;

export type PaletteDeps = {
  findPersonId: (userId: string) => Promise<string | null>;
  findPalette: typeof findPalette;
  savePalette: typeof savePalette;
  suggest: AiSuggester;
};

const defaultDeps: PaletteDeps = {
  findPersonId: loadViewerPersonId,
  findPalette,
  savePalette,
  suggest: async () => ({ kind: "unavailable" }),
};

function validate(input: unknown, current?: Palette): Palette {
  try {
    return parsePalette(input, current);
  } catch (error) {
    if (error instanceof PaletteInputError) {
      throw new ValidationError(error.message);
    }
    throw error;
  }
}

export function createPaletteService(overrides: Partial<PaletteDeps> = {}) {
  const deps = { ...defaultDeps, ...overrides };

  async function owner(actor: Actor, input?: unknown) {
    if (!actor.userId) {
      throw new ForbiddenError("A signed-in user is required");
    }
    const personId = await deps.findPersonId(actor.userId);
    if (!personId) {
      throw new NotFoundError("Person not found");
    }
    // A page left open across a member switch must not write to the other person.
    const expected = (input as { personId?: unknown } | null | undefined)?.personId;
    if (expected !== undefined && expected !== personId) {
      throw new ConflictError("The active family member changed. Reload the page to continue.");
    }
    return [actor.userId, personId] as const;
  }

  return {
    async get(actor: Actor) {
      const [userId, personId] = await owner(actor);
      return { personId, palette: await deps.findPalette(userId, personId) };
    },

    async update(actor: Actor, input: unknown) {
      const [userId, personId] = await owner(actor, input);
      const palette = validate(input, await deps.findPalette(userId, personId));
      await deps.savePalette(userId, personId, palette);
      return { personId, palette };
    },

    /** Suggests colors for the given draft, falling back to the saved palette for omitted fields. */
    async suggest(actor: Actor, input: unknown): Promise<PaletteSuggestions> {
      const [userId, personId] = await owner(actor, input);
      const palette = validate(input, await deps.findPalette(userId, personId));
      if (!hasPaletteInput(palette)) {
        throw new ValidationError("Add a color or describe what you like first");
      }
      const previous = parsePreviousSuggestions((input as { previous?: unknown }).previous);
      const result = await deps.suggest(actor, palette, previous);
      if (result.kind === "ok") {
        return { source: "ai", suggestions: result.suggestions, notice: null };
      }
      if (result.kind === "notice") {
        return { source: "computed", suggestions: [], notice: result.notice };
      }
      const rename = (colors: PaletteColor[]) => colors.map((c) => ({ hex: c.hex, name: colorName(c.hex) }));
      const basis = result.kind === "withheld"
        ? { likes: rename(palette.likes), dislikes: rename(palette.dislikes), notes: "" }
        : palette;
      return { source: "computed", suggestions: computeSuggestions(basis, previous), notice: null };
    },
  };
}
