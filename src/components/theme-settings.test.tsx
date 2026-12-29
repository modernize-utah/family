/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeSettings } from "./theme-settings";

const setTheme = jest.fn();
let theme = "dark";

jest.mock("next-themes", () => ({
  useTheme: () => ({ theme, setTheme }),
}));

describe("theme settings", () => {
  beforeEach(() => {
    setTheme.mockReset();
    theme = "dark";
  });

  it("lets the member choose light, dark, or system", () => {
    render(<ThemeSettings />);

    const themeSelect = screen.getByLabelText("Theme");
    expect(themeSelect).toHaveValue("dark");
    expect(screen.getByRole("option", { name: "Light" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Dark" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "System" })).toBeInTheDocument();

    fireEvent.change(themeSelect, { target: { value: "system" } });
    expect(setTheme).toHaveBeenCalledWith("system");
  });
});
