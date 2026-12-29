/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { LandingHome } from "./landing-home";

jest.mock("../server/auth/actions", () => ({
  signInWithMuAuth: jest.fn(),
  signInChildWithMuAuth: jest.fn(),
}));

describe("LandingHome", () => {
  it("shows Family is Life messaging and icon-only parent and child sign-in", () => {
    render(<LandingHome signInConfigured />);

    expect(screen.getByRole("heading", { name: "A private home for the people you love." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What Family is Life can do" })).toBeInTheDocument();
    expect(screen.queryByText(/boilerplate/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/JWT/i)).not.toBeInTheDocument();

    const parent = screen.getByRole("button", { name: "Parent Sign-in" });
    const child = screen.getByRole("button", { name: "Child Sign-in" });
    expect(parent).toHaveTextContent("");
    expect(child).toHaveTextContent("");
    expect(screen.getByRole("img", { name: "Family is Life" })).toHaveAttribute(
      "src",
      expect.stringContaining("fil-logo.png"),
    );
  });
});
