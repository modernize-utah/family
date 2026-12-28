export function currentHolderIds(queuePersonIds: string[], slotCount: number): string[] {
  if (queuePersonIds.length === 0) {
    return [];
  }
  if (slotCount <= 0) {
    return [queuePersonIds[0]];
  }
  return Array.from({ length: slotCount }, (_, index) => queuePersonIds[index % queuePersonIds.length]);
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

export function gotoQueue(participantPersonIds: string[], personId: string): string[] {
  const index = participantPersonIds.indexOf(personId);
  if (index < 0) {
    throw new Error("Go To applies to a participant");
  }
  return participantPersonIds.slice(index);
}

export function resetQueue(participantPersonIds: string[]): string[] {
  return [...participantPersonIds];
}

export function sameIdList(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
