import { parseHtml, sanitizeHtml } from "./sanitize";

/**
 * Client-side helpers for rewriting images in pasted rich-text HTML.
 *
 * A pasted description may contain lazy-loading attributes, `srcset` and
 * placeholders. We resolve the real remote URL, ask the server to sign an
 * imagor URL for it, and only then insert the fragment into the editor. Images
 * that cannot be copied are removed instead of being loaded from a third
 * party.
 */

const LAZY_SRC_ATTRS = [
  "data-src",
  "data-original",
  "data-lazy-src",
  "data-lazy",
];

const LAZY_SRCSET_ATTRS = ["data-srcset", "data-lazy-srcset"];

/** Keep in sync with the zod limit on imagor.signImages. */
export const MAX_PASTE_IMAGES = 50;

export interface RewritePastedImagesOptions {
  /**
   * Remove images whose source is not in the signed map. Defaults to true.
   * Raw HTML editing passes false so failed images stay visible for fixing.
   */
  dropUnsigned?: boolean;
}

export interface SignImageSourceResult {
  source: string;
  url: string | null;
  error?: string;
}

export type SignImageSources = (
  sources: string[],
) => Promise<SignImageSourceResult[]>;

export interface PrepareRichTextHtmlOptions {
  dropUnsigned?: boolean;
  maxImages?: number;
}

export interface PreparedRichTextHtml {
  html: string;
  /** Images that could not be signed, including images over the limit. */
  failed: number;
  /** Images left out because the paste exceeded the image limit. */
  skipped: number;
}


function getDocumentBase(doc: Document): string | undefined {
  const href = doc.querySelector("base[href]")?.getAttribute("href")?.trim();
  if (!href) return undefined;

  try {
    return new URL(href.startsWith("//") ? `https:${href}` : href).toString();
  } catch {
    return undefined;
  }
}

function resolveImageCandidate(
  value: string | null,
  base?: string,
): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  // Images already copied through this app can be reused as-is.
  if (raw.startsWith("/images/")) return raw;

  if (/^(data|blob|cid|mailto|javascript):/i.test(raw)) return null;

  let candidate = raw;
  if (candidate.startsWith("//")) candidate = `https:${candidate}`;

  try {
    const url = new URL(candidate, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function pickSrcsetCandidate(
  value: string | null,
  base?: string,
): string | null {
  if (!value) return null;

  let best: { url: string; score: number } | null = null;

  for (const entry of value.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;

    const [urlPart, ...descriptors] = trimmed.split(/\s+/);
    const url = resolveImageCandidate(urlPart, base);
    if (!url) continue;

    let score = 1;
    for (const descriptor of descriptors) {
      const width = /^([\d.]+)w$/i.exec(descriptor);
      if (width) score = Math.max(score, Number(width[1]));

      const density = /^([\d.]+)x$/i.exec(descriptor);
      if (density) score = Math.max(score, Number(density[1]) * 1000);
    }

    if (!best || score > best.score) {
      best = { url, score };
    }
  }

  return best?.url ?? null;
}

function getImageSource(
  image: HTMLImageElement,
  base?: string,
): string | null {
  for (const attribute of LAZY_SRC_ATTRS) {
    const source = resolveImageCandidate(image.getAttribute(attribute), base);
    if (source) return source;
  }

  const direct = resolveImageCandidate(image.getAttribute("src"), base);
  if (direct) return direct;

  for (const attribute of ["srcset", ...LAZY_SRCSET_ATTRS]) {
    const source = pickSrcsetCandidate(image.getAttribute(attribute), base);
    if (source) return source;
  }

  return null;
}

function normalizeDimension(value: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return /^\d{1,5}(?:\.\d+)?(?:px|%)?$/i.test(trimmed) ? trimmed : null;
}

/**
 * Returns the absolute remote image URLs that need to be signed. Relative
 * URLs only work when the pasted fragment carries a `<base>` element.
 */
export function collectPastedImageSources(html: string): string[] {
  const doc = parseHtml(html);
  const base = getDocumentBase(doc);
  const sources = new Set<string>();

  for (const image of doc.querySelectorAll<HTMLImageElement>("img")) {
    const source = getImageSource(image, base);
    if (source && /^https?:\/\//i.test(source)) {
      sources.add(source);
    }
  }

  return Array.from(sources);
}

/**
 * Rewrites every image in the pasted fragment to its signed imagor URL.
 * Images without a signed URL (invalid source, failed request) are removed so
 * the browser never requests the third-party host.
 */
export function rewritePastedImages(
  html: string,
  signedUrls: ReadonlyMap<string, string>,
  options: RewritePastedImagesOptions = {},
): string {
  const dropUnsigned = options.dropUnsigned ?? true;
  const doc = parseHtml(html);
  const base = getDocumentBase(doc);

  for (const image of doc.querySelectorAll<HTMLImageElement>("img")) {
    const source = getImageSource(image, base);
    let signed: string | undefined;

    if (source?.startsWith("/images/")) {
      signed = source;
    } else if (source) {
      signed = signedUrls.get(source);
    }

    if (!source || !signed) {
      if (!dropUnsigned) continue;
      image.remove();
      continue;
    }

    const alt = image.getAttribute("alt") ?? "";
    const title = image.getAttribute("title") ?? "";
    const width = normalizeDimension(image.getAttribute("width"));
    const height = normalizeDimension(image.getAttribute("height"));

    for (const attribute of Array.from(image.attributes)) {
      image.removeAttribute(attribute.name);
    }

    image.setAttribute("src", signed);
    if (source.startsWith("http")) {
      image.setAttribute("data-imagor-source", source);
    }
    image.setAttribute("alt", alt);
    if (title) image.setAttribute("title", title);
    if (width) image.setAttribute("width", width);
    if (height) image.setAttribute("height", height);
    image.setAttribute("loading", "lazy");
    image.setAttribute("decoding", "async");
    image.setAttribute("referrerpolicy", "no-referrer");
  }

  return doc.body.innerHTML;
}

export function sanitizePastedHtml(html: string): string {
  return sanitizeHtml(html);
}

/**
 * A conservative test for plain-text clipboard content that is actually an
 * HTML fragment. Bare code-like tags stay text; full fragments and images are
 * treated as HTML.
 */
export function looksLikeHtml(value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  if (/<img\b/i.test(text)) return true;

  const hasBlock = /<(?:p|div|h[1-6]|ul|ol|table|thead|tbody|tr|td|th|blockquote|pre)\b[^>]*>/i.test(
    text,
  );
  const hasClosingBlock = /<\/(?:p|div|h[1-6]|ul|ol|table|blockquote|pre)\s*>/i.test(
    text,
  );

  return hasBlock && hasClosingBlock;
}

/**
 * Shared paste/raw-HTML preparation: resolve image URLs, sign them, rewrite
 * the fragment and sanitize it.
 */
export async function prepareRichTextHtml(
  html: string,
  signSources: SignImageSources,
  options: PrepareRichTextHtmlOptions = {},
): Promise<PreparedRichTextHtml> {
  const sources = collectPastedImageSources(html);
  const maxImages = options.maxImages ?? MAX_PASTE_IMAGES;
  const selected = sources.slice(0, maxImages);
  const skipped = Math.max(0, sources.length - selected.length);

  const signed = new Map<string, string>();
  let failed = skipped;

  if (selected.length > 0) {
    const results = await signSources(selected);
    const bySource = new Map(
      results.map((result) => [result.source, result] as const),
    );

    for (const source of selected) {
      const result = bySource.get(source);
      if (result?.url) signed.set(source, result.url);
      else failed += 1;
    }
  }

  return {
    html: sanitizePastedHtml(
      rewritePastedImages(html, signed, {
        dropUnsigned: options.dropUnsigned ?? true,
      }),
    ),
    failed,
    skipped,
  };
}
