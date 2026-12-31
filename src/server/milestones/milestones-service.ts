import { metric } from "@vercel/functions";
import {
  MILESTONE_ATTACHMENTS_MAX_TOTAL_BYTES,
  MILESTONE_ATTACHMENTS_PER_ITEM,
  MILESTONE_MAX_PER_PERSON,
  MilestoneInputError,
  normalizeMilestone,
  type Milestone,
  type MilestoneDraft,
  type MilestoneInput,
} from "@/lib/milestones";
import type { Actor } from "@/server/auth/actor";
import { messageAttachmentResponse, processMessageAttachment } from "@/server/chat/attachment-processing";
import { findPersonById, listFamiliesForPerson } from "@/server/db/family-records";
import {
  createMilestone,
  createMilestoneAttachment,
  deleteMilestone,
  deleteMilestoneAttachment,
  findMilestone,
  findMilestoneAttachment,
  findPublicMilestoneAttachment,
  listAttachmentUsage,
  listMilestones,
  updateMilestone,
} from "@/server/db/milestone-records";
import { canManageMilestones, canViewMilestone, listPublicMilestones, listVisibleMilestones } from "@/server/milestones/access";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const NOT_FOUND = "Milestone not found";
const ATTACHMENT_NOT_FOUND = "Attachment not found";

async function requireViewer(actor: Actor) {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  const personId = await loadViewerPersonId(actor.userId);
  if (!personId) {
    throw new NotFoundError("Person not found");
  }
  return { userId: actor.userId, personId };
}

function validate(input: MilestoneInput): MilestoneDraft {
  try {
    return normalizeMilestone(input);
  } catch (error) {
    if (error instanceof MilestoneInputError) {
      throw new ValidationError(error.message);
    }
    throw error;
  }
}

async function visiblePerson(userId: string, personId: string) {
  const index = await loadRelationshipIndex(userId);
  const person = await findPersonById(userId, personId);
  if (
    !person ||
    (person.id !== index.viewerPersonId &&
      !index.extended.has(person.id) &&
      !index.parentedChildren.has(person.id) &&
      (await listFamiliesForPerson(userId, person.id)).length === 0)
  ) {
    throw new NotFoundError("Person not found");
  }
  return { person, index };
}

async function requireManaged(actor: Actor, milestoneId: string) {
  const viewer = await requireViewer(actor);
  const milestone = await findMilestone(viewer.userId, milestoneId);
  if (!milestone) {
    throw new NotFoundError(NOT_FOUND);
  }
  const index = await loadRelationshipIndex(viewer.userId);
  if (!canManageMilestones(milestone.personId, index)) {
    throw new NotFoundError(NOT_FOUND);
  }
  return { ...viewer, milestone, index };
}

function record(name: string, outcome: "success" | "error", startedAt: number) {
  metric(name, 1, { outcome });
  metric(`${name}_duration_ms`, Date.now() - startedAt);
}

export type MilestoneListOptions = {
  personId?: string;
};

export function createMilestonesService() {
  return {
    async list(actor: Actor, options: MilestoneListOptions = {}) {
      const { userId, personId: ownId } = await requireViewer(actor);
      const personId = options.personId || ownId;
      const index = await loadRelationshipIndex(userId);
      let milestones: Milestone[];
      if (personId === ownId) {
        milestones = await listMilestones(userId, ownId);
      } else {
        await visiblePerson(userId, personId);
        milestones = canManageMilestones(personId, index)
          ? await listMilestones(userId, personId)
          : await listVisibleMilestones(userId, personId, index);
      }
      return { milestones, canEdit: canManageMilestones(personId, index) };
    },

    async get(actor: Actor, milestoneId: string) {
      const { userId, personId } = await requireViewer(actor);
      const milestone = await findMilestone(userId, milestoneId);
      if (!milestone) {
        throw new NotFoundError(NOT_FOUND);
      }
      const index = await loadRelationshipIndex(userId);
      if (milestone.personId !== personId && !canViewMilestone(milestone, index) && !canManageMilestones(milestone.personId, index)) {
        throw new NotFoundError(NOT_FOUND);
      }
      return milestone;
    },

    async create(actor: Actor, input: MilestoneInput) {
      const startedAt = Date.now();
      try {
        const { userId, personId: ownId } = await requireViewer(actor);
        const personId = input.personId?.trim() || ownId;
        const index = await loadRelationshipIndex(userId);
        if (!canManageMilestones(personId, index)) {
          throw new ForbiddenError("You can add milestones for yourself or a child you manage");
        }
        if (personId !== ownId) {
          await visiblePerson(userId, personId);
        }
        const draft = validate(input);
        const existing = await listMilestones(userId, personId);
        if (existing.length >= MILESTONE_MAX_PER_PERSON) {
          throw new ValidationError(`You can have at most ${MILESTONE_MAX_PER_PERSON} milestones`);
        }
        const saved = await createMilestone(userId, personId, draft);
        record("milestones.created", "success", startedAt);
        return saved;
      } catch (error) {
        record("milestones.created", "error", startedAt);
        throw error;
      }
    },

    async update(actor: Actor, milestoneId: string, patch: Partial<MilestoneInput>) {
      const startedAt = Date.now();
      try {
        const { userId, milestone } = await requireManaged(actor, milestoneId);
        const draft = validate({
          name: patch.name ?? milestone.name,
          type: patch.type ?? milestone.type,
          detail: patch.detail ?? milestone.detail,
          description: patch.description ?? milestone.description,
          location: patch.location ?? milestone.location,
          date: patch.date ?? milestone.date,
          visibility: patch.visibility ?? milestone.visibility,
        });
        const saved = await updateMilestone(userId, milestone.personId, milestoneId, draft);
        if (!saved) {
          throw new NotFoundError(NOT_FOUND);
        }
        record("milestones.updated", "success", startedAt);
        return saved;
      } catch (error) {
        record("milestones.updated", "error", startedAt);
        throw error;
      }
    },

    async remove(actor: Actor, milestoneId: string) {
      const startedAt = Date.now();
      try {
        const { userId, milestone } = await requireManaged(actor, milestoneId);
        if (!(await deleteMilestone(userId, milestone.personId, milestoneId))) {
          throw new NotFoundError(NOT_FOUND);
        }
        record("milestones.deleted", "success", startedAt);
      } catch (error) {
        record("milestones.deleted", "error", startedAt);
        throw error;
      }
    },

    async addAttachment(actor: Actor, milestoneId: string, file: File) {
      const startedAt = Date.now();
      try {
        const { userId, milestone } = await requireManaged(actor, milestoneId);
        const usage = await listAttachmentUsage(userId, milestoneId);
        if (usage.count >= MILESTONE_ATTACHMENTS_PER_ITEM) {
          throw new ValidationError(`A milestone can have at most ${MILESTONE_ATTACHMENTS_PER_ITEM} files`);
        }
        const processed = await processMessageAttachment(file.name, Buffer.from(await file.arrayBuffer()));
        if (usage.bytes + processed.size > MILESTONE_ATTACHMENTS_MAX_TOTAL_BYTES) {
          throw new ValidationError("Attachments on one milestone can total up to 10 MB.");
        }
        const saved = await createMilestoneAttachment(userId, milestone.personId, milestoneId, processed);
        record("milestones.attachment_uploaded", "success", startedAt);
        return saved;
      } catch (error) {
        record("milestones.attachment_uploaded", "error", startedAt);
        throw error;
      }
    },

    async readAttachment(actor: Actor, milestoneId: string, attachmentId: string) {
      const { userId, personId } = await requireViewer(actor);
      const milestone = await findMilestone(userId, milestoneId);
      if (!milestone) {
        throw new NotFoundError(NOT_FOUND);
      }
      const index = await loadRelationshipIndex(userId);
      if (milestone.personId !== personId && !canViewMilestone(milestone, index) && !canManageMilestones(milestone.personId, index)) {
        throw new NotFoundError(ATTACHMENT_NOT_FOUND);
      }
      const file = await findMilestoneAttachment(userId, milestoneId, attachmentId);
      if (!file) {
        throw new NotFoundError(ATTACHMENT_NOT_FOUND);
      }
      return messageAttachmentResponse(file);
    },

    async removeAttachment(actor: Actor, milestoneId: string, attachmentId: string) {
      const { userId, milestone } = await requireManaged(actor, milestoneId);
      if (!(await deleteMilestoneAttachment(userId, milestone.personId, milestoneId, attachmentId))) {
        throw new NotFoundError(ATTACHMENT_NOT_FOUND);
      }
    },

    async readPublicAttachment(slug: string, milestoneId: string, attachmentId: string) {
      const file = await findPublicMilestoneAttachment(slug, milestoneId, attachmentId);
      if (!file) {
        throw new NotFoundError(ATTACHMENT_NOT_FOUND);
      }
      return messageAttachmentResponse(file);
    },

    listPublic: listPublicMilestones,
  };
}

export type MilestonesService = ReturnType<typeof createMilestonesService>;
