import { expect, type APIRequestContext } from "@playwright/test";

type MessageSummary = {
  ID: string;
  Subject: string;
  To: { Address: string }[];
};

export async function mailLink(
  request: APIRequestContext,
  recipient: string,
  subject: string,
) {
  const inbox = process.env.MAILPIT_URL ?? "http://127.0.0.1:8025";
  let message: MessageSummary | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(`${inbox}/api/v1/messages`);
        if (!response.ok()) return false;
        const { messages } = (await response.json()) as {
          messages: MessageSummary[];
        };
        message = messages.find(
          (item) =>
            item.Subject === subject &&
            item.To.some(({ Address }) => Address === recipient),
        );
        return Boolean(message);
      },
      { timeout: 12_000 },
    )
    .toBe(true);
  if (!message) throw new Error("Expected a message in the test inbox.");

  const response = await request.get(`${inbox}/api/v1/message/${message.ID}`);
  expect(response.ok()).toBe(true);
  const { Text } = (await response.json()) as { Text: string };
  const link = Text.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /^https?:\/\//.test(line));
  if (!link) throw new Error("The test email did not include a link.");
  return link;
}
