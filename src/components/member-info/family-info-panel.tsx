"use client";

import { Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { groupByCategory, InfoTypeIcon } from "@/components/member-info/info-display";
import { SharePanel } from "@/components/member-info/share-panel";
import { TypeBuilder, TypePreview } from "@/components/member-info/type-builder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { OPEN_AGENT_EVENT, useAgentStatus } from "@/hooks/use-agent";
import { useMe } from "@/hooks/use-me";
import { useArchiveInfoType, useInfoList, useInfoTypes } from "@/hooks/use-member-info";
import { activeFields, stampFirstVersion, type InfoDefinition } from "@/lib/member-info/dsl";
import type { InfoType } from "@/lib/member-info/types";

const latest = (t: InfoType) => t.versions[t.versions.length - 1];

function copyOf(d: InfoDefinition): InfoDefinition {
  const copy = stampFirstVersion({ ...d, label: `${d.label} (copy)`.slice(0, 80), changelog: undefined, fields: activeFields(d) }, "copy");
  return { ...copy, key: "" };
}

type Builder = { base?: InfoDefinition; start?: InfoDefinition } | null;

export function FamilyInfoPanel({ familyId }: { familyId: string }) {
  const types = useInfoTypes();
  const mine = useInfoList();
  const me = useMe();
  const agent = useAgentStatus(me.data?.person?.id);
  const archive = useArchiveInfoType(familyId);
  const [builder, setBuilder] = useState<Builder>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);

  if (types.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!types.data) return <p className="text-sm text-destructive">Important info settings could not be loaded.</p>;
  const { canManage } = types.data;
  const family = types.data.types.filter((t) => t.source === "family");
  const global = types.data.types.filter((t) => t.source === "global");
  const viewed = types.data.types.find((t) => t.key === viewing);

  const row = (t: InfoType) => {
    const d = latest(t);
    return (
      <li key={t.key}>
        <button type="button" onClick={() => { setShowJson(false); setViewing(t.key); }} className="flex h-full w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-muted">
          <InfoTypeIcon icon={d.icon} className="text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{d.label}</span>
            <span className="block text-xs text-muted-foreground">{activeFields(d).length} fields · Version {t.latestVersion}</span>
          </span>
          {t.archived ? <Badge variant="outline">Archived</Badge> : null}
        </button>
      </li>
    );
  };

  return (
    <>
      {mine.data?.canShare ? <SharePanel /> : null}
      <Card>
        <CardHeader>
          <CardTitle>Family types</CardTitle>
          <CardDescription>Create your own kinds of information for this family.</CardDescription>
          {canManage ? (
            <CardAction className="flex flex-wrap gap-2">
              {agent.data?.available ? (
                <Button type="button" variant="outline" onClick={() => window.dispatchEvent(new Event(OPEN_AGENT_EVENT))}><Sparkles aria-hidden /> Ask the assistant</Button>
              ) : null}
              <Button type="button" onClick={() => setBuilder({})}><Plus aria-hidden /> New type</Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {family.length ? <ul className="grid gap-2 sm:grid-cols-2">{family.map(row)}</ul> : <p className="text-sm text-muted-foreground">No family types yet.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Built-in types</CardTitle>
          <CardDescription>Available to everyone. Copy one to make your own variation.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {groupByCategory(global, latest).map((g) => (
            <section key={g.category} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">{g.items.map(row)}</ul>
            </section>
          ))}
        </CardContent>
      </Card>

      {viewed ? (
        <Modal
          open
          size="large"
          onOpenChange={(open) => !open && setViewing(null)}
          header={<ModalHeader title={latest(viewed).label} description={latest(viewed).description} />}
          content={
            <ModalContent>
              <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => setShowJson((s) => !s)}>{showJson ? "Show preview" : "Show JSON"}</Button>
              {showJson ? <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(latest(viewed), null, 2)}</pre> : <TypePreview definition={latest(viewed)} />}
              {viewed.versions.length > 1 ? (
                <ul className="text-sm text-muted-foreground">
                  {[...viewed.versions].reverse().map((v) => <li key={v.version}>Version {v.version}{v.changelog ? `: ${v.changelog}` : ""}</li>)}
                </ul>
              ) : null}
            </ModalContent>
          }
          footer={canManage ? (
            <ModalFooter>
              {viewed.source === "family" ? (
                <>
                  <Button type="button" variant="secondary" disabled={archive.isPending} onClick={() => archive.mutate({ key: viewed.key, archived: !viewed.archived })}>
                    {viewed.archived ? "Restore" : "Archive"}
                  </Button>
                  <Button type="button" onClick={() => { setViewing(null); setBuilder({ base: latest(viewed) }); }}>New version</Button>
                </>
              ) : (
                <Button type="button" onClick={() => { setViewing(null); setBuilder({ start: copyOf(latest(viewed)) }); }}>Copy as family type</Button>
              )}
            </ModalFooter>
          ) : null}
        />
      ) : null}
      {builder ? <TypeBuilder familyId={familyId} {...builder} onClose={() => setBuilder(null)} /> : null}
    </>
  );
}
