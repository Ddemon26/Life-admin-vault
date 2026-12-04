import Link from "next/link";
import { messages } from "@/messages/en";

export default function NotFound() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight">
        {messages.notFound.title}
      </h1>
      <Link href="/" className="mt-5 inline-block text-primary underline">
        {messages.notFound.home}
      </Link>
    </>
  );
}
