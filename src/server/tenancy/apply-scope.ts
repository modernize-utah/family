import { TenantScopeError } from "@/server/tenancy/errors";
import { assertTenantId, assertTenantSlug, assertUserId } from "@/server/tenancy/tenant-id";
import { isSlug } from "@/lib/slug";

function isPublicProfileSlug(value: string): boolean {
  return isSlug(value);
}

export type ScopeMode =
  | { type: "tenant"; tenantId: string }
  | { type: "user"; userId: string; personId?: string }
  | { type: "family"; familyId: string; userId: string; personId?: string }
  | { type: "lookup"; email: string; userId?: string }
  | { type: "slug"; slug: string }
  | { type: "public-profile"; slug: string }
  | { type: "api-key"; hash: string }
  | { type: "assignment-job" }
  | { type: "calendar-job" }
  | { type: "tasks-job" }
  | { type: "canvas-job" }
  | { type: "ai-job" }
  | { type: "mcp-oauth" }
  | { type: "push" }
  | { type: "member-info-share"; hash: string }
  | { type: "game-code"; hash: string }
  | { type: "contact-entry"; hash: string }
  | { type: "contacts-job" }
  | { type: "app-admin"; userId: string }
  | { type: "provision"; tenantId: string };

export type ScopeArgs = {
  where?: Record<string, unknown>;
  data?: unknown;
  select?: Record<string, boolean>;
};

const CHILD_MODELS = new Set(["Membership", "ApiKey"]);
const USER_MODELS = new Set([
  "AiModel",
  "AiUsage",
  "AiChildSetting",
  "AiSafetyEvent",
  "AgentConversation",
  "AgentMessage",
  "AgentAttachment",
  "Membership",
  "Profile",
  "Person",
  "User",
  "PersonFieldVisibility",
  "CustomField",
  "FavoriteThing",
  "FavoriteThingItem",
  "Note",
  "NoteImage",
  "Game",
  "GamePlayer",
  "MindreaderPrompt",
  "MindreaderGuess",
  "MindreaderMemberScore",
  "KnowMePrompt",
  "KnowMeAnswer",
  "KnowMeGuess",
  "KnowMeMemberScore",
  "FitwordPrompt",
  "FitwordAnswer",
  "FitwordVote",
  "FitwordAuthorGuess",
  "FitwordMemberScore",
  "YahtzeeMemberScore",
  "Interest",
  "Milestone",
  "MilestoneAttachment",
  "MemberInfoType",
  "MemberInfoTypeVersion",
  "MemberInfoImage",
  "MemberInfoEntry",
  "MemberInfoShare",
  "MemberInfoShareItem",
  "MemberInfoAccessEvent",
  "Address",
  "PersonAddress",
  "ExtendedFamilyContact",
  "ExtendedFamilyContactRelationship",
  "ContactImportDraft",
  "ContactImportEvent",
  "FamilyTreeLink",
  "FamilyTreeDetachment",
  "ContactEntryLink",
  "ContactEntrySubmission",
  "ColorPalette",
  "Recipe",
  "RecipeIngredient",
  "RecipeImportEvent",
  "PersonSecretPin",
  "SecretAccessEvent",
  "CustomFieldTemplate",
  "FamilyMembership",
  "Assignment",
  "AssignmentComment",
  "AssignmentStatusEvent",
  "Turn",
  "TurnParticipant",
  "TurnSlot",
  "TurnCompletion",
  "TurnEvent",
  "TurnTask",
  "TurnTaskCheck",
  "TurnTaskChecklistItem",
  "TurnTaskChecklistCheck",
  "TurnComment",
  "TurnReadyDismissal",
  "GoogleCalendarConnection",
  "GoogleCalendarSource",
  "FamilyCalendarSetting",
  "CalendarEvent",
  "GoogleTasksConnection",
  "GoogleTaskList",
  "GoogleTask",
  "CanvasConnection",
  "CanvasPlannerItem",
  "CanvasCalendarFeed",
  "CanvasCalendarEvent",
  "MealRuleSet",
  "MealRuleSetGrant",
  "Meal",
  "MealItem",
  "MealPlan",
  "MealPrepItem",
  "MealSuggestionRequest",
  "Recipe",
  "RecipeIngredient",
  "RecipeImportEvent",
]);
const CHAT_MODELS = new Set(["Conversation", "ConversationMember", "Message", "MessageAttachment"]);
const FAMILY_MODELS = new Set([
  "Family",
  "FamilyMembership",
  "FamilyInvite",
  "Dashboard",
  "FamilyConnection",
  "FamilyConnectionInvite",
  "Person",
  "Address",
  "PersonAddress",
  "ExtendedFamilyContact",
  "ExtendedFamilyContactRelationship",
  "ContactImportDraft",
  "ContactImportEvent",
  "FamilyTreeLink",
  "FamilyTreeDetachment",
  "ContactEntryLink",
  "ContactEntrySubmission",
  "Relationship",
  "Conversation",
  "ConversationMember",
  "Message",
  "PersonFieldVisibility",
  "CustomField",
  "CustomFieldTemplate",
  "PersonSecretPin",
  "SecretAccessEvent",
  "Assignment",
  "AssignmentComment",
  "AssignmentStatusEvent",
  "Turn",
  "TurnParticipant",
  "TurnSlot",
  "TurnCompletion",
  "TurnEvent",
  "TurnTask",
  "TurnTaskCheck",
  "TurnTaskChecklistItem",
  "TurnTaskChecklistCheck",
  "TurnComment",
  "TurnReadyDismissal",
  "GoogleCalendarConnection",
  "GoogleCalendarSource",
  "FamilyCalendarSetting",
  "CalendarEvent",
  "GoogleTasksConnection",
  "GoogleTaskList",
  "GoogleTask",
  "CanvasConnection",
  "CanvasPlannerItem",
  "CanvasCalendarFeed",
  "CanvasCalendarEvent",
  "MealRuleSet",
  "MealRuleSetGrant",
  "Meal",
  "MealItem",
  "MealPlan",
  "MealPrepItem",
  "MealSuggestionRequest",
  "Recipe",
  "RecipeIngredient",
  "RecipeImportEvent",
]);
const LOOKUP_MODELS = new Set(["Person", "FamilyInvite", "FamilyConnectionInvite", "User"]);
const ASSIGNMENT_JOB_MODELS = new Set([
  "Assignment",
  "Turn",
  "TurnParticipant",
  "TurnSlot",
  "TurnTask",
  "TurnTaskCheck",
  "TurnTaskChecklistItem",
  "TurnTaskChecklistCheck",
  "TurnCompletion",
  "TurnComment",
  "TurnEvent",
  "Family",
  "Person",
]);
const CALENDAR_JOB_MODELS = new Set([
  "GoogleCalendarConnection",
  "GoogleCalendarSource",
  "FamilyCalendarSetting",
  "CalendarEvent",
  "Family",
  "Person",
  "FamilyMembership",
]);
const TASKS_JOB_MODELS = new Set([
  "GoogleTasksConnection",
  "GoogleTaskList",
  "GoogleTask",
  "Family",
  "Person",
  "FamilyMembership",
]);
const CANVAS_JOB_MODELS = new Set([
  "CanvasHost",
  "CanvasConnection",
  "CanvasPlannerItem",
  "CanvasCalendarFeed",
  "CanvasCalendarEvent",
  "Family",
  "Person",
  "FamilyMembership",
]);
const APP_ADMIN_MODELS = new Set(["CanvasHost", "AiModel", "User"]);
const MCP_OAUTH_MODELS = new Set(["McpOAuthClient", "McpOAuthCode", "McpOAuthGrant"]);
const APPEND_ONLY_MODELS = new Set(["AiUsage", "AiSafetyEvent"]);

const PUBLIC_TENANT_SELECT = {
  id: true,
  slug: true,
  name: true,
} as const;

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TenantScopeError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function mergeTenantWhere(tenantId: string, where: Record<string, unknown> | undefined) {
  if (where && "tenantId" in where && where.tenantId !== tenantId) {
    throw new TenantScopeError("Query tenant does not match the active tenant");
  }
  return { AND: [where ?? {}, { tenantId }] };
}

function mergeFieldWhere(
  field: string,
  value: string,
  where: Record<string, unknown> | undefined,
  mismatch: string,
) {
  if (where && field in where && where[field] !== value) {
    throw new TenantScopeError(mismatch);
  }
  return { AND: [where ?? {}, { [field]: value }] };
}

function scopeChild(tenantId: string, operation: string, args: ScopeArgs): ScopeArgs {
  if (operation === "create") {
    const data = asRecord(args.data, "Create data");
    if (data.tenantId !== undefined && data.tenantId !== tenantId) {
      throw new TenantScopeError("Create tenant does not match the active tenant");
    }
    return { ...args, data: { ...data, tenantId } };
  }

  if (operation === "update" || operation === "delete" || operation === "upsert") {
    throw new TenantScopeError(
      "Use updateMany or deleteMany so the tenant filter cannot be dropped",
    );
  }

  return { ...args, where: mergeTenantWhere(tenantId, args.where) };
}

function rejectUnique(operation: string) {
  if (operation === "findUnique" || operation === "findUniqueOrThrow") {
    throw new TenantScopeError(
      "findUnique cannot take a tenant filter. Use findFirst or updateMany.",
    );
  }
  if (operation === "update" || operation === "delete" || operation === "upsert") {
    throw new TenantScopeError(
      "Use updateMany or deleteMany so the tenant filter cannot be dropped",
    );
  }
}

export function applyScope(
  mode: ScopeMode,
  model: string,
  operation: string,
  args: ScopeArgs = {},
): ScopeArgs {
  rejectUnique(operation);

  if (mode.type === "tenant") {
    assertTenantId(mode.tenantId);
    if (model === "Tenant") {
      if (operation === "create" || operation === "createMany") {
        throw new TenantScopeError("Provision a tenant with the provision scope");
      }
      if (operation === "update" || operation === "delete" || operation === "upsert") {
        throw new TenantScopeError("Use updateMany for tenant records");
      }
      return {
        ...args,
        where: { AND: [args.where ?? {}, { id: mode.tenantId }] },
      };
    }
    if (!CHILD_MODELS.has(model)) {
      throw new TenantScopeError(`Model ${model} is not tenant scoped`);
    }
    return scopeChild(mode.tenantId, operation, args);
  }

  if (mode.type === "user") {
    assertUserId(mode.userId);
    if (
      !USER_MODELS.has(model) &&
      !CHAT_MODELS.has(model) &&
      model !== "Family" &&
      model !== "FamilyMembership" &&
      model !== "FamilyConnection" &&
      model !== "FamilyConnectionInvite" &&
      model !== "Relationship"
    ) {
      throw new TenantScopeError("User lookup cannot access this model");
    }
    if (model === "AiModel" && operation !== "findFirst" && operation !== "findMany") {
      throw new TenantScopeError("User lookup can only read AI models");
    }
    if (APPEND_ONLY_MODELS.has(model) && !["findFirst", "findMany", "create"].includes(operation)) {
      throw new TenantScopeError(`${model} records are append-only`);
    }
    if (model === "Membership") {
      const readsMembership = operation === "findFirst" || operation === "findMany";
      if (!readsMembership) {
        throw new TenantScopeError("User lookup can only read memberships");
      }
      const where = args.where ?? {};
      if ("userId" in where && where.userId !== mode.userId) {
        throw new TenantScopeError("Query user does not match the active user");
      }
      return { ...args, where: { AND: [where, { userId: mode.userId }] } };
    }
    if (model === "Profile") {
      if (operation === "create") {
        const data = asRecord(args.data, "Create data");
        if (data.userId !== undefined && data.userId !== mode.userId) {
          throw new TenantScopeError("Create user does not match the active user");
        }
        return { ...args, data: { ...data, userId: mode.userId } };
      }
      // Linked family members can read another person's biography. Row security
      // decides which profiles are visible; writes stay on the signed-in user.
      if (operation === "findFirst" || operation === "findMany") {
        return args;
      }
      return {
        ...args,
        where: mergeFieldWhere("userId", mode.userId, args.where, "Query user does not match the active user"),
      };
    }
    if (model === "User") {
      if (operation === "create" || operation === "createMany" || operation === "delete" || operation === "deleteMany") {
        throw new TenantScopeError("User lookup cannot create or delete users");
      }
      return {
        ...args,
        where: mergeFieldWhere("id", mode.userId, args.where, "Query user does not match the active user"),
      };
    }
    if (model === "Person" && operation === "create") {
      const data = asRecord(args.data, "Create data");
      if (data.userId !== undefined && data.userId !== mode.userId) {
        throw new TenantScopeError("Create user does not match the active user");
      }
      return { ...args, data: { ...data, userId: data.userId ?? mode.userId } };
    }
    return args;
  }

  if (mode.type === "family") {
    assertUserId(mode.userId);
    if (!FAMILY_MODELS.has(model)) {
      throw new TenantScopeError(`Model ${model} is not family scoped`);
    }
    if (model === "Family") {
      if (operation === "create") {
        const data = asRecord(args.data, "Create data");
        if (data.id !== undefined && data.id !== mode.familyId) {
          throw new TenantScopeError("Create family does not match the active family");
        }
        return { ...args, data: { ...data, id: mode.familyId, createdByUserId: mode.userId } };
      }
      return {
        ...args,
        where: mergeFieldWhere("id", mode.familyId, args.where, "Query family does not match the active family"),
      };
    }
    // These rows belong to a person, not a family. Row security still limits
    // which people the signed-in user can reach.
    if (
      model === "Person" ||
      model === "Address" ||
      model === "PersonAddress" ||
      model === "CustomField" ||
      model === "PersonFieldVisibility" ||
      model === "PersonSecretPin" ||
      model === "SecretAccessEvent" ||
      model === "FamilyConnection" ||
      model === "FamilyConnectionInvite"
    ) {
      return args;
    }
    if (CHAT_MODELS.has(model) && operation !== "create") {
      return args;
    }
    if (operation === "create") {
      const data = asRecord(args.data, "Create data");
      if (data.familyId !== undefined && data.familyId !== null && data.familyId !== mode.familyId) {
        throw new TenantScopeError("Create family does not match the active family");
      }
      return { ...args, data: { ...data, familyId: data.familyId === undefined ? mode.familyId : data.familyId } };
    }
    return {
      ...args,
      where: mergeFieldWhere(
        "familyId",
        mode.familyId,
        args.where,
        "Query family does not match the active family",
      ),
    };
  }

  if (mode.type === "lookup") {
    if (!LOOKUP_MODELS.has(model) || (operation !== "findFirst" && operation !== "findMany" && operation !== "updateMany")) {
      throw new TenantScopeError("Email lookup can only read or claim matching records");
    }
    if (model === "User" || model === "Person" || model === "FamilyInvite" || model === "FamilyConnectionInvite") {
      return {
        ...args,
        where: mergeFieldWhere("email", mode.email, args.where, "Query email does not match the lookup"),
      };
    }
    return args;
  }

  if (mode.type === "public-profile") {
    if (!isPublicProfileSlug(mode.slug)) {
      throw new TenantScopeError("Invalid public profile slug");
    }
    if (
      (model !== "Person" &&
        model !== "PersonFieldVisibility" &&
        model !== "CustomField" &&
        model !== "FavoriteThing" &&
        model !== "FavoriteThingItem" &&
        model !== "Interest" &&
        model !== "Milestone" &&
        model !== "MilestoneAttachment" &&
        model !== "MemberInfoEntry" &&
        model !== "MemberInfoImage" &&
        model !== "MemberInfoTypeVersion" &&
        model !== "Profile") ||
      (operation !== "findFirst" && operation !== "findMany")
    ) {
      throw new TenantScopeError("Public profile lookup can only read a public profile");
    }
    return args;
  }

  if (mode.type === "slug") {
    assertTenantSlug(mode.slug);
    if (model !== "Tenant" || operation !== "findFirst") {
      throw new TenantScopeError("Public tenant lookup can only read a tenant by slug");
    }
    return {
      ...args,
      where: { AND: [args.where ?? {}, { slug: mode.slug }] },
      select: { ...PUBLIC_TENANT_SELECT },
    };
  }

  if (mode.type === "calendar-job") {
    if (!CALENDAR_JOB_MODELS.has(model)) {
      throw new TenantScopeError("Calendar job cannot access this model");
    }
    if (
      (model === "Person" || model === "Family" || model === "FamilyMembership") &&
      operation !== "findFirst" &&
      operation !== "findMany"
    ) {
      throw new TenantScopeError("Calendar job can only read related family records");
    }
    return args;
  }

  if (mode.type === "tasks-job") {
    if (!TASKS_JOB_MODELS.has(model)) {
      throw new TenantScopeError("Tasks job cannot access this model");
    }
    if (
      (model === "Person" || model === "Family" || model === "FamilyMembership") &&
      operation !== "findFirst" &&
      operation !== "findMany"
    ) {
      throw new TenantScopeError("Tasks job can only read related family records");
    }
    return args;
  }

  if (mode.type === "canvas-job") {
    if (!CANVAS_JOB_MODELS.has(model)) {
      throw new TenantScopeError("Canvas job cannot access this model");
    }
    if (
      (model === "Person" || model === "Family" || model === "FamilyMembership") &&
      operation !== "findFirst" &&
      operation !== "findMany"
    ) {
      throw new TenantScopeError("Canvas job can only read related family records");
    }
    if (model === "CanvasHost" && operation !== "findFirst" && operation !== "findMany") {
      throw new TenantScopeError("Canvas job can only read host records");
    }
    return args;
  }

  if (mode.type === "ai-job") {
    if (model === "AiProviderModel" && ["findMany", "createMany", "deleteMany"].includes(operation)) {
      return args;
    }
    if (model !== "AiModel" || !["findFirst", "findMany", "updateMany"].includes(operation)) {
      throw new TenantScopeError("AI job can only read or update AI models");
    }
    return args;
  }

  if (mode.type === "game-code") {
    if (!/^[a-f0-9]{64}$/.test(mode.hash)) {
      throw new TenantScopeError("Invalid game code");
    }
    const allowed = ["Game", "GamePlayer", "MindreaderPrompt", "MindreaderGuess", "MindreaderMemberScore", "KnowMePrompt", "KnowMeAnswer", "KnowMeGuess", "KnowMeMemberScore", "FitwordPrompt", "FitwordAnswer", "FitwordVote", "FitwordAuthorGuess", "FitwordMemberScore", "YahtzeeMemberScore", "GameJoinAttempt"];
    if (!allowed.includes(model)) {
      throw new TenantScopeError("Game codes can only access that game");
    }
    return args;
  }

  if (mode.type === "member-info-share") {
    if (!/^[a-f0-9]{64}$/.test(mode.hash)) {
      throw new TenantScopeError("Invalid share link");
    }
    const reads = operation === "findFirst" || operation === "findMany";
    const allowed =
      (reads && ["MemberInfoEntry", "MemberInfoImage", "MemberInfoTypeVersion", "MemberInfoShare", "MemberInfoShareItem"].includes(model)) ||
      (model === "MemberInfoShare" && operation === "updateMany") ||
      (model === "MemberInfoAccessEvent" && operation === "create");
    if (!allowed) {
      throw new TenantScopeError("Share links can only read shared information");
    }
    return args;
  }

  if (mode.type === "contact-entry" || mode.type === "contacts-job") {
    throw new TenantScopeError("This scope can only call its contact functions");
  }

  if (mode.type === "push") {
    if (model !== "PushSubscription") {
      throw new TenantScopeError("Push delivery cannot access this model");
    }
    return args;
  }

  if (mode.type === "mcp-oauth") {
    if (!MCP_OAUTH_MODELS.has(model)) {
      throw new TenantScopeError("MCP OAuth cannot access this model");
    }
    return args;
  }

  if (mode.type === "app-admin") {
    assertUserId(mode.userId);
    if (!APP_ADMIN_MODELS.has(model)) {
      throw new TenantScopeError("App admin cannot access this model");
    }
    if (model === "User") {
      if (operation !== "findFirst" && operation !== "findMany") {
        throw new TenantScopeError("App admin can only read the signed-in user");
      }
      return {
        ...args,
        where: mergeFieldWhere("id", mode.userId, args.where, "Query user does not match the active user"),
      };
    }
    return args;
  }

  if (mode.type === "assignment-job") {
    if (!ASSIGNMENT_JOB_MODELS.has(model)) {
      throw new TenantScopeError("Assignment job cannot access this model");
    }
    if (
      (model === "Person" ||
        model === "Family" ||
        model === "TurnParticipant" ||
        model === "TurnSlot" ||
        model === "TurnTask" ||
        model === "TurnTaskCheck" ||
        model === "TurnTaskChecklistItem" ||
        model === "TurnTaskChecklistCheck" ||
        model === "TurnCompletion" ||
        model === "TurnComment" ||
        model === "TurnEvent") &&
      operation !== "findFirst" &&
      operation !== "findMany"
    ) {
      throw new TenantScopeError("Assignment job can only read related reminder records");
    }
    if (
      (model === "Assignment" || model === "Turn") &&
      operation !== "findFirst" &&
      operation !== "findMany" &&
      operation !== "updateMany"
    ) {
      throw new TenantScopeError("Assignment job can only read or update assignments");
    }
    return args;
  }

  if (mode.type === "api-key") {
    if (!/^[a-f0-9]{64}$/.test(mode.hash)) {
      throw new TenantScopeError("Invalid API key hash");
    }
    if (model !== "ApiKey" || operation !== "findFirst") {
      throw new TenantScopeError("API key lookup can only read an API key");
    }
    return {
      ...args,
      where: { AND: [args.where ?? {}, { hash: mode.hash, revokedAt: null }] },
    };
  }

  assertTenantId(mode.tenantId);
  if (model !== "Tenant" || operation !== "create") {
    throw new TenantScopeError("Provisioning can only create a tenant");
  }
  const data = asRecord(args.data, "Create data");
  if (data.id !== mode.tenantId) {
    throw new TenantScopeError("Provisioned tenant does not match the active scope");
  }
  return { ...args, data };
}
