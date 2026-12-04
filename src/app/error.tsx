"use client";

import { messages } from "@/messages/en";

export default function ErrorPage() {
  return <p role="alert">{messages.status.error}</p>;
}
