import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const origin = "https://family.test";
const source = readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");

function load(windows: Array<{ url: string; focused?: boolean }> = []) {
  const handlers: Record<string, (event: object) => void> = {};
  const clients = windows.map((client) => {
    const item = {
      ...client,
      focus: jest.fn(async (): Promise<unknown> => item),
      navigate: jest.fn(async (url: string) => ({ url })),
    };
    return item;
  });
  const showNotification = jest.fn(async () => undefined);
  const openWindow = jest.fn(async () => undefined);
  vm.runInNewContext(source, {
    URL,
    self: {
      location: { origin },
      navigator: { userAgent: "AppleWebKit Chrome" },
      addEventListener: (name: string, handler: (event: object) => void) => (handlers[name] = handler),
      clients: { matchAll: async () => clients, openWindow },
      registration: { showNotification },
    },
  });
  const fire = async (name: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[name]({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return {
    clients,
    showNotification,
    openWindow,
    push: (data: object) => fire("push", { data: { json: () => data } }),
    click: (url: string) => fire("notificationclick", { notification: { close: jest.fn(), data: { url } } }),
  };
}

const message = { title: "Sam", body: "Hi", url: "/messages/c1", tag: "conversation:c1", skipWhenOpen: true };

describe("service worker", () => {
  it("shows a grouped notification", async () => {
    const sw = load();
    await sw.push(message);
    expect(sw.showNotification).toHaveBeenCalledWith(
      "Sam",
      expect.objectContaining({ tag: "conversation:c1", renotify: true, data: { url: `${origin}/messages/c1` } }),
    );
  });

  it("skips a message for the focused conversation", async () => {
    const sw = load([{ url: `${origin}/messages/c1`, focused: true }]);
    await sw.push(message);
    expect(sw.showNotification).not.toHaveBeenCalled();
  });

  it("navigates an open window or opens a new one", async () => {
    const open = load([{ url: `${origin}/home` }]);
    await open.click(`${origin}/meals?request=r1`);
    expect(open.clients[0].navigate).toHaveBeenCalledWith(`${origin}/meals?request=r1`);
    const closed = load();
    await closed.click(`${origin}/meals`);
    expect(closed.openWindow).toHaveBeenCalledWith(`${origin}/meals`);
  });

  it("never opens another origin", async () => {
    const sw = load();
    await sw.click("https://evil.test/x");
    await sw.click(`${origin}//evil.test/x`);
    expect(sw.openWindow.mock.calls).toEqual([[`${origin}/home`], [`${origin}/home`]]);
  });
});
