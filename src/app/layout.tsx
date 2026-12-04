import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { messages } from "@/messages/en";
import "./globals.css";

export const metadata: Metadata = {
  title: messages.appName,
  description: messages.appDescription,
  icons: { icon: "/vault-icon/192", apple: "/vault-icon/192" },
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Pages render per request so Next.js applies the CSP nonce to its scripts.
  await headers();

  return (
    <html lang="en">
      <body>
        <RegisterServiceWorker />
        <header className="border-b bg-card">
          <div className="mx-auto max-w-3xl px-6 py-5 sm:px-8">
            <span className="text-base font-semibold tracking-tight">
              {messages.appName}
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-6 pt-14 pb-20 sm:px-8 sm:pt-24">
          {children}
        </main>
      </body>
    </html>
  );
}
