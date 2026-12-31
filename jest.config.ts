import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });

const config: Config = {
  coverageProvider: "v8",
  testEnvironment: "node",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  modulePathIgnorePatterns: ["<rootDir>/apps/"],
  testPathIgnorePatterns: ["<rootDir>/e2e/", "<rootDir>/apps/", "<rootDir>/.next/", "<rootDir>/src/generated/"],
};

const jestConfig = async () => {
  const resolved = await createJestConfig(config)();
  // The AI SDK ships only ES modules.
  resolved.transformIgnorePatterns = (resolved.transformIgnorePatterns ?? []).map((pattern) =>
    pattern.startsWith("/node_modules/") ? "/node_modules/(?!(ai|@ai-sdk|@openrouter|@workflow|eventsource-parser|@vercel/oidc|zod|unpdf)/)" : pattern,
  );
  return resolved;
};

export default jestConfig;
