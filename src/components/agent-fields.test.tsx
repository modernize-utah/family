/**
 * @jest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { AgentFieldToken, useAgentFields } from "./agent-fields";
import { AgentMarkdown } from "./agent-markdown";
import { SecretRevealProvider } from "./secret-reveal";

const TOKEN = "{{field:p:f:n}}";

function Harness() {
  const fields = useAgentFields([TOKEN]);
  return <AgentMarkdown text={`Code: ${TOKEN}`} allowExternalLinks renderToken={(token) => <AgentFieldToken token={token} source={fields} />} />;
}

it("reveals a secret token after unlocking", async () => {
  let unlocked = false;
  global.fetch = jest.fn(async (path: string) => {
    if (path !== "/api/v1/secrets/resolve") unlocked = true;
    const field = { fieldId: "f", label: "Locker", secret: true, locked: !unlocked, value: unlocked ? "locker-42" : null, valueKind: "short" };
    return { ok: true, status: 200, json: async () => ({ unlocked, fields: { [TOKEN]: field } }) };
  }) as unknown as typeof fetch;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })}>
      <SecretRevealProvider>
        <Harness />
      </SecretRevealProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Show Locker" }));
  fireEvent.change(screen.getByLabelText("Pincode"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
  expect(await screen.findByText("locker-42")).toBeInTheDocument();
});

it("renders no HTML, images, or unsafe links", () => {
  const { container } = render(
    <AgentMarkdown
      text={'<img src="x"> ![pic](https://e.test/a.png) [bad](javascript:alert) [ok](/meals)\n\n- **one**\n- two'}
      allowExternalLinks
      renderToken={() => null}
    />,
  );
  expect(container.querySelector("img")).toBeNull();
  expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/meals"]);
  expect(container.querySelectorAll("li")).toHaveLength(2);
});
