const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const packages = path.resolve(__dirname, "../../packages");

config.watchFolders = [...(config.watchFolders ?? []), packages];
// Shared packages sit next to the website's node_modules. Resolve their imports from this app
// so there is only one copy of React and React Query.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const shared = context.originModulePath.startsWith(packages + path.sep) && !moduleName.startsWith(".");
  return context.resolveRequest(shared ? { ...context, originModulePath: __filename } : context, moduleName, platform);
};

module.exports = config;
