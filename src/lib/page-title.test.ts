import { pageTitle } from "./page-title";

describe("pageTitle", () => {
  it("uses the family name for family workspace pages", () => {
    expect(pageTitle("/families/jason-and-naomi-baddley", "Jason and Naomi Baddley")).toBe(
      "Jason and Naomi Baddley Family",
    );
    expect(pageTitle("/families/jason-and-naomi-baddley/members", "Jason and Naomi Baddley")).toBe(
      "Jason and Naomi Baddley Family",
    );
    expect(pageTitle("/families/jason-and-naomi-baddley/inherited-fields", "Jason and Naomi Baddley")).toBe(
      "Jason and Naomi Baddley Family",
    );
    expect(pageTitle("/families/jason-and-naomi-baddley/chat", "Jason and Naomi Baddley")).toBe(
      "Jason and Naomi Baddley Family",
    );
    expect(pageTitle("/families/jason-and-naomi-baddley/settings", "Jason and Naomi Baddley")).toBe(
      "Jason and Naomi Baddley Family",
    );
  });

  it("keeps list and create titles", () => {
    expect(pageTitle("/families")).toBe("Family");
    expect(pageTitle("/families/new")).toBe("Create immediate family");
    expect(pageTitle("/turns")).toBe("Turns");
    expect(pageTitle("/calendar")).toBe("Calendar");
    expect(pageTitle("/school")).toBe("School");
    expect(pageTitle("/dashboard")).toBe("Dashboard");
    expect(pageTitle("/lists")).toBe("Lists");
    expect(pageTitle("/tasks")).toBe("Lists");
    expect(pageTitle("/turns/family-prayer")).toBe("Turns");
    expect(pageTitle("/responsibilities")).toBe("Responsibilities");
    expect(pageTitle("/responsibilities/chores")).toBe("Responsibilities");
    expect(pageTitle("/meals")).toBe("Meals");
    expect(pageTitle("/notes")).toBe("Notes");
    expect(pageTitle("/notes/note_1")).toBe("Notes");
    expect(pageTitle("/games")).toBe("Games");
    expect(pageTitle("/settings")).toBe("Settings");
    expect(pageTitle("/settings/pincode")).toBe("Settings");
  });
});
