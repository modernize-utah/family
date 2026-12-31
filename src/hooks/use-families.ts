"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Favorite } from "@/lib/favorites";
import type { Interest } from "@/lib/interests";
import type { Milestone } from "@/lib/milestones";
import type {
  Family,
  FamilyConnection,
  FamilyConnectionInvite,
  FamilyInvite,
  FamilyMember,
  FamilyTreeNode,
  Relationship,
} from "@/server/family/types";
import type { Person } from "@/server/profile/types";

export function useFamilies() {
  return useQuery({
    queryKey: ["families"],
    queryFn: async () => {
      const body = await api<{ families: Family[] }>("/api/v1/families");
      return body.families;
    },
  });
}

export function useDefaultFamily() {
  return useQuery({
    queryKey: ["families", "default"],
    queryFn: async () => {
      const body = await api<{ family: Family | null }>("/api/v1/families/default");
      return body.family;
    },
  });
}

export function useFamily(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId],
    queryFn: async () => {
      const body = await api<{ family: Family }>(`/api/v1/families/${familyId}`);
      return body.family;
    },
    enabled: Boolean(familyId),
  });
}

export function useFamilyMembers(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "members"],
    queryFn: async () => {
      const body = await api<{ members: FamilyMember[] }>(`/api/v1/families/${familyId}/members`);
      return body.members;
    },
    enabled: Boolean(familyId),
  });
}

export function useFamilyInvites(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "invites"],
    queryFn: async () => {
      const body = await api<{ invites: FamilyInvite[] }>(`/api/v1/families/${familyId}/invites`);
      return body.invites;
    },
    enabled: Boolean(familyId),
  });
}

export function useFamilyConnections(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "connections"],
    queryFn: async () => {
      const body = await api<{ connections: FamilyConnection[]; invites: FamilyConnectionInvite[] }>(
        `/api/v1/families/${familyId}/connections`,
      );
      return body;
    },
    enabled: Boolean(familyId),
  });
}

export function useMessageablePeople() {
  return useQuery({
    queryKey: ["messages", "people"],
    queryFn: async () => {
      const body = await api<{ people: FamilyMember[] }>("/api/v1/messages/people");
      return body.people;
    },
  });
}

export function useFamilyTree(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "tree"],
    queryFn: async () => {
      const body = await api<{ tree: FamilyTreeNode }>(`/api/v1/families/${familyId}/tree?depth=3`);
      return body.tree;
    },
    enabled: Boolean(familyId),
  });
}

export function usePerson(personId: string) {
  return useQuery({
    queryKey: ["people", personId],
    queryFn: () =>
      api<{
        person: Person;
        profile: { preferredName: string; bio: string; image: string | null } | null;
        families: Family[];
        relationships: Relationship[];
        customFields: Array<{
          id: string;
          label: string;
          value: string | null;
          valueKind?: string;
          secret: boolean;
          locked: boolean;
        }>;
        favorites?: Favorite[];
        interests?: Interest[];
        milestones?: Milestone[];
        unlocked: boolean;
      }>(`/api/v1/people/${personId}`),
    enabled: Boolean(personId),
  });
}

function useInvalidateFamily(familyId?: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ["families"] });
    await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    await queryClient.invalidateQueries({ queryKey: ["me"] });
    await queryClient.invalidateQueries({ queryKey: ["messages", "people"] });
    if (familyId) {
      await queryClient.invalidateQueries({ queryKey: ["families", familyId] });
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] });
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "invites"] });
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "tree"] });
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "connections"] });
    }
  };
}

export function useCreateFamily() {
  const invalidate = useInvalidateFamily();
  return useMutation({
    mutationFn: (input: { name: string; description: string; slug?: string }) =>
      api<{ family: Family }>("/api/v1/families", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useSetDefaultFamily() {
  const invalidate = useInvalidateFamily();
  return useMutation({
    mutationFn: (familyId: string) =>
      api<{ family: Family }>(`/api/v1/families/${familyId}/default`, {
        method: "POST",
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateFamily(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (input: { name?: string; description?: string; slug?: string }) =>
      api<{ family: Family }>(`/api/v1/families/${familyId}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useAddMember(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (input: {
      givenName: string;
      middleName?: string;
      familyName: string;
      suffix?: string;
      maidenName?: string;
      email?: string;
      altEmail?: string;
      phone?: string;
      kinship: string;
      accessRole?: string;
      birthDate?: string;
      sex?: string;
      slug?: string;
      username?: string;
      password?: string;
      allowOauth?: boolean;
    }) =>
      api<{ member: FamilyMember }>(`/api/v1/families/${familyId}/members`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateMember(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      personId: string;
      kinship?: string;
      accessRole?: string;
      givenName?: string;
      middleName?: string;
      familyName?: string;
      suffix?: string;
      maidenName?: string;
      preferredName?: string;
      familyTitle?: string;
      altEmail?: string;
      phone?: string;
      birthDate?: string | null;
      sex?: string | null;
      slug?: string;
    }) =>
      api<{ member: FamilyMember }>(`/api/v1/families/${familyId}/members/${input.personId}`, {
        method: "PATCH",
        body: JSON.stringify({
          kinship: input.kinship,
          accessRole: input.accessRole,
          givenName: input.givenName,
          middleName: input.middleName,
          familyName: input.familyName,
          suffix: input.suffix,
          maidenName: input.maidenName,
          preferredName: input.preferredName,
          familyTitle: input.familyTitle,
          altEmail: input.altEmail,
          phone: input.phone,
          birthDate: input.birthDate,
          sex: input.sex,
          slug: input.slug,
        }),
      }),
    // Member names appear across the app, so refresh every cached view.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useCreateChildAccount(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (input: {
      personId: string;
      username: string;
      password: string;
      email?: string;
      allowOauth?: boolean;
    }) =>
      api<{ member: FamilyMember }>(`/api/v1/families/${familyId}/members/${input.personId}/account`, {
        method: "POST",
        body: JSON.stringify({
          username: input.username,
          password: input.password,
          email: input.email,
          allowOauth: input.allowOauth,
        }),
      }),
    onSuccess: invalidate,
  });
}

export function useSetChildPassword(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (input: { personId: string; password: string }) =>
      api<{ member: FamilyMember }>(`/api/v1/families/${familyId}/members/${input.personId}/password`, {
        method: "PUT",
        body: JSON.stringify({ password: input.password }),
      }),
    onSuccess: invalidate,
  });
}

export function useResendInvite(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (personId: string) =>
      api<void>(`/api/v1/families/${familyId}/members/${personId}/invite`, { method: "POST" }),
    onSuccess: invalidate,
  });
}

export function useInviteConnection(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (input: { email?: string; familySlug?: string; relationship: string }) =>
      api<{ connection: FamilyConnection | FamilyConnectionInvite }>(`/api/v1/families/${familyId}/connections`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useAcceptConnection(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (connectionId: string) =>
      api<{ connection: FamilyConnection }>(`/api/v1/connections/${connectionId}/accept`, { method: "POST" }),
    onSuccess: invalidate,
  });
}

export function useDeclineConnection(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (connectionId: string) => api<void>(`/api/v1/connections/${connectionId}/decline`, { method: "POST" }),
    onSuccess: invalidate,
  });
}

export function useStartOwnFamily() {
  const invalidate = useInvalidateFamily();
  return useMutation({
    mutationFn: (input: { name: string; description?: string; slug?: string }) =>
      api<{ family: Family }>("/api/v1/families/start-own", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useRemoveMember(familyId: string) {
  const invalidate = useInvalidateFamily(familyId);
  return useMutation({
    mutationFn: (personId: string) =>
      api<void>(`/api/v1/families/${familyId}/members/${personId}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}
