"use client";

import { useRef, useState } from "react";
import { uploadAccept } from "@/lib/documents";
import { messages } from "@/messages/en";
import { createDocument } from "@/server/documents/actions";
import { ActionForm } from "./action-form";

export function DocumentUpload({ householdId }: { householdId: string }) {
  const text = messages.documents;
  const input = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(0);

  return (
    <ActionForm action={createDocument} label={text.upload}>
      <input type="hidden" name="householdId" value={householdId} />
      <label className="form-field">
        {text.documentTitle}
        <input name="title" required maxLength={200} />
      </label>
      <div
        className="rounded-xl border border-dashed border-[#868fa3] bg-background p-4"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const files = event.dataTransfer.files;
          if (files.length && input.current) {
            input.current.files = files;
            setCount(files.length);
          }
        }}
      >
        <label className="form-field">
          {text.dropFiles}
          <input
            ref={input}
            type="file"
            name="files"
            multiple
            accept={uploadAccept}
            className="file-input"
            onChange={(event) =>
              setCount(event.currentTarget.files?.length ?? 0)
            }
          />
          <span className="font-normal text-muted-foreground" role="status">
            {count ? text.fileSelected(count) : text.noFiles}
          </span>
        </label>
      </div>
      <label className="form-field">
        {text.camera}
        <input
          type="file"
          name="camera"
          accept="image/*"
          capture="environment"
          className="file-input"
        />
      </label>
      <p className="text-sm text-muted-foreground">{text.uploadFormats}</p>
    </ActionForm>
  );
}
