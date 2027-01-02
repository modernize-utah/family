import { randomBytes } from "node:crypto";
import { currentActingContext } from "@/server/auth/acting-context";
import { applyScope, type ScopeMode } from "@/server/tenancy/apply-scope";
import { getPrisma } from "@/server/db/client";

export function createId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("base64url")}`;
}

type Delegate = {
  findFirst: (args?: object) => Promise<Record<string, unknown> | null>;
  findMany: (args?: object) => Promise<Record<string, unknown>[]>;
  create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  updateMany: (args: { where?: object; data: Record<string, unknown> }) => Promise<unknown>;
  deleteMany: (args: { where?: object }) => Promise<unknown>;
};

export type ScopedClient = {
  $executeRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
  tenant: Delegate;
  note: Delegate;
  noteImage: Delegate;
  game: Delegate;
  gamePlayer: Delegate;
  mindreaderPrompt: Delegate;
  mindreaderGuess: Delegate;
  mindreaderMemberScore: Delegate;
  knowMePrompt: Delegate;
  knowMeAnswer: Delegate;
  knowMeGuess: Delegate;
  knowMeMemberScore: Delegate;
  fitwordPrompt: Delegate;
  fitwordAnswer: Delegate;
  fitwordVote: Delegate;
  fitwordAuthorGuess: Delegate;
  fitwordMemberScore: Delegate;
  yahtzeeMemberScore: Delegate;
  gameJoinAttempt: Delegate;
  apiKey: Delegate;
  membership: Delegate;
  profile: Delegate;
  person: Delegate;
  family: Delegate;
  familyMembership: Delegate;
  familyInvite: Delegate;
  familyConnection: Delegate;
  familyConnectionInvite: Delegate;
  relationship: Delegate;
  conversation: Delegate;
  conversationMember: Delegate;
  message: Delegate;
  messageAttachment: Delegate;
  user: Delegate;
  personFieldVisibility: Delegate;
  customFieldTemplate: Delegate;
  customField: Delegate;
  favoriteThing: Delegate;
  favoriteThingItem: Delegate;
  interest: Delegate;
  milestone: Delegate;
  milestoneAttachment: Delegate;
  memberInfoType: Delegate;
  memberInfoTypeVersion: Delegate;
  memberInfoImage: Delegate;
  memberInfoEntry: Delegate;
  memberInfoShare: Delegate;
  memberInfoShareItem: Delegate;
  memberInfoAccessEvent: Delegate;
  address: Delegate;
  personAddress: Delegate;
  extendedFamilyContact: Delegate;
  extendedFamilyContactRelationship: Delegate;
  contactImportDraft: Delegate;
  contactImportEvent: Delegate;
  familyTreeLink: Delegate;
  familyTreeDetachment: Delegate;
  contactEntryLink: Delegate;
  contactEntrySubmission: Delegate;
  personSecretPin: Delegate;
  secretAccessEvent: Delegate;
  assignment: Delegate;
  assignmentComment: Delegate;
  assignmentStatusEvent: Delegate;
  turn: Delegate;
  turnParticipant: Delegate;
  turnSlot: Delegate;
  turnCompletion: Delegate;
  turnEvent: Delegate;
  turnTask: Delegate;
  turnTaskCheck: Delegate;
  turnTaskChecklistItem: Delegate;
  turnTaskChecklistCheck: Delegate;
  turnComment: Delegate;
  turnReadyDismissal: Delegate;
  googleCalendarConnection: Delegate;
  googleCalendarSource: Delegate;
  familyCalendarSetting: Delegate;
  calendarEvent: Delegate;
  googleTasksConnection: Delegate;
  googleTaskList: Delegate;
  googleTask: Delegate;
  canvasHost: Delegate;
  canvasConnection: Delegate;
  canvasPlannerItem: Delegate;
  canvasCalendarFeed: Delegate;
  canvasCalendarEvent: Delegate;
  mealRuleSet: Delegate;
  mealRuleSetGrant: Delegate;
  meal: Delegate;
  mealItem: Delegate;
  mealPlan: Delegate;
  mealPrepItem: Delegate;
  mealSuggestionRequest: Delegate;
  recipe: Delegate;
  recipeIngredient: Delegate;
  recipeImportEvent: Delegate;
  aiModel: Delegate;
  aiProviderModel: Delegate & { createMany: (args: { data: Record<string, unknown>[] }) => Promise<unknown> };
  aiUsage: Delegate;
  aiChildSetting: Delegate;
  aiSafetyEvent: Delegate;
  agentConversation: Delegate;
  agentMessage: Delegate;
  agentAttachment: Delegate;
  mcpOAuthClient: Delegate;
  mcpOAuthCode: Delegate;
  mcpOAuthGrant: Delegate;
  pushSubscription: Delegate;
  dashboard: Delegate;
  colorPalette: Delegate;
  $queryRaw: <T = unknown>(query: TemplateStringsArray, ...values: unknown[]) => Promise<T>;
};

async function applyActingPerson(tx: ScopedClient, mode: Extract<ScopeMode, { type: "user" | "family" }>) {
  const acting = currentActingContext();
  const personId = mode.personId ?? acting?.actingPersonId ?? null;
  if (!personId) {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${mode.userId}, true)`;
    return;
  }
  const actingUserId = acting?.actingUserId ?? "";
  await tx.$executeRaw`SELECT set_config('app.person_id', ${personId}, true)`;
  await tx.$executeRaw`SELECT set_config('app.user_id', ${actingUserId}, true)`;
}

async function applySessionSettings(tx: ScopedClient, mode: ScopeMode) {
  if (mode.type === "tenant" || mode.type === "provision") {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${mode.tenantId}, true)`;
    return;
  }
  if (mode.type === "user") {
    await applyActingPerson(tx, mode);
    return;
  }
  if (mode.type === "family") {
    await applyActingPerson(tx, mode);
    await tx.$executeRaw`SELECT set_config('app.family_id', ${mode.familyId}, true)`;
    return;
  }
  if (mode.type === "lookup") {
    await tx.$executeRaw`SELECT set_config('app.lookup_email', ${mode.email}, true)`;
    if (mode.userId) {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${mode.userId}, true)`;
    }
    return;
  }
  if (mode.type === "slug") {
    await tx.$executeRaw`SELECT set_config('app.tenant_slug', ${mode.slug}, true)`;
    return;
  }
  if (mode.type === "public-profile") {
    await tx.$executeRaw`SELECT set_config('app.public_profile_slug', ${mode.slug}, true)`;
    return;
  }
  if (mode.type === "assignment-job") {
    await tx.$executeRaw`SELECT set_config('app.assignment_job', '1', true)`;
    return;
  }
  if (mode.type === "calendar-job") {
    await tx.$executeRaw`SELECT set_config('app.calendar_job', '1', true)`;
    return;
  }
  if (mode.type === "tasks-job") {
    await tx.$executeRaw`SELECT set_config('app.tasks_job', '1', true)`;
    return;
  }
  if (mode.type === "canvas-job") {
    await tx.$executeRaw`SELECT set_config('app.canvas_job', '1', true)`;
    return;
  }
  if (mode.type === "ai-job") {
    await tx.$executeRaw`SELECT set_config('app.ai_job', '1', true)`;
    return;
  }
  if (mode.type === "member-info-share") {
    await tx.$executeRaw`SELECT set_config('app.info_share_hash', ${mode.hash}, true)`;
    return;
  }
  if (mode.type === "game-code") {
    await tx.$executeRaw`SELECT set_config('app.game_code_hash', ${mode.hash}, true)`;
    return;
  }
  if (mode.type === "contact-entry") {
    await tx.$executeRaw`SELECT set_config('app.contact_entry_hash', ${mode.hash}, true)`;
    return;
  }
  if (mode.type === "contacts-job") {
    await tx.$executeRaw`SELECT set_config('app.contacts_job', '1', true)`;
    return;
  }
  if (mode.type === "push") {
    await tx.$executeRaw`SELECT set_config('app.push', '1', true)`;
    return;
  }
  if (mode.type === "mcp-oauth") {
    await tx.$executeRaw`SELECT set_config('app.mcp_oauth', '1', true)`;
    return;
  }
  if (mode.type === "app-admin") {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${mode.userId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.app_admin', '1', true)`;
    return;
  }
  await tx.$executeRaw`SELECT set_config('app.api_key_hash', ${mode.hash}, true)`;
}

export async function withScope<T>(mode: ScopeMode, run: (db: ScopedClient) => Promise<T>): Promise<T> {
  const prisma = getPrisma().$extends({
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: {
          model: string;
          operation: string;
          args: unknown;
          query: (args: unknown) => Promise<unknown>;
        }) {
          return query(applyScope(mode, model, operation, (args ?? {}) as never));
        },
      },
    },
  });

  return prisma.$transaction(
    async (tx) => {
      const db = tx as unknown as ScopedClient;
      await db.$executeRaw`
      SELECT CASE
        WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls')
        THEN set_config('role', 'app_rls', true)
        ELSE current_user
      END
    `;
      await applySessionSettings(db, mode);
      return run(db);
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
}
