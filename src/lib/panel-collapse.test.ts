/**
 * @jest-environment jsdom
 */
import { panelCollapseKey, readPanelCollapsed, writePanelCollapsed } from "./panel-collapse";

describe("panel collapse storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("stores collapse by panel name and user", () => {
    writePanelCollapsed("user_ada", "Family", true);
    writePanelCollapsed("user_ada", "Settings", false);
    writePanelCollapsed("user_byron", "Family", false);

    expect(panelCollapseKey("user_ada", "Family")).toBe("family.panel.collapsed.user_ada.Family");
    expect(readPanelCollapsed("user_ada", "Family")).toBe(true);
    expect(readPanelCollapsed("user_ada", "Settings")).toBe(false);
    expect(readPanelCollapsed("user_byron", "Family")).toBe(false);
  });
});
