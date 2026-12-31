import { LINK_REDIRECT_PATH } from "@family/mobile-auth";

const bundleId = () => process.env.MOBILE_BUNDLE_ID?.trim() || "life.familyis.app";

export function appleAppSiteAssociation() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  if (!team) {
    return null;
  }
  const appId = `${team}.${bundleId()}`;
  return {
    applinks: { details: [{ appIDs: [appId], components: [{ "/": LINK_REDIRECT_PATH }] }] },
    // iOS requires this entry before ASWebAuthenticationSession accepts an https callback.
    webcredentials: { apps: [appId] },
  };
}

export function androidAssetLinks() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (fingerprints.length === 0) {
    return null;
  }
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: bundleId(), sha256_cert_fingerprints: fingerprints },
    },
  ];
}

export function appLinkResponse(body: unknown) {
  return body ? Response.json(body) : new Response(null, { status: 404 });
}
