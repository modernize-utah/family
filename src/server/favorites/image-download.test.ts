import { downloadImage, isPublicAddress, parseImageUrl } from "./image-download";

const publicTarget = { address: "93.184.216.34", family: 4 };

it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::", "nope"])(
  "blocks %s",
  (address) => expect(isPublicAddress(address)).toBe(false),
);

it.each(["8.8.8.8", "2606:4700::1111"])("allows %s", (address) => expect(isPublicAddress(address)).toBe(true));

it.each(["http://example.com/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://localhost/a", "https://example.com:8443/a", "https://u:p@example.com/a", "file:///etc/passwd"])(
  "rejects %s",
  (url) => expect(() => parseImageUrl(url)).toThrow(),
);

it("follows redirects and rechecks each host", async () => {
  const resolve = jest.fn(async () => publicTarget);
  const fetchHop = jest.fn().mockResolvedValueOnce({ redirect: "https://cdn.example.com/b.png" }).mockResolvedValueOnce({ data: Buffer.from("ok") });
  await expect(downloadImage("https://example.com/a.png", { resolve, fetchHop })).resolves.toEqual(Buffer.from("ok"));
  expect(resolve.mock.calls).toEqual([["example.com"], ["cdn.example.com"]]);
});

it("stops redirects to private addresses and endless redirects", async () => {
  const resolve = jest.fn(async (host: string) => (host === "evil.example.com" ? { address: "10.0.0.1", family: 4 } : publicTarget));
  const toPrivate = jest.fn().mockResolvedValue({ redirect: "https://evil.example.com/x" });
  await expect(downloadImage("https://example.com/a", { resolve, fetchHop: toPrivate })).rejects.toThrow("not allowed");
  expect(toPrivate).toHaveBeenCalledTimes(1);
  const loop = jest.fn().mockResolvedValue({ redirect: "/again" });
  await expect(downloadImage("https://example.com/a", { resolve, fetchHop: loop })).rejects.toThrow("too many");
});
