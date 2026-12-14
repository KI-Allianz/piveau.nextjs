"use client";

import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { toast } from "sonner";
import {
  AlertCircle,
  Bold,
  Code,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  Underline,
  Undo2,
} from "lucide-react";

import { trpc } from "@/app/_trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import {
  collectPastedImageSources,
  looksLikeHtml,
  MAX_PASTE_IMAGES,
  prepareRichTextHtml,
  rewritePastedImages,
  sanitizePastedHtml,
  type SignImageSources,
} from "@/lib/imagor/paste";
import { cn } from "@/lib/utils";
import { useEditorContext } from "./EditorContext";

type TiptapEditor = NonNullable<ReturnType<typeof useEditor>>;

/**
 * Tiptap's image extension with an extra attribute that keeps the original
 * remote URL. It is useful for later re-signing after a secret rotation.
 */
const ImagorImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      "data-imagor-source": {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-imagor-source"),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes["data-imagor-source"]
            ? { "data-imagor-source": attributes["data-imagor-source"] }
            : {},
      },
    };
  },
});

interface RichTextEditorProps {
  id?: string;
  value?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
}

function notifyPreparedImageIssues(prepared: {
  failed: number;
  skipped: number;
}) {
  if (prepared.skipped > 0) {
    toast.warning(
      `Only the first ${MAX_PASTE_IMAGES} images can be copied at once`,
    );
  }

  const failed = prepared.failed - prepared.skipped;
  if (failed > 0) {
    toast.warning(
      failed === 1
        ? "One image could not be copied"
        : `${failed} images could not be copied`,
    );
  }
}

interface ToolbarButtonProps {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({
  label,
  pressed = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <Button
      type="button"
      variant={pressed ? "secondary" : "ghost"}
      size="icon"
      className="size-8"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

interface RichTextToolbarProps {
  editor: TiptapEditor;
  rawMode: boolean;
  rawBusy: boolean;
  rawDisabled?: boolean;
  onRawModeChange: (checked: boolean) => void;
  signSources: SignImageSources;
}

function RichTextToolbar({
  editor,
  rawMode,
  rawBusy,
  rawDisabled = false,
  onRawModeChange,
  signSources,
}: RichTextToolbarProps) {
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState("");
  const [imageOpen, setImageOpen] = React.useState(false);
  const [imageUrl, setImageUrl] = React.useState("");
  const [imageAlt, setImageAlt] = React.useState("");
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [imageBusy, setImageBusy] = React.useState(false);
  const rawSwitchId = React.useId();

  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      code: editor.isActive("code"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      link: editor.isActive("link"),
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    }),
  });

  const handleLinkOpenChange = (open: boolean) => {
    setLinkOpen(open);

    if (open) {
      setLinkUrl(editor.getAttributes("link").href ?? "");
    }
  };

  const applyLink = () => {
    const url = linkUrl.trim();

    if (!url) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }

    const href = /^(https?:\/\/|mailto:|tel:|\/)/i.test(url)
      ? url
      : `https://${url}`;

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href })
      .run();
    setLinkOpen(false);
  };

  const handleImageOpenChange = (open: boolean) => {
    setImageOpen(open);

    if (!open) {
      setImageError(null);
      setImageBusy(false);
    }
  };

  const applyImage = async () => {
    if (imageBusy) return;

    const url = imageUrl.trim();
    if (!url) {
      setImageError("Enter an image URL.");
      return;
    }

    const normalized = url.startsWith("//")
      ? `https:${url}`
      : /^(https?:\/\/|\/)/i.test(url)
        ? url
        : `https://${url}`;
    const isLocal = /^\/(?:images|api)\//i.test(normalized);

    if (!isLocal && !/^https?:\/\//i.test(normalized)) {
      setImageError("Use an http(s) image URL.");
      return;
    }

    setImageBusy(true);
    setImageError(null);

    try {
      let source: string | null = null;
      let src = normalized;

      if (!isLocal) {
        const results = await signSources([normalized]);
        const image = results[0];

        if (!image?.url) {
          setImageError(image?.error ?? "Could not copy this image.");
          return;
        }

        source = image.source;
        src = image.url;
      }

      editor
        .chain()
        .focus()
        .insertContent({
          type: "image",
          attrs: {
            src,
            alt: imageAlt.trim(),
            "data-imagor-source": source,
          },
        })
        .run();

      setImageOpen(false);
      setImageUrl("");
      setImageAlt("");
      setImageError(null);
    } catch (error) {
      setImageError(
        error instanceof Error ? error.message : "Could not copy this image.",
      );
    } finally {
      setImageBusy(false);
    }
  };

  const handleImageKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void applyImage();
    }
  };

  const handleRawToggle = (checked: boolean) => {
    setImageOpen(false);
    setLinkOpen(false);
    onRawModeChange(checked);
  };

  return (
    <div className="flex flex-wrap items-center gap-1 border-b bg-muted/30 px-1 py-1">
      {!rawMode && (
        <>
          <ToolbarButton
            label="Bold"
            pressed={state.bold}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold />
          </ToolbarButton>
          <ToolbarButton
            label="Italic"
            pressed={state.italic}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic />
          </ToolbarButton>
          <ToolbarButton
            label="Underline"
            pressed={state.underline}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline />
          </ToolbarButton>
          <ToolbarButton
            label="Inline code"
            pressed={state.code}
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code />
          </ToolbarButton>
          <span className="mx-1 h-5 w-px bg-border" />
          <ToolbarButton
            label="Bullet list"
            pressed={state.bulletList}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List />
          </ToolbarButton>
          <ToolbarButton
            label="Ordered list"
            pressed={state.orderedList}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered />
          </ToolbarButton>
          <Popover open={linkOpen} onOpenChange={handleLinkOpenChange}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={state.link ? "secondary" : "ghost"}
                size="icon"
                className="size-8"
                aria-label="Link"
                aria-pressed={state.link}
                onMouseDown={(event) => event.preventDefault()}
              >
                <Link2 />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 space-y-3" align="start">
              <div className="space-y-1">
                <p className="text-sm font-medium">Link URL</p>
                <Input
                  value={linkUrl}
                  onChange={(event) => setLinkUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyLink();
                    }
                  }}
                  placeholder="https://example.org"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2">
                {state.link && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      editor.chain().focus().unsetLink().run();
                      setLinkOpen(false);
                    }}
                  >
                    Remove
                  </Button>
                )}
                <Button type="button" size="sm" onClick={applyLink}>
                  Apply
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <Popover open={imageOpen} onOpenChange={handleImageOpenChange}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="Insert image"
                onMouseDown={(event) => event.preventDefault()}
              >
                <ImageIcon />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 space-y-3" align="start">
              <div className="space-y-1">
                <p className="text-sm font-medium">Image URL</p>
                <Input
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  onKeyDown={handleImageKeyDown}
                  placeholder="https://example.org/image.jpg"
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Alt text</p>
                <Input
                  value={imageAlt}
                  onChange={(event) => setImageAlt(event.target.value)}
                  onKeyDown={handleImageKeyDown}
                  placeholder="Describe the image (optional)"
                />
              </div>
              {imageError && (
                <p className="text-xs text-destructive">{imageError}</p>
              )}
              <p className="text-xs text-muted-foreground">
                The image is copied through the Data Lab image proxy.
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setImageOpen(false)}
                  disabled={imageBusy}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void applyImage()}
                  disabled={imageBusy}
                >
                  {imageBusy && <Spinner className="size-3" />}
                  Insert
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <span className="mx-1 h-5 w-px bg-border" />
          <ToolbarButton
            label="Undo"
            disabled={!state.canUndo}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 />
          </ToolbarButton>
          <ToolbarButton
            label="Redo"
            disabled={!state.canRedo}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 />
          </ToolbarButton>
        </>
      )}
      {rawMode && (
        <span className="px-2 text-xs font-medium text-muted-foreground">
          Raw HTML
        </span>
      )}
      <div className="ml-auto flex items-center gap-2 pl-2">
        <label
          htmlFor={rawSwitchId}
          className="text-xs text-muted-foreground"
        >
          HTML
        </label>
        <Switch
          id={rawSwitchId}
          checked={rawMode}
          onCheckedChange={handleRawToggle}
          disabled={rawBusy || rawDisabled}
          title="Turn off to return to the visual editor"
          aria-label="Edit raw HTML"
        />
        {rawBusy && <Spinner className="size-3" />}
      </div>
    </div>
  );
}

export function RichTextEditor({
  id,
  value,
  placeholder,
  onChange,
  onBlur,
  invalid = false,
}: RichTextEditorProps) {
  const utils = trpc.useUtils();
  const { setRawEditing } = useEditorContext();
  const fallbackId = React.useId();
  const editorKey = id ?? fallbackId;
  const onChangeRef = React.useRef(onChange);
  const onBlurRef = React.useRef(onBlur);
  const lastEmittedHtml = React.useRef(value ?? "");
  const editorRef = React.useRef<TiptapEditor | null>(null);
  const rawTextareaRef = React.useRef<HTMLTextAreaElement>(null);
  const rawHtmlRef = React.useRef("");
  const convertingRef = React.useRef(false);
  const [converting, setConverting] = React.useState(false);
  const [rawMode, setRawMode] = React.useState(false);
  const [rawHtml, setRawHtml] = React.useState("");
  const [rawBusy, setRawBusy] = React.useState(false);
  const [rawError, setRawError] = React.useState<string | null>(null);

  React.useEffect(() => {
    onChangeRef.current = onChange;
    onBlurRef.current = onBlur;
  }, [onChange, onBlur]);

  React.useEffect(() => {
    setRawEditing(editorKey, rawMode);
  }, [editorKey, rawMode, setRawEditing]);

  React.useEffect(() => {
    return () => setRawEditing(editorKey, false);
  }, [editorKey, setRawEditing]);

  const signSources = React.useCallback<SignImageSources>(
    async (sources) => {
      const result = await utils.client.imagor.signImages.mutate({ sources });
      return result.images;
    },
    [utils],
  );

  const insertRichHtml = React.useCallback((html: string) => {
    const current = editorRef.current;
    if (!current || current.isDestroyed) return;

    if (current.isEmpty) {
      // Replace the empty paragraph so a pasted block fragment cannot end up
      // nested inside it.
      current.commands.setContent(html, { emitUpdate: true });
      return;
    }

    current.chain().focus().insertContent(html).run();
  }, []);

  const handlePaste = React.useCallback(
    (event: ClipboardEvent) => {
      const current = editorRef.current;
      if (!current || current.isDestroyed) return false;
      if (convertingRef.current) {
        event.preventDefault();
        return true;
      }

      const clipboardHtml = event.clipboardData?.getData("text/html") ?? "";
      const clipboardText = event.clipboardData?.getData("text/plain") ?? "";
      const candidate = /<[a-z][^>]*>/i.test(clipboardHtml)
        ? clipboardHtml
        : looksLikeHtml(clipboardText)
          ? clipboardText
          : "";

      if (!candidate) return false;

      const hasBlock =
        /<(?:p|div|h[1-6]|ul|ol|li|table|thead|tbody|tr|td|th|blockquote|pre|hr|br)\b/i.test(
          candidate,
        );
      const hasImage = /<img\b/i.test(candidate);
      if (!hasBlock && !hasImage) return false;

      event.preventDefault();

      const sources = collectPastedImageSources(candidate);
      if (sources.length === 0) {
        insertRichHtml(
          sanitizePastedHtml(
            rewritePastedImages(candidate, new Map(), {
              dropUnsigned: true,
            }),
          ),
        );
        return true;
      }

      convertingRef.current = true;
      setConverting(true);
      current.setEditable(false);

      void (async () => {
        try {
          const prepared = await prepareRichTextHtml(candidate, signSources, {
            dropUnsigned: true,
          });
          insertRichHtml(prepared.html);
          notifyPreparedImageIssues(prepared);
        } catch (error) {
          insertRichHtml(
            sanitizePastedHtml(
              rewritePastedImages(candidate, new Map(), {
                dropUnsigned: true,
              }),
            ),
          );
          toast.error("Could not prepare pasted content", {
            description:
              error instanceof Error ? error.message : undefined,
          });
        } finally {
          const active = editorRef.current;
          if (active && !active.isDestroyed) {
            active.setEditable(true);
          }
          convertingRef.current = false;
          setConverting(false);
        }
      })();

      return true;
    },
    [insertRichHtml, signSources],
  );

  const handlePasteRef = React.useRef(handlePaste);
  React.useEffect(() => {
    handlePasteRef.current = handlePaste;
  }, [handlePaste]);

  const enterRawMode = React.useCallback(() => {
    const current = editorRef.current;
    if (!current || current.isDestroyed) return;

    const html = current.isEmpty ? "" : current.getHTML();
    rawHtmlRef.current = html;
    setRawHtml(html);
    setRawError(null);
    setRawMode(true);

    window.requestAnimationFrame(() => {
      const textarea = rawTextareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(html.length, html.length);
    });
  }, []);

  const applyRawMode = React.useCallback(async () => {
    if (rawBusy) return;

    const current = editorRef.current;
    if (!current || current.isDestroyed) {
      setRawMode(false);
      return;
    }

    setRawBusy(true);
    setRawError(null);

    try {
      const prepared = await prepareRichTextHtml(rawHtmlRef.current, signSources);

      if (prepared.failed > 0) {
        const message =
          prepared.skipped > 0
            ? `Only the first ${MAX_PASTE_IMAGES} images can be copied. Remove the remaining image URLs or split the description.`
            : `${prepared.failed} image${
                prepared.failed === 1 ? "" : "s"
              } could not be copied. Fix or remove the image URL${
                prepared.failed === 1 ? "" : "s"
              } and try again.`;
        setRawError(message);
        toast.error("Could not apply raw HTML", { description: message });
        return;
      }

      current.commands.setContent(prepared.html, { emitUpdate: false });
      lastEmittedHtml.current = prepared.html;
      onChangeRef.current?.(prepared.html);
      rawHtmlRef.current = prepared.html;
      setRawHtml(prepared.html);
      setRawMode(false);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not apply raw HTML.";
      setRawError(message);
      toast.error("Could not apply raw HTML", { description: message });
    } finally {
      setRawBusy(false);
    }
  }, [rawBusy, signSources]);

  const discardRawMode = React.useCallback(() => {
    if (rawBusy) return;
    setRawError(null);
    rawHtmlRef.current = "";
    setRawHtml("");
    setRawMode(false);
  }, [rawBusy]);

  const handleRawModeChange = (checked: boolean) => {
    if (checked) enterRawMode();
    else void applyRawMode();
  };

  const handleRawChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    rawHtmlRef.current = next;
    setRawHtml(next);
    if (rawError) setRawError(null);
  };

  const handleRawPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (rawBusy) {
      event.preventDefault();
      return;
    }

    const clipboardHtml = event.clipboardData.getData("text/html") ?? "";
    const clipboardText = event.clipboardData.getData("text/plain") ?? "";
    const candidate = /<[a-z][^>]*>/i.test(clipboardHtml)
      ? clipboardHtml
      : looksLikeHtml(clipboardText)
        ? clipboardText
        : "";

    if (!candidate) return;

    event.preventDefault();

    const textarea = event.currentTarget;
    const selectionStart = textarea.selectionStart;
    const selectionEnd = textarea.selectionEnd;

    const insert = (fragment: string) => {
      const currentValue = rawHtmlRef.current;
      const next =
        currentValue.slice(0, selectionStart) +
        fragment +
        currentValue.slice(selectionEnd);

      rawHtmlRef.current = next;
      setRawHtml(next);

      window.requestAnimationFrame(() => {
        const position = selectionStart + fragment.length;
        textarea.focus();
        textarea.setSelectionRange(position, position);
      });
    };

    void (async () => {
      setRawBusy(true);
      setRawError(null);

      try {
        const prepared = await prepareRichTextHtml(candidate, signSources, {
          dropUnsigned: false,
        });
        insert(prepared.html);

        if (prepared.failed > 0) {
          const message =
            prepared.skipped > 0
              ? `Only the first ${MAX_PASTE_IMAGES} images were copied. The remaining image URLs stay as they are.`
              : `${prepared.failed} image${
                  prepared.failed === 1 ? "" : "s"
                } could not be copied. The remaining image URLs stay as they are until you fix them.`;
          setRawError(message);
          toast.warning("Some pasted images were not copied", {
            description: message,
          });
        }
      } catch (error) {
        insert(sanitizePastedHtml(candidate));
        const message =
          error instanceof Error
            ? error.message
            : "Could not copy the pasted images.";
        setRawError(message);
        toast.error("Could not prepare pasted HTML", {
          description: message,
        });
      } finally {
        setRawBusy(false);
      }
    })();
  };

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
        },
      }),
      ImagorImage.configure({
        inline: false,
        allowBase64: false,
        HTMLAttributes: {
          loading: "lazy",
          decoding: "async",
          referrerpolicy: "no-referrer",
        },
      }),
      Placeholder.configure({
        placeholder: placeholder ?? "",
      }),
    ],
    content: value ?? "",
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        "aria-invalid": invalid ? "true" : "false",
      },
      handlePaste: (_view, event) => handlePasteRef.current(event),
    },
    onUpdate: ({ editor }) => {
      const html = editor.isEmpty ? "" : editor.getHTML();
      lastEmittedHtml.current = html;
      onChangeRef.current?.(html);
    },
    onBlur: () => onBlurRef.current?.(),
  });

  React.useEffect(() => {
    editorRef.current = editor ?? null;

    return () => {
      editorRef.current = null;
    };
  }, [editor]);

  React.useEffect(() => {
    if (!editor) return;

    const incoming = value ?? "";

    if (rawMode) {
      if (
        incoming !== lastEmittedHtml.current &&
        document.activeElement !== rawTextareaRef.current
      ) {
        lastEmittedHtml.current = incoming;
        rawHtmlRef.current = incoming;
        setRawHtml(incoming);
        editor.commands.setContent(incoming, { emitUpdate: false });
      }
      return;
    }

    if (incoming === lastEmittedHtml.current) return;

    const current = editor.isEmpty ? "" : editor.getHTML();
    if (incoming === current) {
      lastEmittedHtml.current = incoming;
      return;
    }

    editor.commands.setContent(incoming, { emitUpdate: false });
    lastEmittedHtml.current = incoming;
  }, [editor, value, rawMode]);

  const rawHelpId = `${editorKey}-raw-help`;

  return (
    <div
      aria-busy={converting || rawBusy}
      className={cn(
        "rich-text-editor overflow-hidden rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow]",
        "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
        invalid &&
          "border-destructive ring-destructive/20 dark:ring-destructive/40",
      )}
    >
      {editor && (
        <RichTextToolbar
          editor={editor}
          rawMode={rawMode}
          rawBusy={rawBusy}
          rawDisabled={converting}
          onRawModeChange={handleRawModeChange}
          signSources={signSources}
        />
      )}
      {rawMode && (
        <div
          id={rawHelpId}
          role="status"
          className="space-y-1 border-b border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="flex items-center gap-1.5 font-medium">
            <AlertCircle className="size-3.5 shrink-0" />
            Editing raw HTML
          </p>
          <p>
            Saving is disabled while raw HTML is open. Switch the HTML toggle
            back to <span className="font-semibold">Visual</span> to apply the
            HTML and re-enable the form buttons, or discard these changes and
            keep the last applied version.
          </p>
          {rawBusy && (
            <p className="flex items-center gap-1.5">
              <Spinner className="size-3" />
              Applying HTML and copying images…
            </p>
          )}
          {rawError && <p className="text-destructive">{rawError}</p>}
          <div className="pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={discardRawMode}
              disabled={rawBusy}
            >
              Discard raw changes
            </Button>
          </div>
        </div>
      )}
      {converting && (
        <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
          <Spinner className="size-3" />
          Preparing pasted content…
        </div>
      )}
      {editor ? (
        <div className={rawMode ? "hidden" : undefined}>
          <EditorContent editor={editor} />
        </div>
      ) : (
        <div className="min-h-32" />
      )}
      {rawMode && (
        <textarea
          ref={rawTextareaRef}
          value={rawHtml}
          onChange={handleRawChange}
          onPaste={handleRawPaste}
          onBlur={() => onBlurRef.current?.()}
          disabled={rawBusy}
          spellCheck={false}
          aria-invalid={invalid ? "true" : "false"}
          aria-describedby={rawHelpId}
          aria-label="Raw HTML"
          placeholder="Paste or edit HTML here…"
          className="block min-h-32 w-full resize-y bg-transparent px-3 py-2 font-mono text-xs outline-none disabled:opacity-60"
        />
      )}
    </div>
  );
}
