import { normalizeCanvasHost, parseCanvasFeedUrl } from "@/server/canvas/host";

describe("normalizeCanvasHost", () => {
  it("normalizes a school URL to a hostname", () => {
    expect(normalizeCanvasHost("https://School.Instructure.com/courses")).toBe("school.instructure.com");
    expect(normalizeCanvasHost("school.instructure.com")).toBe("school.instructure.com");
  });

  it("rejects IP addresses", () => {
    expect(() => normalizeCanvasHost("https://127.0.0.1")).toThrow("valid Canvas hostname");
  });
});

describe("parseCanvasFeedUrl", () => {
  it("accepts a Canvas calendar feed on the same host", () => {
    expect(
      parseCanvasFeedUrl("https://school.instructure.com/feeds/calendars/user_abc.ics", "school.instructure.com"),
    ).toEqual({
      host: "school.instructure.com",
      url: "https://school.instructure.com/feeds/calendars/user_abc.ics",
    });
  });

  it("rejects a feed from another host", () => {
    expect(() =>
      parseCanvasFeedUrl("https://other.instructure.com/feeds/calendars/user_abc.ics", "school.instructure.com"),
    ).toThrow("same Canvas school");
  });
});
