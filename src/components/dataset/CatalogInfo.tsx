import { Archive } from "lucide-react";
import { StandardSchemaV1 } from "@standard-schema/spec";
import { schemaCatalog } from "@piveau/sdk-core/model";

import { parseDate } from "@/lib/utils";
import { useLocale } from "@/hooks/useLocale";

interface Props {
  catalog: StandardSchemaV1.InferOutput<typeof schemaCatalog>;
}

export default function CatalogInfo({ catalog }: Props) {
  const { translations, translateDict } = useLocale();

  const languages = catalog.language?.map((lang) => lang.label).join(", ");
  const meta = [
    { label: translations.catalogue.languages, value: languages },
    {
      label: translations.catalogue.created,
      value: parseDate(catalog.issued)?.toLocaleDateString(),
    },
    {
      label: translations.catalogue.updated,
      value: parseDate(catalog.modified)?.toLocaleDateString(),
    },
  ].filter((entry) => entry.value);

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:gap-5">
      <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Archive className="size-6" />
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <h1 className="text-2xl font-semibold break-words">
          {translateDict(catalog.title)}
        </h1>
        {catalog.description && (
          <p className="line-clamp-3 text-muted-foreground break-words">
            {translateDict(catalog.description)}
          </p>
        )}
        {meta.length > 0 && (
          <dl className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-sm">
            {meta.map((entry) => (
              <div key={entry.label} className="flex gap-1.5">
                <dt className="font-medium">{entry.label}:</dt>
                <dd className="text-muted-foreground">{entry.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
