import { bioPlainText, isEmptyBio, sanitizeBioHtml } from "@/lib/sanitize-bio";

describe("sanitizeBioHtml", () => {
  it("wraps plain text and keeps allowed formatting", () => {
    expect(sanitizeBioHtml("Hello\n\nFamily")).toBe("<p>Hello</p><p>Family</p>");
    expect(sanitizeBioHtml("<p>Hello <strong>family</strong></p>")).toBe("<p>Hello <strong>family</strong></p>");
  });

  it("strips scripts, attributes, and unknown tags", () => {
    expect(sanitizeBioHtml('<p onclick="alert(1)">Hi</p><script>alert(1)</script><img src=x>')).toBe("<p>Hi</p>");
  });

  it("treats empty editor markup as empty", () => {
    expect(isEmptyBio("<p></p>")).toBe(true);
    expect(sanitizeBioHtml("<p></p>")).toBe("");
    expect(bioPlainText("<p>Hello <em>there</em></p>")).toBe("Hello there");
  });
});
