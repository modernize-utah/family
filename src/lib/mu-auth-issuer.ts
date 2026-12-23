export const defaultMuAuthIssuer = "https://mu-auth.org";

export function muAuthIssuer() {
  return process.env.MU_AUTH_ISSUER?.replace(/\/$/, "") || defaultMuAuthIssuer;
}
