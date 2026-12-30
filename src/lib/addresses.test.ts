import { AddressInputError, formatAddress, normalizeAddress } from "./addresses";

describe("addresses", () => {
  it("requires the postal fields", () => {
    expect(() => normalizeAddress({ label: "Home" })).toThrow(AddressInputError);
  });

  it("trims and keeps a primary flag", () => {
    expect(
      normalizeAddress({
        label: " Home ",
        line1: " 1 Main St ",
        city: "Provo",
        region: "UT",
        postalCode: "84601",
        country: "United States",
        isPrimary: true,
      }),
    ).toEqual({
      label: "Home",
      line1: "1 Main St",
      line2: "",
      city: "Provo",
      region: "UT",
      postalCode: "84601",
      country: "United States",
      isPrimary: true,
    });
  });

  it("formats a mailing address", () => {
    expect(
      formatAddress({
        line1: "1 Main St",
        line2: "Apt 2",
        city: "Provo",
        region: "UT",
        postalCode: "84601",
        country: "United States",
      }),
    ).toBe("1 Main St\nApt 2\nProvo, UT, 84601\nUnited States");
  });
});
