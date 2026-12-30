/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import PrivacyPolicyPage from "@/app/privacy/page";
import { UnlockReset, UnlockResetGate } from "./unlock-reset";

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
});

describe("UnlockReset", () => {
  it("puts the privacy policy directly in the server HTML", () => {
    const html = renderToString(
      <UnlockReset>
        <PrivacyPolicyPage />
      </UnlockReset>,
    );
    expect(html.startsWith("<main")).toBe(true);
    expect(html).toContain("Google user data we access");
    expect(html).toContain("Limited Use requirements");
  });

  it("holds back gated pages until secrets are locked", async () => {
    const tree = (
      <UnlockReset>
        <UnlockResetGate>Private content</UnlockResetGate>
      </UnlockReset>
    );
    expect(renderToString(tree)).not.toContain("Private content");

    render(tree);
    expect(screen.queryByText("Private content")).not.toBeInTheDocument();
    expect(await screen.findByText("Private content")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith("/api/v1/secrets/lock", { method: "POST", credentials: "include" });
  });
});
