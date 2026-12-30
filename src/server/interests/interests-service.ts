import {
  INTEREST_MAX_PER_KIND,
  InterestInputError,
  interestMatches,
  normalizeInterest,
  sameInterestName,
  type Interest,
  type InterestDraft,
  type InterestInput,
  type InterestKind,
} from "@/lib/interests";
import type { Actor } from "@/server/auth/actor";
import { findPersonById, listFamiliesForPerson } from "@/server/db/family-records";
import {
  createInterest,
  deleteInterest,
  findInterest,
  listInterests,
  updateInterest,
} from "@/server/db/interest-records";
import { canViewInterest, listVisibleInterests } from "@/server/interests/access";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const NOT_FOUND = "Interest not found";

async function requireOwner(actor: Actor) {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  const personId = await loadViewerPersonId(actor.userId);
  if (!personId) {
    throw new NotFoundError("Person not found");
  }
  return { userId: actor.userId, personId };
}

function validate(input: InterestInput): InterestDraft {
  try {
    return normalizeInterest(input);
  } catch (error) {
    if (error instanceof InterestInputError) {
      throw new ValidationError(error.message);
    }
    throw error;
  }
}

function assertUnique(existing: Interest[], draft: InterestDraft, ignoreId?: string) {
  const clash = existing.find(
    (interest) =>
      interest.id !== ignoreId && interest.kind === draft.kind && sameInterestName(interest.name, draft.name),
  );
  if (clash) {
    throw new ValidationError(`You already have ${draft.kind === "interested" ? "an interest" : "a not-interested entry"} named ${clash.name}`);
  }
  const count = existing.filter((interest) => interest.kind === draft.kind && interest.id !== ignoreId).length;
  if (count >= INTEREST_MAX_PER_KIND) {
    throw new ValidationError(`You can have at most ${INTEREST_MAX_PER_KIND} entries in each list`);
  }
}

export type InterestListOptions = {
  personId?: string;
  kind?: InterestKind;
  query?: string;
};

export function createInterestsService() {
  return {
    async list(actor: Actor, options: InterestListOptions = {}) {
      const { userId, personId: ownId } = await requireOwner(actor);
      const personId = options.personId || ownId;
      let interests: Interest[];
      if (personId === ownId) {
        interests = await listInterests(userId, ownId);
      } else {
        const index = await loadRelationshipIndex(userId);
        const person = await findPersonById(userId, personId);
        if (
          !person ||
          (!index.extended.has(person.id) &&
            !index.parentedChildren.has(person.id) &&
            (await listFamiliesForPerson(userId, person.id)).length === 0)
        ) {
          throw new NotFoundError("Person not found");
        }
        interests = await listVisibleInterests(userId, person.id, index);
      }
      return interests.filter(
        (interest) => (!options.kind || interest.kind === options.kind) && interestMatches(interest, options.query ?? ""),
      );
    },

    async get(actor: Actor, interestId: string) {
      const { userId, personId } = await requireOwner(actor);
      const interest = await findInterest(userId, interestId);
      if (!interest) {
        throw new NotFoundError(NOT_FOUND);
      }
      if (interest.personId !== personId && !canViewInterest(interest, await loadRelationshipIndex(userId))) {
        throw new NotFoundError(NOT_FOUND);
      }
      return interest;
    },

    async create(actor: Actor, input: InterestInput) {
      const { userId, personId } = await requireOwner(actor);
      const draft = validate(input);
      assertUnique(await listInterests(userId, personId), draft);
      return createInterest(userId, personId, draft);
    },

    async update(actor: Actor, interestId: string, patch: Partial<InterestInput>) {
      const { userId, personId } = await requireOwner(actor);
      const current = await findInterest(userId, interestId);
      if (!current || current.personId !== personId) {
        throw new NotFoundError(NOT_FOUND);
      }
      const draft = validate({
        kind: patch.kind ?? current.kind,
        name: patch.name ?? current.name,
        description: patch.description ?? current.description,
        level: patch.level ?? current.level,
        visibility: patch.visibility ?? current.visibility,
      });
      assertUnique(await listInterests(userId, personId), draft, current.id);
      const saved = await updateInterest(userId, personId, interestId, draft);
      if (!saved) {
        throw new NotFoundError(NOT_FOUND);
      }
      return saved;
    },

    async remove(actor: Actor, interestId: string) {
      const { userId, personId } = await requireOwner(actor);
      if (!(await deleteInterest(userId, personId, interestId))) {
        throw new NotFoundError(NOT_FOUND);
      }
    },
  };
}

export type InterestsService = ReturnType<typeof createInterestsService>;
