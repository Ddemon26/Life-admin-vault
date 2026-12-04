"use client";

import { useRouter } from "next/navigation";
import type { FormState } from "@/lib/forms";
import { messages } from "@/messages/en";
import { authorizeVaultImport } from "@/server/archives/actions";
import { ActionForm } from "./action-form";
import { Card, CardContent } from "./ui/card";

export function ArchiveSettings({
  householdId,
  canImport,
}: {
  householdId: string;
  canImport: boolean;
}) {
  const router = useRouter();
  const text = messages.archives;
  const url = `/api/households/${householdId}/archive`;

  async function upload(
    _previous: FormState,
    data: FormData,
  ): Promise<FormState> {
    const file = data.get("archive");
    if (!(file instanceof File) || !file.size)
      return { error: text.invalidArchive };
    try {
      const authorization = await authorizeVaultImport(householdId);
      if (!authorization.grant) return { error: authorization.error };
      const response = await fetch(url, {
        method: "POST",
        body: file,
        headers: {
          "Content-Type": "application/zip",
          "X-Life-Vault-Import": authorization.grant,
        },
      });
      const result = (await response.json()) as {
        count?: number;
        code?: string;
      };
      if (response.ok && typeof result.count === "number") {
        router.refresh();
        return { message: text.imported(result.count) };
      }
      if (result.code === "storageLimit" || result.code === "billingReadOnly")
        return { error: messages.billing[result.code] };
      return {
        error:
          result.code === "invalidArchive" ||
          result.code === "householdNotEmpty" ||
          result.code === "forbidden"
            ? text[result.code]
            : messages.common.error,
      };
    } catch {
      return { error: messages.common.error };
    }
  }

  return (
    <section
      className="mt-7 space-y-3"
      aria-labelledby="vault-archives-heading"
    >
      <h2 id="vault-archives-heading" className="text-xl font-semibold">
        {text.title}
      </h2>
      <Card>
        <CardContent className="space-y-5">
          <p className="text-muted-foreground">{text.description}</p>
          <a href={url} className="secondary-button">
            {text.export}
          </a>
          {canImport && (
            <div className="space-y-3 border-t pt-5">
              <p className="text-muted-foreground">{text.importDescription}</p>
              <ActionForm action={upload} label={text.import} secondary>
                <label className="form-field">
                  {text.archive}
                  <input
                    className="file-input"
                    type="file"
                    name="archive"
                    accept=".zip"
                    required
                  />
                </label>
              </ActionForm>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
