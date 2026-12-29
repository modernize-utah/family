export function currentHolderIds(queuePersonIds: string[], slotCount: number): string[] {
  if (queuePersonIds.length === 0) {
    return [];
  }
  if (slotCount <= 0) {
    return [queuePersonIds[0]];
  }
  return Array.from({ length: slotCount }, (_, index) => queuePersonIds[index % queuePersonIds.length]);
}

export function completeQueue(queuePersonIds: string[], participantPersonIds: string[]): string[] {
  const allowed = new Set(participantPersonIds);
  const seen = new Set<string>();
  const completed: string[] = [];
  for (const personId of queuePersonIds) {
    if (allowed.has(personId) && !seen.has(personId)) {
      seen.add(personId);
      completed.push(personId);
    }
  }
  for (const personId of participantPersonIds) {
    if (!seen.has(personId)) {
      seen.add(personId);
      completed.push(personId);
    }
  }
  return completed;
}

export function currentTaskHolderIds(queuePersonIds: string[], taskCount: number): string[] {
  return currentHolderIds(queuePersonIds, taskCount);
}

export function uniqueHolderIds(queuePersonIds: string[], slotCount: number): string[] {
  return [...new Set(currentHolderIds(queuePersonIds, slotCount))];
}

export function skipQueue(queuePersonIds: string[], personId: string, slotCount: number): string[] {
  const holders = uniqueHolderIds(queuePersonIds, slotCount);
  if (!holders.includes(personId)) {
    throw new Error("Skip applies to a current holder");
  }
  return [...queuePersonIds.filter((id) => id !== personId), personId];
}

function rotateLeft(queuePersonIds: string[]): string[] {
  if (queuePersonIds.length <= 1) {
    return [...queuePersonIds];
  }
  return [...queuePersonIds.slice(1), queuePersonIds[0]];
}

function rotateRight(queuePersonIds: string[]): string[] {
  if (queuePersonIds.length <= 1) {
    return [...queuePersonIds];
  }
  return [queuePersonIds[queuePersonIds.length - 1], ...queuePersonIds.slice(0, -1)];
}

export function advanceQueue(
  queuePersonIds: string[],
  participantPersonIds: string[],
  slotCount: number,
): { queuePersonIds: string[]; roundReset: boolean } {
  if (slotCount > 0) {
    const rotated = rotateLeft(queuePersonIds);
    if (sameIdList(rotated, participantPersonIds)) {
      return { queuePersonIds: [...participantPersonIds], roundReset: true };
    }
    return { queuePersonIds: rotated, roundReset: false };
  }
  const remaining = queuePersonIds.slice(1);
  if (remaining.length === 0) {
    return { queuePersonIds: [...participantPersonIds], roundReset: true };
  }
  return { queuePersonIds: remaining, roundReset: false };
}

export function advanceTaskQueue(
  queuePersonIds: string[],
  participantPersonIds: string[],
  taskCount: number,
): { queuePersonIds: string[]; roundReset: boolean } {
  const queue = completeQueue(queuePersonIds, participantPersonIds);
  if (taskCount <= 1) {
    return advanceQueue(queue, participantPersonIds, taskCount);
  }
  const rotated = rotateRight(queue);
  if (sameIdList(rotated, participantPersonIds)) {
    return { queuePersonIds: [...participantPersonIds], roundReset: true };
  }
  return { queuePersonIds: rotated, roundReset: false };
}

export function gotoQueue(participantPersonIds: string[], personId: string): string[] {
  const index = participantPersonIds.indexOf(personId);
  if (index < 0) {
    throw new Error("Go To applies to a participant");
  }
  return participantPersonIds.slice(index);
}

export function gotoTaskQueue(participantPersonIds: string[], personId: string, taskCount: number): string[] {
  if (taskCount <= 1) {
    return gotoQueue(participantPersonIds, personId);
  }
  const index = participantPersonIds.indexOf(personId);
  if (index < 0) {
    throw new Error("Go To applies to a participant");
  }
  return [...participantPersonIds.slice(index), ...participantPersonIds.slice(0, index)];
}

export function resetQueue(participantPersonIds: string[]): string[] {
  return [...participantPersonIds];
}

export function sameIdList(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
