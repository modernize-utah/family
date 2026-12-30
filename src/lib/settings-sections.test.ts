import { SETTINGS_SECTION_TABS, settingsSectionFromPath } from "./settings-sections";

describe("settings sections", () => {
  it("builds the settings master-detail tabs", () => {
    expect(SETTINGS_SECTION_TABS.map((tab) => tab.label)).toEqual([
      "Family",
      "Emergency Contacts",
      "Meals",
      "Notifications",
      "Theme",
      "Sign-in",
      "Pincode",
      "Integrations",
      "Workspace",
      "App",
    ]);
  });

  it("keeps the matching tab active on a settings page", () => {
    expect(settingsSectionFromPath("/settings")).toBe("family");
    expect(settingsSectionFromPath("/settings/family")).toBe("family");
    expect(settingsSectionFromPath("/settings/emergency-contacts")).toBe("emergency-contacts");
    expect(settingsSectionFromPath("/settings/meals")).toBe("meals");
    expect(settingsSectionFromPath("/settings/notifications")).toBe("notifications");
    expect(settingsSectionFromPath("/settings/theme")).toBe("theme");
    expect(settingsSectionFromPath("/settings/password")).toBe("family");
    expect(settingsSectionFromPath("/settings/sign-in")).toBe("sign-in");
    expect(settingsSectionFromPath("/settings/pincode")).toBe("pincode");
    expect(settingsSectionFromPath("/settings/integrations")).toBe("integrations");
    expect(settingsSectionFromPath("/settings/workspace")).toBe("workspace");
    expect(settingsSectionFromPath("/settings/app")).toBe("app");
  });
});
