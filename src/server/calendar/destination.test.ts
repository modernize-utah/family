import { isCalendarDestination } from "@/server/calendar/constants";

describe("calendar destinations", () => {
  it("accepts personal and family destinations", () => {
    expect(isCalendarDestination("personal")).toBe(true);
    expect(isCalendarDestination("family")).toBe(true);
    expect(isCalendarDestination("local")).toBe(false);
  });
});
