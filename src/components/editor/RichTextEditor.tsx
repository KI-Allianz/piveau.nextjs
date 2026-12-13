"use client";

import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { toast } from "sonner";
import {
  Bold,
  Code,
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
import {
  collectPastedImageSources,
  rewritePastedImages,
  sanitizePastedHtml,
} from "@/lib/imagor/paste";
import { cn } from "@/lib/utils";

type TiptapEditor = NonNullable<ReturnType<typeof useEditor>>;

/** Keep in sync with the zod limit on imagor.signImages. */
const MAX_IMAGES_PER_PASTE = 50;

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

function RichTextToolbar({ editor }: { editor: TiptapEditor }) {
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState("");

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

  return (
    <div className="flex flex-wrap items-center gap-1 border-b bg-muted/30 px-1 py-1">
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
  const onChangeRef = React.useRef(onChange);
  const onBlurRef = React.useRef(onBlur);
  const lastEmittedHtml = React.useRef(value ?? "");
  const editorRef = React.useRef<TiptapEditor | null>(null);
  const convertingRef = React.useRef(false);
  const [converting, setConverting] = React.useState(false);

  React.useEffect(() => {
    onChangeRef.current = onChange;
    onBlurRef.current = onBlur;
  }, [onChange, onBlur]);

  const insertHtml = React.useCallback((html: string) => {
    const current = editorRef.current;
    if (!current || current.isDestroyed) return;
    current.chain().focus().insertContent(html).run();
  }, []);

  const handlePaste = React.useCallback(
    (event: ClipboardEvent) => {
      const current = editorRef.current;
      if (!current || current.isDestroyed) return false;
      if (convertingRef.current) return true;

      const html = event.clipboardData?.getData("text/html");
      if (!html || !/<img\b/i.test(html)) return false;

      event.preventDefault();

      const allSources = collectPastedImageSources(html);
      const sources = allSources.slice(0, MAX_IMAGES_PER_PASTE);

      if (sources.length === 0) {
        insertHtml(
          sanitizePastedHtml(rewritePastedImages(html, new Map())),
        );
        return true;
      }

      if (allSources.length > sources.length) {
        toast.warning(
          `Only the first ${MAX_IMAGES_PER_PASTE} images can be copied at once`,
        );
      }

      convertingRef.current = true;
      setConverting(true);
      current.setEditable(false);

      void (async () => {
        try {
          const result = await utils.client.imagor.signImages.mutate({
            sources,
          });
          const signed = new Map<string, string>();

          for (const image of result.images) {
            if (image.url) signed.set(image.source, image.url);
          }

          insertHtml(sanitizePastedHtml(rewritePastedImages(html, signed)));

          const failed = result.images.filter((image) => !image.url).length;
          if (failed > 0) {
            toast.warning(
              failed === 1
                ? "One image could not be copied and was removed"
                : `${failed} images could not be copied and were removed`,
            );
          }
        } catch (error) {
          insertHtml(
            sanitizePastedHtml(rewritePastedImages(html, new Map())),
          );
          toast.error("Could not prepare pasted images", {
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
    [insertHtml, utils],
  );

  const handlePasteRef = React.useRef(handlePaste);
  React.useEffect(() => {
    handlePasteRef.current = handlePaste;
  }, [handlePaste]);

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
    if (incoming === lastEmittedHtml.current) return;

    const current = editor.isEmpty ? "" : editor.getHTML();
    if (incoming === current) {
      lastEmittedHtml.current = incoming;
      return;
    }

    editor.commands.setContent(incoming, { emitUpdate: false });
    lastEmittedHtml.current = incoming;
  }, [editor, value]);

  return (
    <div
      aria-busy={converting}
      className={cn(
        "rich-text-editor overflow-hidden rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow]",
        "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
        invalid &&
          "border-destructive ring-destructive/20 dark:ring-destructive/40",
      )}
    >
      {editor && <RichTextToolbar editor={editor} />}
      {converting && (
        <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
          <Spinner className="size-3" />
          Preparing pasted images…
        </div>
      )}
      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div className="min-h-32" />
      )}
    </div>
  );
}
