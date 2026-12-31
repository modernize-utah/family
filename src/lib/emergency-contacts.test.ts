import { isDirectoryEmergencyPriority, isEmergencyPriority, relationshipLabel } from "./emergency-contacts";

describe("emergency contacts", () => {
  it("accepts primary, secondary, and alternate", () => {
    expect(isEmergencyPriority("primary")).toBe(true);
    expect(isEmergencyPriority("alternate")).toBe(true);
    expect(isEmergencyPriority("backup")).toBe(false);
    expect(isDirectoryEmergencyPriority("none")).toBe(true);
  });

  it("labels a contact from the member's side", () => {
    expect(relationshipLabel("Mom", "Dad")).toBe("Mom's Dad");
    expect(relationshipLabel("Dad", "Mom")).toBe("Dad's Mom");
    expect(relationshipLabel("Mom", "Sister")).toBe("Mom's Sister");
    expect(relationshipLabel("Jason", "Niece", "Sister")).toBe("Jason's Niece through Sister");
  });
});
