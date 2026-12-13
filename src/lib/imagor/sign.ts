import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/**
 * Server-only helpers for building signed imagor image URLs.
 *
 * The signature is computed exactly like imagor does it: HMAC over the
 * processing path (without the leading signature segment), URL-safe base64 with
 * padding (Go's base64.URLEncoding):
 *
 *   /images/<signature>/fit-in/1600x0/filters:quality(80)/b64:<source>
 *
 * The secret and the signer type have to match the imagor service.
 */

export const IMAGOR_PUBLIC_PATH = "/images";

const DEFAULT_WIDTH = 1600;
const DEFAULT_QUALITY = 80;
const MAX_SOURCE_LENGTH = 2048;
const MAX_SOURCES = 50;
const DEFAULT_SIGNER_TYPE = "sha256";

export type ImagorSignerType = "sha1" | "sha256" | "sha512";

export interface ImagorConfig {
  secret: string;
  signerType: ImagorSignerType;
  truncate?: number;
}

export interface SignedImagorImage {
  source: string;
  url: string | null;
  error?: string;
}

export class ImagorConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImagorConfigError";
  }
}

function parseSignerType(value: string | undefined): ImagorSignerType {
  const normalized = (value || DEFAULT_SIGNER_TYPE).toLowerCase().trim();

  if (
    normalized === "sha1" ||
    normalized === "sha256" ||
    normalized === "sha512"
  ) {
    return normalized;
  }

  throw new ImagorConfigError(
    `IMAGOR_SIGNER_TYPE must be sha1, sha256 or sha512, got "${normalized}".`,
  );
}

function parseTruncate(value: string | undefined): number | undefined {
  if (!value) return undefined;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 17) {
    throw new ImagorConfigError(
      "IMAGOR_SIGNER_TRUNCATE must be an integer of at least 17 when set.",
    );
  }

  return parsed;
}

export function getImagorConfig(
  env: NodeJS.ProcessEnv = process.env,
): ImagorConfig {
  const secret = env.IMAGOR_SECRET;
  if (!secret || !secret.trim()) {
    throw new ImagorConfigError(
      "IMAGOR_SECRET is not configured. Set it to the same value as the imagor service.",
    );
  }

  return {
    secret,
    signerType: parseSignerType(env.IMAGOR_SIGNER_TYPE),
    truncate: parseTruncate(env.IMAGOR_SIGNER_TRUNCATE),
  };
}

function parseIpv4(hostname: string): number[] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;

  const octets = parts.map((part) => {
    if (!/^\d{1,3}$/.test(part)) return Number.NaN;
    return Number(part);
  });

  if (
    octets.some(
      (value) => !Number.isInteger(value) || value < 0 || value > 255,
    )
  ) {
    return null;
  }

  return octets;
}

function isBlockedIpv4(octets: number[]): boolean {
  const [a, b, c] = octets;

  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;

  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const bareHost =
    host.startsWith("[") && host.endsWith("]")
      ? host.slice(1, -1)
      : host;

  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host === "metadata" || host === "metadata.google.internal") return true;

  const ipv4 = parseIpv4(bareHost);
  if (ipv4) return isBlockedIpv4(ipv4);

  // Public images reached through an IPv6 literal are rare. Rejecting all
  // literals is the safest option and leaves DNS names (checked again by
  // imagor's network guards) as the supported path.
  if (isIP(bareHost) === 6) return true;

  return false;
}

/**
 * Normalizes a pasted image source and rejects anything imagor must not fetch.
 * Returns the absolute URL, or null when the source cannot be used.
 */
export function normalizeImagorSource(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > MAX_SOURCE_LENGTH) return null;

  let candidate = value;
  if (candidate.startsWith("//")) candidate = `https:${candidate}`;

  if (/^(data|blob|cid|mailto|javascript):/i.test(candidate)) return null;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (isBlockedHostname(url.hostname)) return null;

  return url.toString();
}

function clampInteger(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export interface ImagorTransformOptions {
  /** Maximum output width in pixels. Height follows the source aspect ratio. */
  width?: number;
  /** Output quality passed to imagor's quality filter (1-100). */
  quality?: number;
}

export function buildImagorPath(
  source: string,
  options: ImagorTransformOptions = {},
): string {
  const width = clampInteger(options.width, 1, 4096, DEFAULT_WIDTH);
  const quality = clampInteger(options.quality, 1, 100, DEFAULT_QUALITY);
  const encoded = Buffer.from(source, "utf8").toString("base64url");

  return `fit-in/${width}x0/filters:quality(${quality})/b64:${encoded}`;
}

export function signImagorPath(path: string, config: ImagorConfig): string {
  // Go's base64.URLEncoding (used by imagor) keeps the `=` padding, unlike
  // Node's base64url encoder. Keeping it matters: an unpadded signature is
  // rejected even though the HMAC bytes are correct.
  const signature = createHmac(config.signerType, config.secret)
    .update(path)
    .digest()
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  return config.truncate ? signature.slice(0, config.truncate) : signature;
}

export function buildImagorUrl(
  source: string,
  config: ImagorConfig,
  options: ImagorTransformOptions = {},
): SignedImagorImage {
  const normalized = normalizeImagorSource(source);
  if (!normalized) {
    return {
      source,
      url: null,
      error: "Only public http(s) image URLs can be copied.",
    };
  }

  const path = buildImagorPath(normalized, options);
  const signature = signImagorPath(path, config);

  return {
    source,
    url: `${IMAGOR_PUBLIC_PATH}/${signature}/${path}`,
  };
}

/**
 * Signs up to {@link MAX_SOURCES} image sources. Invalid sources are reported
 * per item instead of failing the whole paste.
 */
export function signImagorSources(
  sources: string[],
  config: ImagorConfig = getImagorConfig(),
): SignedImagorImage[] {
  const unique = Array.from(new Set(sources));

  if (unique.length > MAX_SOURCES) {
    throw new ImagorConfigError(
      `At most ${MAX_SOURCES} images can be processed at once.`,
    );
  }

  return unique.map((source) => buildImagorUrl(source, config));
}
