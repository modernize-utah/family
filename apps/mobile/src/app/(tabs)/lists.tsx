import type { VisibleGoogleTaskList } from "@family/core";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Checkbox, Input, Label, Loading, Problem, Screen } from "@/components/ui";
import { openWebsite, useCreateTask, useDefaultFamily, useTaskLists, useUpdateTask } from "@/lib/session";

function TaskList({ familyId, list }: { familyId: string; list: VisibleGoogleTaskList }) {
  const [title, setTitle] = useState("");
  const create = useCreateTask(familyId);
  const update = useUpdateTask(familyId);
  const error = create.error ?? update.error;

  function add() {
    const value = title.trim();
    if (value && !create.isPending) create.mutate({ listId: list.id, title: value }, { onSuccess: () => setTitle("") });
  }

  return (
    <Card>
      <View>
        <Label heading>{list.title}</Label>
        {!list.canEdit ? <Label muted>Shared by {list.ownerName}</Label> : null}
      </View>
      {list.tasks.length === 0 ? <Label muted>Nothing on this list yet.</Label> : null}
      {list.tasks.map((task) => {
        const pending = update.isPending && update.variables?.id === task.id;
        const done = pending ? Boolean(update.variables?.completed) : task.completed;
        return (
          <Checkbox
            key={task.id}
            label={task.title}
            checked={done}
            strike
            disabled={!task.canEdit || update.isPending}
            onChange={(completed) => update.mutate({ id: task.id, completed })}
          />
        );
      })}
      {list.canEdit ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Input style={{ flex: 1 }} placeholder="Add a task" accessibilityLabel={`Add a task to ${list.title}`} value={title} onChangeText={setTitle} onSubmitEditing={add} returnKeyType="done" />
          <Button label="Add" disabled={!title.trim()} busy={create.isPending} onPress={add} />
        </View>
      ) : null}
      {error ? <Label danger>{error.message}</Label> : null}
    </Card>
  );
}

export default function Lists() {
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const lists = useTaskLists(familyId);
  const error = family.error ?? lists.error;
  const refresh = () => (familyId ? lists.refetch() : family.refetch());

  return (
    <Screen onRefresh={refresh}>
      <Label title>Lists</Label>
      {error && !lists.data ? <Problem error={error} retry={refresh} /> : null}
      {family.isPending || (familyId && lists.isPending) ? <Loading /> : null}
      {family.data === null ? <Label muted>Join a family to see its lists.</Label> : null}
      {lists.data?.length === 0 ? (
        <Card>
          <Label heading>No lists yet</Label>
          <Label muted>Connect Google Tasks on the website to see your lists here.</Label>
          <Button label="Open the website" secondary onPress={() => openWebsite("/settings/integrations")} />
        </Card>
      ) : null}
      {lists.data?.map((list) => <TaskList key={list.id} familyId={familyId} list={list} />)}
    </Screen>
  );
}
