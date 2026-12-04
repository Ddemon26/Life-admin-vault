import { messages } from "@/messages/en";
import { getRuntimeConfig } from "@/server/config";

export function AiNotice() {
  const { AI_BASE_URL: endpoint, AI_MODEL: model } = getRuntimeConfig();
  if (!endpoint || !model) return null;
  return (
    <p className="mt-4 rounded-lg border bg-warning-surface px-4 py-3 text-sm text-warning">
      {messages.settings.aiNotice(new URL(endpoint).host, model)}
    </p>
  );
}
