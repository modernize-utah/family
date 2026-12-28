import { SETTINGS_SECTION_TABS, settingsSectionFromPath } from "./settings-sections";

describe("settings sections", () => {
  it("builds the settings master-detail tabs", () => {
    expect(SETTINGS_SECTION_TABS.map((tab) => tab.label)).toEqual([
      "Family",
      "Password",
      "Pincode",
      "Integrations",
      "Workspace",
      "App",
    ]);
  });

  it("keeps the matching tab active on a settings page", () => {
    expect(settingsSectionFromPath("/settings")).toBe("family");
    expect(settingsSectionFromPath("/settings/family")).toBe("family");
    expect(settingsSectionFromPath("/settings/password")).toBe("password");
    expect(settingsSectionFromPath("/settings/pincode")).toBe("pincode");
    expect(settingsSectionFromPath("/settings/integrations")).toBe("integrations");
    expect(settingsSectionFromPath("/settings/workspace")).toBe("workspace");
    expect(settingsSectionFromPath("/settings/app")).toBe("app");
  });
});
