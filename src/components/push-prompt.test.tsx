/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NotificationSettings } from "./notification-settings";
import { PushPrompt } from "./push-prompt";
import { reloadPushState } from "@/lib/push-client";

jest.mock("next/navigation", () => ({ usePathname: () => "/home" }));
jest.mock("../hooks/use-me", () => ({ useMe: () => ({ data: undefined }) }));

let installed = true;
let userId = "user_ada";
let publicKey: string | null = "AAAA";
let subscription: object | null = null;
const notification = { permission: "default", requestPermission: jest.fn() };
const unsubscribe = jest.fn(async () => {
  subscription = null;
  return true;
});
const makeSubscription = () => ({
  endpoint: "https://fcm.googleapis.com/x",
  options: {},
  unsubscribe,
  toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: {} }),
});
const registration = {
  pushManager: {
    getSubscription: async () => subscription,
    subscribe: async () => (subscription = makeSubscription()),
  },
};
const fetchMock = jest.fn(async (_path: string, init?: RequestInit) =>
  init?.method
    ? { status: 204, ok: true }
    : { status: 200, ok: true, json: async () => ({ publicKey, userId }) },
);
const calls = () => fetchMock.mock.calls.filter(([, init]) => init?.method).map(([path, init]) => `${init?.method} ${path}`);

beforeEach(async () => {
  installed = true;
  userId = "user_ada";
  publicKey = "AAAA";
  subscription = null;
  notification.permission = "default";
  notification.requestPermission.mockImplementation(async () => (notification.permission = "granted"));
  window.localStorage.clear();
  Object.assign(window, {
    fetch: fetchMock,
    PushManager: class {},
    Notification: notification,
    matchMedia: () => ({ matches: installed }),
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register: async () => registration, getRegistration: async () => registration, ready: Promise.resolve(registration) },
  });
  jest.clearAllMocks();
  await reloadPushState();
});

describe("push opt-in", () => {
  it("asks for permission only after a tap, then restores it on the next load", async () => {
    render(<PushPrompt />);
    const button = await screen.findByRole("button", { name: "Turn on notifications" });
    expect(notification.requestPermission).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(calls()).toEqual(["POST /api/bff/push"]));
    await waitFor(() => expect(screen.queryByRole("button")).not.toBeInTheDocument());
    await reloadPushState();
    expect(calls()).toEqual(["POST /api/bff/push", "POST /api/bff/push"]);
  });

  it("requires a different user on the same device to opt in", async () => {
    window.localStorage.setItem("family.push.optIn.user_ada", "1");
    notification.permission = "granted";
    subscription = makeSubscription();
    userId = "user_ben";
    await reloadPushState();
    render(<PushPrompt />);
    expect(await screen.findByRole("button", { name: "Turn on notifications" })).toBeInTheDocument();
    expect(unsubscribe).toHaveBeenCalled();
    expect(calls()).toEqual([]);
  });

  it("remembers a dismissed prompt", async () => {
    render(<PushPrompt />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    await reloadPushState();
    await waitFor(() => expect(screen.queryByRole("button")).not.toBeInTheDocument());
  });

  it("turns notifications on, tests them, and turns them off in settings", async () => {
    render(<NotificationSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on notifications" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send test notification" }));
    expect(await screen.findByText("Test notification sent.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(await screen.findByText("Notifications are off on this device.")).toBeInTheDocument();
    expect(calls()).toEqual(["POST /api/bff/push", "POST /api/bff/push/test", "DELETE /api/bff/push"]);
  });

  it("explains blocked permission and regular browser tabs", async () => {
    notification.permission = "denied";
    await reloadPushState();
    render(<NotificationSettings />);
    expect(await screen.findByText(/Notifications are blocked/)).toBeInTheDocument();
    installed = false;
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText(/Install Family/)).toBeInTheDocument();
  });
});
