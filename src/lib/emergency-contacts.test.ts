import { isEmergencyPriority, relationshipLabel } from "./emergency-contacts";

describe("emergency contacts", () => {
  it("accepts only primary and secondary", () => {
    expect(isEmergencyPriority("primary")).toBe(true);
    expect(isEmergencyPriority("backup")).toBe(false);
  });

  it("labels a contact from the member's side", () => {
    expect(relationshipLabel("Mom", "Dad")).toBe("Mom's Dad");
    expect(relationshipLabel("Dad", "Mom")).toBe("Dad's Mom");
    expect(relationshipLabel("Mom", "Sister")).toBe("Mom's Sister");
  });
});
