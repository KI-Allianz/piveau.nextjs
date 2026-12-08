/**
 * Public origin of the current request, for building absolute URLs in server
 * components. Falls back to `DOMAIN` when the proxy does not forward a host.
 */
export function getRequestBaseUrl(headers: Pick<Headers, "get">): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  const proto = headers.get("x-forwarded-proto") ?? "http";

  return host ? `${proto}://${host}` : (process.env.DOMAIN ?? "");
}
