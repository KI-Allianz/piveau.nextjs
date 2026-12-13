// components/HtmlSnippet.tsx
"use client"; // this must run in the browser

import { useEffect, useState } from "react";

import { sanitizeDescriptionHtml } from "@/lib/imagor/render";
import { cn } from "@/lib/utils";

type Props = {
  html: string;
  className?: string;
};

export default function HtmlSnippet({ html, className }: Props) {
  const [safeHtml, setSafeHtml] = useState("");

  useEffect(() => {
    // This code only runs in the browser, where 'window' exists.
    setSafeHtml(sanitizeDescriptionHtml(html));
  }, [html]);

  // Return a placeholder or the raw text during SSR to avoid mismatch
  return (
    <div
      className={cn("html-snippet", className)}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
