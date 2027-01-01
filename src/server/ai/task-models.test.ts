import { pickScreeningModel, pickTaskModel } from "@/server/ai/task-models";
import { testModel } from "@/server/ai/test-fixtures";

const catalog = [
  testModel({ id: "cheap", isDefault: false, inputRate: 0.1, outputRate: 0.4, inputModalities: ["text"] }),
  testModel({
    id: "default",
    isDefault: true,
    inputRate: 2,
    outputRate: 8,
    inputModalities: ["text", "image", "pdf"],
  }),
  testModel({
    id: "vision",
    isDefault: false,
    inputRate: 0.2,
    outputRate: 0.6,
    inputModalities: ["text", "image", "pdf"],
  }),
];

describe("task models", () => {
  it("uses the catalog default for generation", () => {
    expect(pickTaskModel(catalog)?.id).toBe("default");
  });

  it("falls back to a capable model when the default cannot read the source", () => {
    expect(pickTaskModel(catalog, { images: true })?.id).toBe("default");
    expect(pickTaskModel(catalog.filter((model) => model.id !== "default"), { images: true })?.id).toBe("vision");
  });

  it("uses the cheapest capable model for screening", () => {
    expect(pickScreeningModel(catalog)?.id).toBe("cheap");
    expect(pickScreeningModel(catalog, { images: true })?.id).toBe("vision");
  });
});
