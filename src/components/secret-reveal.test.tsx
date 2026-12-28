/**
 * @jest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { SecretFieldValue, SecretRevealProvider } from "./secret-reveal";

function Harness() {
  const [unlocked, setUnlocked] = useState(false);
  return (
    <SecretRevealProvider>
      <button type="button" onClick={() => setUnlocked(true)}>
        Mark unlocked
      </button>
      <SecretFieldValue
        fieldId="locker"
        label="Locker Code"
        value={unlocked ? "4242" : null}
        unlocked={unlocked}
      />
      <SecretFieldValue fieldId="ssn" label="SSN" value={unlocked ? "111-22-3333" : null} unlocked={unlocked} />
    </SecretRevealProvider>
  );
}

describe("secret field visibility", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("asks for a PIN once, then lets each secret hide and show without another prompt", async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    })) as unknown as typeof fetch;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText("Locker Code hidden")).toBeInTheDocument();
    expect(screen.getByLabelText("SSN hidden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show Locker Code" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Pincode")).toHaveAttribute("type", "password");

    fireEvent.change(screen.getByLabelText("Pincode"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark unlocked" }));

    await waitFor(() => {
      expect(screen.getByText("4242")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("SSN hidden")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide Locker Code" }));
    expect(screen.getByLabelText("Locker Code hidden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show SSN" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("111-22-3333")).toBeInTheDocument();
  });
});
