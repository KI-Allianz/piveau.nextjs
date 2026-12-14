"use client";

import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, EyeOff, Globe } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  buildDatasetFormDefaults,
  datasetFormSchema,
  DatasetFormValues,
  defaultOpenSectionKeys,
  formSections,
} from "@/lib/editor/schema";
import { collectFormErrors } from "@/lib/editor/formErrors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { DynamicSectionElement } from "./DynamicSectionElement";
import { EditorContext } from "./EditorContext";
import { Accordion } from "../ui/accordion";
import { generateDatasetJsonLd } from "@/lib/editor/buildJsonLD";
import { trpc } from "@/app/_trpc/client";

interface DatasetFormProps {
  currentDraft: Partial<DatasetFormValues> | null;
  catalogueId: string;
}

export function DatasetForm({ currentDraft, catalogueId }: DatasetFormProps) {
  const isEditing = currentDraft !== null;

  const defaultValues = useMemo(
    () => buildDatasetFormDefaults(currentDraft),
    [currentDraft],
  );

  const form = useForm<DatasetFormValues>({
    resolver: zodResolver(datasetFormSchema),
    defaultValues,
  });
  const errorItems = collectFormErrors(form.formState.errors);

  const [openSections, setOpenSections] = useState<string[]>([
    ...defaultOpenSectionKeys,
  ]);

  const [rawEditors, setRawEditors] = useState<Set<string>>(() => new Set());
  const setRawEditing = useCallback((editorId: string, editing: boolean) => {
    setRawEditors((previous) => {
      if (previous.has(editorId) === editing) return previous;

      const next = new Set(previous);
      if (editing) next.add(editorId);
      else next.delete(editorId);
      return next;
    });
  }, []);
  const isRawEditing = rawEditors.size > 0;
  const editorContextValue = useMemo(
    () => ({ catalogueId, setRawEditing, isRawEditing }),
    [catalogueId, setRawEditing, isRawEditing],
  );

  const saveDraft = trpc.dataset.draft.create.useMutation();
  const setPublicationStatus = trpc.dataset.setPublicationStatus.useMutation();
  const utils = trpc.useUtils();
  const datasetId = form.watch("id");

  function onSubmit(data: DatasetFormValues) {
    if (isRawEditing) {
      toast.error("Finish raw HTML editing first", {
        description:
          "Switch the HTML toggle back to Visual in the description editor to apply the HTML and enable saving.",
      });
      return;
    }

    const jsonLd = generateDatasetJsonLd(data);
    console.log("Draft Payload:", data);
    console.log("JSON-LD Output:", jsonLd);
    saveDraft.mutate(
      {
        id: data.id,
        catalogueId: catalogueId,
        dataset: jsonLd,
      },
      {
        onSuccess: () => {
          toast.success(isEditing ? "Draft saved" : "Draft created", {
            description: "Your changes are stored as a draft.",
          });
          void utils.dataset.draft.getAll.invalidate({ id: catalogueId });
        },
        onError: (error) => {
          toast.error("Could not save draft", {
            description: error.message,
          });
        },
      },
    );
  }

  function onPublish(data: DatasetFormValues) {
    if (isRawEditing) {
      toast.error("Finish raw HTML editing first", {
        description:
          "Switch the HTML toggle back to Visual in the description editor to apply the HTML and enable publishing.",
      });
      return;
    }

    const jsonLd = generateDatasetJsonLd(data);

    setPublicationStatus.mutate(
      {
        id: data.id,
        catalogueId,
        publicationStatus: "published",
        dataset: jsonLd,
      },
      {
        onSuccess: () => {
          toast.success("Dataset published", {
            description: "The dataset is now public.",
          });
          void utils.dataset.draft.getAll.invalidate({ id: catalogueId });
        },
        onError: (error) => {
          toast.error("Could not publish dataset", {
            description: error.message,
          });
        },
      },
    );
  }

  function handleUnpublish() {
    if (!datasetId) {
      toast.error("Could not unpublish dataset", {
        description: "The dataset needs an ID.",
      });
      return;
    }

    setPublicationStatus.mutate(
      {
        id: datasetId,
        catalogueId,
        publicationStatus: "draft",
      },
      {
        onSuccess: () => {
          toast.success("Dataset unpublished", {
            description: "The dataset is now a restricted draft.",
          });
          void utils.dataset.draft.getAll.invalidate({ id: catalogueId });
        },
        onError: (error) => {
          toast.error("Could not unpublish dataset", {
            description: error.message,
          });
        },
      },
    );
  }

  function revealSection(sectionKey: string | null) {
    if (!sectionKey) return;

    setOpenSections((sections) =>
      sections.includes(sectionKey) ? sections : [...sections, sectionKey],
    );

    requestAnimationFrame(() => {
      document
        .getElementById(`editor-section-${sectionKey}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <EditorContext.Provider value={editorContextValue}>
      <FormProvider {...form}>
        <Card className="max-w-3xl mx-auto my-8">
          <CardHeader>
            <CardTitle>
              {isEditing ? "Edit Dataset Draft" : "Create Dataset Draft"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              id="piveau-upload-form"
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-8"
            >
              <Accordion
                type="multiple"
                value={openSections}
                onValueChange={setOpenSections}
              >
                {Object.keys(formSections).map((sectionKey) => (
                  <DynamicSectionElement
                    key={sectionKey}
                    sectionKey={sectionKey}
                  />
                ))}
              </Accordion>

              {errorItems.length > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/5 p-4"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    <div className="flex-1 space-y-2">
                      <p className="text-sm font-medium text-destructive">
                        {errorItems.length === 1
                          ? "1 validation issue must be fixed before saving"
                          : `${errorItems.length} validation issues must be fixed before saving`}
                      </p>
                      <ul className="space-y-1 text-sm">
                        {errorItems.map((item) => {
                          const content = (
                            <>
                              <span className="font-medium text-foreground">
                                {item.sectionTitle} · {item.label}
                              </span>
                              <span className="text-muted-foreground">
                                {" "}
                                — {item.message}
                              </span>
                            </>
                          );

                          return (
                            <li key={`${item.path}:${item.message}`}>
                              {item.sectionKey ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    revealSection(item.sectionKey)
                                  }
                                  className="w-full rounded-sm text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                                >
                                  {content}
                                </button>
                              ) : (
                                <span>{content}</span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {isRawEditing && (
                <div
                  id="raw-html-save-notice"
                  role="alert"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <div className="space-y-1">
                      <p className="font-medium">
                        Saving is disabled while raw HTML is open
                      </p>
                      <p>
                        Switch the{" "}
                        <span className="font-semibold">HTML</span> toggle back
                        to{" "}
                        <span className="font-semibold">Visual</span> in the
                        description editor to apply the HTML, or use{" "}
                        <span className="font-semibold">
                          Discard raw changes
                        </span>{" "}
                        in the raw HTML banner to keep the last applied
                        version. If more than one language tab is in raw mode,
                        close each one.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    isRawEditing ||
                    saveDraft.isPending ||
                    setPublicationStatus.isPending
                  }
                  title={
                    isRawEditing
                      ? "Switch the description's HTML toggle back to Visual before resetting."
                      : undefined
                  }
                  onClick={() => form.reset()}
                >
                  Reset
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    !datasetId ||
                    isRawEditing ||
                    saveDraft.isPending ||
                    setPublicationStatus.isPending
                  }
                  title={
                    isRawEditing
                      ? "Switch the description's HTML toggle back to Visual before changing publication status."
                      : undefined
                  }
                  onClick={handleUnpublish}
                >
                  {setPublicationStatus.isPending &&
                    setPublicationStatus.variables?.publicationStatus ===
                      "draft" && <Spinner />}
                  <EyeOff className="size-4" />
                  Unpublish
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={
                    isRawEditing ||
                    saveDraft.isPending ||
                    setPublicationStatus.isPending
                  }
                  aria-describedby={
                    isRawEditing ? "raw-html-save-notice" : undefined
                  }
                  title={
                    isRawEditing
                      ? "Switch the description's HTML toggle back to Visual to enable publishing."
                      : undefined
                  }
                  onClick={form.handleSubmit(onPublish)}
                >
                  {setPublicationStatus.isPending &&
                    setPublicationStatus.variables?.publicationStatus ===
                      "published" && <Spinner />}
                  <Globe className="size-4" />
                  Publish
                </Button>
                <Button
                  type="submit"
                  disabled={
                    isRawEditing ||
                    saveDraft.isPending ||
                    setPublicationStatus.isPending
                  }
                  aria-describedby={
                    isRawEditing ? "raw-html-save-notice" : undefined
                  }
                  title={
                    isRawEditing
                      ? "Switch the description's HTML toggle back to Visual to enable saving."
                      : undefined
                  }
                >
                  {saveDraft.isPending && <Spinner />}
                  {isEditing ? "Save Draft" : "Create Draft"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </FormProvider>
    </EditorContext.Provider>
  );
}
