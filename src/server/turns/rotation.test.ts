import {
  advanceQueue,
  advanceTaskQueue,
  completeQueue,
  currentHolderIds,
  currentTaskHolderIds,
  gotoQueue,
  gotoTaskQueue,
  skipQueue,
  uniqueHolderIds,
} from "@/server/turns/rotation";

const ada = "person_ada";
const ben = "person_ben";
const cara = "person_cara";
const order = [ada, ben, cara];

describe("turn rotation", () => {
  it("starts a simple turn on the first listed person", () => {
    expect(currentHolderIds(order, 0)).toEqual([ada]);
  });

  it("advances a simple turn to the next person", () => {
    expect(advanceQueue(order, order, 0)).toEqual({
      queuePersonIds: [ben, cara],
      roundReset: false,
    });
  });

  it("defers a skipped person until everyone else has taken a turn", () => {
    const afterSkip = skipQueue(order, ada, 0);
    expect(afterSkip).toEqual([ben, cara, ada]);
    const afterBen = advanceQueue(afterSkip, order, 0);
    expect(afterBen.queuePersonIds).toEqual([cara, ada]);
    const afterCara = advanceQueue(afterBen.queuePersonIds, order, 0);
    expect(afterCara.queuePersonIds).toEqual([ada]);
    expect(advanceQueue(afterCara.queuePersonIds, order, 0)).toEqual({
      queuePersonIds: order,
      roundReset: true,
    });
  });

  it("assigns slots by wrapping the remaining queue", () => {
    expect(currentHolderIds(order, 5)).toEqual([ada, ben, cara, ada, ben]);
    expect(uniqueHolderIds(order, 5)).toEqual([ada, ben, cara]);
  });

  it("rotates every slot one step on next", () => {
    expect(advanceQueue(order, order, 3)).toEqual({
      queuePersonIds: [ben, cara, ada],
      roundReset: false,
    });
    expect(currentHolderIds([ben, cara, ada], 3)).toEqual([ben, cara, ada]);
  });

  it("lets extra people wait when there are fewer slots than participants", () => {
    const people = [ada, ben, cara, "person_dee"];
    expect(currentHolderIds(people, 2)).toEqual([ada, ben]);
    expect(advanceQueue(people, people, 2)).toEqual({
      queuePersonIds: [ben, cara, "person_dee", ada],
      roundReset: false,
    });
    expect(currentHolderIds([ben, cara, "person_dee", ada], 2)).toEqual([ben, cara]);
  });

  it("starts a slotted round over after a full cycle", () => {
    const afterTwo = advanceQueue([cara, ada, ben], order, 3);
    expect(afterTwo).toEqual({
      queuePersonIds: order,
      roundReset: true,
    });
  });

  it("reassigns every slot after skip", () => {
    const skipped = skipQueue(order, ada, 3);
    expect(skipped).toEqual([ben, cara, ada]);
    expect(currentHolderIds(skipped, 3)).toEqual([ben, cara, ada]);
  });

  it("rejects skip for someone who is not a current holder", () => {
    expect(() => skipQueue(order, cara, 0)).toThrow("Skip applies to a current holder");
  });

  it("sets a simple turn to the selected person and keeps later participants", () => {
    expect(gotoQueue(order, cara)).toEqual([cara]);
    expect(currentHolderIds(gotoQueue(order, ben), 0)).toEqual([ben]);
    expect(gotoQueue(order, ben)).toEqual([ben, cara]);
    expect(advanceQueue(gotoQueue(order, ben), order, 0)).toEqual({
      queuePersonIds: [cara],
      roundReset: false,
    });
  });

  it("rejects go to for someone who is not a participant", () => {
    expect(() => gotoQueue(order, "person_dee")).toThrow("Go To applies to a participant");
  });

  it("assigns each task to the matching participant and rotates tasks forward", () => {
    const people = [ada, ben, cara, "person_dee"];
    expect(currentTaskHolderIds(people, 4)).toEqual(people);
    expect(advanceTaskQueue(people, people, 4)).toEqual({
      queuePersonIds: ["person_dee", ada, ben, cara],
      roundReset: false,
    });
    expect(currentTaskHolderIds(["person_dee", ada, ben, cara], 4)).toEqual(["person_dee", ada, ben, cara]);
    expect(advanceTaskQueue([ben, cara, "person_dee", ada], people, 4)).toEqual({
      queuePersonIds: people,
      roundReset: true,
    });
  });

  it("restores missing participants before rotating a task queue", () => {
    expect(completeQueue([ben, cara], order)).toEqual([ben, cara, ada]);
    expect(advanceTaskQueue([ben, cara], order, 3)).toEqual({
      queuePersonIds: [ada, ben, cara],
      roundReset: true,
    });
  });

  it("keeps every participant in order when going to a person on a multi-task responsibility", () => {
    expect(gotoTaskQueue(order, cara, 3)).toEqual([cara, ada, ben]);
    expect(gotoTaskQueue(order, ben, 1)).toEqual([ben, cara]);
  });
});
