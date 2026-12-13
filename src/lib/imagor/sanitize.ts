import DOMPurify from "dompurify";

/**
 * Shared HTML sanitization for dataset descriptions.
 *
 * It removes active content and anything that could trigger a request to a
 * third-party host. Image source restrictions are applied by the caller,
 * because pasted HTML and stored HTML follow different rules.
 */

const FORBIDDEN_TAGS = [
  "iframe",
  "object",
  "embed",
  "script",
  "style",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "video",
  "audio",
  "source",
  "track",
];

const FORBIDDEN_ATTRS = [
  "srcdoc",
  "srcset",
  "sizes",
  "background",
  "lowsrc",
  "dynsrc",
  "poster",
  "ping",
];

export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

export function sanitizeHtml(html: string): string {
  const sanitized = DOMPurify.sanitize(html, {
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: FORBIDDEN_ATTRS,
    ALLOW_DATA_ATTR: true,
  });

  const doc = parseHtml(sanitized);
  for (const element of doc.querySelectorAll<HTMLElement>("[style]")) {
    const style = element.getAttribute("style") ?? "";
    if (/url\s*\(|@import|expression\s*\(/i.test(style)) {
      element.removeAttribute("style");
    }
  }

  // Inline SVG can reference remote images through <image>/<use>. Keep only
  // same-document references and data URLs.
  for (const element of doc.querySelectorAll("image, use, feImage")) {
    for (const attribute of ["href", "xlink:href"]) {
      const value = element.getAttribute(attribute);
      if (value && !value.startsWith("#") && !value.startsWith("data:")) {
        element.removeAttribute(attribute);
      }
    }
  }

  return doc.body.innerHTML;
}
