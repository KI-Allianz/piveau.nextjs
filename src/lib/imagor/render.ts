import { parseHtml, sanitizeHtml } from "./sanitize";

function isAllowedDescriptionImageSource(source: string): boolean {
  if (!source) return false;
  if (/^(data|blob):/i.test(source)) return true;

  try {
    const url = new URL(source, window.location.origin);
    if (url.origin !== window.location.origin) return false;
    return (
      url.pathname.startsWith("/images/") ||
      url.pathname.startsWith("/api/")
    );
  } catch {
    return false;
  }
}

/**
 * Sanitizes stored description HTML for rendering. Images are restricted to
 * this origin (/images or /api) or inline data/blob URLs; external image
 * sources, frames and inline styles with remote URLs are removed.
 */
export function sanitizeDescriptionHtml(html: string): string {
  const sanitized = sanitizeHtml(html);
  const doc = parseHtml(sanitized);

  for (const image of doc.querySelectorAll<HTMLImageElement>("img")) {
    const source = image.getAttribute("src")?.trim() ?? "";

    image.removeAttribute("srcset");
    image.removeAttribute("sizes");

    if (!isAllowedDescriptionImageSource(source)) {
      image.removeAttribute("src");
      continue;
    }

    image.setAttribute("loading", "lazy");
    image.setAttribute("decoding", "async");
    image.setAttribute("referrerpolicy", "no-referrer");
  }

  return doc.body.innerHTML;
}
