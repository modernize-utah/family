/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeSwitcher } from "./theme-switcher";

const setTheme = jest.fn();
let theme = "dark";

jest.mock("next-themes", () => ({
  useTheme: () => ({ theme, setTheme }),
}));

function openMenu() {
  render(<ThemeSwitcher />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Change theme" }), { key: "Enter" });
}

describe("ThemeSwitcher", () => {
  beforeEach(() => {
    setTheme.mockReset();
    theme = "dark";
  });

  it("offers dark, light, and system and marks the current choice", () => {
    theme = "system";
    openMenu();

    expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Dark", "Light", "System"]);
    expect(screen.getByRole("menuitemradio", { name: "System" })).toBeChecked();
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).not.toBeChecked();
  });

  it.each([
    ["Dark", "dark"],
    ["Light", "light"],
    ["System", "system"],
  ])("applies the %s theme", (label, value) => {
    openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: label }));
    expect(setTheme).toHaveBeenCalledWith(value);
  });
});
