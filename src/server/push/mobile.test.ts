import { generateKeyPairSync, verify } from "node:crypto";
import {
  deleteMobilePushDevice,
  deleteOwnerMobilePushDevice,
  findMobilePushDevice,
  listActiveMobilePushDevices,
  saveMobilePushDevice,
} from "@/server/db/mobile-push-records";
import { findPersonForUser } from "@/server/db/profile-records";
import { findActiveSessionId, listActivePushSubscriptions } from "@/server/db/push-records";
import { authenticateMobile } from "@/server/mobile/auth";
import { pushConfigured, pushToPeople, sendMobilePush } from "@/server/push/dispatch";
import { fcmConfig } from "@/server/push/fcm";
import { mobilePushStatus, registerMobilePush, removeMobilePush, testMobilePush, withMobilePush } from "@/server/push/mobile";
import { withPushSession } from "@/server/push/route";

jest.mock("@vercel/functions", () => ({ metric: jest.fn() }));
jest.mock("../db/mobile-push-records", () => ({
  deleteMobilePushDevice: jest.fn(async () => undefined),
  deleteOwnerMobilePushDevice: jest.fn(async () => undefined),
  findMobilePushDevice: jest.fn(),
  listActiveMobilePushDevices: jest.fn(),
  saveMobilePushDevice: jest.fn(async () => undefined),
}));
jest.mock("../db/push-records", () => ({
  deletePushSubscription: jest.fn(),
  findActiveSessionId: jest.fn(),
  listActivePushSubscriptions: jest.fn(),
}));
jest.mock("../db/profile-records", () => ({ findPersonForUser: jest.fn() }));
jest.mock("../mobile/auth", () => ({
  authenticateMobile: jest.fn(),
  presentsCredential: (headers: Headers) => headers.has("authorization"),
}));
jest.mock("./route", () => ({ withPushSession: jest.fn() }));

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const device = { id: "d1", personId: "p1", userId: "u1", sessionId: null, mobileSessionId: "m1", token: "t".repeat(40), platform: "android" };
const caller = { userId: "u1", owner: { sessionId: null, mobileSessionId: "m1" } } as const;
const notification = { title: "Hello", body: "Dinner is ready", url: "/home", tag: "tag" };
let run = 0;
let delivery: () => Response;

const configure = () => {
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
    project_id: "family-test",
    client_email: `push${++run}@example.com`,
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });
};
const calls = () => jest.mocked(fetch).mock.calls;
const bearer = () => new Request("https://family.test/api/mobile/push", { headers: { authorization: "Bearer x" } });

beforeEach(() => {
  jest.clearAllMocks();
  configure();
  delivery = () => Response.json({ name: "ok" });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(global, "fetch").mockImplementation(async (url) =>
    String(url).includes("oauth2") ? Response.json({ access_token: "google", expires_in: 3600 }) : delivery(),
  );
  jest.mocked(listActivePushSubscriptions).mockResolvedValue([]);
  jest.mocked(listActiveMobilePushDevices).mockResolvedValue([device]);
  jest.mocked(findMobilePushDevice).mockResolvedValue(device);
  jest.mocked(findPersonForUser).mockResolvedValue({ id: "p1" } as Awaited<ReturnType<typeof findPersonForUser>>);
});

afterEach(() => {
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  jest.restoreAllMocks();
});

describe("FCM delivery", () => {
  it("is off without a valid service account", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT = "not json";
    expect(fcmConfig()).toBeNull();
    expect(await sendMobilePush(device, notification)).toBe(false);
    await pushToPeople(["p1"], () => notification);
    expect(listActiveMobilePushDevices).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("signs in to Google once and sends the notification", async () => {
    expect(pushConfigured()).toBe(true);
    await pushToPeople(["p1", "p1"], () => notification);
    expect(await sendMobilePush(device, notification)).toBe(true);
    expect(listActiveMobilePushDevices).toHaveBeenCalledWith(["p1"]);
    expect(calls()).toHaveLength(3);

    const assertion = (calls()[0][1]?.body as URLSearchParams).get("assertion") ?? "";
    const [header, claims, signature] = assertion.split(".");
    expect(verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);

    const [url, init] = calls()[1];
    expect(url).toBe("https://fcm.googleapis.com/v1/projects/family-test/messages:send");
    expect(init?.headers).toMatchObject({ authorization: "Bearer google" });
    expect(JSON.parse(String(init?.body)).message).toMatchObject({
      token: device.token,
      notification: { title: "Hello", body: "Dinner is ready" },
      data: { url: "/home", tag: "tag" },
    });
  });

  it("removes only devices FCM reports as unregistered", async () => {
    delivery = () => Response.json({ error: {} }, { status: 404 });
    expect(await sendMobilePush(device, notification)).toBe(false);
    expect(deleteMobilePushDevice).not.toHaveBeenCalled();

    delivery = () => Response.json({ error: { details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
    expect(await sendMobilePush(device, notification)).toBe(false);
    expect(deleteMobilePushDevice).toHaveBeenCalledWith("d1");
  });

  it("gets a new Google token after a 401", async () => {
    delivery = () => Response.json({}, { status: 401 });
    await sendMobilePush(device, notification);
    await sendMobilePush(device, notification);
    expect(calls().filter(([url]) => String(url).includes("oauth2"))).toHaveLength(2);
  });
});

describe("mobile push registration", () => {
  it("ties an Expo device to its mobile session", async () => {
    jest.mocked(authenticateMobile).mockResolvedValue({ tenantId: "t1", userId: "u1", method: "mobile", mobileSessionId: "m1" });
    const response = await withMobilePush(bearer(), (c) => registerMobilePush(c, { token: device.token, platform: "android" }));
    expect(response.status).toBe(204);
    expect(saveMobilePushDevice).toHaveBeenCalledWith({
      token: device.token, platform: "android", personId: "p1", userId: "u1", sessionId: null, mobileSessionId: "m1",
    });
  });

  it("rejects a bad token without trying the cookie", async () => {
    jest.mocked(authenticateMobile).mockResolvedValue(null);
    expect((await withMobilePush(bearer(), mobilePushStatus)).status).toBe(401);
    expect(withPushSession).not.toHaveBeenCalled();
  });

  it("ties a wrapper device to its web session", async () => {
    jest.mocked(withPushSession).mockImplementation(async (_request, handler) =>
      handler({ tenantId: "t1", userId: "u1", method: "session" }, "cookie"),
    );
    jest.mocked(findActiveSessionId).mockResolvedValue("s1");
    await withMobilePush(new Request("https://family.test/api/mobile/push"), removeMobilePush);
    expect(deleteOwnerMobilePushDevice).toHaveBeenCalledWith({ sessionId: "s1", mobileSessionId: null });
  });

  it("validates input and reports status", async () => {
    await expect(registerMobilePush(caller, { token: "short", platform: "web" })).rejects.toThrow();
    expect(await (await mobilePushStatus(caller)).json()).toEqual({ available: true, enabled: true, userId: "u1" });
    expect((await testMobilePush(caller)).status).toBe(204);
    delivery = () => Response.json({}, { status: 500 });
    expect((await testMobilePush(caller)).status).toBe(502);
  });
});
